// BUILD-MODE-2: what scripts/renumber-migrations.mjs and scripts/renumber-rungs.mjs
// share — git reads of the base tree, the text files a rewrite may touch, the
// strict-mode guard and the one-pass exact-string rewrite.
//
// Both scripts run on the packet branch AFTER `git merge <base>` into it, and
// only while build-mode switch `mergeTimeRenumbering` is on. In strict mode they
// refuse before reading or writing anything: renumbering is by hand, as before.
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { TextDecoder } from 'node:util';

import { buildModeSwitch } from './build-mode.mjs';

export const SNAPSHOTS = Object.freeze([
  'db/schema.snapshot.json',
  'test/postgres/fresh-tenant-full-replay-schema.snapshot.json',
]);
export const EXIT = Object.freeze({
  ok: 0,
  owed: 1,
  strict: 2,
  refused: 3,
});

export class RenumberRefusal extends Error {}

function gitBytes(root, ...args) {
  const result = spawnSync('git', ['-C', root, ...args], {
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new RenumberRefusal(
      `git ${args.join(' ')} failed${result.stderr?.length ? `: ${result.stderr.toString('utf8').trim()}` : ''}`,
    );
  }
  return result.stdout;
}

export function git(root, ...args) {
  return gitBytes(root, ...args).toString('utf8');
}

export function gitPaths(root, ...args) {
  const bytes = gitBytes(root, ...args);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
      .decode(bytes)
      .split('\0')
      .filter(Boolean);
  } catch {
    throw new RenumberRefusal(`invalid UTF-8 path in git ${args.join(' ')}`);
  }
}

/** Strict mode (build mode off) never reaches the planner. */
export function renumberingAllowed(root, env = process.env) {
  return buildModeSwitch('mergeTimeRenumbering', { root, env });
}

/**
 * The packet tip before the merge, computed from the packet's own history:
 * HEAD while a merge is in progress; otherwise the first parent of the most
 * recent merge on HEAD's first-parent line whose second parent is already in
 * <base> (so fixup commits after the merge are skipped). Never falls back to
 * HEAD: with no such merge the caller must pass --branch.
 */
