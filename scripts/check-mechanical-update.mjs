// Verify a first-parent range using the bot installation's renumberers. No code
// from the candidate tree is loaded. All object reads use full tree/commit IDs.
import { execFileSync } from 'node:child_process';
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
const record =
  /^docs\/execution\/packets\/(?!.*-(?:charter|test-it-yourself|review-prompt|design)\.md$)[^/]+\.md$/u;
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
    const [oldMode, mode, , blob] = fields[i].slice(1).split(' ');
    paths.push({ path: fields[i + 1], oldMode, mode, blob });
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

// Latin-1 maps each byte to one code unit, preserving even non-UTF-8 bytes.
// Renumbering can change exact stems only, including inside SQL comments.
function migrationBytes(root, raw, change, renames) {
  const from = renames.find(
    ({ to }) => change.path === `db/migrations/${to}`,
  )?.from;
  const source = from ? `db/migrations/${from}` : change.path;
  const blob = (spec) =>
    execFileSync('git', ['-C', root, 'cat-file', 'blob', spec], {
      encoding: 'latin1',
      maxBuffer: 64 * 1024 * 1024,
    });
  let expected = blob(`${raw}:${source}`);
  if (renames.length) {
    const stems = new Map(
      renames.map(({ from, to }) => [from.slice(0, -4), to.slice(0, -4)]),
    );
    const pattern = new RegExp(
      `(?<![0-9A-Za-z_])(?:${[...stems.keys()].join('|')})(?![0-9a-z_])`,
      'gu',
    );
    expected = expected.replace(pattern, (stem) => stems.get(stem));
  }
  if (expected !== blob(change.blob))
    throw new Error(`Migration body differs: ${change.path}`);
}

function replay(root, tmp, parent, raw, base) {
  if (/^120000 /mu.test(git(root, 'ls-tree', '-r', raw)))
    throw new Error('Renumber replay requires regular files');
  const tree = join(tmp, 'tree');
  git(
    root,
    '-c',
    'core.hooksPath=/dev/null',
    'worktree',
    'add',
    '--no-checkout',
    '--detach',
    tree,
    parent,
  );
  try {
    git(tree, 'read-tree', '--reset', '-u', raw);
    if (!renumberingAllowed(tree))
      throw new Error('Merge-time renumbering is disabled');
    const { plan } = renumberMigrations({ root: tree, base });
    renumberRungs({ root: tree, base, branch: parent });
    git(tree, 'add', '--update', '--', '.');
    return { expected: git(tree, 'write-tree').trim(), renames: plan.renames };
  } finally {
    git(root, 'worktree', 'remove', '--force', tree);
  }
}

export function checkMechanicalUpdate(tested, head, root = process.cwd()) {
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
  const tmp = mkdtempSync(join(tmpdir(), 'mechanical-update-'));
  let previous = tested;
  try {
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
      const needsReplay = delta.some(
        ({ path }) => !record.test(path) && !SNAPSHOTS.includes(path),
      );
      let expected = raw;
      let renames = [];
      if (needsReplay) {
        const base = merged || git(root, 'merge-base', parent, main).trim();
        ({ expected, renames } = replay(root, tmp, parent, raw, base));
      }
      let snapshots = false;
      const residual = changes(root, expected, tree);
      for (const change of residual) {
        const { path, oldMode, mode } = change;
        if (
          mode === '100644' &&
          (oldMode === '100644' || oldMode === '000000')
        ) {
          if (record.test(path)) continue;
          if (SNAPSHOTS.includes(path) && !merged && !needsReplay) {
            snapshots = true;
            continue;
          }
          if (
            migration.test(path) &&
            oldMode === mode &&
            delta.some((entry) => entry.path === path)
          )
            continue; // SQL bytes checked below.
        }
        throw new Error(`Non-mechanical change at ${next}: ${path}`);
      }
      // Include renamed and rewritten SQL even when it matched the replay tree.
      for (const change of delta) {
        if (change.mode !== '000000' && migration.test(change.path))
          migrationBytes(root, raw, change, renames);
      }
      if (snapshots) checkSnapshots(root, parent, next, tmp);
    }
    if (previous !== head)
      throw new Error('Tested head is not on the packet first-parent chain');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    checkMechanicalUpdate(...process.argv.slice(2, 4));
    console.log('Mechanical update verified');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
