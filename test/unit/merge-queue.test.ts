import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { loadMigrations } from '../../packages/postgres-provider/src/migrations.js';

const script = (path: string) => import(pathToFileURL(resolve(path)).href);
const queueRef = 'refs/heads/gh-readonly-queue/main/pr-42-a';
const prRef = 'refs/pull/42/merge';
const direct = {
  select: { result: 'success', outputs: { tier: 'full', promote: 'false' } },
  promote: { result: 'skipped' },
  reachability: { result: 'success' },
};
const promoted = {
  select: { result: 'success', outputs: { tier: 'full', promote: 'true' } },
  promote: { result: 'success' },
  reachability: { result: 'skipped' },
};

test('the merge group event and every queue ref require full selection', async () => {
  const { isQueueRun } = await script('.github/scripts/ci-selection.mjs');
  assert.equal(
    isQueueRun('merge_group', prRef),
    true,
    'merge group requires full',
  );
  assert.equal(isQueueRun('workflow_dispatch', queueRef), true);
  assert.equal(isQueueRun('pull_request', prRef), false);
  assert.equal(
    isQueueRun('workflow_dispatch', 'refs/heads/gh-readonly-queue-copy/main/x'),
    false,
  );
});

test('CI gate accepts a successful direct run or a successful non-queue promotion', async () => {
  const { passesGate } = await script('.github/scripts/ci-gate.mjs');
  for (const tier of ['quick', 'full']) {
    const select = { result: 'success', outputs: { tier, promote: 'false' } };
    assert.equal(
      passesGate('pull_request', prRef, { ...direct, select }),
      true,
    );
  }
  assert.equal(passesGate('merge_group', queueRef, direct), true);
  assert.equal(passesGate('pull_request', prRef, promoted), true);
  const packetRef = 'refs/heads/packet/MERGE-QUEUE-1';
  assert.equal(passesGate('workflow_dispatch', packetRef, promoted), true);
  assert.equal(passesGate('pull_request', queueRef, promoted), false);
  assert.equal(passesGate('workflow_dispatch', queueRef, promoted), false);
  assert.equal(passesGate('merge_group', packetRef, promoted), false);
  for (const result of ['skipped', 'cancelled', 'failure']) {
    assert.equal(
      passesGate('pull_request', prRef, {
        ...direct,
        select: { ...direct.select, result },
      }),
      false,
    );
    assert.equal(
      passesGate('pull_request', prRef, { ...promoted, promote: { result } }),
      false,
    );
  }
  for (const result of ['success', 'failure', 'cancelled']) {
    assert.equal(
      passesGate('pull_request', prRef, { ...direct, promote: { result } }),
      false,
    );
    assert.equal(
      passesGate('pull_request', prRef, {
        ...promoted,
        reachability: { result },
      }),
      false,
    );
  }
  for (const outputs of [
    {},
    { tier: 'full' },
    { tier: 'unknown', promote: 'false' },
  ])
    assert.equal(
      passesGate('pull_request', prRef, {
        ...direct,
        select: { result: 'success', outputs },
      }),
      false,
    );
});

test('CI gate refuses incomplete reachability on an unpromoted run', async () => {
  const { passesGate } = await script('.github/scripts/ci-gate.mjs');
  for (const result of ['skipped', 'cancelled', 'failure', undefined])
    assert.equal(
      passesGate('merge_group', queueRef, {
        ...direct,
        reachability: { result },
      }),
      false,
      `CI gate admitted ${result} reachability`,
    );
});

test('CI gate refuses a quick dispatch on a queue ref', async () => {
  const { passesGate } = await script('.github/scripts/ci-gate.mjs');
  const select = {
    result: 'success',
    outputs: { tier: 'quick', promote: 'false' },
  };
  assert.equal(
    passesGate('workflow_dispatch', queueRef, { ...direct, select }),
    false,
    'quick dispatch admitted on queue ref',
  );
  assert.equal(passesGate('merge_group', prRef, { ...direct, select }), false);
});

test('CI-15: a same-repository pull request runs quick and the queue still requires full', async () => {
  const { pullRequestPlan } = await script('.github/scripts/ci-selection.mjs');
  const { passesGate } = await script('.github/scripts/ci-gate.mjs');
  const critical = { tier: 'full', reason: 'Critical diff' };
  const pr = pullRequestPlan('pull_request', false, critical);
  assert.deepEqual(
    pr,
    { tier: 'quick', files: [], reason: 'queue runs full: Critical diff' },
    'same-repo PR promoted to full',
  );
  const quick = {
    result: 'success',
    outputs: { tier: 'quick', promote: 'false' },
  };
  assert.equal(
    passesGate('pull_request', prRef, { ...direct, select: quick }),
    true,
  );
  // The queue, a fork PR (forced), and a dispatch keep the full plan.
  assert.equal(pullRequestPlan('merge_group', true, critical), critical);
  assert.equal(pullRequestPlan('pull_request', true, critical), critical);
  assert.equal(pullRequestPlan('workflow_dispatch', false, critical), critical);
  assert.equal(pullRequestPlan('push', false, critical), critical);
  assert.equal(
    passesGate('merge_group', queueRef, { ...direct, select: quick }),
    false,
    'merge group admitted quick',
  );
});

test('the train overlap check includes packet parents', async () => {
  const { sharedQueueCommit } = await script('scripts/check-merge-window.mjs');
  assert.equal(
    sharedQueueCommit(['train', 'packet'], ['queue', 'packet']),
    'packet',
  );
  assert.equal(sharedQueueCommit(['train'], ['queue']), undefined);
  assert.equal(sharedQueueCommit(['train'], []), undefined);
});

test('the loader rejects two migrations with the same ordinal', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'merge-queue-migrations-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, '0001_first.sql'), 'SELECT 1;');
  await writeFile(join(dir, '0001_second.sql'), 'SELECT 2;');
  await assert.rejects(
    loadMigrations(dir),
    /migration stream must be contiguous: expected 0002, found 0001_second\.sql/u,
    'migration stream must be contiguous',
  );
});
