#!/usr/bin/env node
/**
 * The on-demand expected-red controls in CI: which controls a pull request's
 * `run-controls` label reproduces, and what each control job proved.
 *
 * WHY THIS EXISTS. `check-expected-red.sh --run` applies a mutation, runs the
 * declared test (usually a PostgreSQL suite), requires the declared red and
 * restores. On the owner's laptop that waits for memory and for the shared test
 * lock, often for hours, so `.github/workflows/evidence.yml` runs it on GitHub's
 * runners instead, one control per job.
 *
 *   select   Reads the manifests from git objects, never the working tree. A
 *            `controls: a b` line in the pull request body (or a dispatch's controls input) names exactly the
 *            controls to run. Otherwise every entry the head ADDS or CHANGES
 *            against its merge base with the pull request's base runs; an entry
 *            only moved between manifests, or only re-keyed, is unchanged.
 *            CONTROLS-TRIM-1: `--slice <n>` instead takes one slice of EVERY
 *            entry at the head: at most a run's 512, and consecutive numbers
 *            walk through them all. main-evidence.yml passes its run number.
 *   outcome  Turns one control job's log into the line a packet record cites.
 *            A control counts only when the runner printed its own markers for
 *            THAT entry (MUTATION_RED, EXPECTED_RED_RESTORED and the final OK),
 *            never on the exit code alone.
 *
 *   tally    RUN-FASTER-1: the controls run in two matrices (`control` and
 *            `control-b`), because GitHub runs none of a matrix above 256. This
 *            requires that the two parts hold every selected name once, that
 *            GitHub made exactly that many jobs (each job reports its matrix's
 *            own `strategy.job-total`) and that every one of them succeeded.
 *
 * WHAT THIS DOES NOT PROVE. Selection is a convenience, not coverage: a change
 * to the code an UNCHANGED entry mutates selects nothing, and nothing here
 * decides which controls a packet owes. The evidence is the runner's, under its
 * own rules; this file chooses names and reads the runner's markers.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import process from 'node:process';

const USAGE = `Usage:
  expected-red-on-demand.mjs select --base <rev> [--head <rev>] [--output <file>] [--summary <file>]
      (a "controls:" line in $PR_BODY overrides the diff)
  expected-red-on-demand.mjs select --slice <n> [--head <rev>] [--output <file>] [--summary <file>]
  expected-red-on-demand.mjs outcome --name <entry> --status <exit code|none> --log <file> [--sha <sha>] [--summary <file>]
  expected-red-on-demand.mjs tally [--summary <file>]
      (reads $NAMES, $NAMES_A, $NAMES_B, $RESULT_A, $RESULT_B, $TOTAL_A, $TOTAL_B)`;

const MANIFEST_PATH = /^test\/evidence\/[^/]+\.expected-red\.json$/u;
const ENTRY_NAME = /^[a-z][a-z0-9-]*$/u;
const OVERRIDE_LINE = /^\s*controls:(.*)$/u;
// GitHub refuses a matrix of more than 256 jobs, so there are two.
const MATRIX_LIMIT = 256;
const MATRICES = 2;
const REASON_LIMIT = 300;

class UsageError extends Error {}

function git(...argv) {
  return execFileSync('git', argv, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function commitOf(revision) {
  try {
    return git(
      'rev-parse',
      '--verify',
      '--end-of-options',
      `${revision}^{commit}`,
    ).trim();
  } catch {
    throw new UsageError(`${revision} does not name a commit`);
  }
}

/** Every manifest entry at a commit, in manifest-path then entry order. */
function entriesAt(commit) {
  const paths = git(
    'ls-tree',
    '-r',
    '-z',
    '--name-only',
    commit,
    '--',
    'test/evidence',
  )
    .split('\0')
    .filter((path) => MANIFEST_PATH.test(path))
    .sort();
  const entries = [];
  for (const path of paths) {
    let manifest;
    try {
      manifest = JSON.parse(git('show', `${commit}:${path}`));
    } catch (error) {
      throw new UsageError(
        `${path} at ${commit.slice(0, 12)} is not readable JSON (${error instanceof Error ? error.message : String(error)})`,
      );
    }
    for (const entry of Array.isArray(manifest?.entries)
      ? manifest.entries
      : []) {
      if (typeof entry?.name === 'string') entries.push(entry);
    }
  }
  return entries;
}

