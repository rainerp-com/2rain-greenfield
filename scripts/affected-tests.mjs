#!/usr/bin/env node
// DEV-SPEED-1: affected-test selection. Maps changed files to the test files
// that can observe them, through the static import graph plus every repository
// path a file names as a string literal (its declared data dependencies:
// 'db/migrations', 'apps/web/release/app.compiled.json', a worker script next
// to its spawner, a docs folder an architecture test globs).
//
// It narrows what a lane runs locally and what the quick tier may run. It never
// replaces the full matrix: the merge queue still runs every file. Whenever it
// cannot prove a narrow answer it answers "all" and says why:
//   - a deleted, renamed or unknown-status path (the tip cannot show its readers);
//   - a root manifest, lockfile, tsconfig, runtime pin or CI workflow;
//   - a changed non-Markdown file no test reaches (an edge it cannot see).
// A narrowed answer can still miss a reader whose path it cannot see; every
// narrowed answer therefore carries every test/architecture/ file (the
// ratchet and hygiene tests that scan source as text).
//
// Usage:
//   node scripts/affected-tests.mjs [--base <rev>] [--json] [--postgres]
//   node scripts/affected-tests.mjs --files a.ts b.ts
// Default base: the merge base with origin/main; the working tree (staged,
// unstaged and untracked) counts as changed.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, normalize, posix, relative, resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

export const TEST_FILE =
  /^(?:test\/(?:architecture|unit|compiler|agent|integration|postgres|performance)\/(?:[\w-]+\/)*[\w.-]+\.test\.ts|apps\/web\/test\/(?:[\w-]+\/)*[\w.-]+\.(?:test|spec)\.ts)$/u;
const ARCHITECTURE_TEST = /^test\/architecture\//u;
const CODE = /\.(?:[cm]?[jt]s|tsx)$/u;
const TEST_SIDE =
  /^(?:test|scripts|analysis|\.github)\/|^apps\/[\w-]+\/(?:test|playwright)/u;
// Changing these changes how every file is installed, resolved or run.
export const GLOBAL_INPUTS =
  /^(?:(?:apps|packages)\/[\w-]+\/)?(?:package\.json|tsconfig[\w.-]*\.json)$|^(?:pnpm-lock\.yaml|pnpm-workspace\.yaml|\.node-version|\.npmrc|eslint\.config\.[cm]?js|\.prettierrc[\w.]*)$|^\.github\//u;

