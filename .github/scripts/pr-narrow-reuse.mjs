import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { setTimeout as pause } from 'node:timers/promises';
import console from 'node:console';
import {
  fullRunJobs,
  onlySuite,
  readCiJobs,
  readSteps,
  repeatsWhole,
  runsOnQuick,
} from './ci-job-names.mjs';
import { browserFile, documentReaders, nodeFile } from './ci-selection.mjs';
import { repositoryGet } from './main-push-reuse.mjs';
import {
  eligibleEvent,
  fullTitle,
  runGit,
  runReader,
} from './pr-records-reuse.mjs';

// CI-SMALL-CHANGES-1: a full run comes back with one or two reds, and the cure
// is a test, a test helper, a control, a record or a document. The product is the same, so
// this push runs what the cure can change and what was not green yet:
//   - the changed tests, and the tests that reach a changed helper;
//   - every file of each database shard that was red or never finished;
//   - each other job that was, when it only runs its files (CI-ONCE-4): the job
//     itself, so on the same machine, with the same steps, settings and limit.
// The quick jobs (types, lint, build, unit, compiler, architecture, scans) run
// as always. Anything else that changed, anything unclear and anything too
// large runs full, as before. The merge queue does not repeat it when main has
// not moved since (CI-ONCE-1, proven-reuse.mjs).
//
// CI-ONCE-2: a full run that is well under way is waited for, not stopped.

const SHA = /^[0-9a-f]{40}$/u;
const RECORD = /^docs\/execution\/packets\/[^/]+\.md$/u;
const CONTROLS = /^test\/evidence\/[\w.-]+\.expected-red\.json$/u;
// What a tests-only quick run already accepts, and the two rule files, which
// only the architecture tests read. Those run on every tier.
const DOCUMENT =
  /^(?:docs\/(?:[\w.-]+\/)*[\w.-]+|AGENTS|CLAUDE|README|learnings)\.md$/u;
const HELPER = /^test\/helpers\/[\w.-]+\.ts$/u;
const CONTRACT = 'apps/web/test/surface-runtime-contract.test.ts';
const PERFORMANCE = 'test/compiler/performance-budget.test.ts';
const RAW = /^:(?:000000|100644) 100644 [0-9a-f]{40} [0-9a-f]{40} ([AM])$/u;
const SHARD = /^PostgreSQL schema and isolation \(shard (\d+)\)$/u;
const TAG =
  /^([^:]+):1:\/\/ postgres-suite: ([a-z0-9-]+)(?: \(estimate (\d+) s\))?[ \t]*$/u;
const ROLL_UP = 'Executed-file reachability (full ';
const WORSE = ['green', 'stopped', 'red'];
const WALK_LIMIT = 50;
const RUN_LIMIT = 6;
const FILE_LIMIT = 60;
// The architecture job takes 19 to 27 minutes on every tier. The selected
// files run beside it, one after another, so up to 25 minutes add little wait.
export const SECONDS_LIMIT = 1500;
const SECONDS_WITHOUT_ESTIMATE = 180;
// A full run takes about 50 minutes. One this old is done before a new one
// would be; a younger one is replaced, as before.
export const WAIT_FROM_MINUTES = 30;
const WAIT_LIMIT_MINUTES = 90;

// Integration, agent and contract tests, beside the selected files in one job.
const REPEATED_NODE_SUITES_SECONDS = 400;
const DOWNLOAD_STEP = 'Download the commit under test';

// The long Customize journeys: 13 to 15 minutes each, so a changed one is
// repeated by its own job and never counted as a file of unknown time.
const journey = (name) =>
  `apps/web/test/browser/customize-${name}.composed-application.spec.ts`;
export const BROWSER_JOBS = new Map([
  ['Customization browser runner', [journey('journey-screens')]],
  ['Customization fields browser runner', [journey('journey-fields')]],
  ['Customization orders browser runner', [journey('journey-orders')]],
  [
    'Customization rules browser runner',
    ['rules', 'formulas', 'inspection'].map(journey),
  ],
]);

const isTest = (path) =>
  path !== PERFORMANCE &&
  (nodeFile.test(path) || browserFile.test(path) || path === CONTRACT);
