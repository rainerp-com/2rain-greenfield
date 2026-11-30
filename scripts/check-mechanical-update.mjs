// Verify a first-parent range using the bot installation's renumberers. No code
// from the candidate tree is loaded. All object reads use full tree/commit IDs.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { blobText, citation, packetRecord } from './packet-citation.mjs';
import console from 'node:console';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { git, renumberingAllowed } from './renumber-shared.mjs';
import { renumberMigrations, SNAPSHOTS } from './renumber-migrations.mjs';
import { renumberRungs } from './renumber-rungs.mjs';

const oid = /^[0-9a-f]{40}$/u;
const migration = /^db\/migrations\/\d{4}_[a-z0-9_]+\.sql$/u;
const manifestPath = /^test\/evidence\/[^/]+\.expected-red\.json$/u;
const repo = 'rainerp-com/2rain-greenfield';
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();

function changes(root, before, after) {
  const fields = git(
    root,
    'diff-tree',
    '-r',
    '--no-commit-id',
    '--no-renames',
    '--raw',
    '--no-abbrev',
    '-z',
    before,
    after,
  ).split('\0');
  const paths = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const [oldMode, mode, oldBlob, blob] = fields[i].slice(1).split(' ');
    paths.push({ path: fields[i + 1], oldMode, mode, oldBlob, blob });
  }
  return paths;
}

// Only the main-dispatched evidence workflow names this artifact after the
// resolved input SHA. Verify both files, even if the commit changed just one.
function checkSnapshots(root, parent, head, tmp) {
  const name = `schema-snapshots-${parent}`;
  const runs = JSON.parse(
    gh(
      'api',
      '--method',
      'GET',
      `repos/${repo}/actions/artifacts`,
      '-f',
      `name=${name}`,
    ),
  ).artifacts;
  for (const artifact of runs) {
    if (
      artifact.name !== name ||
      artifact.expired ||
      artifact.workflow_run?.head_branch !== 'main'
    )
      continue;
    const id = String(artifact.workflow_run.id);
    const run = JSON.parse(gh('api', `repos/${repo}/actions/runs/${id}`));
    if (
      run.path !== '.github/workflows/evidence.yml' ||
      run.head_branch !== 'main' ||
      run.event !== 'workflow_dispatch' ||
      run.status !== 'completed' ||
      run.conclusion !== 'success'
    )
      continue;
    const dir = mkdtempSync(join(tmp, 'snapshots-'));
    gh('run', 'download', id, '-R', repo, '-n', name, '-D', dir);
    for (const path of SNAPSHOTS) {
      if (
        git(
          root,
          'hash-object',
          '--no-filters',
          '--',
          join(dir, path),
        ).trim() !== git(root, 'rev-parse', `${head}:${path}`).trim()
      )
        throw new Error(
          `Snapshot differs from evidence for ${parent}: ${path}`,
        );
    }
    return;
  }
  throw new Error(`Missing snapshot evidence for ${parent}`);
}

function checkMigration(root, raw, change, renames) {
  const name = change.path.slice('db/migrations/'.length);
  const deleted = change.mode === '000000';
  const rename = renames.find(({ from, to }) => name === (deleted ? from : to));
  if (
    !rename ||
    (deleted
      ? change.oldMode !== '100644'
      : change.oldMode !== '000000' || change.mode !== '100644')
  )
    throw new Error(`Unexpected migration change: ${change.path}`);
  if (deleted) return;
  const expected = git(
    root,
    'rev-parse',
    `${raw}:db/migrations/${rename.from}`,
  ).trim();
  if (expected !== change.blob)
    throw new Error(`Migration body differs: ${change.path}`);
}

function checkManifest(root, raw, tree, change, renames, moves) {
  const before = JSON.parse(blobText(root, change.oldBlob));
  const after = JSON.parse(blobText(root, change.blob));
  for (const [i, entry] of before.entries.entries()) {
    const target = entry.file;
    const rename = renames.find(
      ({ from }) => target === `db/migrations/${from}`,
    );
    if (rename) entry.file = `db/migrations/${rename.to}`;
    const move = moves.find(
      ({ file, name, value }) =>
        file === target &&
        entry.original === `export const ${name} = ${value};`,
    );
    const original = entry.original;
    if (move) entry.original = `export const ${move.name} = ${move.to};`;
    if (rename || move) {
      for (const [spec, anchor] of [
        [`${raw}:${target}`, original],
        [`${tree}:${entry.file}`, entry.original],
      ]) {
        if (
          typeof anchor !== 'string' ||
          !anchor ||
          blobText(root, spec).split(anchor).length !== 2
        )
          throw new Error(
            `Unverified original anchor in ${change.path}, entry ${i + 1}`,
          );
      }
    }
  }
  if (!isDeepStrictEqual(before, after))
    throw new Error(`Control changed: ${change.path}`);
}

// Only a top-level numeric rung declaration may change in TypeScript. A line
// with the same spelling in a string, test or comment is not a declaration.
function checkRungs(root, change, moves) {
  const ts = createRequire(import.meta.url)('typescript');
  const before = blobText(root, change.oldBlob);
  const source = ts.createSourceFile(
    change.path,
    before,
    ts.ScriptTarget.Latest,
    true,
  );
  let expected = before;
  for (const statement of [...source.statements].reverse()) {
    const move = moves.find(
      ({ file, name, value }) =>
        change.path === file &&
        statement.getText(source) === `export const ${name} = ${value};`,
    );
    if (!move || !ts.isVariableStatement(statement)) continue;
    const start = statement.getStart(source);
    expected =
      expected.slice(0, start) +
      `export const ${move.name} = ${move.to};` +
      expected.slice(statement.end);
  }
  if (expected !== blobText(root, change.blob))
    throw new Error(`Non-declaration edit: ${change.path}`);
}

