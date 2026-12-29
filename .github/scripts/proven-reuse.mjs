import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { criticalDiff } from './ci-selection.mjs';
import {
  landedOutputs,
  repositoryGet,
  reuseOutputs,
} from './main-push-reuse.mjs';
import { patiently, readJobs, smallSteps } from './pr-narrow-reuse.mjs';
import {
  executedFull,
  fullTitle,
  runGit,
  runReader,
} from './pr-records-reuse.mjs';

// CI-ONCE-1 (owner, 28 December 2026): what already passed is not run again to
// be on the safe side. The merge queue exists for a main that moved. When the
// commit it built holds exactly the files, on exactly the main, that the pull
// request's own CI passed on, a second run has nothing new to find: the gate
// says yes at once. After the landing the quick jobs run on main, as before.
// Any other history, any red of the same files in the queue and any doubt or
// lookup error runs full.

const SHA = /^[0-9a-f]{40}$/u;
const TITLE = /^CI (?:quick|full) · ([0-9a-f]{40})$/u;
const QUEUE =
  /^refs\/heads\/(gh-readonly-queue\/main\/pr-(\d+)-([0-9a-f]{40}))$/u;
const QUEUE_DAYS = 30;
// The select job shows this step only when it answered for an earlier full run.
export const REUSED_STEP = 'An earlier full run is reused';

const no = (reason) => ({ proven: false, reason });
const yes = (run) => ({
  proven: true,
  runId: run.id,
  url: run.html_url ?? null,
});

const greenAtOnce = (run) =>
  run?.conclusion === 'success' && run.run_attempt === 1;

const tookOver = (jobs) =>
  jobs.some(({ steps }) =>
    steps?.some(
      ({ name, conclusion }) =>
        name === REUSED_STEP && conclusion === 'success',
    ),
  );

