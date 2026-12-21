#!/usr/bin/env node
// CI-SPEED-2: assign the general PostgreSQL shards from the file tags.
//
//   node scripts/pack-postgres-shards.mjs                  # fix the layout in place
//   node scripts/pack-postgres-shards.mjs --seconds t.json # first take measured seconds:
//       { file: seconds } (one run: may only raise the estimate) or
//       { file: [s, s, s] } (three or more runs: the median, may also lower it)
//   node scripts/pack-postgres-shards.mjs --check          # exit 1 if it would move a file;
//                                                          # also says whether --repack helps
//   node scripts/pack-postgres-shards.mjs --repack         # pack every file from scratch
//   then: node scripts/regen-shared.mjs
//
// It reads every `// postgres-suite: postgres-<n> (estimate <s> s)` tag and
// writes tags only (one line 1 per moved or re-timed file); every list is then
// derived by regen-shared. The limits are the unchanged ones in
// test/helpers/postgres-shard-estimates.json: a shard of several files fits
// the budget, a single file the single-file ceiling, each counting the steps
// its CI job runs besides the files (STEP_SECONDS). The default keeps every
// file where it is, closes gaps in the numbering (the shards keep their
// order), moves the fewest files out of a shard over its limit and places
// them first-fit, longest first; so a batch that arrives with hand numbers
// needs this one command. `--repack` packs every file first-fit decreasing.
// Ties break on the shard number and the file name: same input, same tags.
// A named suite (`postgres-composed`, ...) is never touched. An unknown
// argument, or `--seconds` without a path, is refused (exit 2), so a mistyped
// `--check` never rewrites tags (BATCH-248, review L5).
import console from 'node:console';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  BUILD_GENERAL_FILES,
  readShardTags,
  shardTag,
} from './postgres-shards.mjs';

const LIMITS = 'test/helpers/postgres-shard-estimates.json';

/**
 * Seconds a shard's CI job spends on steps besides its files: shard 1 runs
 * the schema check and the locale probe, the shard holding a file that needs
 * the production build runs the build (ci.yml; measured CI-SPEED-1).
 */
export const STEP_SECONDS = Object.freeze({ schemaAndLocale: 32, build: 30 });

export function stepSeconds(number, files) {
  return (
    (number === 1 ? STEP_SECONDS.schemaAndLocale : 0) +
    (files.some((file) => BUILD_GENERAL_FILES.includes(file))
      ? STEP_SECONDS.build
      : 0)
  );
}

const sum = (files, seconds) =>
  files.reduce((total, file) => total + seconds.get(file), 0);

function load(number, files, seconds) {
  return sum(files, seconds) + stepSeconds(number, files);
}

function fits(number, files, seconds, limits) {
  const total = load(number, files, seconds);
  return files.length === 1
    ? total <= limits.singleFileShardCeilingSeconds
    : total <= limits.budgetSeconds;
}

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Longest first, then by name. */
const longestFirst = (seconds) => (a, b) =>
  seconds.get(b) - seconds.get(a) || byName(a, b);

function refuseTooLong(files, seconds, limits) {
  for (const file of files) {
    if (!fits(1, [file], seconds, limits) || !fits(2, [file], seconds, limits))
      throw new Error(
        `POSTGRES_SHARD_FILE_TOO_LONG: ${file} is estimated at ${String(seconds.get(file))} s, over the ${String(limits.singleFileShardCeilingSeconds)} s single-file ceiling with its shard's steps; split it by top-level test (scripts/split-test-file.mjs)`,
      );
  }
}

/** First fit into `bins` (number order), else a new bin at the end. */
function place(bins, file, seconds, limits) {
  for (const bin of bins) {
    const next = [...bin.files, file];
    if (next.length > 1 && fits(bin.number, next, seconds, limits)) {
      bin.files = next;
      return;
    }
  }
  bins.push({ number: bins.length + 1, files: [file] });
}

/** Runs needed before a measurement may lower an estimate (their median). */
export const RUNS_TO_LOWER = 3;

