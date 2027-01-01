#!/usr/bin/env node
// CI-SPEED-4: the unit suite (`test:unit:core`) runs as parts, one CI matrix
// job each (ci.yml `unit`, `part: [...]`), so no job carries the whole suite.
//
//   node scripts/unit-parts.mjs            # print each part's estimated seconds
//   node scripts/unit-parts.mjs --repack   # pack every file from scratch
//   then: node scripts/regen-shared.mjs
//
// The parts are the reachability producers `unit-<n>` (ciJob `unit`) in
// test/helpers/reachability-producers.ts; their file lists are generated.
// `node scripts/regen-shared.mjs` keeps every file in the part it is in, drops
// a deleted file, and places each new file in the part with the fewest
// estimated seconds (placeNewFiles), so a new unit file needs no hand edit.
// It also writes the ci.yml matrix and the package scripts from the parts.
// `--repack` packs every file again, longest first, into the lightest part
// (packParts): run it when the printed loads drift apart. The estimates are
// per-file seconds in test/helpers/unit-part-seconds.json; a file without one
// counts DEFAULT seconds. Ties break on the part number and the file name:
// same input, same parts. An unknown argument is refused (exit 2).
import console from 'node:console';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const ESTIMATES = 'test/helpers/unit-part-seconds.json';
export const PART_ID = /^unit-([1-9]\d*)$/u;
export const PART_SCRIPT = (number) => `test:unit:core:${String(number)}`;

/** { seconds: Map<file, s>, fallback } from the estimates file's JSON text. */
export function readEstimates(text) {
  const { default: fallback, files } = JSON.parse(text);
  if (!Number.isFinite(fallback) || fallback <= 0)
    throw new Error(`${ESTIMATES}: "default" must be a positive number`);
  return { fallback, seconds: new Map(Object.entries(files)) };
}

const cost = (file, { fallback, seconds }) => seconds.get(file) ?? fallback;

/** Sum of a part's estimated seconds. */
export const partLoad = (files, estimates) =>
  files.reduce((total, file) => total + cost(file, estimates), 0);

// Longest first, then by name: the order both placements consume files in.
const longestFirst = (files, estimates) =>
  [...files].sort(
    (a, b) =>
      cost(b, estimates) - cost(a, estimates) || (a < b ? -1 : a > b ? 1 : 0),
  );

// A test of the real rendering deadline needs the runner to itself, just
// like compile-perf. A new file or a repack must keep that separation.
const solo = 'test/unit/row-paper-share.test.ts';

function lightest(loads) {
  let best = 0;
  for (let index = 1; index < loads.length; index += 1)
    if (loads[index] < loads[best]) best = index;
  return best;
}

/**
 * Pure: `parts` (arrays of files, in part order) with every file in
 * `newFiles` appended to the part with the fewest estimated seconds at that
 * moment, longest new file first. Existing files never move.
 */
export function placeNewFiles(parts, newFiles, estimates) {
  if (parts.length === 0) throw new Error('no unit part to place files in');
  const next = parts.map((files) => [...files]);
  const loads = next.map((files) =>
    files.includes(solo) ? Infinity : partLoad(files, estimates),
  );
  if (newFiles.includes(solo)) {
    const index = next.findLastIndex((files) => !files.length);
    if (index === -1)
      throw new Error('the timed renderer needs an empty unit part');
    next[index].push(solo);
    loads[index] = Infinity;
  }
  for (const file of longestFirst(newFiles, estimates)) {
    if (file === solo) continue;
    const index = lightest(loads);
    if (loads[index] === Infinity)
      throw new Error('no unit part beside the timed renderer');
    next[index].push(file);
    loads[index] += cost(file, estimates);
  }
  return next;
}

/** Pure: every file packed from scratch into `count` parts (longest first). */
export function packParts(files, count, estimates) {
  return placeNewFiles(
    Array.from({ length: count }, () => []),
    files,
    estimates,
  );
}

/**
 * Pure: a refusal message for each file that is in no part or in more than
 * one, against the discovered set; [] when every file runs exactly once.
 */
