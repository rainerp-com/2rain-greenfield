// postgres-suite: postgres-307 (estimate 200 s)
/**
 * HIRE-CORRECT-1, slice 2: what was recorded of a hand-over or a return is put
 * right, and stock says at every moment what the booking says. Counted by hand:
 * each unit is one of its own item, on its own shelf (IN) or out (OUT).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import { NS } from '../agent/agent-world.js';
import { pageOf } from '../helpers/booking-edges-world.js';
import {
  at,
  correctWorld,
  correctionsChange,
  preparedId,
  RENTAL,
  shown,
  spareRole,
} from '../helpers/hire-correct-world.js';

let opened: ReturnType<typeof correctWorld> | undefined;
const shared = () =>
  (opened ??= correctWorld('hire-corrections', (authored) => [
    correctionsChange(authored),
    ...spareRole(authored),
  ]));
after(async () => {
  await (await opened)?.close().catch(() => undefined);
});
const refused = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: unknown) => String((error as Error).message),
  );
const HOUR = 3_600_000;
const start = Math.floor(Date.now() / HOUR) * HOUR;
/** A moment some hours before this hour. */
const ago = (hours: number) => new Date(start - hours * HOUR).toISOString();

/** An order whose unit went out `out` hours ago and is in stock since long. */
async function outSince(code: string, out: number) {
  const w = await shared();
  const make = await w.setting(code);
  const unit = await w.stocked(make, `Loader ${code}`, ago(160));
  const [starts, ends] = [at(-1, '00:00'), at(6)];
  const rental = await w.agreedRental(make, `Rental ${code}`, starts, ends);
  const held = await w.press(rental, 'hold', {
    resourceId: unit,
    quantity: '1',
    interval: { kind: 'now', end: ends },
  });
  await w.press(rental, 'confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  await w.moveUnit(rental, 'start');
  await w.correct(rental, { start: ago(out) });
  /** Out of stock at each of these many hours ago; on the shelf otherwise. */
  const out1 = async (...hours: number[]) => {
    const moments = hours.map(ago);
    const [away, home] = [
      await w.countedAt(make.item, make.out, moments),
      await w.countedAt(make.item, make.kept, moments),
    ];
    assert.deepEqual(
      // One was put on its shelf before any of these moments.
      home.map((n, i) => 1 + n + away[i]!),
      hours.map(() => 1),
      'there is one of it at any moment',
    );
    return away;
  };
  return { w, make, unit, rental, away: out1 };
}

test('another time of a hand-over and of a return, earlier and later: stock follows at every moment', async () => {
  const { w, rental, away } = await outSince('C1', 48);
  assert.deepEqual(await away(72, 60, 48, 24, 0), [0, 0, 1, 1, 1]);
  await w.correct(rental, { start: ago(66) });
  assert.deepEqual(await away(72, 66, 60, 48, 24, 0), [0, 1, 1, 1, 1, 1]);
  await w.correct(rental, { start: ago(30) });
  assert.deepEqual(await away(66, 60, 48, 31, 30, 0), [0, 0, 0, 0, 1, 1]);
  await w.moveUnit(rental, 'return', ago(10));
  assert.deepEqual(await away(48, 30, 11, 10, 0), [0, 1, 1, 0, 0]);
  await w.correct(rental, { end: ago(20) });
  assert.deepEqual(await away(30, 21, 20, 10, 0), [1, 1, 0, 0, 0]);
  await w.correct(rental, { end: ago(5) });
  await w.correct(rental, { start: ago(50) });
  assert.deepEqual(
    await away(66, 51, 50, 48, 30, 20, 10, 6, 5, 0),
    [0, 0, 1, 1, 1, 1, 1, 1, 0, 0],
  );
  const [use, ...others] = await w.recorded(rental);
  assert.deepEqual(
    [use!.from.toISOString(), use!.until!.toISOString(), others.length],
    [ago(50), ago(5), 0],
  );
});

test('a hand-over that never happened leaves the unit on its shelf and the booking confirmed, and it can be handed over later', async () => {
  const { w, rental, away } = await outSince('C2', 40);
  await w.correct(rental, { start: ago(44) });
  const undone = await w.correct(rental, { takeBack: true });
  assert.equal(undone.state, 'confirmed');
  assert.deepEqual(await away(44, 40, 20, 0), [0, 0, 0, 0]);
  assert.deepEqual(await w.recorded(rental), []);
  // Before the one that never was: what stands of it in stock is in between.
  await w.moveUnit(rental, 'start');
  await w.correct(rental, { start: ago(60) });
  assert.deepEqual(await away(61, 60, 44, 40, 20, 0), [0, 1, 1, 1, 1, 1]);
  const back = await w.moveUnit(rental, 'return');
  assert.equal(back.state, 'returned');
  assert.equal((await w.recorded(rental)).length, 1);
});

test('a return that never happened leaves the unit out; it comes back later, or earlier than was pressed; then the hand-over can go too', async () => {
  const { w, rental, away } = await outSince('C3', 40);
  await w.moveUnit(rental, 'return', ago(20));
  const undone = await w.correct(rental, { takeBack: true });
  assert.equal(undone.state, 'inUse');
  assert.deepEqual(await away(41, 40, 20, 0), [0, 1, 1, 1]);
  await w.moveUnit(rental, 'return', ago(30));
  assert.deepEqual(await away(40, 31, 30, 20, 0), [1, 1, 0, 0, 0]);
  await w.correct(rental, { takeBack: true });
  const never = await w.correct(rental, { takeBack: true });
  assert.equal(never.state, 'confirmed');
  assert.deepEqual(await away(40, 31, 30, 20, 0), [0, 0, 0, 0, 0]);
});

const TASK = {
  handOver: 'unit_correct_hand_over',
  back: 'unit_correct_return',
  never: 'unit_never_happened',
} as const;
const reasonOf = (task: keyof typeof TASK) =>
  `${NS}:input.${RENTAL}_${TASK[task]}_reason`;

test('on the page: the recorded time is filled in, the review says what changes in words, and nothing happens before the yes', async () => {
  const { w, rental, away } = await outSince('C4', 48);
  const page = pageOf(w.world, RENTAL, rental);
  const shownAt = async (hours: number) =>
    shown(await w.wall(new Date(ago(hours))));
  const form = await page.post(TASK.handOver);
  assert.ok(
    form.includes(
      `name="bookingWhen" value="${await w.wall(new Date(ago(48)))}"`,
    ),
    form,
  );
  const same = await page.post(TASK.handOver, {
    taskStage: 'prepare',
    bookingWhen: await w.wall(new Date(ago(48))),
    [reasonOf('handOver')]: 'Typed wrongly',
  });
  assert.match(same, /is what is recorded already/u, same);
  const review = await page.post(TASK.handOver, {
    taskStage: 'prepare',
    bookingWhen: await w.wall(new Date(ago(60))),
    [reasonOf('handOver')]: 'Typed wrongly',
  });
  for (const words of [
    `Loader C4 was handed over on ${await shownAt(60)}, not on ${await shownAt(48)}.`,
    `Stock counts 1 EA of Item SKU-C4 as out, at Place OUT-C4 and no longer at Place IN-C4, from ${await shownAt(60)} until ${await shownAt(48)}.`,
  ])
    assert.ok(review.includes(words), `${words}\n${review}`);
  assert.deepEqual(await away(60, 48), [0, 1]);
  const confirm = { taskStage: 'confirm', preparedId: preparedId(review) };
  assert.match(await page.post(TASK.handOver, confirm), /data-task-result/u);
  assert.deepEqual(await away(61, 60, 48, 0), [0, 1, 1, 1]);
  const { revision } = await w.booking(rental);
  await page.post(TASK.handOver, confirm);
  assert.equal((await w.booking(rental)).revision, revision);

  const never = pageOf(w.world, RENTAL, rental);
  const undo = await never.post(TASK.never, {
    taskStage: 'prepare',
    [reasonOf('never')]: 'Wrong order',
  });
  for (const words of [
    `The hand-over of Loader C4 on ${await shownAt(60)} never happened.`,
    'can be handed over later',
    'as back where it is kept, at Place IN-C4 and no longer at Place OUT-C4',
  ])
    assert.ok(undo.includes(words), `${words}\n${undo}`);
  assert.match(
    await never.post(TASK.never, {
      taskStage: 'confirm',
      preparedId: preparedId(undo),
    }),
    /data-task-result/u,
  );
  assert.equal((await w.booking(rental)).state, 'confirmed');
  assert.deepEqual(await away(60, 48, 0), [0, 0, 0]);
});

test('the same press twice corrects once; of two people one wins; a press without its stock is refused, whole', async () => {
  const { w, rental, away } = await outSince('C5', 48);
  const before = await w.booking(rental);
  assert.match(
    await refused(w.correct(rental, { start: ago(50) }, { unreviewed: true })),
    /stockReviewRequired/u,
  );
  const key = randomUUID();
  const both = await Promise.allSettled([
    w.correct(rental, { start: ago(50) }, { key }),
    w.correct(rental, { start: ago(50) }, { key }),
    w.correct(rental, { takeBack: true }),
  ]);
  assert.ok(
    both.some((one) => one.status === 'fulfilled'),
    JSON.stringify(both),
  );
  const after = await w.booking(rental);
  assert.equal(
    after.revision,
    before.revision + 1,
    'more than one came through',
  );
  assert.deepEqual(
    await away(51, 50, 48, 0),
    after.state === 'confirmed' ? [0, 0, 0, 0] : [0, 1, 1, 1],
  );
});

test('another order that had the unit since is named, and the return stays', async () => {
  const { w, make, unit, rental, away } = await outSince('C6', 48);
  await w.moveUnit(rental, 'return', ago(30));
  const ends = at(2);
  const other = await w.agreedRental(make, 'Other C6', at(-1, '00:00'), ends);
  const held = await w.press(other, 'hold', {
    resourceId: unit,
    quantity: '1',
    interval: { kind: 'now', end: ends },
  });
  await w.press(other, 'confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  await w.moveUnit(other, 'start');
  await w.moveUnit(other, 'return');
  const now = new Date(Date.now()).toISOString();
  for (const what of [{ takeBack: true }, { end: now }] as const)
    assert.match(
      await refused(w.correct(rental, what)),
      /historicalOverlap|capacityTaken|stockShortThen/u,
    );
  const page = pageOf(w.world, RENTAL, rental);
  const told = await page.post(TASK.never, {
    taskStage: 'prepare',
    [reasonOf('never')]: 'Wrong unit',
  });
  assert.match(
    told,
    /Loader C6 was out for somebody else then: Rental orders Other C6, from/u,
    told,
  );
  assert.equal((await w.booking(rental)).state, 'returned');
  assert.deepEqual(await away(40, 31, 30, 0), [1, 1, 0, 0]);
  // Up to the moment the other one took it, it may have been out.
  await w.correct(rental, { end: ago(2) });
  assert.deepEqual(await away(30, 3, 2, 0), [1, 1, 0, 0]);
});

test('the one that came back was used up since: taking its return back is refused, and neither the booking nor stock moves', async () => {
  const { w, make, rental, away } = await outSince('C7', 48);
  await w.moveUnit(rental, 'return', ago(30));
  // Taken off the shelf now, by a count.
  await w.takenAway(make.item, make.kept, new Date().toISOString());
  const before = await w.booking(rental);
  assert.match(
    await refused(w.correct(rental, { takeBack: true })),
    /stockShortThen/u,
  );
  // Out longer, but back before it was used up: that still adds up.
  await w.correct(rental, { end: ago(3) });
  assert.match(
    await refused(w.correct(rental, { end: new Date().toISOString() })),
    /stockShortThen/u,
  );
  assert.deepEqual(
    [(await w.booking(rental)).revision, (await w.booking(rental)).state],
    [before.revision + 1, 'returned'],
  );
  assert.deepEqual(await away(49, 30, 4, 3, 0), [0, 1, 1, 0, 0]);
});
