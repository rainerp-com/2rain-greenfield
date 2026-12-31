import { onlySuite, readCiJobs, readSteps } from './ci-job-names.mjs';
import { grep, shardTags } from './pr-narrow-reuse.mjs';

// CI-ONCE-5: a small run in which GitHub's clock stopped a job, and no test had
// failed, is "not finished" and not red. proven-reuse.mjs then takes the later
// green run of the same files. Whatever is not certain here stays red.
//
// What tells it, and why a branch cannot make its own red look like this:
//   - The time a job took and how it and its steps ended are GitHub's own. The
//     limit is the one in ci.yml. The annotation "exceeded the maximum execution
//     time" is not read: any step can print one (`::error::`).
//   - A test that is told as failed has its "not ok" in the log. The runner puts
//     "# " before every line that a test prints, so printing neither takes that
//     line away nor writes the runner's closing lines.
//   - Node leaves a failure out when it stops before that file's turn or beside
//     another test of the same file. So either the runner told its closing
//     count, or the step runs one file after another and none of its files runs
//     tests side by side.
// What no log can tell: the test that was going when the clock stopped it. Node
// tells of a test after its cleanup, so one that failed and then hangs in its
// cleanup is not told. The later run must have passed that same test.
// The names of jobs and steps come from ci.yml. It is the same file in both
// runs and in the commit under test: only documents changed between them.

const GATE = 'CI gate';
const ROLL_UP = 'Executed-file reachability (quick ';
const STOP_LINE = '##[error]The operation was canceled.';
const QUICK_NODE = '.github/scripts/run-quick-node.mjs';
const POSTGRES_SUITE = 'test/helpers/run-postgres-suite.ts';
// A test that sets its own concurrency, in any spelling of the option.
const SIDE_BY_SIDE =
  '(^|[^-[:alnum:]_])concurrency[\'"]?\\]?[[:space:]]*[:,}=]';
const CLOSING = [
  /^1\.\.\d+$/u,
  /^# tests \d+$/u,
  /^# suites \d+$/u,
  /^# pass \d+$/u,
  /^# fail 0$/u,
  /^# cancelled 0$/u,
  /^# skipped \d+$/u,
  /^# todo \d+$/u,
  /^# duration_ms [\d.]+$/u,
];

const endedWell = ({ conclusion }) =>
  ['success', 'skipped'].includes(conclusion);

const namesOf = ({ name, matrix }) =>
  (matrix?.values ?? [null]).map((value) =>
    name.replaceAll(`\${{ matrix.${matrix?.key} }}`, value),
  );

/** The seconds that ci.yml gives a job of a small or of a full run, or null. */
function limitOf(job, full = false) {
  const [, plain, quick, other] =
    /^ {4}timeout-minutes: (?:(\d+)|\$\{\{ needs\.select\.outputs\.tier == 'quick' && (\d+) \|\| (\d+) \}\})$/mu.exec(
      job.body,
    ) ?? [];
  const minutes = plain ?? (full ? other : quick);
  return minutes ? Number(minutes) * 60 : null;
}

// Does this step run Node's own runner, telling in TAP? A browser runner prints
// what a test prints as it is, and tells a failure in other words.
function tellsInTap(git, { run }) {
  if (run === `node --import tsx ${QUICK_NODE}`) return true;
  const script = /^corepack pnpm (test:[\w:-]+)$/u.exec(run ?? '')?.[1];
  const { scripts } = JSON.parse(git('show', 'HEAD:package.json'));
  const text = scripts[script] ?? '';
  return (
    !text.includes('playwright') &&
    (text.includes(' --test-reporter=tap ') || text.includes(POSTGRES_SUITE))
  );
}

// The files of a step that runs one after another, or null when that is not known.
function filesInTurn(git, job, { run }, lines) {
  const inTurn = (path) =>
    git('show', `HEAD:${path}`).includes("'--test-concurrency=1'");
  if (run === `node --import tsx ${QUICK_NODE}` && inTurn(QUICK_NODE)) {
    const from = lines.indexOf(`##[group]Run ${run}`);
    const to = lines.indexOf('##[endgroup]', from);
    const given = lines
      .slice(from, to)
      .find((line) => line.startsWith('  CI_FILES: '));
    return from >= 0 && to >= 0 && given
      ? JSON.parse(given.slice('  CI_FILES: '.length))
      : null;
  }
  const { script } = onlySuite(job);
  if (!script || run !== `corepack pnpm ${script}`) return null;
  const { scripts } = JSON.parse(git('show', 'HEAD:package.json'));
  const suite =
    / test\/helpers\/run-postgres-suite\.ts (postgres-[\w-]+)$/u.exec(
      scripts[script] ?? '',
    )?.[1];
  if (!suite || !inTurn(POSTGRES_SUITE)) return null;
  return [...shardTags(git)]
    .filter(([, tag]) => tag.suite === suite)
    .map(([path]) => path);
}

