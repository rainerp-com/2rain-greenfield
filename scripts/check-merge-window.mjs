// Read the token immediately before pushing the already-created integration
// commit. A successful check is bound to both sides of that exact update.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { git, requiresFull } from '../.github/scripts/ci-selection.mjs';
export { docsOnly } from '../.github/scripts/ci-selection.mjs';
import { buildModeSwitch } from './build-mode.mjs';

const api = (path) =>
  JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }));
function* workflowRuns(query) {
  for (let page = 1; ; page++) {
    const { workflow_runs: runs } = api(
      `repos/{owner}/{repo}/actions/workflows/ci.yml/runs?${query}&per_page=50&page=${page}`,
    );
    yield* runs;
    if (runs.length < 50) return;
  }
}
const attemptJobs = (run) =>
  api(
    `repos/{owner}/{repo}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`,
  ).jobs;

function reached(run, jobs, tier) {
  return jobs.some(
    (job) =>
      job.name === `Executed-file reachability (${tier} ${run.head_sha})` &&
      job.conclusion === 'success',
  );
}

// CI-ONCE-2: main holds the commit that passed in the queue. Only the
// scans ran, the gate read them, and no roll-up answered. Like a quick green it
// is no red, and it does not end an older one.
const landed = (jobs) => {
  const ended = (start, conclusion) =>
    jobs.some(
      (job) => job.name.startsWith(start) && job.conclusion === conclusion,
    );
  return (
    ended('CI gate', 'success') &&
    ended('Dependency and secret scans', 'success') &&
    ended('Executed-file reachability', 'skipped')
  );
};

export function lastMainConclusion(
  runs,
  previousAttempt,
  jobsFor = attemptJobs,
) {
  // The API yields main pushes newest first. A quick green can establish
  // neither recovery from an older red nor completion of a pending full.
  for (const run of runs) {
    if (run.status !== 'completed') {
      if (run.run_attempt > 1) {
        const prior = previousAttempt(run);
        if (prior.conclusion !== 'success') return prior;
      }
      if (
        jobsFor(run).some(
          (job) =>
            job.name === `Executed-file reachability (quick ${run.head_sha})`,
        )
      )
        continue;
      return run; // Pending full, or too early to identify the tier.
    }
    if (run.conclusion !== 'success') return run;
    const jobs = jobsFor(run);
    if (reached(run, jobs, 'full')) return run;
    if (!reached(run, jobs, 'quick') && !landed(jobs))
      return { ...run, conclusion: 'missing reachability' };
  }
  return { conclusion: 'no completed full main run' };
}

export function exactFull(run, candidate, jobs) {
  return (
    run.event === 'workflow_dispatch' &&
    run.head_sha === candidate &&
    run.status === 'completed' &&
    run.conclusion === 'success' &&
    reached(run, jobs, 'full')
  );
}

// BUILD-MODE-1, switch `trainCapLifted`: before the first tenant a train may
// hold any number of merges. Every other rule is unchanged: each commit is a
// two-parent merge, the first-parent chain ends at current origin/main, and
// the exact tip still needs its full green below.
export function checkTrain(base, candidate, trainCapLifted = false) {
  const chain = git(
    'rev-list',
    '--first-parent',
    '--parents',
    ...(trainCapLifted ? [] : ['--max-count=4']),
    `${base}..${candidate}`,
  )
    .trim()
    .split('\n')
    .map((line) => line.split(' '));
  if (!trainCapLifted && chain.length > 3)
    throw new Error('A train may contain at most three merges');
  if (chain.some((commit) => commit.length !== 3))
    throw new Error('Every train commit must be a two-parent merge');
  if (chain.at(-1)[1] !== base)
    throw new Error('Train first-parent chain must end at current origin/main');
}

export function sharedQueueCommit(candidateCommits, queueCommits) {
  const queued = new Set(queueCommits);
  return candidateCommits.find((commit) => queued.has(commit));
}

function checkLiveQueue(base, candidate) {
  const refs = git('ls-remote', 'origin', 'refs/heads/gh-readonly-queue/*');
  const tips = [];
  for (const line of refs.trim().split('\n')) {
    const [sha, ref] = line.split('\t');
    if (!ref?.startsWith('refs/heads/gh-readonly-queue/main/')) continue;
    // Fetch the advertised object, even when a local tracking ref is stale.
    tips.push(sha);
  }
  if (!tips.length) return;
  git('fetch', '--no-tags', 'origin', ...tips);
  const sinceBase = (...heads) =>
    git('rev-list', ...heads, '--not', base)
      .trim()
      .split(/\s+/u)
      .filter(Boolean);
  const shared = sharedQueueCommit(sinceBase(candidate), sinceBase(...tips));
  if (shared)
    throw new Error(`Train commit ${shared} is in the live main merge queue`);
}

function checkWindow(packet, candidate) {
  if (!packet || !/^[a-f0-9]{40}$/u.test(candidate ?? ''))
    throw new Error(
      'Usage: node scripts/check-merge-window.mjs PACKET EXACT_INTEGRATION_SHA',
    );
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  git('fetch', 'origin', 'main');
  const base = git('rev-parse', 'origin/main').trim();
  checkTrain(base, candidate, buildModeSwitch('trainCapLifted'));
  const latest = lastMainConclusion(
    workflowRuns('branch=main&event=push'),
    (run) =>
      api(
        `repos/{owner}/{repo}/actions/runs/${run.id}/attempts/${run.run_attempt - 1}`,
      ),
  );
  // A red or cancelled main must not deadlock its own fix or revert. It
  // raises the bar instead: the exact candidate needs a full green.
  const redMain =
    latest.status !== 'completed' || latest.conclusion !== 'success';
  const fullRange = requiresFull(base, candidate);
  if (redMain)
    console.log(
      `Main CI is not green: ${latest.html_url} (${latest.conclusion ?? latest.status}); exact full CI required`,
    );
  if (redMain || fullRange) {
    const runs = workflowRuns(
      `head_sha=${candidate}&event=workflow_dispatch&status=success`,
    );
    let green = false;
    for (const run of runs) {
      if (exactFull(run, candidate, attemptJobs(run))) {
        console.log(`Full CI: ${run.html_url} (attempt ${run.run_attempt})`);
        green = true;
        break;
      }
    }
    if (!green)
      throw new Error(
        `Missing green full CI on exact integration commit ${candidate}${redMain ? ` (main CI ${latest.conclusion ?? latest.status}: ${latest.html_url})` : ''}`,
      );
  }
  const owner = readFileSync(
    process.env.MERGE_WINDOW_FILE ??
      '/home/rvham/2rain-missions/merge-window.txt',
    'utf8',
  ).trim();
  if (owner && owner !== packet && owner !== `packet/${packet}` && fullRange)
    throw new Error(`Merge window belongs to ${owner}`);
  checkLiveQueue(base, candidate);
  if (
    git('ls-remote', '--exit-code', 'origin', 'refs/heads/main').split(
      /\s/u,
    )[0] !== base
  )
    throw new Error('origin/main advanced during the check');
  console.log(`Merge window open for ${packet}: ${base} -> ${candidate}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  checkWindow(...process.argv.slice(2));