// These run whole on the quick tier; naming them again costs nothing.
const alwaysRuns = (path) =>
  /^test\/(?:architecture|compiler|unit)\//u.test(path);

// The files one diff changes, or null when it does more than add or edit
// regular test files, test helpers, controls, packet records and documents.
export function smallDiff(git, from, to) {
  const fields = git(
    'diff',
    '--raw',
    '--no-abbrev',
    '--no-renames',
    '--ignore-submodules=none',
    '-z',
    from,
    to,
  ).split('\0');
  const paths = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const status = RAW.exec(fields[i])?.[1];
    const path = fields[i + 1];
    if (
      !status ||
      !(
        RECORD.test(path) ||
        DOCUMENT.test(path) ||
        CONTROLS.test(path) ||
        isTest(path) ||
        (HELPER.test(path) && status === 'M')
      )
    )
      return null;
    paths.push(path);
  }
  return paths;
}

// `head` itself (a reopened pull request, a draft marked ready), then the heads
// behind it, nearest first, each with every file changed between it and `head`.
// A merge commit, a root or any other change ends it.
export function smallSteps(git, head, limit = WALK_LIMIT) {
  const steps = [{ candidate: head, changed: [] }];
  const changed = new Set();
  let commit = head;
  while (steps.length < limit) {
    const parents = git('rev-list', '--parents', '-n', '1', commit)
      .trim()
      .split(' ')
      .slice(1);
    if (parents.length !== 1) break;
    const paths = smallDiff(git, parents[0], commit);
    if (!paths) break;
    for (const path of paths) changed.add(path);
    commit = parents[0];
    steps.push({ candidate: commit, changed: [...changed] });
  }
  return steps;
}

export function grep(git, ...args) {
  try {
    return git('grep', ...args)
      .split('\n')
      .filter(Boolean);
  } catch (error) {
    if (error?.status === 1) return [];
    throw error;
  }
}

// The tests a helper can change: every file that names it, through other
// helpers too. A name anywhere else (a script, a workflow, a fixture) means
// its reach is not known.
export function testsReaching(git, helpers) {
  const tests = new Set();
  const seen = new Set(helpers);
  const queue = [...helpers];
  while (queue.length) {
    const helper = queue.pop();
    const stem = helper.split('/').pop().replace(/\.ts$/u, '');
    const named = grep(
      git,
      '-lwF',
      '-e',
      stem,
      '--',
      'test',
      'apps',
      'packages',
      'scripts',
      '.github',
      'package.json',
      ':!test/evidence',
    );
    for (const path of named) {
      if (path === helper) continue;
      if (isTest(path)) tests.add(path);
      else if (!HELPER.test(path))
        return { reason: `${helper} is also named in ${path}` };
      else if (!seen.has(path)) {
        seen.add(path);
        queue.push(path);
      }
      if (tests.size > FILE_LIMIT || seen.size > FILE_LIMIT)
        return { reason: `${helper} reaches more than ${FILE_LIMIT} files` };
    }
  }
  return { tests: [...tests] };
}

/** path -> { suite, seconds } from the first line of each database test. */
export function shardTags(git) {
  const tags = new Map();
  for (const line of grep(
    git,
    '-nE',
    '-e',
    '^// postgres-suite: ',
    '--',
    'test/postgres',
    'test/performance',
  )) {
    const match = TAG.exec(line);
    if (match)
      tags.set(match[1], { suite: match[2], seconds: Number(match[3]) || 0 });
  }
  return tags;
}

// The full-only jobs, and the one quick job that does more on a full run.
function jobsToAccountFor(workflow, mergeSha) {
  const wanted = fullRunJobs(workflow, mergeSha);
  const jobs = readCiJobs(workflow);
  const covered = new Set(
    jobs
      .filter((job) => runsOnQuick(job) && job.id !== 'node-suites')
      .concat(
        jobs.filter(({ id }) => id === 'reachability' || id === 'ci-gate'),
      )
      .flatMap(({ name, matrix }) =>
        (matrix?.values ?? [null]).map((value) =>
          name
            .replaceAll('${{ needs.select.outputs.tier }}', 'full')
            .replaceAll('${{ inputs.merge_sha || github.sha }}', mergeSha)
            .replaceAll(`\${{ matrix.${matrix?.key} }}`, value),
        ),
      ),
  );
  return [...wanted]
    .filter(([name, result]) => result === 'success' && !covered.has(name))
    .map(([name]) => name);
}

