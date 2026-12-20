import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { isQueueRun } from './ci-selection.mjs';
import {
  readAttemptJobs,
  repositoryGet,
  reuseOutputs,
} from './main-push-reuse.mjs';

// CI-SPEED-3: a same-repository pull request whose newest commits change only
// packet records reuses the green full run of an earlier head. Every condition
// below must hold; any doubt or lookup error runs the normal full CI. The merge
// queue and main are never affected: they run full on their exact commit.

const SHA = /^[0-9a-f]{40}$/u;
// Condition 2: one regular Markdown file directly under the packet directory.
const RECORD = /^docs\/execution\/packets\/[^/]+\.md$/u;
// Added (no old mode) or modified, regular non-executable on both sides.
const RAW = /^:(?:000000|100644) 100644 [0-9a-f]{40} [0-9a-f]{40} ([AM])$/u;
const WALK_LIMIT = 50;
const COMMIT_LOOKUP_LIMIT = 30;
// Every page of a dispatch listing is read; a longer listing is a doubt.
const LISTING_PAGE_LIMIT = 10;
// The only jobs a successful full dispatch skips (promotion and the fail-fast
// canceller). A reused run skips the full-only jobs, so it can never qualify.
const SKIPPED_IN_FULL = new Set([
  'Run full CI on the selected commit',
  'Cancel the run after a quality, unit, unit-walkthroughs, node-suites, language-coverage or architecture failure',
]);

export const runGit =
  (cwd) =>
  (...args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });

// Condition 1: a pull_request from this repository whose plan is a promoted
// full run. Never the merge queue, main, a fork or an explicit full dispatch.
export function eligibleEvent({ eventName, ref, repository, event, plan }) {
  const pr = event?.pull_request;
  if (eventName !== 'pull_request') return 'not a pull_request event';
  if (isQueueRun(eventName, ref ?? '') || ref === 'refs/heads/main')
    return 'queue or main';
  if (event?.inputs?.tier === 'full') return 'full requested';
  if (!pr || pr.head?.repo?.full_name !== repository)
    return 'pull request from another repository';
  if (!SHA.test(pr.head?.sha ?? '') || !SHA.test(pr.base?.sha ?? ''))
    return 'no exact head and base SHA';
  if (plan?.tier !== 'full' || plan?.promote !== 'true')
    return `plan is ${plan?.tier}/${plan?.promote}, not a promoted full run`;
  return null;
}

// Condition 2 for one diff: only regular added or modified packet records.
export function recordsOnly(git, from, to) {
  const fields = git(
    'diff',
    '--raw',
    '--no-abbrev',
    '--no-renames',
    '-z',
    from,
    to,
  ).split('\0');
  let changed = 0;
  for (let i = 0; i < fields.length - 1; i += 2) {
    if (!RAW.test(fields[i]) || !RECORD.test(fields[i + 1])) return false;
    changed++;
  }
  return changed > 0;
}

// Earlier heads reachable from `head` through single-parent commits that each
// change only packet records, nearest first. A merge commit, a root or any
// other change ends the walk; a force-pushed old head is simply not on it.
export function candidateHeads(git, head, limit = WALK_LIMIT) {
  const candidates = [];
  let commit = head;
  while (candidates.length < limit) {
    const parents = git('rev-list', '--parents', '-n', '1', commit)
      .trim()
      .split(' ')
      .slice(1);
    if (parents.length !== 1 || !recordsOnly(git, parents[0], commit)) break;
    commit = parents[0];
    candidates.push(commit);
  }
  return candidates;
}

// Condition 2 for a chosen earlier head P: ancestor of H, no merge commit in
// P..H, and every commit and the endpoint diff touch only packet records.
export function recordsOnlyRange(git, previous, head) {
  if (
    execFileSyncStatus(git, 'merge-base', '--is-ancestor', previous, head) !== 0
  )
    return false;
  if (!recordsOnly(git, previous, head)) return false;
  const history = git('rev-list', '--parents', `${previous}..${head}`).trim();
  for (const line of history.split('\n').filter(Boolean)) {
    const [commit, ...parents] = line.split(' ');
    if (parents.length !== 1 || !recordsOnly(git, parents[0], commit))
      return false;
  }
  return true;
}

function execFileSyncStatus(git, ...args) {
  try {
    git(...args);
    return 0;
  } catch {
    return 1;
  }
}

const fullTitle = (run) =>
  /^CI full · ([0-9a-f]{40})$/u.exec(run?.display_title ?? run?.name ?? '');

// Condition 4: a completed, successful full dispatch whose own reachability
// job for that merge commit succeeded and whose every other job ran.
export function executedFull(run, mergeSha, jobs) {
  if (
    run?.event !== 'workflow_dispatch' ||
    run.status !== 'completed' ||
    run.conclusion !== 'success' ||
    fullTitle(run)?.[1] !== mergeSha ||
    !Number.isInteger(run.id) ||
    !jobs?.length
  )
    return false;
  if (
    !jobs.some(
      (job) =>
        job.name === `Executed-file reachability (full ${mergeSha})` &&
        job.conclusion === 'success',
    )
  )
    return false;
  return jobs.every(
    (job) =>
      job.conclusion === 'success' ||
      (job.conclusion === 'skipped' && SKIPPED_IN_FULL.has(job.name)),
  );
}