function checkCitationEdit(root, change) {
  const before = blobText(root, change.oldBlob);
  const after = blobText(root, change.blob);
  const replace = (text) => {
    const { line } = citation(text);
    return text
      .split('\n')
      .map((row) => (row === line ? 'CI tier:' : row))
      .join('\n');
  };
  if (replace(before) !== replace(after))
    throw new Error(`Non-citation edit: ${change.path}`);
}

function replay(root, tmp, parent, raw, base) {
  if (/^120000 /mu.test(git(root, 'ls-tree', '-r', raw)))
    throw new Error('Renumber replay requires regular files');
  const tree = join(tmp, 'tree');
  git(root, 'worktree', 'add', '--no-checkout', '--detach', tree, parent);
  try {
    git(tree, 'read-tree', '--reset', '-u', raw);
    if (!renumberingAllowed(tree))
      throw new Error('Merge-time renumbering is disabled');
    const { plan } = renumberMigrations({ root: tree, base });
    const { plan: rungs } = renumberRungs({ root: tree, base, branch: parent });
    git(tree, 'add', '--update', '--', '.');
    return {
      expected: git(tree, 'write-tree').trim(),
      renames: plan.renames,
      moves: rungs.moves,
    };
  } finally {
    git(root, 'worktree', 'remove', '--force', tree);
  }
}

export function checkMechanicalUpdate(
  tested,
  head,
  root = process.cwd(),
  branch,
) {
  if (!oid.test(tested) || !oid.test(head))
    throw new Error('Expected two full commit SHAs');
  const main = git(
    root,
    'rev-parse',
    '--verify',
    'refs/remotes/origin/main^{commit}',
  ).trim();
  const trunk = new Set(
    git(root, 'rev-list', '--first-parent', main).trim().split('\n'),
  );
  const commits = git(
    root,
    'rev-list',
    '--first-parent',
    '--reverse',
    '--parents',
    `${tested}..${head}`,
  ).trim();
  const record = packetRecord(root, tested, branch);
  const tmp = mkdtempSync(join(tmpdir(), 'mechanical-update-'));
  let previous = tested;
  const config = process.env.GIT_CONFIG_PARAMETERS;
  try {
    // Include nested Git calls made by the renumberers in this synchronous replay.
    process.env.GIT_CONFIG_PARAMETERS = [config, "'core.hooksPath'='/dev/null'"]
      .filter(Boolean)
      .join(' ');

    for (const row of commits.split('\n').filter(Boolean)) {
      const [next, parent, merged, ...others] = row.split(' ');
      if (
        parent !== previous ||
        others.length ||
        (merged && !trunk.has(merged))
      )
        throw new Error(`Unexpected parents at ${next}`);
      previous = next;
      // merge-tree exits nonzero on conflicts, even with a plausible manual resolution.
      const raw = merged
        ? git(root, 'merge-tree', '--write-tree', parent, merged).trim()
        : git(root, 'rev-parse', `${parent}^{tree}`).trim();
      const tree = git(root, 'rev-parse', `${next}^{tree}`).trim();
      if (raw === tree) continue;
      const delta = changes(root, raw, tree);
      const regularEdit = (c) => c.mode === '100644' && c.oldMode === c.mode;
      if (delta.some(({ path }) => SNAPSHOTS.includes(path))) {
        if (
          merged ||
          !delta.every((c) => regularEdit(c) && SNAPSHOTS.includes(c.path))
        )
          throw new Error('Snapshots require a separate snapshot-only commit');
        checkSnapshots(root, parent, next, tmp);
        continue;
      }
      const edits = delta.filter((c) => c.path !== record);
      const citationChange = delta.find((c) => c.path === record);
      if (citationChange) {
        if (!regularEdit(citationChange))
          throw new Error('Expected an existing regular packet record');
        checkCitationEdit(root, citationChange);
      }
      if (!edits.length) continue;
      for (const { path } of edits) {
        if (
          !migration.test(path) &&
          !manifestPath.test(path) &&
          !/^packages\/canonical-model\/src\/[^/]+\.ts$/u.test(path)
        )
          throw new Error(`Non-mechanical change at ${next}: ${path}`);
      }
      const base = merged || git(root, 'merge-base', parent, main).trim();
      const { expected, renames, moves } = replay(root, tmp, parent, raw, base);
      // Inspect the raw delta even when every byte matches the renumberers.
      for (const change of edits) {
        if (migration.test(change.path))
          checkMigration(root, raw, change, renames);
        else if (regularEdit(change) && manifestPath.test(change.path))
          checkManifest(root, raw, tree, change, renames, moves);
        else if (
          regularEdit(change) &&
          moves.some(({ file }) => file === change.path)
        )
          checkRungs(root, change, moves);
        else
          throw new Error(`Non-mechanical change at ${next}: ${change.path}`);
      }
      // Every planned rename and reference update must still be accounted for.
      for (const change of changes(root, expected, tree)) {
        if (change.path === record && citationChange) continue;
        if (
          regularEdit(change) &&
          renames.some(({ to }) => change.path === `db/migrations/${to}`)
        )
          continue;
        throw new Error(
          `Incomplete or unexpected renumber at ${next}: ${change.path}`,
        );
      }
    }
    if (previous !== head)
      throw new Error('Tested head is not on the packet first-parent chain');
  } finally {
    if (config === undefined) delete process.env.GIT_CONFIG_PARAMETERS;
    else process.env.GIT_CONFIG_PARAMETERS = config;
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    checkMechanicalUpdate(
      process.argv[2],
      process.argv[3],
      process.cwd(),
      process.argv[4],
    );
    console.log('Mechanical update verified');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
