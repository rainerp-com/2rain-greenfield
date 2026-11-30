import { execFileSync } from 'node:child_process';
import { checkMechanicalUpdate } from './check-mechanical-update.mjs';
import { exactFull } from './check-merge-window.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { git } from '../.github/scripts/ci-selection.mjs';
import { buildModeSwitch } from './build-mode.mjs';

// The ordinary CI call checks declarations (including pending on queue refs).
// At packet readiness we can also authenticate the completed run, without
// asking a running full to prove its own future conclusion.
function remergeFull(branch, head, record) {
  if (!branch || branch.startsWith('-') || !/^[0-9a-f]{40}$/u.test(head ?? ''))
    throw new Error(
      'usage: --remerge-full <branch> <head SHA> [packet record path]',
    );
  const repo = 'rainerp-com/2rain-greenfield';
  const gh = (...args) =>
    JSON.parse(
      execFileSync('gh', args, {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      }),
    );
  // Include non-green runs. A superseded green must never mask a newer failure.
  // A PR promotion can share the branch but tests a synthetic merge SHA.
  const query = `branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=100`;
  let run;
  for (let page = 1; !run; page++) {
    const { workflow_runs: runs } = gh(
      'api',
      `repos/${repo}/actions/workflows/ci.yml/runs?${query}&page=${page}`,
    );
    run = runs.find(
      (candidate) =>
        candidate.display_title === `CI full · ${candidate.head_sha}`,
    );
    if (!run && runs.length < 100)
      throw new Error('No full dispatch for this packet');
  }
  const endpoint = `repos/${repo}/actions/runs/${run.id}`;
  if (
    run.path !== '.github/workflows/ci.yml' ||
    run.head_branch !== branch ||
    run.display_title !== `CI full · ${run.head_sha}` ||
    run.conclusion !== 'success'
  )
    throw new Error(
      `Latest packet full is ${run.conclusion ?? run.status}: ${run.html_url}`,
    );
  const jobs = gh(
    'api',
    '--paginate',
    '--slurp',
    `${endpoint}/attempts/${run.run_attempt}/jobs?per_page=100`,
  ).flatMap((page) => page.jobs);
  if (!exactFull(run, run.head_sha, jobs))
    throw new Error(
      'Missing successful full reachability on the cited attempt',
    );
  if (record !== undefined) {
    if (!/^docs\/execution\/packets\/[^/]+\.md$/u.test(record))
      throw new Error('Expected a packet record path');
    const text = git('show', `${head}:${record}`);
    const declarations = text
      .split('\n')
      .filter((line) => line.startsWith('CI tier:'));
    const citation =
      /^CI tier: full https:\/\/github\.com\/(?:AnserBeg|rainerp-com)\/2rain-greenfield\/actions\/runs\/([1-9]\d*)(?:\/attempts\/([1-9]\d*))?$/u.exec(
        declarations[0],
      );
    if (
      declarations.length !== 1 ||
      citation?.[1] !== String(run.id) ||
      (citation[2] && citation[2] !== String(run.run_attempt))
    )
      throw new Error(`${record} does not cite the verified full run`);
  }
  if (head !== run.head_sha) checkMechanicalUpdate(run.head_sha, head);
  return run.html_url;
}