// Conditions 2-4 and 7. `git` runs in the checkout of the new merge commit;
// `get` answers paths under /repos/<owner>/<repo>/ and throws on any error.
export async function lookupPrReuse({ git, get, head, baseSha }) {
  const workflow = git('rev-parse', 'HEAD:.github/workflows/ci.yml').trim();
  const candidates = candidateHeads(git, head);
  if (!candidates.length)
    return { reuse: false, reason: 'the newest commit is not records-only' };
  // Every page, so a red run of the same code on a later page still refuses.
  const listed = async (sha) => {
    const runs = [];
    for (let page = 1; ; page++) {
      if (page > LISTING_PAGE_LIMIT)
        throw new Error(`more than ${LISTING_PAGE_LIMIT} pages of runs`);
      const result = await get(
        `actions/workflows/ci.yml/runs?head_sha=${sha}&event=workflow_dispatch&status=completed&per_page=100&page=${page}`,
      );
      if (!Array.isArray(result?.workflow_runs))
        throw new Error('unreadable run listing');
      runs.push(...result.workflow_runs);
      if (result.workflow_runs.length < 100) return runs;
    }
  };
  const fromBase = await listed(baseSha);
  const commits = new Map();
  const mergeCommit = async (mergeSha) => {
    if (!commits.has(mergeSha)) {
      if (commits.size >= COMMIT_LOOKUP_LIMIT)
        throw new Error('too many candidate runs to bind');
      const commit = await get(`git/commits/${mergeSha}`);
      const parents = commit?.parents?.map((parent) => parent?.sha);
      const tree = commit?.tree?.sha;
      if (
        commit?.sha !== mergeSha ||
        !Array.isArray(parents) ||
        !SHA.test(tree ?? '')
      )
        throw new Error(`unreadable merge commit ${mergeSha}`);
      commits.set(mergeSha, { parents, tree });
    }
    return commits.get(mergeSha);
  };
  // F2: the tested merge commit must hold the real merge of base and P, not
  // only name them as parents. Any conflict or git error throws (run normally).
  const mergedTree = (candidate) =>
    git('merge-tree', '--write-tree', baseSha, candidate).trim();
  for (const candidate of candidates) {
    const bound = [];
    for (const run of [...(await listed(candidate)), ...fromBase]) {
      const mergeSha = fullTitle(run)?.[1];
      if (
        run?.event !== 'workflow_dispatch' ||
        !mergeSha ||
        ![candidate, baseSha].includes(run.head_sha)
      )
        continue;
      // Condition 3: the tested merge commit joins exactly this base and P.
      const { parents, tree } = await mergeCommit(mergeSha);
      if (
        parents.length === 2 &&
        parents[0] === baseSha &&
        parents[1] === candidate
      )
        bound.push({ run, mergeSha, tree });
    }
    if (!bound.length) continue;
    // A red, cancelled or partial full run of the same code is not outvoted.
    const expectedTree = mergedTree(candidate);
    for (const { run, mergeSha, tree } of bound) {
      if (tree !== expectedTree)
        return {
          reuse: false,
          reason: `run ${run.id} tested a tree that is not the merge of base and ${candidate}`,
        };
      // The source used this workflow file, so a dispatch from a branch
      // carrying another ci.yml cannot lend its title.
      if (
        git('rev-parse', `${run.head_sha}:.github/workflows/ci.yml`).trim() !==
        workflow
      )
        return { reuse: false, reason: `run ${run.id} used another ci.yml` };
      const jobs =
        run.status === 'completed' && run.conclusion === 'success'
          ? await readAttemptJobs(run, (path) => get(`actions/${path}`))
          : [];
      if (!executedFull(run, mergeSha, jobs))
        return {
          reuse: false,
          reason: `full run ${run.id} for ${candidate} did not succeed in full`,
        };
    }
    if (!recordsOnlyRange(git, candidate, head))
      return {
        reuse: false,
        reason: `${candidate}..${head} is not records-only`,
      };
    const [{ run, mergeSha }] = bound;
    return {
      reuse: true,
      runId: run.id,
      url: run.html_url ?? null,
      previousHead: candidate,
      mergeSha,
    };
  }
  return {
    reuse: false,
    reason: 'no full run of an earlier head on this base',
  };
}

// Condition 7: whatever goes wrong, the answer is "run normally". Without an
// `event`, the event file is read here, so an unreadable one runs normally too.
export async function decide({ env, event: given, plan, git, get }) {
  let event;
  try {
    event =
      given ?? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH ?? '', 'utf8'));
  } catch (error) {
    return {
      reuse: false,
      reason: `event file unreadable (${error.message})`,
    };
  }
  const refused = eligibleEvent({
    eventName: env.GITHUB_EVENT_NAME,
    ref: env.GITHUB_REF,
    repository: env.GITHUB_REPOSITORY,
    event,
    plan,
  });
  if (refused) return { reuse: false, reason: refused };
  const pr = event.pull_request;
  try {
    const parents = git('rev-list', '--parents', '-n', '1', 'HEAD')
      .trim()
      .split(' ')
      .slice(1);
    if (parents[0] !== pr.base.sha || parents[1] !== pr.head.sha)
      return { reuse: false, reason: 'checkout is not the PR merge commit' };
    return await lookupPrReuse({
      git,
      get,
      head: pr.head.sha,
      baseSha: pr.base.sha,
    });
  } catch (error) {
    return { reuse: false, reason: `lookup failed (${error.message})` };
  }
}

async function main() {
  const decision = await decide({
    env: process.env,
    plan: { tier: process.env.PLAN_TIER, promote: process.env.PLAN_PROMOTE },
    git: runGit(process.cwd()),
    get: repositoryGet(),
  });
  console.log(JSON.stringify(decision));
  if (!decision.reuse) return;
  // Condition 5: only a downgrade to quick with no selected files, so
  // quality, unit, architecture and security (the record readers) run here.
  appendFileSync(process.env.GITHUB_OUTPUT, reuseOutputs(decision.runId));
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `Records-only change since \`${decision.previousHead}\`: full CI of \`${decision.mergeSha}\` already succeeded in run ${decision.runId} (${decision.url ?? 'n/a'}); the full-only jobs are skipped here.\n`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
