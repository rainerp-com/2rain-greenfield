#!/usr/bin/env node
// RUN-FASTER-1: the real times of finished CI runs.
//
//   node scripts/ci-times.mjs seconds <run-dir>... --out <seconds.json>
//       # one directory per finished run, holding its `reachability-*` files:
//       #   gh run download <run-id> -p 'reachability-*' -D <run-dir>
//       # writes { files: { file: [s, s, s] } }, longest first, for
//       #   node scripts/pack-postgres-shards.mjs --seconds <seconds.json>
//       # (that script decides: one or two runs only raise an estimate, the
//       # median of three or more may also lower it)
//   node scripts/ci-times.mjs near-limit [--evidence <run-dir>]... [--jobs <jobs.json>]...
//       # exit 1 and one line each: every job over 60 % of its time limit and
//       # every test over 75 % of its own. A jobs file is one page of
//       #   gh api 'repos/{owner}/{repo}/actions/runs/<run-id>/jobs?per_page=100&page=<n>'
//
// The limits are read, never written: a job's from ci.yml (`timeout-minutes`),
// a node:test test's from the `timeout` option beside its title, a browser
// test's from Playwright's own report. A test whose limit is not written as a
// number beside its title is counted as "no limit read", never guessed.
// The reachability job prints the same names on every run as warnings
// (.github/scripts/report-ci-timings.mjs); it accepts what it accepted before.
import console from 'node:console';
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { readShardTags } from './postgres-shards.mjs';

export const JOB_SHARE = 0.6;
export const TEST_SHARE = 0.75;
const CI_WORKFLOW = '.github/workflows/ci.yml';
const MARKERS = ['apps/web/test/', 'test/'];

/** A runner's absolute path as the repository's own, by its test folder. */
export function repositoryPath(path) {
  const normal = path.replaceAll('\\', '/');
  for (const marker of MARKERS) {
    const at = normal.startsWith(marker) ? 0 : normal.indexOf(`/${marker}`) + 1;
    if (normal.startsWith(marker, at)) return normal.slice(at);
  }
  throw new Error(`CI_TIMES_PATH_UNKNOWN: ${path}`);
}

/** Every evidence object of one run's directory (artifact folders or flat). */
export function readRun(directory) {
  if (!existsSync(directory))
    throw new Error(`CI_TIMES_NO_EVIDENCE: ${directory} does not exist`);
  const suites = globSync('**/*.json', { cwd: directory })
    .filter((name) => !/\.(?:raw|argv)\.json$/u.test(name))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(directory, name), 'utf8')))
    .filter((value) => value?.version === 2 && Array.isArray(value.files));
  if (suites.length === 0)
    throw new Error(`CI_TIMES_NO_EVIDENCE: ${directory} holds no evidence`);
  const seen = new Set();
  for (const { suiteId } of suites) {
    if (seen.has(suiteId))
      throw new Error(
        `CI_TIMES_TWO_RUNS: ${directory} holds ${suiteId} twice; give each run (and attempt) its own directory`,
      );
    seen.add(suiteId);
  }
  return suites;
}

/**
 * Pure. `runs`: one array of evidence objects per run. Returns the measured
 * seconds of the general-shard files, longest (by median) first, and the
 * general-shard files no run measured. A suite that did not succeed is left
 * out: a stopped file's time is not its time.
 */
export function measuredSecondsOf(runs, generalFiles) {
  const general = new Set(generalFiles);
  const measured = new Map();
  for (const suites of runs) {
    for (const { suiteSucceeded, files } of suites) {
      if (suiteSucceeded !== true) continue;
      for (const { path, durationMs } of files) {
        const file = repositoryPath(path);
        if (!general.has(file)) continue;
        if (!Number.isFinite(durationMs) || durationMs <= 0) continue;
        const seconds = Math.max(1, Math.round(durationMs / 1000));
        measured.set(file, [...(measured.get(file) ?? []), seconds]);
      }
    }
  }
  const middle = (values) =>
    values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
  const files = Object.fromEntries(
    [...measured].sort(
      ([a, x], [b, y]) => middle(y) - middle(x) || (a < b ? -1 : 1),
    ),
  );
  return {
    files,
    unmeasured: [...general].filter((file) => !measured.has(file)).sort(),
  };
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** [{ id, matches(name), minutes(tier) }] for each ci.yml job. */
export function readJobLimits(workflow) {
  const body = workflow.slice(workflow.search(/^jobs:$/mu));
  return [
    ...body.matchAll(/^ {2}([\w-]+):\n((?:(?: {4}.*)?\n|(?: {3,}.*)\n)*)/gmu),
  ].map(([, id, text]) => {
    const name = /^ {4}name: (.+)$/mu.exec(text)?.[1] ?? id;
    const pattern = new RegExp(
      `^${name
        .split(/\$\{\{[^}]*\}\}/u)
        .map(escaped)
        .join('.+')}$`,
      'u',
    );
    const limit = /^ {4}timeout-minutes: (.+)$/mu.exec(text)?.[1];
    const tiers = /== 'quick' && (\d+) \|\| (\d+) \}\}$/u.exec(limit ?? '');
    return {
      id,
      matches: (candidate) => pattern.test(candidate),
      minutes: (tier) => {
        if (limit === undefined) return 360; // GitHub's own default
        if (tiers) return Number(tiers[tier === 'quick' ? 1 : 2]);
        if (/^\d+$/u.test(limit)) return Number(limit);
        throw new Error(`CI_TIMES_LIMIT_UNREADABLE: ${id}: ${limit}`);
      },
    };
  });
}