/**
 * The seconds a measurement gives a file tagged `tagged`: one run (a number,
 * or an array shorter than RUNS_TO_LOWER) may only raise the estimate; the
 * median of RUNS_TO_LOWER or more runs replaces it either way (review L5).
 */
export function measuredSeconds(value, tagged) {
  const runs = (Array.isArray(value) ? [...value] : [value]).sort(
    (a, b) => a - b,
  );
  const middle = Math.floor(runs.length / 2);
  const median =
    runs.length % 2 === 1
      ? runs[middle]
      : (runs[middle - 1] + runs[middle]) / 2;
  const rounded = Math.max(1, Math.round(median));
  return runs.length >= RUNS_TO_LOWER ? rounded : Math.max(tagged, rounded);
}

/**
 * Pure. `members`: [{ file, number, seconds }] for every general-shard file.
 * `measured`: { file: seconds } overriding estimates. Returns the new
 * [{ file, number, seconds }] sorted by file, and the number of shards.
 */
export function packGeneralShards(
  members,
  limits,
  { measured = {}, repack = false } = {},
) {
  for (const bound of [
    limits.budgetSeconds,
    limits.singleFileShardCeilingSeconds,
  ]) {
    if (!Number.isFinite(bound))
      throw new Error(`A shard time bound is not a number: ${String(bound)}`);
  }
  const known = new Set(members.map(({ file }) => file));
  for (const [file, value] of Object.entries(measured)) {
    if (!known.has(file))
      throw new Error(
        `POSTGRES_SHARD_MEASURED_UNKNOWN: ${file} is in the measured table but carries no general-shard tag`,
      );
    const runs = Array.isArray(value) ? value : [value];
    if (
      runs.length === 0 ||
      runs.some(
        (run) => typeof run !== 'number' || !Number.isFinite(run) || run <= 0,
      )
    )
      throw new Error(
        `POSTGRES_SHARD_MEASURED_INVALID: ${file} has ${JSON.stringify(value)} s`,
      );
  }
  const seconds = new Map(
    members.map(({ file, seconds: tagged }) => [
      file,
      file in measured ? measuredSeconds(measured[file], tagged) : tagged,
    ]),
  );
  const files = [...known].sort(byName);
  refuseTooLong(files, seconds, limits);

  let bins;
  if (repack) {
    bins = [];
    for (const file of [...files].sort(longestFirst(seconds)))
      place(bins, file, seconds, limits);
  } else {
    // Keep each file's shard; close the gaps, keeping the shards' order.
    const groups = new Map();
    for (const { file, number } of members) {
      if (!Number.isInteger(number) || number < 1)
        throw new Error(`POSTGRES_SHARD_NUMBER_INVALID: ${file} ${number}`);
      groups.set(number, [...(groups.get(number) ?? []), file]);
    }
    bins = [...groups.keys()]
      .sort((a, b) => a - b)
      .map((old, index) => ({
        number: index + 1,
        files: groups.get(old).sort(byName),
      }));
    // Out of each shard over its limit, the fewest files: the shortest file
    // whose leaving makes it fit, else the longest (a build file stays).
    const evicted = [];
    for (const bin of bins) {
      while (!fits(bin.number, bin.files, seconds, limits)) {
        const movable = bin.files.filter(
          (file) => !BUILD_GENERAL_FILES.includes(file),
        );
        if (movable.length === 0) break;
        const ordered = [...movable].sort(longestFirst(seconds)).reverse();
        const enough = ordered.find((file) =>
          fits(
            bin.number,
            bin.files.filter((other) => other !== file),
            seconds,
            limits,
          ),
        );
        const leaving = enough ?? ordered[ordered.length - 1];
        bin.files = bin.files.filter((file) => file !== leaving);
        evicted.push(leaving);
      }
      if (!fits(bin.number, bin.files, seconds, limits))
        throw new Error(
          `POSTGRES_SHARD_UNPACKABLE: shard ${String(bin.number)} (${bin.files.join(', ')}) cannot fit ${String(limits.budgetSeconds)} s`,
        );
    }
    for (const file of evicted.sort(longestFirst(seconds)))
      place(bins, file, seconds, limits);
  }
  const placed = bins.flatMap((bin) =>
    bin.files.map((file) => ({
      file,
      number: bin.number,
      seconds: seconds.get(file),
    })),
  );
  for (const bin of bins) {
    if (!fits(bin.number, bin.files, seconds, limits))
      throw new Error(
        `POSTGRES_SHARD_UNPACKABLE: shard ${String(bin.number)} is over its limit after packing`,
      );
  }
  return {
    members: placed.sort((a, b) => byName(a.file, b.file)),
    shardCount: bins.length,
  };
}