const reachedLimit = (shown, job, full) => {
  const limit = job && limitOf(job, full);
  const took =
    (Date.parse(shown.completed_at) - Date.parse(shown.started_at)) / 1000;
  return Boolean(limit) && took >= limit;
};
const readJobsOf = (git) => {
  const known = readCiJobs(git('show', 'HEAD:.github/workflows/ci.yml'));
  return ({ name }) => known.find((one) => namesOf(one).includes(name));
};

/** Every job that did not end by itself before its limit, whatever else was red. */
export function atTheirLimit(git, jobs) {
  const jobOf = readJobsOf(git);
  return jobs
    .filter(
      (shown) =>
        ['cancelled', 'timed_out'].includes(shown.conclusion) &&
        reachedLimit(shown, jobOf(shown)),
    )
    .map(({ name }) => name);
}

// The jobs that the clock stopped in a full run or in the queue. The selected-tests
// job of a small run repeats a shard that was stopped there, so names cannot be
// compared: whoever asks counts any of them. A run that ended red replaced
// nothing, so a job cancelled in it ran into its limit (as pr-narrow-reuse.mjs
// has it); in a run that a push replaced, the time tells.
export function stoppedInFull(git, { conclusion }, jobs) {
  const jobOf = readJobsOf(git);
  return jobs
    .filter(
      (shown) =>
        shown.conclusion === 'timed_out' ||
        (shown.conclusion === 'cancelled' &&
          (conclusion === 'failure' ||
            reachedLimit(shown, jobOf(shown), true))),
    )
    .map(({ name }) => name);
}

// Why this job's end is not certainly the clock's alone, or null.
async function doubtOf({ git, shown, job, readLog }) {
  if (!['cancelled', 'timed_out'].includes(shown.conclusion)) return 'was red';
  if (!reachedLimit(shown, job)) return 'ended before its time limit';
  let lines;
  try {
    lines = (await readLog(shown.id))
      .split(/\r?\n/u)
      .map((line) => line.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /u, ''));
  } catch (error) {
    return `has a log that cannot be read (${error.message})`;
  }
  const steps = shown.steps ?? [];
  const cut = steps.filter((step) => !endedWell(step));
  const step =
    cut.length === 1 &&
    cut[0].conclusion === 'cancelled' &&
    readSteps(job).find(({ name }) => name === cut[0].name);
  if (!step) return 'was not stopped in one step';
  if (lines.some((line) => /^\s*(?:not ok\b|Bail out!)/u.test(line)))
    return 'had a failed test';
  const at = lines.indexOf(STOP_LINE);
  if (at < 0 || lines.filter((line) => line.startsWith('##[error]')).length > 1)
    return 'tells another error than the stop';
  if (!tellsInTap(git, step))
    return 'was stopped in a step that does not tell its tests in TAP';
  const last = lines.slice(Math.max(0, at - CLOSING.length), at);
  if (
    last.length === CLOSING.length &&
    CLOSING.every((shape, i) => shape.test(last[i]))
  )
    return null;
  const files = filesInTurn(git, job, step, lines);
  const besides = new Set(
    grep(git, '-lE', '-e', SIDE_BY_SIDE, '--', 'test', 'apps'),
  );
  return files?.length && !files.some((path) => besides.has(path))
    ? null
    : 'may hide a failed test: its files or tests ran side by side';
}

/** Why a red small run was red for more than a stop by the clock, or null. */
export async function redForMore({ git, jobs, readLog }) {
  const jobOf = readJobsOf(git);
  let stopped = false;
  for (const shown of jobs) {
    if (endedWell(shown) || shown.name === GATE) continue;
    if (shown.name.startsWith(ROLL_UP)) {
      // It asks first how the jobs ended, and says no to one that was stopped.
      const red = (shown.steps ?? []).filter((step) => !endedWell(step));
      if (red.length === 1 && red[0].name === 'Check required job conclusions')
        continue;
      return 'the roll-up was red for something else';
    }
    const doubt = await doubtOf({ git, shown, job: jobOf(shown), readLog });
    if (doubt) return `"${shown.name}" ${doubt}`;
    stopped = true;
  }
  return stopped ? null : 'no job was stopped';
}

/** Did the later run begin after the earlier one, and end green all that it ran? */
export function ranToTheEnd(earlier, later, created) {
  const nameOf = ({ name }) => (name.startsWith(ROLL_UP) ? ROLL_UP : name);
  return earlier
    .filter(({ conclusion }) => conclusion !== 'skipped')
    .every((job) => {
      const same = later.filter((other) => nameOf(other) === nameOf(job));
      return (
        same.length === 1 &&
        same[0].conclusion === 'success' &&
        Date.parse(created) > Date.parse(job.completed_at) &&
        (job.name === GATE ||
          (job.steps ?? [])
            .filter(({ conclusion }) => conclusion !== 'skipped')
            .every(({ name }) =>
              same[0].steps?.some(
                (step) => step.name === name && step.conclusion === 'success',
              ),
            ))
      );
    });
}
