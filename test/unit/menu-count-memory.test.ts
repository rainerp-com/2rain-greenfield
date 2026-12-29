/**
 * MENU-COUNT-1: how long the numbers of a menu are shown again, for whom, and
 * how many are counted at once for everybody together.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MENU_COUNTS_YOUNG_MS,
  MenuCountMemory,
  Turns,
} from '../../apps/web/src/menu-count.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

const view = (more: object = {}) =>
  ({
    tenantId: 't',
    environmentId: 'e',
    principalId: 'ana',
    release: { contentHash: 'one' },
    pointer: { fence: 1 },
    entryPolicyVersion: '7',
    ...more,
  }) as unknown as RequestRuntimeView;
const COUNTS = { jobs: { text: '3', full: '3' } };
const memory = () => {
  let now = 1_000;
  const kept = new MenuCountMemory(() => now);
  return { kept, later: (ms: number) => (now += ms) };
};

test('numbers are shown again for twenty seconds, with their age', () => {
  const { kept, later } = memory();
  assert.equal(kept.recall(view(), 's', 'a'), null);
  const keep = kept.asking(view(), 's', 'a');
  // They are as old as the question, not as the answer.
  later(1_500);
  keep(COUNTS);
  assert.deepEqual(kept.recall(view(), 's', 'a'), {
    age: 1_500,
    counts: COUNTS,
  });
  later(MENU_COUNTS_YOUNG_MS - 1_501);
  assert.ok(kept.recall(view(), 's', 'a'));
  later(1);
  assert.equal(kept.recall(view(), 's', 'a'), null);
});

test('another person, sign-in, company, design or right finds nothing, and coming back neither', () => {
  const others: [string, RequestRuntimeView, string, string | null][] = [
    ['sign-in', view(), 's2', 'a'],
    ['company', view(), 's', 'b'],
    ['no company', view(), 's', null],
    ['design', view({ release: { contentHash: 'two' } }), 's', 'a'],
    ['right', view({ entryPolicyVersion: '8' }), 's', 'a'],
  ];
  for (const [what, seen, session, company] of others) {
    const { kept } = memory();
    kept.asking(view(), 's', 'a')(COUNTS);
    assert.equal(kept.recall(seen, session, company), null, what);
    assert.equal(kept.recall(view(), 's', 'a'), null, `back from ${what}`);
  }
  const { kept } = memory();
  kept.asking(view(), 's', 'a')(COUNTS);
  assert.equal(kept.recall(view({ principalId: 'ben' }), 's3', 'a'), null);
  assert.ok(kept.recall(view(), 's', 'a'), 'Ben took the numbers of Ana');
});

test('a press takes them away, from every window, and what was being counted beside it is not kept', () => {
  const { kept } = memory();
  kept.asking(view(), 'phone', 'a')(COUNTS);
  kept.recall(view(), 'desk', 'a');
  kept.asking(view(), 'desk', 'a')(COUNTS);
  kept.pressed('phone');
  assert.equal(kept.recall(view(), 'desk', 'a'), null);
  const keep = kept.asking(view(), 'desk', 'a');
  kept.pressed('desk');
  keep(COUNTS);
  assert.equal(kept.recall(view(), 'desk', 'a'), null);
  // A press of somebody nobody knows yet touches nobody.
  kept.asking(view(), 'desk', 'a')(COUNTS);
  kept.pressed('nobody');
  assert.ok(kept.recall(view(), 'desk', 'a'));
});

test('no more at once than said, in the order they came, and a fault frees its place', async () => {
  const turns = new Turns(2);
  const began: number[] = [];
  const ends: (() => void)[] = [];
  let most = 0;
  let running = 0;
  const piece = (n: number, wanted = true) =>
    turns.take(
      () => wanted,
      async () => {
        began.push(n);
        most = Math.max(most, ++running);
        await new Promise<void>((end) => ends.push(end));
        running -= 1;
        if (n === 1) throw new Error('fault');
        return n;
      },
    );
  const all = Promise.allSettled([
    piece(0),
    piece(1),
    piece(2),
    piece(3, false),
    piece(4),
  ]);
  for (let turn = 0; turn < 4; turn++) {
    await new Promise((next) => setImmediate(next));
    ends.shift()?.();
  }
  await new Promise((next) => setImmediate(next));
  ends.shift()?.();
  const answers = await all;
  assert.equal(most, 2);
  assert.deepEqual(began, [0, 1, 2, 4], 'an answer nobody waits for');
  assert.deepEqual(
    answers.map((one) => (one.status === 'fulfilled' ? one.value : 'fault')),
    [0, 'fault', 2, null, 4],
  );
});
