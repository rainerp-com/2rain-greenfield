/**
 * CHECKOUT-RETRY-1: every checkout in the workflows has a time limit, exactly
 * one retry with the same inputs from an empty folder, and a proof of the
 * commit. The workflows are read with their anchors written out, and the two
 * shell blocks run here for real. That GitHub ends a hanging step at its limit
 * is seen only on a real run (the packet record).
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { expandWorkflowAnchors } from '../helpers/workflow-anchors.js';

const PINNED = 'actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4';
const FAILED = "steps.checkout.outcome != 'success'";
const DIRECTORY = '.github/workflows/';
/** Minutes: five times the slowest normal checkout (12 s and 67 s) or more. */
const LIMIT = { one: '2', whole: '6' };

interface Step {
  readonly at: string;
  readonly text: string;
}
const key = (step: Step | undefined, name: string) =>
  new RegExp(`^ {6}(?:- | {2})${name}: (.+)$`, 'mu').exec(
    step?.text ?? '',
  )?.[1];
const block = (step: Step | undefined, name: string) =>
  new RegExp(`^ {8}${name}:(?: \\|)?\\n((?: {10}.*(?:\\n|$))+)`, 'mu')
    .exec(step?.text ?? '')?.[1]
    ?.trimEnd();

/** The steps of every job of every workflow, comments left out. */
const jobs = readdirSync(DIRECTORY)
  .filter((file) => /\.ya?ml$/u.test(file))
  .flatMap((file) => {
    const text = expandWorkflowAnchors(readFileSync(DIRECTORY + file, 'utf8'));
    return text
      .slice(text.indexOf('\njobs:\n'))
      .split(/\n(?= {2}[a-z][\w-]*:\n)/u)
      .slice(1)
      .map((job) => {
        const at = `${file} ${/[\w-]+/u.exec(job)![0]}`;
        const steps = job
          .replace(/^ {0,8}#.*\n/gmu, '')
          .split(/\n(?= {6}- )/u)
          .slice(1)
          .map((step): Step => ({ at, text: step }));
        return { at, steps };
      });
  });
const checkouts = jobs.flatMap(({ steps }) =>
  steps.flatMap((step, index) =>
    key(step, 'id') === 'checkout' ? [steps.slice(index, index + 4)] : [],
  ),
);

test('every checkout has a limit and one retry with the same inputs', () => {
  // The files' own text, so a checkout the reader above misses is counted too.
  const used = jobs.flatMap(({ steps }) =>
    steps.filter(({ text }) => /actions\/checkout\b/u.test(text)),
  );
  assert.ok(checkouts.length >= 49, 'the workflows are not read');
  assert.equal(used.length, checkouts.length * 2, 'a checkout stands alone');
  for (const [first, empty, again] of checkouts) {
    const at = first!.at;
    const inputs = block(first, 'with');
    const limit = /^ {10}fetch-depth: 0$/mu.test(inputs ?? '')
      ? LIMIT.whole
      : LIMIT.one;
    assert.equal(key(first, 'uses'), PINNED, at);
    assert.equal(key(first, 'if'), undefined, at);
    assert.equal(key(first, 'timeout-minutes'), limit, `${at}: no limit`);
    assert.equal(key(first, 'continue-on-error'), 'true', at);
    assert.ok(inputs, at);
    assert.equal(key(empty, 'if'), FAILED, `${at}: the folder is not emptied`);
    assert.match(empty!.text, /-mindepth 1 -delete/u, `${at}: files stay`);
    assert.equal(key(again, 'uses'), PINNED, `${at}: no second checkout`);
    assert.equal(key(again, 'if'), FAILED, at);
    assert.equal(key(again, 'timeout-minutes'), limit, at);
    assert.equal(
      block(again, 'with'),
      inputs,
      `${at}: retry with other inputs`,
    );
  }
});

test('every job proves the commit it asked for, whichever checkout succeeded', () => {
  for (const [first, , , prove] of checkouts) {
    const at = first!.at;
    const ref = /^ {10}ref: (.+)$/mu.exec(block(first, 'with') ?? '')?.[1];
    assert.match(prove?.text ?? '', /git rev-parse HEAD/u, `${at}: no proof`);
    assert.equal(key(prove, 'if'), undefined, at);
    assert.equal(
      block(prove, 'env')?.trim(),
      `WANTED: ${ref ?? '${{ github.sha }}'}`,
      `${at}: the proof asks for another commit`,
    );
  }
});

test('no step but a first checkout may fail and go on', () => {
  for (const { at, steps } of jobs)
    for (const step of steps)
      if (step.text.includes('continue-on-error'))
        assert.equal(key(step, 'id'), 'checkout', `${at}: a red step may pass`);
  // Nor a whole job, nor a comment that a reader could take for a setting.
  for (const file of readdirSync(DIRECTORY))
    assert.doesNotMatch(
      readFileSync(DIRECTORY + file, 'utf8'),
      /^ {0,4}continue-on-error/mu,
      `${file}: a red job may pass`,
    );
});

const script = (step: Step | undefined) =>
  block(step, 'run')!.replace(/^ {10}/gmu, '');
function scratch(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'checkout-retry-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

test('the folder is empty before the retry, a git left behind is ended, and the summary says so', async (t) => {
  const blocks = new Set(checkouts.map(([, empty]) => script(empty)));
  assert.equal(blocks.size, 1);
  const home = scratch(t);
  const folder = join(home, 'work');
  const summary = join(home, 'summary');
  mkdirSync(join(folder, '.git/objects'), { recursive: true });
  writeFileSync(join(folder, '.git/shallow.lock'), '');
  writeFileSync(join(folder, 'half made.txt'), '');
  // A stand-in for the download that hangs. `pkill` is replaced by one that
  // looks only below this test: other git processes here are not ours.
  copyFileSync('/bin/sleep', join(home, 'git-remote-http'));
  execFileSync('chmod', ['755', join(home, 'git-remote-http')]);
  const left = spawn(join(home, 'git-remote-http'), ['60']);
  const ended = new Promise((done) => left.once('exit', (_, by) => done(by)));
  writeFileSync(
    join(home, 'pkill'),
    `#!/bin/bash\nexec "${execFileSync('which', ['pkill'], { encoding: 'utf8' }).trim()}" -P ${process.pid} "$@"\n`,
    { mode: 0o755 },
  );
  const run = () =>
    spawnSync('bash', ['-eo', 'pipefail', '-c', script(checkouts[0]![1])], {
      cwd: folder,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${home}:${process.env.PATH ?? ''}`,
        GITHUB_WORKSPACE: folder,
        GITHUB_STEP_SUMMARY: summary,
        JOB: 'quality',
      },
    });
  const done = run();
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(readdirSync(folder), []);
  assert.equal(await ended, 'SIGKILL');
  assert.match(
    readFileSync(summary, 'utf8'),
    /^Second checkout used: .*`quality`/u,
  );
  // No git left behind and an empty folder: no fault either.
  assert.equal(run().status, 0);
});

test('the proof accepts the commit asked for and refuses every other', (t) => {
  const home = scratch(t);
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
      { cwd: home, encoding: 'utf8' },
    ).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'one');
  const one = git('rev-parse', 'HEAD');
  git('commit', '-q', '--allow-empty', '-m', 'two');
  const two = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/packet/A', two);
  git('update-ref', 'refs/remotes/origin/old', one);
  git('tag', '-a', 'v2', '-m', 'v2');
  const prove = (body: string, wanted: string, cwd = home) =>
    spawnSync('bash', ['-eo', 'pipefail', '-c', body], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        WANTED: wanted,
        GIT_CEILING_DIRECTORIES: tmpdir(),
      },
    }).status === 0;
  for (const body of new Set(checkouts.map(([, , , step]) => script(step)))) {
    assert.ok(prove(body, two));
    assert.ok(!prove(body, one), 'another commit is accepted');
    assert.ok(!prove(body, ''), 'no commit is accepted');
    assert.ok(!prove(body, two, scratch(t)), 'an empty folder is accepted');
  }
  // evidence.yml alone may be dispatched on a branch or a tag.
  const named = checkouts
    .filter(([first]) => /\binputs\.ref\b/u.test(first!.text))
    .map(([, , , step]) => script(step));
  assert.equal(named.length, 3);
  for (const body of named) {
    for (const name of [
      'packet/A',
      'refs/heads/packet/A',
      'v2',
      'refs/tags/v2',
    ])
      assert.ok(prove(body, name), name);
    for (const name of ['old', 'absent']) assert.ok(!prove(body, name), name);
  }
});