// suite name -> the job that runs it, as ci.yml and package.json say. Nothing
// is listed here by hand.
function suiteJobs(git, jobs) {
  const { scripts = {} } = JSON.parse(git('show', 'HEAD:package.json'));
  const found = new Map();
  for (const job of jobs.filter(repeatsWhole)) {
    const suite =
      / test\/helpers\/run-postgres-suite\.ts (postgres-[a-z0-9-]+)$/u.exec(
        scripts[onlySuite(job).script] ?? '',
      )?.[1];
    if (suite) found.set(suite, job.id);
  }
  return found;
}

// CI-ONCE-4: a job that was skipped, never began, or stopped at the download of
// the commit ran nothing: whatever its steps are, there is no answer to lose.
function ranNothing({ conclusion, steps }, job) {
  if (conclusion === 'skipped') return true;
  if (!Array.isArray(steps)) return false;
  const keeps = new Set(
    (job ? readSteps(job) : [])
      .filter(({ uses }) => uses?.startsWith('actions/upload-artifact@'))
      .map(({ name }) => name),
  );
  return (
    steps.every(
      (step) =>
        step.conclusion === 'skipped' ||
        ['Set up job', 'Complete job', DOWNLOAD_STEP].includes(step.name) ||
        step.name.startsWith('Post ') ||
        keeps.has(step.name),
    ) &&
    !steps.some(
      (step) => step.name === DOWNLOAD_STEP && step.conclusion === 'success',
    )
  );
}

// A shard with a step of its own (schema drift, the locale probe) does more
// than run its files, so a red one cannot be repeated by running them. A build
// of its own is no reason: the quick job builds too.
// A condition on the shard that is not read here for certain runs everything.
export function shardsWithOwnSteps(workflow) {
  const own = new Map();
  for (const job of readCiJobs(workflow))
    for (const { name, run, condition } of readSteps(job)) {
      if (!condition?.includes('matrix.')) continue;
      const shard =
        /^(?:\$\{\{ !cancelled\(\) && steps\.ready\.outcome == 'success' && )?matrix\.shard == (\d+)(?: \}\})?$/u.exec(
          condition,
        )?.[1];
      if (!shard)
        throw new Error(`${job.id}: unreadable condition of "${name}"`);
      if (run !== 'corepack pnpm build' && !own.has(shard))
        own.set(shard, name);
    }
  return own;
}

// Pages of 30: GitHub often answers a page of 100 jobs of a full run (700 jobs
// with all their steps) with a 502. A listing that is short of its own count is
// a doubt, so it throws.
const JOBS_PER_PAGE = 30;
export async function readJobs(run, get) {
  const page = (number) =>
    get(
      `actions/runs/${run.id}/attempts/1/jobs?per_page=${JOBS_PER_PAGE}&page=${number}`,
    );
  const first = await page(1);
  const pages = Math.ceil(first.total_count / JOBS_PER_PAGE);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => page(i + 2)),
  );
  const jobs = [first, ...rest].flatMap((result) => result.jobs);
  if (jobs.length !== first.total_count)
    throw new Error(`incomplete job listing of run ${run.id}`);
  return jobs;
}

// CI-ONCE-2: a push of tests or records used to stop the full run that
// was still going, and with it every answer it had. Now it waits for that run
// and then repeats only what was not green. Returns the run it waited for.
export async function waitForFullRun({
  git,
  get,
  head,
  baseSha,
  now = Date.now,
  wait = () => pause(60_000),
  say = console.log,
}) {
  const workflow = git('rev-parse', 'HEAD:.github/workflows/ci.yml').trim();
  const { dispatched, mergeCommit } = runReader({ git, get, baseSha });
  const fromBase = await dispatched(baseSha);
  for (const { candidate } of smallSteps(git, head))
    for (const run of [...(await dispatched(candidate)), ...fromBase]) {
      const mergeSha = fullTitle(run)?.[1];
      if (!mergeSha || run.status === 'completed') continue;
      const { parents } = await mergeCommit(mergeSha);
      const age = (now() - Date.parse(run.created_at)) / 60_000;
      if (
        parents[0] !== baseSha ||
        parents[1] !== candidate ||
        !(age >= WAIT_FROM_MINUTES && age < WAIT_LIMIT_MINUTES) ||
        git('rev-parse', `${run.head_sha}:.github/workflows/ci.yml`).trim() !==
          workflow
      )
        continue;
      say(`waiting for full run ${run.id}, ${Math.round(age)} minutes old`);
      for (;;) {
        const { status } = await get(`actions/runs/${run.id}`);
        if (status === 'completed') return run.id;
        if (now() - Date.parse(run.created_at) > WAIT_LIMIT_MINUTES * 60_000)
          return null;
        await wait();
      }
    }
  return null;
}