/** Key order is formatting, not meaning. */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The names on the body's one `controls:` line, or undefined without one. */
function overrideFrom(body) {
  if (typeof body !== 'string') return undefined;
  const lines = body
    .split(/\r?\n/u)
    .map((line) => OVERRIDE_LINE.exec(line))
    .filter((match) => match !== null);
  if (lines.length === 0) return undefined;
  if (lines.length > 1) {
    throw new UsageError(
      `the controls text (pull request body or dispatch input) has ${lines.length} "controls:" lines; keep exactly one`,
    );
  }
  const names = [
    ...new Set(
      (lines[0][1] ?? '')
        .replaceAll('`', ' ')
        .split(/[\s,]+/u)
        .filter(Boolean),
    ),
  ];
  if (names.length === 0) {
    throw new UsageError('the "controls:" line names no control');
  }
  const malformed = names.filter((name) => !ENTRY_NAME.test(name));
  if (malformed.length > 0) {
    throw new UsageError(
      `the "controls:" line holds ${malformed.map((name) => JSON.stringify(name)).join(', ')}, which is not an entry name`,
    );
  }
  return names;
}

function select({ base, head = 'HEAD', body }) {
  const headCommit = commitOf(head);
  const headEntries = entriesAt(headCommit);
  const declared = new Set(headEntries.map((entry) => entry.name));

  const override = overrideFrom(body);
  if (override !== undefined) {
    const unknown = override.filter((name) => !declared.has(name));
    if (unknown.length > 0) {
      throw new UsageError(
        `the "controls:" line names ${unknown.join(', ')}, which no test/evidence manifest declares at ${headCommit.slice(0, 12)}`,
      );
    }
    return boundedByMatrix({
      source: 'override',
      head: headCommit,
      mergeBase: null,
      names: override,
      added: [],
      changed: [],
    });
  }

  if (base === undefined) {
    throw new UsageError(
      'select needs --base <rev> when the body has no "controls:" line',
    );
  }
  const baseCommit = commitOf(base);
  let mergeBase;
  try {
    mergeBase = git('merge-base', baseCommit, headCommit).trim();
  } catch {
    throw new UsageError(
      `${baseCommit.slice(0, 12)} and ${headCommit.slice(0, 12)} share no history`,
    );
  }
  const before = new Map(
    entriesAt(mergeBase).map((entry) => [entry.name, canonical(entry)]),
  );
  const added = [];
  const changed = [];
  const seen = new Set();
  for (const entry of headEntries) {
    if (seen.has(entry.name)) continue;
    seen.add(entry.name);
    const previous = before.get(entry.name);
    if (previous === undefined) added.push(entry.name);
    else if (previous !== canonical(entry)) changed.push(entry.name);
  }
  const names = [...seen].filter(
    (name) => added.includes(name) || changed.includes(name),
  );
  return boundedByMatrix({
    source: 'diff',
    head: headCommit,
    mergeBase,
    names,
    added,
    changed,
  });
}

/**
 * One slice of every entry at the head. Entry i belongs to slice i mod the
 * number of slices, so consecutive numbers cover every entry once and no slice
 * passes what one run holds.
 */
function selectSlice({ head = 'HEAD', slice }) {
  if (!/^\d{1,15}$/u.test(slice)) {
    throw new UsageError('--slice needs a whole number');
  }
  const headCommit = commitOf(head);
  const every = [...new Set(entriesAt(headCommit).map((entry) => entry.name))];
  const slices = Math.max(
    1,
    Math.ceil(every.length / (MATRICES * MATRIX_LIMIT)),
  );
  const part = Number(slice) % slices;
  return boundedByMatrix({
    source: 'slice',
    head: headCommit,
    mergeBase: null,
    names: every.filter((_name, index) => index % slices === part),
    added: [],
    changed: [],
    part: part + 1,
    slices,
    every: every.length,
  });
}

function boundedByMatrix(selection) {
  if (selection.names.length > MATRICES * MATRIX_LIMIT) {
    throw new UsageError(
      `${selection.names.length} controls selected; GitHub runs at most ${MATRIX_LIMIT} jobs in one matrix and there are ${MATRICES}, so name a subset with a "controls:" line`,
    );
  }
  return selection;
}

/** The names of each matrix, dealt in turn so both have about half. */
function matrixParts(names) {
  return Array.from({ length: MATRICES }, (_, part) =>
    names.filter((_name, index) => index % MATRICES === part),
  );
}

