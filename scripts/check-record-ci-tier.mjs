import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { git } from '../.github/scripts/ci-selection.mjs';
import { buildModeSwitch } from './build-mode.mjs';

// The repository moved from AnserBeg to rainerp-com, then to arpabove/arp, and on
// 2026-12-21 back to rainerp-com/2rain-greenfield. Run URLs under exactly those three
// addresses are valid, and rainerp-com/2rain-greenfield is the current one.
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
    /https:\/\/github\.com\/(?:arpabove\/arp|(?:AnserBeg|rainerp-com)\/2rain-greenfield)\/actions\/runs\/\d+/gu,
  ) ?? [];
const line =
  /^CI tier: (?:quick|full) https:\/\/github\.com\/(?:arpabove\/arp|(?:AnserBeg|rainerp-com)\/2rain-greenfield)\/actions\/runs\/[1-9]\d*(?:\/attempts\/[1-9]\d*)?$/gmu;
// CI-8: a lane declares `CI tier: pending quick|full` in its first commit and
// replaces it with the run URL when the run exists, so no second docs-only
// commit is needed after the first dispatch. Only a packet branch may carry the
// marker: the integrator train (candidate/*, main, a detached merge) still
// requires the real run URL.
const pendingLine = /^CI tier: pending (?:quick|full)$/gmu;
// CI-SMALL-CHANGES-1: `CI tier: pull request` is final from the first commit.
// main takes a pull request only through the merge queue, and the queue only
// with a green `CI gate`, so GitHub holds the proof and shows the run. No
// commit is needed afterwards to paste its URL. The fallback train
// (candidate/*) has no pull request and still names its run.
const pullRequestLine = /^CI tier: pull request$/gmu;
// A record that already stands on main landed through its pull request.
const onMain = (path, body) => {
  if (!main) return false;
  const held = spawnSync('git', ['show', `origin/main:${path}`], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return held.status === 0 && held.stdout === body;
};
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
  const byPullRequest = [...body.matchAll(pullRequestLine)].length;
  if (queueBranch && pending > 0) {
    console.error(
      `${path}: "CI tier: pending" is forbidden on queue branch "${branch}". Replace it with the real run URL.`,
    );
    process.exitCode = 1;
    continue;
  }
  const named = [...body.matchAll(line)].length;
  if (byPullRequest === 1 && pending === 0 && named === 0) {
    if (branch.startsWith('candidate/') && !onMain(path, body))
      report(
        `${path}: "CI tier: pull request" does not cover the train "${branch}", which has none; name the run URL`,
      );
    continue;
  }
  if (legacy.has(path)) {
    const before = new Set(runLinks(git('show', `${baseline}:${path}`)));
    if (runLinks(body).every((link) => before.has(link))) continue;
  }
  if ([...body.matchAll(line)].length + pending !== 1) {
    report(
      `${path}: expected one "CI tier: quick|full https://github.com/rainerp-com/2rain-greenfield/actions/runs/<id>" line, or "CI tier: pull request" (or "CI tier: pending quick|full" on a packet/* branch)`,
    );
  } else if (pending === 1 && !pendingAllowed) {
    report(
      `${path}: "CI tier: pending" is allowed only on a packet/* branch (this is "${branch}"); replace it with the real run URL: CI tier: <quick|full> https://github.com/rainerp-com/2rain-greenfield/actions/runs/<id>`,
    );
  }
}