export async function lookupNarrow({ git, get, head, baseSha, number }) {
  const no = (reason) => ({ narrow: false, reason });
  const steps = smallSteps(git, head);
  const workflow = git('rev-parse', 'HEAD:.github/workflows/ci.yml').trim();
  const workflowText = git('show', 'HEAD:.github/workflows/ci.yml');
  const { listed, dispatched, mergeCommit, mergedTree } = runReader({
    git,
    get,
    baseSha,
  });
  // CI-ONCE-1: a red queue entry ran everything on the same files as the head it
  // merged, so it counts as a full run of that head, reds and greens alike.
  const queued = new Map();
  // CI-ONCE-2: a red queue entry of an older head or main asks for a full run
  // after it. One that began later ran everything, so the red is history.
  let answered = null;
  const queueBranch = `gh-readonly-queue/main/pr-${number}-${baseSha}`;
  for (const run of await listed(
    `branch=${encodeURIComponent(queueBranch)}&event=merge_group`,
  ))
    if (run?.head_branch !== queueBranch || run.status !== 'completed')
      return no(`queue run ${run?.id} on this base is not readable yet`);
    // A second attempt hides the first: below it is refused.
    else if (run.conclusion !== 'success' || run.run_attempt !== 1) {
      const { parents } = await mergeCommit(run.head_sha);
      if (
        parents[0] !== baseSha ||
        !steps.some(({ candidate }) => candidate === parents[1])
      ) {
        const at = Date.parse(run.updated_at);
        // A date that cannot be read is never passed over.
        if (!answered || Number.isNaN(at) || at > answered.at)
          answered = { at, id: run.id };
        continue;
      }
      queued.set(parents[1], [...(queued.get(parents[1]) ?? []), run]);
    }
  const fromBase = await dispatched(baseSha);
  const open = new Set(jobsToAccountFor(workflowText, '0'.repeat(40)));
  const red = new Set();
  // The jobs that were not green in some run and had begun their work there.
  const worked = new Set();
  const ciJobs = readCiJobs(workflowText);
  const byName = new Map(
    ciJobs.filter(({ matrix }) => !matrix).map((job) => [job.name, job]),
  );
  let source = null;
  let runs = 0;
  for (const step of steps) {
    const { candidate } = step;
    const verdicts = new Map();
    for (const run of [
      ...(await dispatched(candidate)),
      ...fromBase,
      ...(queued.get(candidate) ?? []),
    ]) {
      const mergeSha = fullTitle(run)?.[1];
      const inQueue = run?.event === 'merge_group';
      if (
        !mergeSha ||
        !(inQueue
          ? run.head_sha === mergeSha
          : run?.event === 'workflow_dispatch' &&
            [candidate, baseSha].includes(run.head_sha))
      )
        continue;
      const { parents, tree } = await mergeCommit(mergeSha);
      if (
        parents.length !== 2 ||
        parents[0] !== baseSha ||
        parents[1] !== candidate
      )
        continue;
      if (tree !== mergedTree(candidate))
        return no(`run ${run.id} tested another tree than ${candidate}`);
      if (
        git(
          'rev-parse',
          `${inQueue ? tree : run.head_sha}:.github/workflows/ci.yml`,
        ).trim() !== workflow
      )
        return no(`run ${run.id} used another ci.yml`);
      // A re-run lists only the jobs it repeated and hides the red before it.
      if (run.run_attempt !== 1) return no(`run ${run.id} was run again`);
      if (++runs > RUN_LIMIT) return no('too many earlier runs to read');
      const jobs = await readJobs(run, get);
      // CI-ONCE-2: replaced before its first job began, it says nothing.
      if (run.conclusion === 'cancelled' && !jobs.length) continue;
      if (answered && !(Date.parse(run.created_at) > answered.at))
        return no(
          `queue run ${answered.id} did not succeed on another head or main, and full run ${run.id} is no later one`,
        );
      source ??= run.id;
      const rollUp = jobs.find(({ name }) => name.startsWith(ROLL_UP));
      const others = jobs.some(
        ({ name, conclusion }) =>
          name !== 'CI gate' &&
          name !== rollUp?.name &&
          !['success', 'skipped'].includes(conclusion),
      );
      // The full roll-up compares every test file with what ran. Beside another
      // red it only repeats that one; alone it says something that no shard says
      // and the quick roll-up does not ask, so then it must have said yes.
      if (!others && rollUp?.conclusion !== 'success')
        return no(`run ${run.id}: only the full roll-up was not green`);
      for (const shown of jobs) {
        const { name, conclusion } = shown;
        if (
          conclusion !== 'success' &&
          open.has(name) &&
          !ranNothing(shown, byName.get(name))
        )
          worked.add(name);
        // Of several runs of one commit, the worst answer counts. A job stopped
        // in a run that nobody stopped ran into its own time limit: red.
        const verdict =
          conclusion === 'success'
            ? 'green'
            : ['failure', 'timed_out'].includes(conclusion) ||
                (conclusion === 'cancelled' && run.conclusion === 'failure')
              ? 'red'
              : 'stopped';
        const known = verdicts.get(name);
        if (!known || WORSE.indexOf(verdict) > WORSE.indexOf(known))
          verdicts.set(name, verdict);
      }
    }
    if (!verdicts.size) continue;
    // The nearest commit with an answer for a job gives it: a red before a
    // cure is history once the job was green after it.
    step.used = true;
    for (const name of [...open]) {
      if (!['red', 'green'].includes(verdicts.get(name))) continue;
      open.delete(name);
      if (verdicts.get(name) === 'red') red.add(name);
    }
    if (!open.size) break;
  }
  if (!source) return no('no full run of an earlier head on this base');
  const oldest = steps.filter(({ used }) => used).at(-1);
  if (smallDiff(git, mergedTree(oldest.candidate), 'HEAD') === null)
    return no(
      'the merge under test differs in more than tests, records and documents',
    );

  const again = [...red, ...open];
  const own = shardsWithOwnSteps(workflowText);
  const shards = new Set();
  const repeat = new Set();
  const refused = (name, step) =>
    no(
      `"${name}" was not green and cannot be repeated alone${step ? `: its step "${step}" is more than running its files` : ''}`,
    );
  for (const name of again) {
    const shard = SHARD.exec(name)?.[1];
    if (shard) {
      if (own.has(shard)) return refused(name, own.get(shard));
      shards.add(`postgres-${shard}`);
      continue;
    }
    const job = byName.get(name);
    if (!job || !(repeatsWhole(job) || job.id === 'node-suites'))
      return refused(name);
    const { ownStep } = onlySuite(job);
    if (ownStep && worked.has(name)) return refused(name, ownStep);
    repeat.add(job.id);
    // It reads what the integration and agent tests leave behind.
    if (job.id === 'language-coverage') repeat.add('node-suites');
  }
  const helpers = oldest.changed.filter((path) => HELPER.test(path));
  const reached = testsReaching(git, helpers);
  if (!reached.tests) return no(reached.reason);
  if (reached.tests.includes(PERFORMANCE))
    return no('a changed helper reaches the performance budget');
  const tags = shardTags(git);
  const files = new Set([...oldest.changed.filter(isTest), ...reached.tests]);
  for (const [prefix, tests] of documentReaders)
    if (oldest.changed.some((path) => path.startsWith(prefix)))
      for (const path of tests) files.add(path);
  for (const [path, { suite }] of tags) if (shards.has(suite)) files.add(path);
  // A file whose suite has a job of its own runs there, with that whole job,
  // when the job is repeated anyway or nobody stated how long the file takes.
  const suiteOf = suiteJobs(git, ciJobs);
  for (const path of [...files]) {
    const tag = tags.get(path);
    const id = tag
      ? suiteOf.get(tag.suite)
      : byName.get([...BROWSER_JOBS].find(([, own]) => own.includes(path))?.[0])
          ?.id;
    if (!id || (tag && tag.seconds && !repeat.has(id))) continue;
    repeat.add(id);
    files.delete(path);
  }
  const extra = [...files].filter((path) => !alwaysRuns(path));
  const seconds = extra.reduce(
    (sum, path) => sum + (tags.get(path)?.seconds || SECONDS_WITHOUT_ESTIMATE),
    repeat.has('node-suites') ? REPEATED_NODE_SUITES_SECONDS : 0,
  );
  if (seconds > SECONDS_LIMIT)
    return no(
      `${extra.length} files of about ${seconds} s are more than ${SECONDS_LIMIT} s`,
    );
  return {
    narrow: true,
    runId: source,
    since: oldest.candidate,
    notGreen: again.sort(),
    files: [...files].sort(),
    repeat: [...repeat].sort(),
    seconds,
  };
}