/** Whether what GitHub ran is exactly the selected list, all of it green. */
function tally(environment) {
  const list = (key) => {
    let value;
    try {
      value = JSON.parse(environment[key] ?? '');
    } catch {
      value = undefined;
    }
    if (
      !Array.isArray(value) ||
      value.some((name) => typeof name !== 'string')
    ) {
      throw new UsageError(`tally needs a JSON list of names in $${key}`);
    }
    return value;
  };
  const names = list('NAMES');
  const parts = ['A', 'B'].map((part) => ({
    part,
    names: list(`NAMES_${part}`),
    result: environment[`RESULT_${part}`] ?? '',
    total: environment[`TOTAL_${part}`] ?? '',
  }));
  const problems = [];
  const dealt = parts.flatMap((part) => part.names);
  if (JSON.stringify(dealt.toSorted()) !== JSON.stringify(names.toSorted())) {
    problems.push(
      `the two matrices hold ${dealt.length} names, not each of the ${names.length} selected once`,
    );
  }
  let ran = 0;
  for (const { part, names: own, result, total } of parts) {
    // An empty part has no job: GitHub skips it, and it reports no total.
    const jobs = total === '' ? 0 : Number(total);
    ran += jobs;
    if (jobs !== own.length) {
      problems.push(
        `matrix ${part} ran ${jobs} job(s) for its ${own.length} control(s)`,
      );
    }
    const wanted = own.length === 0 ? 'skipped' : 'success';
    if (result !== wanted) {
      problems.push(`matrix ${part} was ${result || 'missing'}, not ${wanted}`);
    }
  }
  return {
    passed: problems.length === 0,
    line:
      problems.length === 0
        ? `All ${names.length} selected controls ran and succeeded (${parts.map((part) => part.names.length).join(' + ')}).`
        : `Controls: ${ran} ran of ${names.length} selected; ${problems.join('; ')}.`,
  };
}

