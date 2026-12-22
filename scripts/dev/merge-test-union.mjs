#!/usr/bin/env node
// CI-SPEED-2: prove a merge of two branches kept every PostgreSQL test.
//   node scripts/dev/merge-test-union.mjs <base> <ours> <theirs> [<merged>=HEAD]
// For the PostgreSQL/performance test files and the top-level test names
// (`test('...'` at column 0) it checks, three ways:
//   merged == (ours ∪ theirs) minus what either side removed from base.
// Then, on the working tree, that every tagged general file is in exactly one
// shard and that ci.yml's matrix, the package aggregates and run-matrix.sh
// all list exactly the tagged shards. Exit 1 on any difference.
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { readGeneralShards } from '../postgres-shards.mjs';

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const [base, ours, theirs, merged = 'HEAD'] = process.argv.slice(2);
if (!theirs) {
  console.error('usage: merge-test-union.mjs <base> <ours> <theirs> [merged]');
  process.exit(2);
}
const TOP =
  /^test(?:\.(?:skip|only|todo))?\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/gmu;

function side(ref) {
  const files = git(
    'ls-tree',
    '-r',
    '--name-only',
    ref,
    '--',
    'test/postgres',
    'test/performance',
  )
    .split('\n')
    .filter((f) => f.endsWith('.test.ts'));
  const names = new Map();
  for (const file of files)
    for (const m of git('show', `${ref}:${file}`).matchAll(TOP))
      names.set(m[2], (names.get(m[2]) ?? 0) + 1);
  return { files: new Set(files), names };
}
const [B, O, T, M] = [base, ours, theirs, merged].map(side);
let failed = false;
function compare(label, b, o, t, m) {
  // (ours ∪ theirs) minus whatever either side deleted from base.
  const removed = new Set([...b].filter((x) => !o.has(x) || !t.has(x)));
  const expected = new Set([...o, ...t].filter((x) => !removed.has(x)));
  const missing = [...expected].filter((x) => !m.has(x));
  const extra = [...m].filter((x) => !expected.has(x));
  console.log(
    `${label}: base ${b.size}, ours ${o.size}, theirs ${t.size}, merged ${m.size}, expected ${expected.size}, missing ${missing.length}, extra ${extra.length}`,
  );
  for (const x of missing) console.log(`  MISSING ${x}`);
  for (const x of extra) console.log(`  EXTRA ${x}`);
  if (missing.length || extra.length) failed = true;
}
compare('PostgreSQL files', B.files, O.files, T.files, M.files);
const keys = (s) => new Set(s.names.keys());
compare('top-level test names', keys(B), keys(O), keys(T), keys(M));
const dup = [...M.names].filter(([, n]) => n > 1);
console.log(
  `top-level names occurring more than once in merged: ${dup.length}`,
);

// Shard membership and the four lists, on the working tree.
const shards = readGeneralShards('.');
const seen = new Map();
for (const s of shards)
  for (const f of s.files) seen.set(f, (seen.get(f) ?? 0) + 1);
const twice = [...seen].filter(([, n]) => n !== 1);
const numbers = shards.map((s) => s.number);
const want = JSON.stringify([...numbers].sort((a, b) => a - b));
const pkg = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
const list = (text, re) =>
  JSON.stringify(
    [...new Set([...text.matchAll(re)].map((m) => Number(m[1])))].sort(
      (a, b) => a - b,
    ),
  );
const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
const matrix =
  /^ {8}shard:\n {10}\[\n((?: {12}\d+,\n)+) {10}\]$/mu.exec(ci)?.[1] ?? '';
const lists = {
  'ci.yml matrix': list(matrix, /(\d+),/gu),
  'package test:postgres:<n> scripts': JSON.stringify(
    Object.keys(pkg)
      .map((k) => /^test:postgres:(\d+)$/u.exec(k)?.[1])
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b),
  ),
  'package test:postgres aggregate': list(
    pkg['test:postgres'],
    /test:postgres:(\d+)\b/gu,
  ),
  'package root test aggregate': list(pkg.test, /test:postgres:(\d+)\b/gu),
  'run-matrix.sh': list(
    readFileSync('scripts/run-matrix.sh', 'utf8'),
    /test:postgres:(\d+)\b/gu,
  ),
};
console.log(
  `general shards ${numbers.length} (1..${Math.max(...numbers)}), tagged general files ${seen.size}, files not in exactly one shard ${twice.length}`,
);
if (twice.length) failed = true;
for (const [name, value] of Object.entries(lists)) {
  const ok = value === want;
  console.log(`  ${name}: ${ok ? 'same set' : 'DIFFERS'}`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);