// Whatever goes wrong, the answer is the normal full run.
export async function decideNarrow({
  env,
  event: given,
  plan,
  git,
  get,
  ...clock
}) {
  const no = (reason) => ({ narrow: false, reason });
  try {
    const event =
      given ?? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH ?? '', 'utf8'));
    const refused = eligibleEvent({
      eventName: env.GITHUB_EVENT_NAME,
      ref: env.GITHUB_REF,
      repository: env.GITHUB_REPOSITORY,
      event,
      plan,
    });
    if (refused) return no(refused);
    const { base, head, number } = event.pull_request;
    const parents = git('rev-list', '--parents', '-n', '1', 'HEAD')
      .trim()
      .split(' ')
      .slice(1);
    if (
      !SHA.test(parents[1] ?? '') ||
      parents[0] !== base.sha ||
      parents[1] !== head.sha
    )
      return no('checkout is not the PR merge commit');
    const asked = { git, get, head: head.sha, baseSha: base.sha };
    await waitForFullRun({ ...asked, ...clock });
    return await lookupNarrow({ ...asked, number });
  } catch (error) {
    return no(`lookup failed (${error.message})`);
  }
}

export const narrowOutputs = ({ files, repeat = [], runId }) =>
  `tier=quick\nfiles=${JSON.stringify(files)}\nbrowser=${files.some((path) => browserFile.test(path))}\npromote=false\nrepeat=${JSON.stringify(repeat)}\nreused_run=${runId}\n`;