const SPECIFIER_PATTERNS = [
  /\b(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"\n]+)['"]/gu,
  /\bimport\s*['"]([^'"\n]+)['"]/gu,
  /\b(?:import|require)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/gu,
  /\brequire\.resolve\s*\(\s*['"]([^'"\n]+)['"]/gu,
];
// Every quoted token that could be a repository path. Template literals
// contribute their static prefix up to the first substitution.
const LITERAL = /(['"`])((?:[\w@.-]+\/)*[\w@.-]+\/?)(?:\1|\$\{)/gu;

export function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
}

function packageMap(root, files) {
  const map = new Map();
  for (const file of files) {
    const match = /^((?:apps|packages)\/[\w-]+)\/package\.json$/u.exec(file);
    if (!match) continue;
    const manifest = JSON.parse(readFileSync(join(root, file), 'utf8'));
    if (typeof manifest.name !== 'string') continue;
    const exports =
      typeof manifest.exports === 'string'
        ? { '.': manifest.exports }
        : (manifest.exports ??
          (manifest.main ? { '.': manifest.main } : undefined));
    map.set(manifest.name, { dir: match[1], exports: exports ?? {} });
  }
  return map;
}

/** Builds the graph: file -> set of repository paths (files or "dir/") it names. */
export function buildGraph(root = process.cwd(), listed = undefined) {
  const files = (
    listed ??
    git(
      '-C',
      root,
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
    ).split('\0')
  ).filter((file) => file && existsSync(join(root, file)));
  const fileSet = new Set(files);
  const dirSet = new Set();
  for (const file of files) {
    let dir = posix.dirname(file);
    while (dir !== '.' && !dirSet.has(dir)) {
      dirSet.add(dir);
      dir = posix.dirname(dir);
    }
  }
  const packages = packageMap(root, files);
  const asFile = (candidate) => {
    const path = normalize(candidate).split('\\').join('/');
    for (const option of [
      path,
      path.replace(/\.([cm]?)js$/u, '.$1ts'),
      path.replace(/\.jsx$/u, '.tsx'),
      `${path}.ts`,
      `${path}.mts`,
      `${path}.js`,
      `${path}.mjs`,
      `${path}/index.ts`,
      `${path}/index.js`,
    ])
      if (fileSet.has(option)) return option;
    return undefined;
  };
  const resolveSpecifier = (from, specifier) => {
    if (specifier.startsWith('.'))
      return asFile(posix.join(posix.dirname(from), specifier));
    const match = /^(@[\w.-]+\/[\w.-]+|[\w.-]+)(?:\/(.+))?$/u.exec(specifier);
    const pkg = match && packages.get(match[1]);
    if (!pkg) return undefined;
    const key = match[2] ? `./${match[2]}` : '.';
    const target = pkg.exports[key];
    if (typeof target === 'string') return asFile(posix.join(pkg.dir, target));
    return match[2]
      ? (asFile(posix.join(pkg.dir, match[2])) ??
          asFile(posix.join(pkg.dir, 'src', match[2])))
      : asFile(posix.join(pkg.dir, 'src/index'));
  };
  const literalTarget = (from, token) => {
    const trimmed = token.replace(/^\.\//u, '').replace(/\/$/u, '');
    if (!trimmed || trimmed === '.' || trimmed === '..') return undefined;
    for (const candidate of [trimmed, posix.join(posix.dirname(from), token)]) {
      const path = posix.normalize(candidate).replace(/\/$/u, '');
      if (path.startsWith('..')) continue;
      if (fileSet.has(path)) return path;
      if (dirSet.has(path)) return `${path}/`;
      const code = asFile(path);
      if (code && token.includes('.')) return code;
    }
    return undefined;
  };
  const edges = new Map();
  for (const file of files) {
    if (!CODE.test(file) || file.startsWith('node_modules/')) continue;
    let source;
    try {
      if (statSync(join(root, file)).size > 4 * 1024 * 1024) continue;
      source = readFileSync(join(root, file), 'utf8');
    } catch {
      continue;
    }
    const out = new Set();
    for (const pattern of SPECIFIER_PATTERNS)
      for (const match of source.matchAll(pattern)) {
        const target = resolveSpecifier(file, match[1]);
        if (target) out.add(target);
      }
    for (const match of source.matchAll(LITERAL)) {
      const token = match[2];
      if (!token.includes('/') && !/\.\w+$/u.test(token)) continue;
      const target = literalTarget(file, token);
      if (target && target !== file) out.add(target);
    }
    edges.set(file, out);
  }
  return { files, fileSet, edges };
}

/** Reverse reachability: which test files can observe each changed path. */
export function observers(graph, changedPaths) {
  const reverse = new Map();
  const dirEdges = [];
  for (const [from, targets] of graph.edges)
    for (const target of targets) {
      if (target.endsWith('/')) dirEdges.push([target, from]);
      else {
        if (!reverse.has(target)) reverse.set(target, new Set());
        reverse.get(target).add(from);
      }
    }
  // A folder named by test-side code (a test, a helper, a script) observes
  // everything inside it: architecture tests scan source as text. A folder
  // named by product code observes only the data inside it (migrations,
  // release JSON, templates); product code reaches other code by import.
  const readersOf = (path) => {
    const readers = new Set(reverse.get(path) ?? []);
    for (const [dir, from] of dirEdges)
      if (path.startsWith(dir) && (!CODE.test(path) || TEST_SIDE.test(from)))
        readers.add(from);
    return readers;
  };
  const result = new Map();
  const memo = new Map();
  for (const changed of changedPaths) {
    const tests = new Set();
    const seen = new Set([changed]);
    const queue = [changed];
    while (queue.length) {
      const current = queue.pop();
      if (TEST_FILE.test(current)) tests.add(current);
      const readers = memo.get(current) ?? readersOf(current);
      memo.set(current, readers);
      for (const reader of readers)
        if (!seen.has(reader)) {
          seen.add(reader);
          queue.push(reader);
        }
    }
    result.set(changed, tests);
  }
  return result;
}

/**
 * changes: [{ path, status }] with git name-status letters.
 * Returns { all: true, reason } or { all: false, tests, byPath }.
 */
export function selectAffected(graph, changes) {
  for (const { path, status } of changes) {
    if (!['A', 'M', '?'].includes(status))
      return { all: true, reason: `${status} ${path}` };
    if (GLOBAL_INPUTS.test(path)) return { all: true, reason: path };
  }
  const byPath = observers(
    graph,
    changes.map((change) => change.path),
  );
  const tests = new Set();
  for (const [path, observed] of byPath) {
    if (observed.size === 0 && !path.endsWith('.md'))
      return { all: true, reason: `no test reaches ${path}` };
    for (const test of observed) tests.add(test);
  }
  // Architecture tests scan source as text through paths no edge can see
  // ('packages', join(root, 'apps', 'web', 'src')): every narrowed answer
  // carries all of them.
  for (const file of graph.files)
    if (ARCHITECTURE_TEST.test(file) && TEST_FILE.test(file)) tests.add(file);
  return {
    all: false,
    tests: [...tests].sort(),
    byPath: Object.fromEntries(
      [...byPath].map(([path, observed]) => [path, [...observed].sort()]),
    ),
  };
}

export function changesSince(base, root = process.cwd()) {
  const fields = git(
    '-C',
    root,
    'diff',
    '--no-renames',
    '--name-status',
    '-z',
    base,
  ).split('\0');
  const changes = [];
  for (let i = 0; i < fields.length - 1; i += 2)
    changes.push({ status: fields[i], path: fields[i + 1] });
  for (const path of git(
    '-C',
    root,
    'ls-files',
    '-z',
    '--others',
    '--exclude-standard',
  )
    .split('\0')
    .filter(Boolean))
    changes.push({ status: '?', path });
  return changes;
}

/** Sum of the CI-9 estimates for the PostgreSQL files a selection contains. */
export function estimateSeconds(root, tests) {
  let seconds = 0;
  for (const test of tests) {
    const first = readFileSync(join(root, test), 'utf8').split('\n', 1)[0];
    const match =
      /^\/\/ postgres-suite: [\w-]+(?: \(estimate (\d+) s\))?/u.exec(first);
    if (match) seconds += Number(match[1] ?? 120);
  }
  return seconds;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const root = resolve(git('rev-parse', '--show-toplevel').trim());
  const started = performance.now();
  let changes;
  const filesAt = args.indexOf('--files');
  if (filesAt >= 0) {
    changes = args
      .slice(filesAt + 1)
      .filter((arg) => !arg.startsWith('--'))
      .map((path) => ({
        status: 'M',
        path: relative(root, resolve(path)).split('\\').join('/'),
      }));
  } else {
    const baseAt = args.indexOf('--base');
    const base =
      baseAt >= 0
        ? args[baseAt + 1]
        : git('-C', root, 'merge-base', 'origin/main', 'HEAD').trim();
    changes = changesSince(base, root);
  }
  const graph = buildGraph(root);
  const selection = selectAffected(graph, changes);
  const elapsed = Math.round(performance.now() - started);
  if (args.includes('--json')) {
    console.log(JSON.stringify({ ...selection, elapsedMs: elapsed }, null, 2));
  } else if (selection.all) {
    console.error(`affected-tests: ALL (${selection.reason})`);
    console.log('ALL');
  } else {
    const shown = args.includes('--postgres')
      ? selection.tests.filter((test) => test.startsWith('test/postgres/'))
      : selection.tests;
    console.error(
      `affected-tests: ${String(shown.length)} test files for ${String(changes.length)} changed paths in ${String(elapsed)} ms (PostgreSQL estimate ${String(estimateSeconds(root, shown))} s)`,
    );
    for (const test of shown) console.log(test);
  }
}
