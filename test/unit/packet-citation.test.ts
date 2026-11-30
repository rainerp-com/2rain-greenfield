import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';

const checker = resolve('scripts/check-record-ci-tier.mjs');
const wrapper = resolve('scripts/remerge-packet.sh');
const repo = 'rainerp-com/2rain-greenfield';
const branch = 'packet/EXAMPLE';
const record = 'docs/execution/packets/EXAMPLE.md';

function fixture(t: TestContext, tier: string) {
  const dir = mkdtempSync(join(tmpdir(), 'packet-citation-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const write = (path: string, value: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), value);
  };
  const commit = (message: string) => {
    git('add', '--', '.');
    git('commit', '-qm', message);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-qb', 'main');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'fixture');
  write(
    'AGENTS.md',
    '<!-- critical-pathspecs -->\n`db/migrations/**`\n<!-- end-critical-pathspecs -->\n',
  );
  write('test/unit/thing.test.ts', '// covered test\n');
  const base = commit('main');
  git('update-ref', 'refs/remotes/origin/main', base);
  git('checkout', '-qb', branch);
  write(
    record,
    `CI tier: ${tier} https://github.com/${repo}/actions/runs/123\n`,
  );
  const tested = commit('packet change and record');
  const run = {
    id: 123,
    head_repository: { full_name: repo },
    head_branch: branch,
    display_title: `CI ${tier} · ${tested}`,
    head_sha: tested,
    conclusion: 'success',
    status: 'completed',
    event: 'workflow_dispatch',
    path: '.github/workflows/ci.yml',
    run_attempt: 2,
    html_url: `https://github.com/${repo}/actions/runs/123`,
  };
  const ref = {
    ref: `refs/heads/${branch}`,
    object: { type: 'commit', sha: tested },
  };
  const jobs = [
    {
      jobs: [
        {
          name: `Executed-file reachability (${tier} ${tested})`,
          conclusion: 'success',
        },
      ],
    },
  ];
  const pr = {
    state: 'open',
    number: 7,
    head: { ref: branch, sha: tested, repo: { full_name: repo } },
    base: { ref: 'main', repo: { full_name: repo } },
  };
  const responses: Record<string, unknown> = {
    [`git/ref/heads/${branch}`]: ref,
    'actions/runs/123': run,
    'actions/runs/123/attempts/2/jobs?per_page=100': jobs,
    [`actions/workflows/ci.yml/runs?branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=100&page=1`]:
      { workflow_runs: [run] },
  };
  const bin = mkdtempSync(join(tmpdir(), 'packet-api-'));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(
    join(bin, 'gh'),
    `#!/usr/bin/env node
const key = process.argv.at(-1).split('repos/${repo}/')[1];
const data = JSON.parse(process.env.FIXTURE_API);
if (!Object.hasOwn(data, key)) throw new Error('Unexpected API call: ' + key);
console.log(JSON.stringify(data[key]));
`,
    { mode: 0o755 },
  );
  const execute = (exe: string, args: string[]) =>
    spawnSync(exe, args, {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: bin + ':' + process.env.PATH,
        FIXTURE_API: JSON.stringify(responses),
      },
    });
  const check = (...args: string[]) =>
    execute(process.execPath, [checker, ...args]);
  const ready = () =>
    execute('bash', [
      '-ec',
      'source "$1"; root=$2; branch=$3; published=$4; pr=7; authenticate_ready; echo REQUEUE_READY',
      'bash',
      wrapper,
      resolve('.'),
      branch,
      ref.object.sha,
    ]);
  const group = (packet: string) => {
    git('checkout', '-q', '--detach', base);
    git('merge', '-q', '--no-ff', '--no-edit', packet);
    responses[`commits/${packet}/pulls?per_page=100`] = [pr];
    return git('rev-parse', 'HEAD');
  };
  return {
    git,
    write,
    commit,
    base,
    tested,
    run,
    ref,
    pr,
    responses,
    ready,
    group,
    check,
  };
}

test('requeue readiness authenticates quick evidence and enforces full when owed', (t) => {
  const f = fixture(t, 'quick');
  const good = f.ready();
  assert.equal(good.status, 0, good.stderr);
  for (const override of [
    { conclusion: 'failure' },
    { head_branch: 'packet/OTHER' },
    { run_attempt: 3 },
  ]) {
    const saved = { ...f.run };
    Object.assign(f.run, override);
    const bad = f.ready();
    assert.notEqual(bad.status, 0);
    assert.doesNotMatch(bad.stdout, /REQUEUE_READY/u);
    Object.assign(f.run, saved);
  }
  f.git('rm', 'test/unit/thing.test.ts');
  f.ref.object.sha = f.commit('remove covered test');
  const insufficient = f.ready();
  assert.match(insufficient.stderr, /requires a verified full citation/u);
  assert.doesNotMatch(insufficient.stdout, /REQUEUE_READY/u);
});

test('merge-group admission uses the open PR head and rejects a stale full after a test deletion', (t) => {
  const f = fixture(t, 'full');
  const good = f.check('--queue-admission', f.base, f.group(f.tested));
  assert.equal(good.status, 0, good.stderr);
  f.git('checkout', '-q', branch);
  f.git('rm', 'test/unit/thing.test.ts');
  const edited = f.commit('delete a covered test after full');
  f.ref.object.sha = edited;
  const group = f.group(edited);
  assert.match(
    f.check('--queue-admission', f.base, group).stderr,
    /Expected one open PR/u,
  );
  f.pr.head.sha = edited;
  const bad = f.check('--queue-admission', f.base, group);
  assert.match(bad.stderr, /Non-mechanical change.*test\/unit\/thing.test.ts/u);
  assert.notEqual(bad.status, 0);
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    workflow,
    /if: github.event_name == 'merge_group' \|\| startsWith\(github.ref, 'refs\/heads\/gh-readonly-queue\/'\)[\s\S]*?--queue-admission "\$QUEUE_BASE" "\$GITHUB_SHA"/u,
  );
});

test('standalone full verification rejects an obsolete published head', (t) => {
  const f = fixture(t, 'full');
  assert.equal(f.check('--remerge-full', branch, f.tested, record).status, 0);
  f.ref.object.sha = f.base;
  assert.match(
    f.check('--remerge-full', branch, f.tested, record).stderr,
    /Published head .* differs/u,
  );
});

test('remerge shell operations disable worktree hooks', () => {
  execFileSync('bash', ['test/unit/remerge-packet.test.sh']);
});
