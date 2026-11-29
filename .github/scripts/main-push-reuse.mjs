/* global fetch */
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';

// MAIN-PUSH-1. A train dispatches a full CI run on candidate/<TRAIN> at an exact
// merged SHA; main is then fast-forwarded to that SHA and the push would run
// the same tree again. The push may skip the expensive jobs only when a prior
// run proves that exact tree green at the full tier. Anything else runs.
//
// A run counts only when ALL hold: workflow_dispatch event, completed with
// conclusion success, head_sha equal to the pushed SHA, and a run-name of
// exactly `CI full · <sha>`. The run-name binds the tier (a quick dispatch is
// named `CI quick`) and the tested commit (a promoted PR merge run names its
// merge commit, never a bare main SHA).
export function decideReuse({ sha, tier, runs }) {
  if (tier !== 'full')
    return { reuse: false, reason: `plan tier is ${tier}, not full` };
  if (!/^[0-9a-f]{40}$/u.test(sha ?? ''))
    return { reuse: false, reason: 'no exact commit SHA' };
  for (const run of runs ?? []) {
    if (
      run?.event === 'workflow_dispatch' &&
      run.status === 'completed' &&
      run.conclusion === 'success' &&
      run.head_sha === sha &&
      (run.display_title ?? run.name) === `CI full · ${sha}` &&
      Number.isInteger(run.id)
    )
      return { reuse: true, runId: run.id, url: run.html_url ?? null };
  }
  return { reuse: false, reason: 'no successful full run at this exact SHA' };
}

async function main() {
  const { GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_SHA, GITHUB_REPOSITORY } =
    process.env;
  const out = (text) => appendFileSync(process.env.GITHUB_OUTPUT, text);
  if (GITHUB_EVENT_NAME !== 'push' || GITHUB_REF !== 'refs/heads/main') return;
  let runs = [];
  try {
    const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
    const response = await fetch(
      `${api}/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?head_sha=${GITHUB_SHA}&status=completed&per_page=100`,
      {
        headers: {
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    runs = (await response.json()).workflow_runs ?? [];
  } catch (error) {
    // Fail open: a lookup problem means the full run executes as before.
    console.log(`reuse lookup failed (${error.message}); running normally`);
  }
  const decision = decideReuse({
    sha: GITHUB_SHA,
    tier: process.env.PLAN_TIER,
    runs,
  });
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