/** Jobs of a run's job list over `share` of their ci.yml limit, longest first. */
export function jobsNearLimit(jobs, workflow, share = JOB_SHARE) {
  const limits = readJobLimits(workflow);
  const near = [];
  for (const job of jobs) {
    if (!job.started_at || !job.completed_at || job.conclusion === 'skipped')
      continue;
    const limit = limits.find(({ matches }) => matches(job.name));
    if (!limit) continue;
    const seconds =
      (Date.parse(job.completed_at) - Date.parse(job.started_at)) / 1000;
    const tier = /^CI quick\b/u.test(job.workflow_name ?? '')
      ? 'quick'
      : 'full';
    const limitSeconds = limit.minutes(tier) * 60;
    if (seconds > share * limitSeconds)
      near.push({ name: job.name, seconds, limitSeconds });
  }
  return near.sort(
    (a, b) => b.seconds / b.limitSeconds - a.seconds / a.limitSeconds,
  );
}

/**
 * The same from evidence alone, where no job list can be read: the time of a
 * job's suites, without its setup steps, so a job is named a little later.
 * `producers`: [{ id, ciJob }].
 */
export function jobTestsNearLimit(
  suites,
  producers,
  workflow,
  tier,
  share = JOB_SHARE,
) {
  const limits = new Map(readJobLimits(workflow).map((job) => [job.id, job]));
  const jobs = new Map();
  for (const { suiteId, suiteDurationMs } of suites) {
    const ciJob = producers.find(({ id }) => id === suiteId)?.ciJob;
    if (ciJob === undefined || !Number.isFinite(suiteDurationMs)) continue;
    // A matrix job runs one suite each; any other job runs all of its own.
    const matrix = /^(?:postgres|unit)-\d+$/u.test(suiteId);
    const name = matrix ? suiteId : ciJob;
    const job = jobs.get(name) ?? { ciJob, seconds: 0 };
    job.seconds += suiteDurationMs / 1000;
    jobs.set(name, job);
  }
  const near = [];
  for (const [name, { ciJob, seconds }] of jobs) {
    const limitSeconds = (limits.get(ciJob)?.minutes(tier) ?? 360) * 60;
    if (seconds > share * limitSeconds)
      near.push({ name, seconds, limitSeconds });
  }
  return near.sort(
    (a, b) => b.seconds / b.limitSeconds - a.seconds / a.limitSeconds,
  );
}

/**
 * [{ matches(title), milliseconds }] for each call in a test file that has a
 * title and an options object with `timeout`. The number may be a literal, a
 * product, or a constant of the file; anything else is not read.
 */
export function readTestLimits(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const constants = new Map();
  const value = (node) => {
    if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll('_', ''));
    if (ts.isParenthesizedExpression(node)) return value(node.expression);
    if (ts.isIdentifier(node)) return constants.get(node.text);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.AsteriskToken
    ) {
      const product = value(node.left) * value(node.right);
      return Number.isFinite(product) ? product : undefined;
    }
    return undefined;
  };
  const limits = [];
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      node.parent.flags & ts.NodeFlags.Const
    ) {
      const number = value(node.initializer);
      if (number !== undefined) constants.set(node.name.text, number);
    }
    if (ts.isCallExpression(node) && node.arguments.length >= 2) {
      const [title, options] = node.arguments;
      const timeout =
        ts.isObjectLiteralExpression(options) &&
        options.properties.find(
          (entry) =>
            ts.isPropertyAssignment(entry) && entry.name.text === 'timeout',
        );
      const milliseconds = timeout ? value(timeout.initializer) : undefined;
      const matches = titleMatcher(title);
      if (matches && milliseconds !== undefined)
        limits.push({ matches, milliseconds });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return limits;
}