function selectionSummary(selection) {
  const head = `\`${selection.head.slice(0, 12)}\``;
  const lines = ['### Expected-red controls', ''];
  if (selection.source === 'override') {
    lines.push(
      `Named by the \`controls:\` line of the pull request body (or the dispatch's controls input), at ${head}:`,
      '',
      ...selection.names.map((name) => `- \`${name}\``),
    );
  } else if (selection.source === 'slice') {
    lines.push(
      `Slice ${selection.part} of ${selection.slices} at ${head}: ${selection.names.length} of ${selection.every} controls.`,
    );
  } else if (selection.names.length === 0) {
    lines.push(
      `No expected-red manifest entry was added or changed at ${head} since the merge base \`${String(selection.mergeBase).slice(0, 12)}\`, so no control runs.`,
      'To run existing controls, name them: put a line `controls: <name> <name>` in the pull request body and remove and re-add the `run-controls` label, or dispatch again with `-f controls="<name> <name>"`.',
    );
  } else {
    lines.push(
      `Added or changed at ${head} since the merge base \`${String(selection.mergeBase).slice(0, 12)}\`:`,
      '',
      ...selection.names.map(
        (name) =>
          `- \`${name}\` (${selection.added.includes(name) ? 'added' : 'changed'})`,
      ),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Where a multiline `^` or `$` may match: every line terminator. */
const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/u;

/**
 * The count in the first line that reads `<prefix><digits><suffix>` exactly,
 * or null when no line does.
 */
function markerCount(lines, prefix, suffix) {
  for (const line of lines) {
    if (
      line.length > prefix.length + suffix.length &&
      line.startsWith(prefix) &&
      line.endsWith(suffix)
    ) {
      const count = line.slice(prefix.length, line.length - suffix.length);
      if ([...count].every((digit) => digit >= '0' && digit <= '9'))
        return count;
    }
  }
  return null;
}

/** What one control job proved, read from the runner's own markers. */
function outcome({ name, status, log, sha }) {
  const text =
    log !== undefined && existsSync(log) ? readFileSync(log, 'utf8') : '';
  const subject =
    sha === undefined ? `\`${name}\`` : `\`${name}\` at ${sha.slice(0, 12)}`;
  // The markers are compared as text, line by line, so no input becomes a
  // pattern (CODE-SCAN-CLEAN-1).
  const lines = text.split(LINE_BREAK);
  const killed = markerCount(lines, `MUTATION_RED ${name} `, ' killed');
  const restored = markerCount(
    lines,
    `EXPECTED_RED_RESTORED ${name} `,
    ' passing',
  );
  const finished = lines.includes(
    'expected-red: OK (1 expected red(s) reproduced and restored)',
  );
  if (status === '0' && killed !== null && restored !== null && finished) {
    return {
      passed: true,
      line: `${subject}: killed with the declared reason (${killed} declared kill(s) failed as declared) and restored green (${restored} passing).`,
    };
  }
  let reason;
  if (status === 'none') {
    reason =
      'the control step did not finish (it timed out or was stopped); read the job log';
  } else if (status === '0') {
    reason =
      'the runner exited 0 without printing MUTATION_RED, EXPECTED_RED_RESTORED and OK for this entry, so nothing was proven';
  } else {
    reason = failureReason(text);
  }
  return {
    passed: false,
    line: `${subject}: FAILED (exit ${status}) — ${reason}`,
  };
}

/**
 * The runner prints `expected-red: FAIL` and then the assertion that stopped
 * it; a manifest problem prints a bare code and then where it is. Anything
 * else (an unknown entry, a crash) is the last line it printed.
 */
function failureReason(text) {
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const header = lines.lastIndexOf('expected-red: FAIL');
  const after = header === -1 ? [] : lines.slice(header + 1);
  let reason;
  if (after.length > 0) {
    reason = /^[A-Z][A-Z_]+$/u.test(after[0])
      ? after.slice(0, 3).join(' ')
      : after[0];
  } else {
    reason = lines.at(-1) ?? 'the runner printed nothing';
  }
  return reason.length > REASON_LIMIT
    ? `${reason.slice(0, REASON_LIMIT - 3)}...`
    : reason;
}

function annotate(level, title, message) {
  if (process.env.GITHUB_ACTIONS !== 'true') return;
  const data = message
    .replaceAll('%', '%25')
    .replaceAll('\r', '%0D')
    .replaceAll('\n', '%0A');
  process.stdout.write(`::${level} title=${title}::${data}\n`);
}

function optionsFrom(argv, allowed) {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index] ?? '';
    const value = argv[index + 1];
    if (!allowed.includes(flag) || value === undefined) {
      throw new UsageError(`unexpected argument ${flag}\n${USAGE}`);
    }
    options[flag.slice(2)] = value;
  }
  return options;
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'select') {
    const options = optionsFrom(rest, [
      '--base',
      '--head',
      '--slice',
      '--output',
      '--summary',
    ]);
    if (options.slice !== undefined && options.base !== undefined) {
      throw new UsageError('select takes --slice or --base, not both');
    }
    const selection =
      options.slice === undefined
        ? select({
            base: options.base,
            head: options.head,
            body: process.env.PR_BODY,
          })
        : selectSlice({ head: options.head, slice: options.slice });
    if (options.output !== undefined) {
      appendFileSync(
        options.output,
        [
          `names=${JSON.stringify(selection.names)}`,
          ...matrixParts(selection.names).map(
            (names, part) => `names_${'ab'[part]}=${JSON.stringify(names)}`,
          ),
          `count=${selection.names.length}`,
          '',
        ].join('\n'),
      );
    }
    if (options.summary !== undefined) {
      appendFileSync(options.summary, selectionSummary(selection));
    }
    process.stdout.write(
      `${JSON.stringify({ ...selection, count: selection.names.length })}\n`,
    );
    if (selection.names.length === 0) {
      annotate(
        'warning',
        'expected-red selection',
        'run-controls selected no control: no manifest entry was added or changed. Name existing ones with a "controls:" line in the pull request body or the dispatch\'s controls input.',
      );
    }
    return 0;
  }
  if (command === 'outcome') {
    const options = optionsFrom(rest, [
      '--name',
      '--status',
      '--log',
      '--sha',
      '--summary',
    ]);
    if (options.name === undefined || !ENTRY_NAME.test(options.name)) {
      throw new UsageError(`outcome needs --name <entry>\n${USAGE}`);
    }
    if (
      options.status === undefined ||
      !/^(?:\d+|none)$/u.test(options.status)
    ) {
      throw new UsageError(`outcome needs --status <exit code|none>\n${USAGE}`);
    }
    const result = outcome(options);
    process.stdout.write(`${result.line}\n`);
    if (options.summary !== undefined) {
      appendFileSync(options.summary, `${result.line}\n`);
    }
    annotate(
      result.passed ? 'notice' : 'error',
      `expected-red ${options.name}`,
      result.line,
    );
    return result.passed ? 0 : 1;
  }
  if (command === 'tally') {
    const options = optionsFrom(rest, ['--summary']);
    const result = tally(process.env);
    process.stdout.write(`${result.line}\n`);
    if (options.summary !== undefined) {
      appendFileSync(options.summary, `${result.line}\n`);
    }
    annotate(
      result.passed ? 'notice' : 'error',
      'expected-red total',
      result.line,
    );
    return result.passed ? 0 : 1;
  }
  throw new UsageError(USAGE);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`expected-red-on-demand: ${message}\n`);
  annotate('error', 'expected-red-on-demand', message.split('\n')[0] ?? '');
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