async function lookupQueue({
  git,
  get,
  repository,
  ref,
  runId,
  critical,
  now,
}) {
  const [commit, ...parents] = git('rev-list', '--parents', '-n', '1', 'HEAD')
    .trim()
    .split(' ');
  if (parents.length !== 2) return no('not the merge of one pull request');
  const [base, head] = parents;
  const [, queueBranch, number, queueBase] = QUEUE.exec(ref) ?? [];
  if (queueBase !== base) return no('the queue ref names another main');
  const tree = git('rev-parse', 'HEAD^{tree}').trim();
  const { listed, dispatched, mergeCommit } = runReader({
    git,
    get,
    baseSha: base,
  });

  // A red of these very files in the queue stands until a later run of the pull
  // request repeated it green (CI-ONCE-2: one retry). A second attempt hides the
  // first, so it counts as red.
  let red = null;
  for (const run of await listed(
    `branch=${encodeURIComponent(queueBranch)}&event=merge_group`,
  )) {
    if (run?.id === runId || greenAtOnce(run)) continue;
    if ((await mergeCommit(run?.head_sha)).tree !== tree) continue;
    if (run.status !== 'completed' || red)
      return no(`queue run ${run.id} of the same files was not green`);
    red = run;
  }
  const repeatedLater = (run) =>
    !red || Date.parse(run.created_at) > Date.parse(red.updated_at);

  const holdsTheseFiles = async (sha) => {
    const merge = await mergeCommit(sha);
    if (
      merge.parents.length !== 2 ||
      merge.parents[0] !== base ||
      merge.parents[1] !== head
    )
      return null;
    return merge.tree === tree;
  };

  const same = [];
  for (const run of await listed(`head_sha=${head}&event=pull_request`)) {
    const tested = TITLE.exec(run?.display_title ?? run?.name ?? '')?.[1];
    if (
      !tested ||
      run.head_sha !== head ||
      run.head_repository?.full_name !== repository
    )
      continue;
    const holds = await holdsTheseFiles(tested);
    if (holds !== null) same.push({ run, holds });
  }
  // The newest answer counts, as for the gate that let the request in.
  const newest = same.sort((a, b) => b.run.id - a.run.id)[0];
  if (!newest) return no('no CI of this pull request on this main');
  const { run } = newest;
  if (!newest.holds) return no(`run ${run.id} tested other files`);
  if (run.status !== 'completed' || run.conclusion !== 'success')
    return no(`run ${run.id} is not green`);

  // A full run of these files: every job of this ci.yml, from this ci.yml.
  const workflow = git('rev-parse', 'HEAD:.github/workflows/ci.yml').trim();
  let redFull = null;
  for (const full of await dispatched(head)) {
    const tested = fullTitle(full)?.[1];
    if (!tested || !(await holdsTheseFiles(tested))) continue;
    if (full.status !== 'completed')
      return no(`full run ${full.id} of the same files is not green`);
    if (full.conclusion !== 'success') {
      redFull ??= full;
      continue;
    }
    if (
      full.head_sha !== head ||
      git('rev-parse', `${head}:.github/workflows/ci.yml`).trim() !== workflow
    )
      return no(`full run ${full.id} used another ci.yml`);
    if (
      !executedFull(
        full,
        tested,
        await readJobs(full, get),
        git('show', 'HEAD:.github/workflows/ci.yml'),
      )
    )
      return no(`full run ${full.id} left something out`);
    if (repeatedLater(full) && !redFull) return yes(full);
  }

  // No full run of these very files. The pull request's own run answers when it
  // took over an earlier full run and repeated what changed since, or when the
  // change never owed one. Only the run of this one pull request into main: a
  // second one of the same head could bring a ci.yml of its own.
  const asked = run.pull_requests ?? [];
  if (
    asked.length !== 1 ||
    asked[0].number !== Number(number) ||
    asked[0].base?.ref !== 'main'
  )
    return no(`run ${run.id} is not of this pull request alone`);
  if (run.run_attempt !== 1) return no(`run ${run.id} was run again`);
  if (!repeatedLater(run))
    return no(`queue run ${red.id} of the same files was not green`);
  const jobs = await readJobs(run, get);
  if (
    jobs.filter(
      ({ name, conclusion }) => name === 'CI gate' && conclusion === 'success',
    ).length !== 1
  )
    return no(`run ${run.id} has no green gate`);
  const reused = tookOver(jobs);
  if (red && redFull)
    return no(`full run ${redFull.id} and queue run ${red.id} were both red`);
  // CI-ONCE-2: a red full run of these files stands, unless this small run came
  // after it: pr-narrow-reuse.mjs then repeated whatever was not green in it.
  if (
    redFull &&
    !(reused && Date.parse(run.created_at) > Date.parse(redFull.updated_at))
  )
    return no(`full run ${redFull.id} of the same files is not green`);
  if (reused) {
    // CI-ONCE-2: a red is repeated once. A small run that was red before this
    // green one was that repeat, so now everything runs. A push of records or
    // documents, or an empty one, is no cure and does not start the count again;
    // a changed test, helper or control is, and ends the walk.
    for (const { candidate, changed } of smallSteps(git, head)) {
      if (!changed.every((path) => path.endsWith('.md'))) break;
      for (const other of await listed(
        `head_sha=${candidate}&event=pull_request`,
      )) {
        const tested = TITLE.exec(other?.display_title ?? other?.name ?? '');
        if (!tested || other.id === run.id || greenAtOnce(other)) continue;
        const { parents: of } = await mergeCommit(tested[1]);
        if (of[0] !== base || of[1] !== candidate) continue;
        const shown = await readJobs(other, get);
        if (
          tookOver(shown) &&
          (other.run_attempt !== 1 ||
            // The gate is red in every run that was stopped, too.
            shown.some(
              ({ name, conclusion }) =>
                name !== 'CI gate' &&
                ['failure', 'timed_out'].includes(conclusion),
            ))
        )
          return no(
            `small run ${other.id} was red before without a cure since`,
          );
      }
    }
    return yes(run);
  }
  if (critical(base, commit))
    return no(`run ${run.id} was quick and the change is Critical`);
  // A quick run never looks at what the queue said. So a red of this pull
  // request there, on this main or an earlier one, asks for everything.
  const since = new Date(now - QUEUE_DAYS * 86_400_000).toISOString();
  for (const entry of await listed(
    `event=merge_group&created=${encodeURIComponent(`>=${since.slice(0, 10)}`)}`,
  ))
    if (
      entry?.id !== runId &&
      entry?.head_branch?.startsWith(`gh-readonly-queue/main/pr-${number}-`) &&
      !greenAtOnce(entry)
    )
      return no(
        `run ${run.id} was quick and queue run ${entry.id} was not green`,
      );
  return yes(run);
}

// main holds the queue's own commit. A green queue run of it that ran nothing
// itself had the proof above; main-push-reuse.mjs answers for one that ran full.
async function lookupMain({ git, get, sha }) {
  const { listed } = runReader({ git, get, baseSha: sha });
  for (const run of await listed(`head_sha=${sha}&event=merge_group`))
    if (
      run?.head_sha === sha &&
      run.head_branch?.startsWith('gh-readonly-queue/main/pr-') &&
      fullTitle(run)?.[1] === sha &&
      run.status === 'completed' &&
      run.conclusion === 'success' &&
      run.run_attempt === 1 &&
      (await readJobs(run, get)).some(
        ({ name, conclusion }) =>
          name === 'CI gate' && conclusion === 'success',
      )
    )
      return yes(run);
  return no('no green queue run of this commit');
}

// CI-ONCE-2: every night main runs full once. A commit that had its green night
// run already is not run again; only the scans are.
async function lookupNight({ git, get, sha, runId }) {
  const { listed } = runReader({ git, get, baseSha: sha });
  for (const run of await listed(`head_sha=${sha}&event=schedule`))
    if (
      run?.id !== runId &&
      run?.head_sha === sha &&
      fullTitle(run)?.[1] === sha &&
      run.status === 'completed' &&
      greenAtOnce(run) &&
      (await readJobs(run, get)).some(
        ({ name, conclusion }) =>
          name === `Executed-file reachability (full ${sha})` &&
          conclusion === 'success',
      )
    )
      return yes(run);
  return no('no green night run of this commit');
}