export function branchTip(root, base = 'origin/main') {
  const merging =
    spawnSync(
      'git',
      ['-C', root, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'],
      {
        encoding: 'utf8',
      },
    ).status === 0;
  if (merging) return git(root, 'rev-parse', 'HEAD').trim();
  const lines = git(root, 'rev-list', '--first-parent', '--parents', 'HEAD')
    .split('\n')
    .filter((line) => line !== '');
  for (const line of lines) {
    const [, first, second, ...rest] = line.split(' ');
    if (second === undefined || rest.length > 0) continue;
    const inBase =
      spawnSync(
        'git',
        ['-C', root, 'merge-base', '--is-ancestor', second, base],
        { encoding: 'utf8' },
      ).status === 0;
    if (inBase) return first;
  }
  throw new RenumberRefusal(
    `cannot find the merge of ${base} into this branch, so the packet's own tip is unknown; run after \`git merge ${base}\` or pass --branch <packet tip>`,
  );
}

export function baseFiles(root, base, directory) {
  return gitPaths(
    root,
    'ls-tree',
    '-rz',
    '--name-only',
    base,
    '--',
    `${directory}/`,
  );
}

export function baseFile(root, base, path) {
  return git(root, 'show', `${base}:${path}`);
}

/** Tracked and new (untracked, not ignored) files that exist and are text. */
export function textFiles(root) {
  const names = new Set([
    ...gitPaths(root, 'ls-files', '-z'),
    ...gitPaths(root, 'ls-files', '-z', '--others', '--exclude-standard'),
  ]);
  return [...names]
    .filter((name) => {
      const path = join(root, name);
      return existsSync(path) && statSync(path).isFile();
    })
    .sort();
}

/** Files that differ from base in the working tree, plus new files. */
export function changedFiles(root, base) {
  const names = new Set([
    ...gitPaths(root, 'diff', '-z', '--name-only', '--diff-filter=d', base),
    ...gitPaths(root, 'ls-files', '-z', '--others', '--exclude-standard'),
  ]);
  return [...names].filter((name) => existsSync(join(root, name))).sort();
}

export function readText(root, name) {
  const bytes = readFileSync(join(root, name));
  if (bytes.includes(0)) return undefined;
  return bytes.toString('utf8');
}

/**
 * Replace every exact `from` with its `to` in one pass per file, so a chain
 * (a -> b while b -> c) can never compound. `boundary` keeps a stem from
 * matching inside a longer identifier. Returns the files written. A control
 * (expected-red entry) on a non-migration file this rewrote has its `original`
 * rewritten too, or a `check by hand` line is pushed to `notes`.
 */
export function rewriteExact(
  root,
  files,
  replacements,
  boundary,
  moves = [],
  notes = [],
) {
  const keys = [...replacements.keys()].sort((a, b) => b.length - a.length);
  if (keys.length === 0) return [];
  const escaped = keys.map((key) =>
    key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'),
  );
  const pattern = boundary
    ? new RegExp(
        `${boundary.before}(${escaped.join('|')})${boundary.after}`,
        'gu',
      )
    : new RegExp(`(${escaped.join('|')})`, 'gu');
  const replace = (value) =>
    value.replace(pattern, (whole, key) =>
      whole.replace(key, replacements.get(key)),
    );
  const written = [];
  for (const name of files) {
    // Only CI regenerates snapshots. A migration rename preserves its SQL blob.
    if (name.endsWith('.sql') || SNAPSHOTS.includes(name)) continue;
    const text = readText(root, name);
    if (text === undefined) continue;
    let next = text.replace(pattern, (whole, key) =>
      whole.replace(key, replacements.get(key)),
    );
    if (/^test\/evidence\/[^/]+\.expected-red\.json$/u.test(name)) {
      const manifest = JSON.parse(text);
      const before = JSON.stringify(manifest);
      for (const entry of manifest.entries) {
        const stem = /^db\/migrations\/(\d{4}_[a-z0-9_]+)\.sql$/u.exec(
          entry.file,
        )?.[1];
        if (stem && replacements.has(stem))
          entry.file = `db/migrations/${replacements.get(stem)}.sql`;
        for (const move of moves) {
          const declaration = `export const ${move.name} = ${move.value};`;
          if (entry.file === move.file && typeof entry.original === 'string')
            entry.original = entry.original.replaceAll(
              declaration,
              replacements.get(declaration),
            );
        }
      }
      const after = JSON.stringify(manifest);
      if (after === before) continue;
      // Keep the formatting when the text rewrite makes exactly these edits.
      if (next === text || after !== JSON.stringify(JSON.parse(next)))
        next = JSON.stringify(manifest, null, 2) + '\n';
    }
    if (next !== text) {
      writeFileSync(join(root, name), next);
      written.push(name);
    }
  }
  checkControls(root, files, written, replace, notes);
  return written;
}

/** After the pass: a control whose target file moved must still find its `original`. */
function checkControls(root, files, written, replace, notes) {
  const moved = new Set(written);
  for (const name of files) {
    if (!/^test\/evidence\/[^/]+\.expected-red\.json$/u.test(name)) continue;
    const text = readText(root, name);
    if (text === undefined) continue;
    const manifest = JSON.parse(text);
    let changed = false;
    for (const entry of manifest.entries) {
      if (
        typeof entry.original !== 'string' ||
        entry.file.startsWith('db/migrations/') ||
        !moved.has(entry.file)
      )
        continue;
      const target = readText(root, entry.file) ?? '';
      if (target.includes(entry.original)) continue;
      const rewritten = replace(entry.original);
      if (rewritten !== entry.original && target.includes(rewritten)) {
        entry.original = rewritten;
        if (typeof entry.replacement === 'string')
          entry.replacement = replace(entry.replacement);
        changed = true;
      } else
        notes.push(
          `check by hand: ${name} control ${String(entry.name)} \`original\` is no longer found in ${entry.file}, which was rewritten`,
        );
    }
    if (changed) {
      writeFileSync(join(root, name), JSON.stringify(manifest, null, 2) + '\n');
      if (!written.includes(name)) written.push(name);
    }
  }
}

export function parseArguments(argv) {
  const options = {
    base: 'origin/main',
    branch: undefined,
    check: false,
    root: process.cwd(),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--check') options.check = true;
    else if (argument === '--base') options.base = argv[++index];
    else if (argument === '--branch') options.branch = argv[++index];
    else if (argument === '--root') options.root = argv[++index];
    else throw new RenumberRefusal(`unknown argument ${argument}`);
  }
  if (!options.base) throw new RenumberRefusal('--base needs a ref');
  return options;
}

export function runCli(label, argv, run) {
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    console.error(`${label}: ${error.message}`);
    return EXIT.refused;
  }
  if (!renumberingAllowed(options.root)) {
    console.error(
      `${label}: strict mode (build-mode switch mergeTimeRenumbering is off); renumber by hand. Nothing was read or written.`,
    );
    return EXIT.strict;
  }
  try {
    git(
      options.root,
      'rev-parse',
      '--verify',
      '--quiet',
      `${options.base}^{commit}`,
    );
    const report = run(options);
    for (const line of report.lines) console.log(line);
    return options.check && report.owed ? EXIT.owed : EXIT.ok;
  } catch (error) {
    if (error instanceof RenumberRefusal) {
      console.error(
        `${label}: REFUSED — ${error.message}. Nothing was written.`,
      );
      return EXIT.refused;
    }
    throw error;
  }
}