// GitHub answers with a server error now and then. One hiccup must not
// cost a full run, so a server error is asked again twice; others throw at once.
export const patiently =
  (get, wait = (attempt) => pause(attempt * 5_000)) =>
  async (path) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await get(path);
      } catch (error) {
        if (attempt === 3 || !/^HTTP 5\d\d$/u.test(error.message)) throw error;
        await wait(attempt);
      }
    }
  };

async function main() {
  const decision = await decideNarrow({
    env: process.env,
    plan: { tier: process.env.PLAN_TIER, promote: process.env.PLAN_PROMOTE },
    git: runGit(process.cwd()),
    get: patiently(repositoryGet()),
  });
  console.log(JSON.stringify(decision));
  if (!decision.narrow) return;
  appendFileSync(process.env.GITHUB_OUTPUT, narrowOutputs(decision));
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `Only tests, controls, records and documents changed since \`${decision.since}\` (full run ${decision.runId}). This run repeats the quick jobs and ${decision.files.length} test files${decision.repeat.length ? `, and these jobs whole: ${decision.repeat.join(', ')}` : ''}; everything else passed in the full run.`,
      `Not green before: ${decision.notGreen.join(', ') || 'nothing'}.`,
      ...decision.files.map((path) => `- ${path}`),
      '',
    ].join('\n\n'),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The same question before a push: `--ask <pull request number>`.
  if (process.argv[2] === '--ask')
    await (await import('./pr-ask.mjs')).askMain(process.argv[3]);
  else await main();
}
