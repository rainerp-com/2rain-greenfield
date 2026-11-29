/* global fetch */
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';

// A dispatch binds the full tier and the tested commit in its title. A queue
// run must also have completed full reachability in that same run attempt.
function matchesFullRun(run, sha) {
  return (
    ['workflow_dispatch', 'merge_group'].includes(run?.event) &&
    run.status === 'completed' &&
    run.conclusion === 'success' &&
    run.head_sha === sha &&
    (run.display_title ?? run.name) === `CI full · ${sha}` &&
    Number.isInteger(run.id)
  );
}

export function decideReuse({ sha, tier, runs }) {
  if (tier !== 'full')
    return { reuse: false, reason: `plan tier is ${tier}, not full` };
  if (!/^[0-9a-f]{40}$/u.test(sha ?? ''))
    return { reuse: false, reason: 'no exact commit SHA' };
  for (const run of runs ?? []) {
    if (
      matchesFullRun(run, sha) &&
      (run.event === 'workflow_dispatch' ||
        run.jobs?.some(
          (job) =>
            job.name === `Executed-file reachability (full ${sha})` &&
            job.conclusion === 'success',
        ))
    )
      return { reuse: true, runId: run.id, url: run.html_url ?? null };
  }
  return { reuse: false, reason: 'no successful full run at this exact SHA' };
}

export async function lookupReuse(sha, tier, get) {
  const runs = [];
  if (tier === 'full') {
    const { workflow_runs } = await get(
      `workflows/ci.yml/runs?head_sha=${sha}&status=completed&per_page=100`,
    );
    for (const run of workflow_runs) {
      if (!matchesFullRun(run, sha)) continue;
      if (run.event === 'workflow_dispatch') {
        runs.push(run);
        continue;
      }
      const jobs = [];
      for (let page = 1; ; page++) {
        const result = await get(
          `runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100&page=${page}`,
        );
        jobs.push(...result.jobs);
        if (result.jobs.length < 100) break;
      }
      runs.push({ ...run, jobs });
    }
  }
  return decideReuse({ sha, tier, runs });
}

async function main() {
  const { GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_SHA, GITHUB_REPOSITORY } =
    process.env;
  const out = (text) => appendFileSync(process.env.GITHUB_OUTPUT, text);
  if (GITHUB_EVENT_NAME !== 'push' || GITHUB_REF !== 'refs/heads/main') return;
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const get = async (path) => {
    const response = await fetch(
      `${api}/repos/${GITHUB_REPOSITORY}/actions/${path}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  };
  let decision;
  try {
    decision = await lookupReuse(GITHUB_SHA, process.env.PLAN_TIER, get);
  } catch (error) {
    console.log(`reuse lookup failed (${error.message}); running normally`);
    return;
  }
  console.log(JSON.stringify(decision));
  if (!decision.reuse) return;
  // Quick with no selected files keeps quality, architecture and the security
  // scans (and reachability's roll-up) and skips every full-only job.
  out(`tier=quick\nfiles=[]\nbrowser=false\nreused_run=${decision.runId}\n`);
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `Full CI for \`${GITHUB_SHA}\` already succeeded in run ${decision.runId} (${decision.url ?? 'n/a'}); the full-only jobs are skipped here.\n`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
