import { execFileSync } from 'node:child_process';
import { checkMechanicalUpdate } from './check-mechanical-update.mjs';
import { exactFull } from './check-merge-window.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import {
  criticalDiff,
  git,
  selectRange,
} from '../.github/scripts/ci-selection.mjs';
import { blobText, citation, packetRecord } from './packet-citation.mjs';
import { buildModeSwitch } from './build-mode.mjs';

const repo = 'rainerp-com/2rain-greenfield';
const oid = /^[0-9a-f]{40}$/u;
const gh = (...args) =>
  JSON.parse(
    execFileSync('gh', args, {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    }),
  );
const api = (path) => gh('api', `repos/${repo}/${path}`);
const jobsFor = (run) =>
  gh(
    'api',
    '--paginate',
    '--slurp',
    `repos/${repo}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`,
  ).flatMap((page) => page.jobs);

function publishedHead(branch, head) {
  if (!oid.test(head) || !branch || branch.startsWith('-'))
    throw new Error('Invalid branch or head');
  git('check-ref-format', `refs/heads/${branch}`);
  const ref = api(
    `git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`,
  );
  if (
    ref.ref !== `refs/heads/${branch}` ||
    ref.object?.type !== 'commit' ||
    ref.object.sha !== head
  )
    throw new Error(`Published head of ${branch} differs from ${head}`);
}

function remergeFull(branch, head, record) {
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

  if (
    run.path !== '.github/workflows/ci.yml' ||
    run.head_branch !== branch ||
    run.display_title !== `CI full · ${run.head_sha}` ||
    run.conclusion !== 'success'
  )
    throw new Error(
      `Latest packet full is ${run.conclusion ?? run.status}: ${run.html_url}`,
    );
  if (
    run.head_repository?.full_name !== repo ||
    !exactFull(run, run.head_sha, jobsFor(run))
  )
    throw new Error(
      'Missing successful full reachability on the cited attempt',
    );
  if (record !== undefined) {
    if (record !== packetRecord(process.cwd(), head, branch))
      throw new Error('Expected the identified packet record');
    const cited = citation(blobText(process.cwd(), `${head}:${record}`));
    if (
      cited.tier !== 'full' ||
      cited.id !== String(run.id) ||
      (cited.attempt && cited.attempt !== String(run.run_attempt))
    )
      throw new Error(`${record} does not cite the verified full run`);
  }
  if (head !== run.head_sha)
    checkMechanicalUpdate(run.head_sha, head, process.cwd(), branch);
  publishedHead(branch, head);
  return run.html_url;
}

// A quick PR run executes a synthetic merge. GitHub supplies its packet
// parent and PR number; the reachability job names the SHA actually executed.
function verifyQuick(branch, head, pr, record, cited) {
  const base = git('merge-base', 'origin/main', head).trim();
  if (criticalDiff(base, head) || selectRange(base, head, true).tier === 'full')
    throw new Error('This packet requires a verified full citation');
  const run = api(`actions/runs/${cited.id}`);
  if (
    run.path !== '.github/workflows/ci.yml' ||
    run.head_repository?.full_name !== repo ||
    run.head_branch !== branch ||
    run.status !== 'completed' ||
    run.conclusion !== 'success' ||
    (cited.attempt && cited.attempt !== String(run.run_attempt))
  )
    throw new Error(
      'Quick citation is not a successful CI attempt for this branch',
    );
  const tested = run.head_sha;
  const executed = /^CI quick · ([0-9a-f]{40})$/u.exec(run.display_title)?.[1];
  if (!executed || !oid.test(tested)) throw new Error('Invalid quick CI run');
  if (run.event === 'pull_request') {
    const parents = api(`git/commits/${executed}`).parents.map((p) => p.sha);
    if (
      parents.length !== 2 ||
      parents[1] !== tested ||
      !run.pull_requests.some(
        (p) =>
          p.number === pr && p.head.sha === tested && p.base.sha === parents[0],
      )
    )
      throw new Error('Quick run did not execute this PR merge');
  } else if (run.event !== 'workflow_dispatch' || executed !== tested) {
    throw new Error('Quick dispatch did not execute its packet head');
  }
  if (
    !jobsFor(run).some(
      (job) =>
        job.name === `Executed-file reachability (quick ${executed})` &&
        job.conclusion === 'success',
    )
  )
    throw new Error(
      'Missing successful quick reachability on the cited attempt',
    );
  if (tested !== head) {
    if (
      git(
        'diff',
        '--name-only',
        tested,
        head,
        '--',
        '.',
        `:(exclude,literal)${record}`,
      ).trim() ||
      git('rev-list', '--merges', `${tested}..${head}`).trim()
    )
      throw new Error('Quick citation does not cover this packet head');
    checkMechanicalUpdate(tested, head, process.cwd(), branch);
  }
  publishedHead(branch, head);
  return run.html_url;
}

function verifyCitation(branch, head, pr, allowPending = false) {
  const record = packetRecord(process.cwd(), head, branch);
  if (!record) {
    if (allowPending) return;
    throw new Error(`Queue requires a packet record for ${branch}`);
  }
  const base = git('merge-base', 'origin/main', head).trim();
  if (
    !git('diff', '--name-only', '-z', base, head, '--', `:(literal)${record}`)
  )
    throw new Error('The identified packet record is missing from the PR diff');
  const cited = citation(blobText(process.cwd(), `${head}:${record}`));
  if (cited.pending && allowPending) return;
  if (cited.tier === 'full') return remergeFull(branch, head, record);
  if (cited.tier === 'quick')
    return verifyQuick(branch, head, pr, record, cited);
  throw new Error('Queue requires a completed CI citation');
}

function queueAdmission(base, tip) {
  if (!oid.test(tip) || git('rev-parse', 'HEAD').trim() !== tip)
    throw new Error('Expected the checked-out queue head');
  if (!base) base = git('merge-base', 'origin/main', tip).trim();
  if (!oid.test(base)) throw new Error('Invalid queue base');
  let previous = base;
  const commits = git(
    'rev-list',
    '--first-parent',
    '--reverse',
    '--parents',
    `${base}..${tip}`,
  ).trim();
  for (const row of commits.split('\n')) {
    const [merge, parent, packet, ...extra] = row.split(' ');
    if (previous !== parent || !packet || extra.length)
      throw new Error('Unrecognized queue merge topology');
    const prs = api(`commits/${packet}/pulls?per_page=100`).filter(
      (p) =>
        p.state === 'open' &&
        p.base.ref === 'main' &&
        p.base.repo.full_name === repo &&
        p.head.repo?.full_name === repo &&
        p.head.sha === packet,
    );
    if (prs.length !== 1)
      throw new Error(`Expected one open PR at queued packet head ${packet}`);
    const [pr] = prs;
    verifyCitation(pr.head.ref, pr.head.sha, pr.number);
    previous = merge;
  }
  if (previous !== tip) throw new Error('Incomplete queue range');
}

if (process.argv.length > 2) {
  try {
    const [mode, ...args] = process.argv.slice(2);
    if (mode === '--remerge-full' && [2, 3].includes(args.length))
      console.log(remergeFull(...args));
    else if (
      ['--pr-citation', '--queue-citation'].includes(mode) &&
      args.length === 3
    )
      verifyCitation(
        args[0],
        args[1],
        Number(args[2]),
        mode === '--pr-citation',
      );
    else if (mode === '--queue-admission' && args.length === 2)
      queueAdmission(...args);
    else throw new Error('Invalid packet citation check arguments');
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
