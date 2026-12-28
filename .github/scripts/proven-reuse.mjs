import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { criticalDiff } from './ci-selection.mjs';
import {
  readAttemptJobs,
  repositoryGet,
  reuseOutputs,
} from './main-push-reuse.mjs';
import { runGit, runReader } from './pr-records-reuse.mjs';

// CI-ONCE-1 (owner, 28 December 2026): what already passed is not run again to
// be on the safe side. The merge queue exists for a main that moved. When the
// commit it built holds exactly the files, on exactly the main, that the pull
// request's own CI passed on, a second run has nothing new to find: the gate
// says yes at once. After the landing the quick jobs run on main, as before.
// Any other history, any red of the same files in the queue and any doubt or
// lookup error runs full.

const SHA = /^[0-9a-f]{40}$/u;
const TITLE = /^CI (?:quick|full) · ([0-9a-f]{40})$/u;
const QUEUE = /^refs\/heads\/(gh-readonly-queue\/main\/pr-\d+-[0-9a-f]{40})$/u;
const FULL_HERE = 'Run full CI on the selected commit';
// The select job shows this step only when it answered for an earlier full run.
export const REUSED_STEP = 'An earlier full run is reused';

export async function lookupProven({
  git,
  get,
  repository,
  queueBranch = null,
  runId = null,
  critical = criticalDiff,
}) {
  const no = (reason) => ({ proven: false, reason });
  const [commit, ...parents] = git('rev-list', '--parents', '-n', '1', 'HEAD')
    .trim()
    .split(' ');
  if (parents.length !== 2) return no('not the merge of one pull request');
  const [base, head] = parents;
  const tree = git('rev-parse', 'HEAD^{tree}').trim();
  const { listed, mergeCommit } = runReader({ git, get, baseSha: base });
  if (queueBranch)
    for (const run of await listed(
      `branch=${encodeURIComponent(queueBranch)}&event=merge_group`,
    ))
      // A red of an earlier head, before its cure, is no red of these files.
      if (
        run?.id !== runId &&
        run?.conclusion !== 'success' &&
        (await mergeCommit(run?.head_sha)).tree === tree
      )
        return no(`queue run ${run.id} of the same files was not green`);
  const same = [];
  for (const run of await listed(`head_sha=${head}&event=pull_request`)) {
    const tested = TITLE.exec(run?.display_title ?? run?.name ?? '')?.[1];
    if (
      !tested ||
      run.head_sha !== head ||
      run.head_repository?.full_name !== repository
    )
      continue;
    const merge = await mergeCommit(tested);
    if (
      merge.parents.length === 2 &&
      merge.parents[0] === base &&
      merge.parents[1] === head
    )
      same.push({ run, tree: merge.tree });
  }
  // The newest answer counts, as for the gate that let the request in.
  const newest = same.sort((a, b) => b.run.id - a.run.id)[0];
  if (!newest) return no('no CI of this pull request on this main');
  const { run } = newest;
  if (newest.tree !== tree) return no(`run ${run.id} tested other files`);
  if (run.status !== 'completed' || run.conclusion !== 'success')
    return no(`run ${run.id} is not green`);
  const jobs = await readAttemptJobs(run, (path) => get(`actions/${path}`));
  const green = (name) =>
    jobs.filter((job) => job.name === name && job.conclusion === 'success')
      .length === 1;
  if (!green('CI gate')) return no(`run ${run.id} has no green gate`);
  // Full ran for it, or an earlier full run was answered for with everything
  // changed since repeated. A change that never owed one may be quick, but not
  // on the paths of AGENTS.md section 4.
  const reused = jobs.some(({ steps }) =>
    steps?.some(
      ({ name, conclusion }) =>
        name === REUSED_STEP && conclusion === 'success',
    ),
  );
  if (!green(FULL_HERE) && !reused && critical(base, commit))
    return no(`run ${run.id} was quick and the change is Critical`);
  return { proven: true, runId: run.id, url: run.html_url ?? null };
}

// Whatever goes wrong, the answer is the normal run.
export async function decideProven({ env, git, get, critical }) {
  const no = (reason) => ({ proven: false, reason });
  try {
    const queue = env.GITHUB_EVENT_NAME === 'merge_group';
    const main =
      env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/main';
    if (!queue && !main) return no('neither the merge queue nor main');
    if (env.PLAN_TIER !== 'full') return no(`plan is ${env.PLAN_TIER}`);
    if (
      !SHA.test(env.GITHUB_SHA ?? '') ||
      git('rev-parse', 'HEAD').trim() !== env.GITHUB_SHA
    )
      return no('the checkout is not the commit of this run');
    const queueBranch = QUEUE.exec(env.GITHUB_REF ?? '')?.[1] ?? null;
    if (queue && !queueBranch) return no('unreadable queue ref');
    return await lookupProven({
      git,
      get,
      repository: env.GITHUB_REPOSITORY,
      queueBranch: queue ? queueBranch : null,
      runId: Number(env.GITHUB_RUN_ID),
      critical,
    });
  } catch (error) {
    return no(`lookup failed (${error.message})`);
  }
}

// In the queue `promote` true skips every job that would run, and `proven`
// keeps the promotion itself from starting one: the gate reads both. Main gets
// the quick jobs, as after a full queue run.
export const provenOutputs = (runId, eventName) => {
  if (!Number.isInteger(runId)) throw new Error('a proof needs a run id');
  return eventName === 'merge_group'
    ? `promote=true\nproven=${runId}\n`
    : reuseOutputs(runId);
};

async function main() {
  const decision = await decideProven({
    env: process.env,
    git: runGit(process.cwd()),
    get: repositoryGet(),
  });
  console.log(JSON.stringify(decision));
  if (!decision.proven) return;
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