// CI-GATE-1: GitHub may start the night run hours late. Then it would hold every
// machine in the middle of the day. When the merge queue itself ran everything
// green on this commit, a late one runs the quick jobs and the scans; the next
// one on time runs full, because this one has no full roll-up.
export const LATE_MINUTES = 180;
export function minutesLate(cron, now) {
  const [, minute, hour] =
    /^(\d{1,2}) (\d{1,2}) \* \* \*$/u.exec(cron ?? '') ?? [];
  if (hour === undefined) return 0;
  const minutes =
    Math.floor(now / 60_000) - (Number(hour) * 60 + Number(minute));
  return minutes % 1440;
}

async function lookupLateNight({ git, get, sha, runId }) {
  const { listed } = runReader({ git, get, baseSha: sha });
  // A red night of this commit is not covered by a quick green one.
  for (const run of await listed(`head_sha=${sha}&event=schedule`))
    if (run?.id !== runId && !greenAtOnce(run))
      return no(`late, but night run ${run?.id} of this commit was not green`);
  for (const run of await listed(`head_sha=${sha}&event=merge_group`))
    if (
      run?.head_sha === sha &&
      run.head_branch?.startsWith('gh-readonly-queue/main/pr-') &&
      fullTitle(run)?.[1] === sha &&
      run.status === 'completed' &&
      greenAtOnce(run) &&
      (await readJobs(run, get)).some(
        ({ name, conclusion }) =>
          name === `Executed-file reachability (full ${sha})` &&
          conclusion === 'success',
      )
    )
      return { ...yes(run), late: true };
  return no('late, but the queue did not run everything on this commit');
}

// Whatever goes wrong, the answer is the normal run.
export async function decideProven({
  env,
  git,
  get,
  critical = criticalDiff,
  now = Date.now(),
}) {
  try {
    const queue = env.GITHUB_EVENT_NAME === 'merge_group';
    const main =
      env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/main';
    const night =
      env.GITHUB_EVENT_NAME === 'schedule' &&
      env.GITHUB_REF === 'refs/heads/main';
    if (!queue && !main && !night)
      return no('neither the merge queue nor main');
    // A landing of documents plans quick; the queue passed its commit as well.
    if (!main && env.PLAN_TIER !== 'full')
      return no(`plan is ${env.PLAN_TIER}`);
    // A second attempt would hide the red of the first.
    if (queue && env.GITHUB_RUN_ATTEMPT !== '1')
      return no('this run was run again');
    const sha = env.GITHUB_SHA;
    if (!SHA.test(sha ?? '') || git('rev-parse', 'HEAD').trim() !== sha)
      return no('the checkout is not the commit of this run');
    if (night) {
      const before = await lookupNight({
        git,
        get,
        sha,
        runId: Number(env.GITHUB_RUN_ID),
      });
      // Run again by hand, a night run is late on purpose.
      return before.proven ||
        env.GITHUB_RUN_ATTEMPT !== '1' ||
        minutesLate(env.NIGHT_CRON, now) <= LATE_MINUTES
        ? before
        : await lookupLateNight({
            git,
            get,
            sha,
            runId: Number(env.GITHUB_RUN_ID),
          });
    }
    return queue
      ? await lookupQueue({
          git,
          get,
          repository: env.GITHUB_REPOSITORY,
          ref: env.GITHUB_REF ?? '',
          runId: Number(env.GITHUB_RUN_ID),
          critical,
          now,
        })
      : await lookupMain({ git, get, sha });
  } catch (error) {
    return no(`lookup failed (${error.message})`);
  }
}

// In the queue `promote` true skips every job that would run, and `proven`
// keeps the promotion itself from starting one: the gate reads both. Main gets
// the security scans, as after a full queue run.
export const provenOutputs = (runId, eventName) => {
  if (!Number.isInteger(runId)) throw new Error('a proof needs a run id');
  return eventName === 'merge_group'
    ? `promote=true\nproven=${runId}\n`
    : landedOutputs(runId);
};

async function main() {
  const decision = await decideProven({
    env: process.env,
    git: runGit(process.cwd()),
    get: patiently(repositoryGet()),
  });
  console.log(JSON.stringify(decision));
  if (!decision.proven) return;
  if (decision.late) {
    const text = `This night run began more than ${LATE_MINUTES / 60} hours late, and run ${decision.runId} in the merge queue ran everything green on this commit: quick jobs and security scans only. The next night run on time runs full.`;
    console.log(`::notice title=Late night run::${text}`);
    appendFileSync(process.env.GITHUB_OUTPUT, reuseOutputs(decision.runId));
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
    return;
  }
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    provenOutputs(decision.runId, process.env.GITHUB_EVENT_NAME),
  );
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `Exactly these files passed on exactly this main in run ${decision.runId} (${decision.url ?? 'n/a'}); they are not run a second time.\n`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