if (process.argv.length > 2) {
  try {
    if (
      process.argv[2] !== '--remerge-full' ||
      ![5, 6].includes(process.argv.length)
    )
      throw new Error(
        'Expected --remerge-full <branch> <head SHA> [packet record path]',
      );
    console.log(remergeFull(...process.argv.slice(3)));
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

// The repository moved from AnserBeg to rainerp-com; run URLs under either owner
// (exactly those two) are valid, and rainerp-com is the canonical form.
// Legacy records predate tiers. Resolve the introduction on the current
// first-parent lineage, so other packets that landed before rollout are legacy.
const main = git('branch', '--remotes', '--list', 'origin/main').trim();
const history = main || 'HEAD';
const introduced = git(
  'log',
  '--first-parent',
  '--diff-filter=A',
  '--format=%H',
  history,
  '--',
  'scripts/check-record-ci-tier.mjs',
)
  .trim()
  .split('\n')[0];
const baseline = introduced
  ? `${introduced}^1`
  : git('merge-base', history, 'HEAD').trim();
const directory = 'docs/execution/packets';
const legacy = new Set(
  git('ls-tree', '-rz', '--name-only', baseline, '--', directory).split('\0'),
);
const modified = new Set(
  git('diff', '--name-only', '-z', baseline, '--', directory).split('\0'),
);
const runLinks = (text) =>
  text.match(
    /https:\/\/github\.com\/(?:AnserBeg|rainerp-com)\/2rain-greenfield\/actions\/runs\/\d+/gu,
  ) ?? [];
const line =
  /^CI tier: (?:quick|full) https:\/\/github\.com\/(?:AnserBeg|rainerp-com)\/2rain-greenfield\/actions\/runs\/[1-9]\d*(?:\/attempts\/[1-9]\d*)?$/gmu;
// CI-8: a lane declares `CI tier: pending quick|full` in its first commit and
// replaces it with the run URL when the run exists, so no second docs-only
// commit is needed after the first dispatch. Only a packet branch may carry the
// marker: the integrator train (candidate/*, main, a detached merge) still
// requires the real run URL.
const pendingLine = /^CI tier: pending (?:quick|full)$/gmu;
const branch = (
  process.env.GITHUB_HEAD_REF ||
  process.env.GITHUB_REF_NAME ||
  git('rev-parse', '--abbrev-ref', 'HEAD')
).trim();
const pendingAllowed = /^packet\//u.test(branch);
const queueBranch = branch.startsWith('gh-readonly-queue/');
// BUILD-MODE-1, switch `recordChecksReportOnly`: before the first tenant a
// record's tier line is reported but does not fail the run, except for pending
// declarations on queue branches. With the switch off every finding fails.
const reportOnly = buildModeSwitch('recordChecksReportOnly', {
  root: git('rev-parse', '--show-toplevel').trim(),
});
const report = (message) => {
  if (reportOnly) {
    console.error(`WARNING (build mode, not failing): ${message}`);
    return;
  }
  console.error(message);
  process.exitCode = 1;
};
for (const path of readdirSync(directory, { recursive: true }).map((path) =>
  join(directory, path),
)) {
  if (!path.endsWith('.md') || (legacy.has(path) && !modified.has(path)))
    continue;
  const body = readFileSync(path, 'utf8');
  if (
    !body.includes('record-claim') &&
    /-(?:charter|test-it-yourself|review-prompt|design)\.md$/u.test(path)
  )
    continue;
  const pending = [...body.matchAll(pendingLine)].length;
  if (queueBranch && pending > 0) {
    console.error(
      `${path}: "CI tier: pending" is forbidden on queue branch "${branch}". Replace it with the real run URL.`,
    );
    process.exitCode = 1;
    continue;
  }
  if (legacy.has(path)) {
    const before = new Set(runLinks(git('show', `${baseline}:${path}`)));
    if (runLinks(body).every((link) => before.has(link))) continue;
  }
  if ([...body.matchAll(line)].length + pending !== 1) {
    report(
      `${path}: expected one "CI tier: quick|full https://github.com/rainerp-com/2rain-greenfield/actions/runs/<id>" line (or "CI tier: pending quick|full" on a packet/* branch)`,
    );
  } else if (pending === 1 && !pendingAllowed) {
    report(
      `${path}: "CI tier: pending" is allowed only on a packet/* branch (this is "${branch}"); replace it with the real run URL: CI tier: <quick|full> https://github.com/rainerp-com/2rain-greenfield/actions/runs/<id>`,
    );
  }
}