/** The tag lines that change: [{ file, from, to }]. */
export function tagChanges(before, after) {
  const old = new Map(before.map((member) => [member.file, member]));
  return after
    .filter(({ file, number, seconds }) => {
      const was = old.get(file);
      return was.number !== number || was.seconds !== seconds;
    })
    .map((member) => ({
      file: member.file,
      from: shardTag(old.get(member.file)),
      to: shardTag(member),
    }));
}

function readMeasured(root, path) {
  if (path === undefined) return {};
  const parsed = JSON.parse(readFileSync(join(root, path), 'utf8'));
  return parsed.files ?? parsed;
}

/** Strict command line: { check, repack, secondsPath } or a thrown refusal. */
export function parseArguments(argv) {
  const options = { check: false, repack: false, secondsPath: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--check' && !options.check) options.check = true;
    else if (argument === '--repack' && !options.repack) options.repack = true;
    else if (argument === '--seconds' && options.secondsPath === undefined) {
      const path = argv[index + 1];
      if (path === undefined || path.startsWith('--'))
        throw new Error(
          'POSTGRES_SHARD_ARGUMENT_INVALID: --seconds needs the path of a measured-seconds JSON file',
        );
      options.secondsPath = path;
      index += 1;
    } else
      throw new Error(
        `POSTGRES_SHARD_ARGUMENT_INVALID: ${argument} (known: --check, --repack, --seconds <file.json>, each once)`,
      );
  }
  return options;
}

export function main(argv, root = process.cwd()) {
  const { check, repack, secondsPath } = parseArguments(argv);
  const measured = readMeasured(root, secondsPath);
  const limits = JSON.parse(readFileSync(join(root, LIMITS), 'utf8'));
  const members = readShardTags(root);
  const current = new Set(members.map(({ number }) => number)).size;
  const packed = packGeneralShards(members, limits, { measured, repack });
  const changes = tagChanges(members, packed.members);
  for (const { file, from, to } of changes)
    console.log(`${file}: ${from} -> ${to}`);
  const full = repack
    ? packed
    : packGeneralShards(members, limits, { measured, repack: true });
  const moved = tagChanges(members, full.members).length;
  console.log(
    `pack-postgres-shards: ${String(members.length)} files, ${String(current)} shards now, ${String(packed.shardCount)} after ${repack ? '--repack' : 'packing'}; --repack would give ${String(full.shardCount)} shards moving ${String(moved)} files${full.shardCount < packed.shardCount ? ` (saves ${String(packed.shardCount - full.shardCount)} jobs)` : ' (no fewer jobs)'}`,
  );
  if (check) {
    if (changes.length > 0)
      console.log(
        `pack-postgres-shards: ${String(changes.length)} tag line(s) would change; run node scripts/pack-postgres-shards.mjs, then node scripts/regen-shared.mjs`,
      );
    return changes.length > 0 ? 1 : 0;
  }
  for (const { file, to } of changes) {
    const path = join(root, file);
    const text = readFileSync(path, 'utf8');
    const end = text.indexOf('\n');
    writeFileSync(path, `${to}${end === -1 ? '\n' : text.slice(end)}`);
  }
  if (changes.length > 0)
    console.log('pack-postgres-shards: now run node scripts/regen-shared.mjs');
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
