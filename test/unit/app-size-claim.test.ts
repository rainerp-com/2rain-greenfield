/** APP-SIZE-1, cure 3: a worker's hold on a review it is preparing. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { holdReviewClaim } from '../../packages/postgres-provider/src/review-claim.js';

function clock() {
  let tick: () => void = () => undefined;
  const state = { stopped: false };
  return {
    state,
    pass: async () => {
      if (!state.stopped) tick();
      await new Promise((resolve) => setImmediate(resolve));
    },
    repeat: (run: () => void) => {
      tick = run;
      return () => {
        state.stopped = true;
      };
    },
  };
}

test('a claim is renewed while the work goes on, and not once it is over', async () => {
  const time = clock();
  let asked = 0;
  const claim = holdReviewClaim(async () => {
    asked += 1;
    return true;
  }, time.repeat);
  await time.pass();
  await time.pass();
  assert.equal(asked, 2);
  assert.equal(await claim.held(), true);
  await claim.release();
  await time.pass();
  assert.equal(asked, 3);
});

test('a claim that is gone stays gone, whatever is answered later', async () => {
  const time = clock();
  const answers = [true, false, true];
  const claim = holdReviewClaim(
    async () => answers.shift() ?? true,
    time.repeat,
  );
  await time.pass();
  assert.equal(await claim.held(), false);
  assert.equal(await claim.held(), false);
  assert.equal(answers.length, 1, 'it was asked for again');
});

test('the end waits for the renewal that is under way; one that could not be asked decides nothing', async () => {
  const time = clock();
  let answer: (held: boolean) => void = () => undefined;
  const claim = holdReviewClaim(
    () => new Promise<boolean>((resolve) => (answer = resolve)),
    time.repeat,
  );
  await time.pass();
  let over = false;
  const release = claim.release().then(() => (over = true));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(over, false, 'marked beside a renewal');
  answer(true);
  await release;

  let failing = true;
  const other = holdReviewClaim(async () => {
    if (failing) throw new Error('connection lost');
    return true;
  }, clock().repeat);
  await assert.rejects(other.held(), /connection lost/u);
  failing = false;
  assert.equal(await other.held(), true);
});