function titleMatcher(node) {
  if (ts.isStringLiteralLike(node)) return (title) => title === node.text;
  if (!ts.isTemplateExpression(node)) return undefined;
  const parts = [
    node.head.text,
    ...node.templateSpans.map(({ literal }) => literal.text),
  ];
  // A template of variables alone would match every title.
  if (parts.join('').trim().length < 4) return undefined;
  const pattern = new RegExp(`^${parts.map(escaped).join('.*')}$`, 'su');
  return (title) => pattern.test(title);
}

/**
 * Tests over `share` of their own limit, nearest first, and how many tests had
 * no limit to read. `read(file)` returns a test file's source.
 */
export function testsNearLimit(suites, read, share = TEST_SHARE) {
  const near = [];
  let unlimited = 0;
  for (const { files } of suites) {
    for (const { path, tests = [] } of files) {
      if (tests.length === 0) continue;
      const file = repositoryPath(path);
      let limits;
      for (const { name, durationMs, timeoutMs } of tests) {
        if (!Number.isFinite(durationMs)) continue;
        let limit = timeoutMs;
        if (limit === undefined) {
          limits ??= readTestLimits(file, read(file));
          const own = limits
            .filter(({ matches }) => matches(name))
            .map(({ milliseconds }) => milliseconds);
          // Two calls can share a title pattern: the shorter limit is named.
          limit = own.length > 0 ? Math.min(...own) : undefined;
        }
        if (!limit) unlimited += 1;
        else if (durationMs > share * limit)
          near.push({
            file,
            name,
            seconds: durationMs / 1000,
            limitSeconds: limit / 1000,
          });
      }
    }
  }
  return {
    near: near.sort(
      (a, b) => b.seconds / b.limitSeconds - a.seconds / a.limitSeconds,
    ),
    unlimited,
  };
}

/** One sentence for a job or a test near its limit. */
export function nearLimitLine({ file, name, seconds, limitSeconds }) {
  const share = Math.floor((100 * seconds) / limitSeconds);
  return `${file ? `test ${file}: ${name}` : `job ${name}`}: ${String(Math.round(seconds))} s, ${String(share)} % of its ${String(Math.round(limitSeconds))} s`;
}

function parse(argv) {
  const [command, ...rest] = argv;
  const options = { command, directories: [], evidence: [], jobs: [] };
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (!argument.startsWith('--') && command === 'seconds') {
      options.directories.push(argument);
      continue;
    }
    const next = rest[index + 1];
    const known = command === 'seconds' ? ['--out'] : ['--evidence', '--jobs'];
    if (!known.includes(argument) || !next || next.startsWith('--'))
      throw new Error(`CI_TIMES_ARGUMENT_INVALID: ${argument}`);
    if (argument === '--out') options.out = next;
    else options[argument.slice(2)].push(next);
    index += 1;
  }
  const complete =
    command === 'seconds'
      ? options.directories.length > 0 && options.out
      : command === 'near-limit' &&
        options.evidence.length + options.jobs.length > 0;
  if (!complete)
    throw new Error(
      'CI_TIMES_ARGUMENT_INVALID: use `seconds <run-dir>... --out <file>` or `near-limit [--evidence <run-dir>]... [--jobs <file>]...`',
    );
  return options;
}

export function main(argv, root = process.cwd()) {
  const options = parse(argv);
  if (options.command === 'seconds') {
    const runs = options.directories.map((path) => readRun(resolve(path)));
    const { files, unmeasured } = measuredSecondsOf(
      runs,
      readShardTags(root).map(({ file }) => file),
    );
    writeFileSync(options.out, `${JSON.stringify({ files }, null, 2)}\n`);
    for (const file of unmeasured)
      console.log(`not measured, keeps its estimate: ${file}`);
    console.log(
      `ci-times: ${String(Object.keys(files).length)} files from ${String(runs.length)} run(s) in ${options.out}`,
    );
    return 0;
  }
  const workflow = readFileSync(join(root, CI_WORKFLOW), 'utf8');
  const jobs = options.jobs.flatMap(
    (path) => JSON.parse(readFileSync(path, 'utf8')).jobs,
  );
  const suites = options.evidence.flatMap((path) => readRun(resolve(path)));
  const { near, unlimited } = testsNearLimit(suites, (file) => {
    const path = join(root, file);
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  });
  const named = [...jobsNearLimit(jobs, workflow), ...near];
  for (const entry of named) console.log(nearLimitLine(entry));
  console.log(
    `ci-times: ${String(named.length)} near a limit, of ${String(jobs.length)} jobs and the tests of ${String(suites.length)} suites (${String(unlimited)} tests without a limit to read)`,
  );
  return named.length > 0 ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