export function partProblems(parts, discovered) {
  const seen = new Map();
  parts.forEach((files, index) => {
    for (const file of files)
      seen.set(file, [...(seen.get(file) ?? []), index + 1]);
  });
  const problems = [];
  if (parts.some((part) => part.includes(solo) && part.length !== 1))
    problems.push('UNIT_PART_SHARED: the timed renderer must run alone');
  for (const file of discovered)
    if (!seen.has(file))
      problems.push(`UNIT_PART_MISSING: ${file} runs in no unit part`);
  for (const [file, numbers] of seen) {
    if (numbers.length > 1)
      problems.push(
        `UNIT_PART_DUPLICATE: ${file} runs in unit parts ${numbers.join(', ')}`,
      );
    if (!discovered.includes(file))
      problems.push(`UNIT_PART_UNKNOWN: ${file} is not a discovered unit file`);
  }
  return problems;
}

const GENERIC_STEP =
  '        run: corepack pnpm test:unit:core:${{ matrix.part }}\n';
// One line: prettier writes a short flow sequence on one line.
export const CI_PART_MATRIX = /^( {8}part: \[)(\d+(?:, \d+)*)(\])$/mu;

/** The part numbers the ci.yml `unit` matrix lists, in order. */
export function ciPartNumbers(workflow) {
  const block = CI_PART_MATRIX.exec(workflow)?.[2];
  if (block === undefined) return [];
  return block.split(', ').map(Number);
}

/**
 * The workflow with the one generic unit-part step written out once per
 * matrix part, for checks that read `run: corepack pnpm <script>` lines (the
 * same treatment as expandPostgresShardStep). Unchanged without the step.
 */
export function expandUnitPartStep(workflow) {
  if (!workflow.includes(GENERIC_STEP)) return workflow;
  const numbers = ciPartNumbers(workflow);
  if (numbers.length === 0)
    throw new Error('ci.yml has the generic unit-part step but no part matrix');
  return workflow.replace(GENERIC_STEP, () =>
    numbers
      .map((number) => `        run: corepack pnpm ${PART_SCRIPT(number)}\n`)
      .join(''),
  );
}

async function loadParts(root) {
  const { readProducers, PRODUCERS } = await import('./regen-shared.mjs');
  const text = readFileSync(join(root, PRODUCERS), 'utf8');
  const parts = readProducers(text)
    .filter((producer) => PART_ID.test(producer.id))
    .sort(
      (a, b) => Number(PART_ID.exec(a.id)[1]) - Number(PART_ID.exec(b.id)[1]),
    );
  return { parts, text, PRODUCERS };
}

export async function main(argv = process.argv.slice(2), root = process.cwd()) {
  const unknown = argv.filter((argument) => argument !== '--repack');
  if (unknown.length > 0) {
    console.error(`unit-parts: unknown argument ${unknown[0]}`);
    return 2;
  }
  const estimates = readEstimates(readFileSync(join(root, ESTIMATES), 'utf8'));
  const { parts, text, PRODUCERS } = await loadParts(root);
  if (parts.length === 0) throw new Error(`${PRODUCERS}: no unit-<n> producer`);
  let lists = parts.map((part) => part.files);
  if (argv.includes('--repack')) {
    lists = packParts(lists.flat(), parts.length, estimates);
    let next = text;
    // Right to left, so earlier offsets stay valid.
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      const { argv: node } = parts[index];
      const pad = ' '.repeat(6);
      next =
        next.slice(0, node.getStart()) +
        `[\n${lists[index].map((file) => `${pad}'${file}',\n`).join('')}    ]` +
        next.slice(node.end);
    }
    writeFileSync(join(root, PRODUCERS), next);
    console.log('unit-parts: repacked; now run node scripts/regen-shared.mjs');
  }
  lists.forEach((files, index) =>
    console.log(
      `unit-${String(index + 1)}: ${String(files.length)} files, ${String(Math.round(partLoad(files, estimates)))} s estimated`,
    ),
  );
  return 0;
}

// No top-level await: regen-shared imports this module, and main() imports
// regen-shared, which must find this module already evaluated.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error);
      process.exitCode = 1;
    },
  );
}
