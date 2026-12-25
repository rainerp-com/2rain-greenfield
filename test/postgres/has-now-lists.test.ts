// postgres-suite: postgres-437 (estimate 235 s)
/**
 * HAS-NOW-1 beside STEPS-1 (BATCH-263): a record ends by an action that does a
 * list of steps. Where the job stands that the list also moves decides whether
 * the action is named, and the list that clocks its person out is not refused
 * for that very clock.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import {
  hasNowWorld,
  holders,
  JOB,
  RENTAL,
  TRAILER,
  type HasNowWorld,
} from '../helpers/has-now-world.js';

let opened: Promise<HasNowWorld> | undefined;
const shared = () => (opened ??= hasNowWorld('has-now-lists'));
after(async () => {
  await (await opened)?.close().catch(() => undefined);
});
const refusal = async (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
/** A rental on site with its loader out. */
async function onSite(w: HasNowWorld, named = true) {
  const unit = await w.trailer();
  const { id, job } = await w.rental(unit, named);
  const act = async (action: string) =>
    w.confirm(RENTAL, action, await w.review(RENTAL, id, action));
  await act('start');
  await w.move(RENTAL, id, 'go_to_site');
  return { unit, id, job, act, abandon: () => w.move(RENTAL, id, 'abandon') };
}

test('a way back that also moves the job is named while the job can still be moved', async () => {
  const w = await shared();
  const on = await onSite(w);
  assert.deepEqual((await w.now(RENTAL, on.id)).links, {
    [`northstar.app:relation.${RENTAL}_loader`]: `northstar.app:state.${TRAILER}_out`,
    [`northstar.app:relation.${RENTAL}_job`]: `northstar.app:state.${JOB}_planned`,
  });
  const refused = await refusal(on.abandon());
  assert.equal(
    await w.state(RENTAL, on.id),
    'on_site',
    'the rental ended in silence with its loader out, though Wrap up is there',
  );
  assert.equal(
    refused?.message,
    'Abandon cannot go ahead while this record still has what Start took. Press Wrap up first: it gives it back. Nothing was changed.',
  );
  await on.act('wrap_up');
  assert.equal(await w.state(RENTAL, on.id), 'closed');
  assert.equal(await w.state(JOB, on.job), 'done');
  assert.deepEqual(holders(await w.now(TRAILER, on.unit)), []);
  assert.equal(await w.state(TRAILER, on.unit), 'available');

  // It names no job: Wrap up cannot be pressed, so nobody is sent there.
  const none = await onSite(w, false);
  assert.equal(
    await refusal(none.abandon()),
    null,
    'a rental without a job is told to press an action that needs one',
  );
});

test('a list that gives back, moves the job, stops the clock and closes works in one press', async () => {
  const w = await shared();
  const { time } = w;
  const on = await onSite(w);
  const own = await time.clockIn(time.ana, RENTAL, on.id);
  const other = await time.clockIn(time.ben, RENTAL, on.id);
  assert.deepEqual(
    (await w.now(RENTAL, on.id)).has
      .filter((one) => one.source === 'clock')
      .map((one) => [one.held.recordId, one.mine ?? false])
      .sort(),
    [
      [time.ana.worker, true],
      [time.ben.worker, false],
    ].sort(),
  );
  // Somebody else's clock still counts, once, and the review says so before
  // there is anything to say yes to; Wrap up stops nobody's.
  const reviewed = await w.review(RENTAL, on.id, 'sign_off');
  assert.equal(reviewed.grant, undefined);
  assert.match(
    String((reviewed.review.stopped as Error | undefined)?.message),
    /while someone is still clocked in on this record/u,
    'the rental closed while somebody else is clocked in on it',
  );
  await time.clockOut(time.ben, RENTAL, on.id, String(other.entryId), 1);
  assert.match(
    String((await refusal(on.act('wrap_up')))?.message),
    /while someone is still clocked in on this record/u,
  );
  assert.equal(await w.state(JOB, on.job), 'planned');
  await on.act('sign_off');
  assert.equal(await w.state(RENTAL, on.id), 'closed');
  assert.equal(await w.state(JOB, on.job), 'done');
  assert.equal(await w.state(TRAILER, on.unit), 'available');
  assert.deepEqual((await w.now(RENTAL, on.id)).has, []);
  const { rows } = await w.admin.query<{ state: string }>(
    'SELECT state FROM platform.time_entry_heads WHERE entry_id = $1',
    [String(own.entryId)],
  );
  assert.deepEqual(rows, [{ state: 'closed' }]);
  await time.settle();
});
