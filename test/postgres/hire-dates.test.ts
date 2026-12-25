// postgres-suite: postgres-292 (estimate 310 s)
/**
 * HIRE-CORRECT-1, slice 1: "Change dates" on the record that carries the
 * booking. Prices worked out by hand: a day is 100.00 and each order has one
 * delivery of 25.00, so 2 days are 225.00, 3 days 325.00 and 1 day 125.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import { pageOf } from '../helpers/booking-edges-world.js';
import {
  at,
  correctWorld,
  preparedId,
  RENTAL,
  shown,
  typed,
} from '../helpers/hire-correct-world.js';

let opened: ReturnType<typeof correctWorld> | undefined;
const shared = () =>
  (opened ??= correctWorld('hire-dates').then(async (w) => {
    await w.publishPrices();
    return w;
  }));
after(async () => {
  await (await opened)?.close().catch(() => undefined);
});
const refused = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: unknown) => String((error as Error).message),
  );
const DATES = 'unit_change_dates';

/** A confirmed booking of one unit, from day `from` to day `until`. */
async function hired(code: string, from: number, until: number) {
  const w = await shared();
  const make = await w.setting(code);
  const unit = (await make.unit(`Loader ${code}`)).recordId;
  const [starts, ends] = [at(from), at(until)];
  const rental = await w.agreedRental(make, `Rental ${code}`, starts, ends);
  const booked = await w.book(rental, unit, starts, ends);
  return { w, make, unit, rental, starts, ends, booked };
}

test('longer and shorter: the page opens with the booked dates, shows the price before the yes, and booking and order change together', async () => {
  const { w, rental, starts, ends } = await hired('H1', 10, 12);
  const page = pageOf(w.world, RENTAL, rental);
  const form = await page.post(DATES);
  assert.match(form, new RegExp(`:start" value="${starts}"`, 'u'), form);
  assert.match(form, new RegExp(`:end" value="${ends}"`, 'u'));
  const same = await page.post(DATES, typed(starts, ends));
  assert.match(same, /is booked for these dates already/u, same);

  const later = at(13);
  const review = await page.post(DATES, typed(starts, later));
  for (const words of [
    `The booking of Loader H1 changes from ${shown(starts)} to ${shown(ends)} to ${shown(starts)} to ${shown(later)}.`,
    `“Ends at” of this Rental orders changes with it, to ${shown(later)}.`,
    'CAD 325.00 before tax. For the dates now: CAD 225.00.',
  ])
    assert.ok(review.includes(words), `${words}\n${review}`);
  // Nothing before the yes.
  assert.deepEqual(await w.booked(rental), [starts, ends]);
  assert.deepEqual(await w.dates(rental), [starts, ends]);
  const confirm = { taskStage: 'confirm', preparedId: preparedId(review) };
  const done = await page.post(DATES, confirm);
  assert.match(done, /data-task-result/u, done);
  assert.deepEqual(await w.booked(rental), [starts, later]);
  assert.deepEqual(await w.dates(rental), [starts, later]);
  const { revision } = await w.booking(rental);
  await page.post(DATES, confirm);
  assert.equal((await w.booking(rental)).revision, revision, 'moved twice');

  const sooner = at(11);
  const shorter = await pageOf(w.world, RENTAL, rental).post(
    DATES,
    typed(starts, sooner),
  );
  assert.ok(
    shorter.includes('CAD 125.00 before tax. For the dates now: CAD 325.00.'),
    shorter,
  );
});

test('another booking in the way is named and refused; one made after the review is refused too, and neither the booking nor the order moves', async () => {
  const { w, make, unit, rental, starts, ends } = await hired('H2', 20, 22);
  const other = await w.agreedRental(make, 'Next one', at(24), at(26));
  await w.book(other, unit, at(24), at(26));
  const page = pageOf(w.world, RENTAL, rental);
  const blocked = await page.post(DATES, typed(starts, at(25)));
  assert.ok(
    blocked.includes(
      `Loader H2 is not free for these dates: booked ${shown(at(24))} to ${shown(at(26))} by Rental orders Next one.`,
    ),
    blocked,
  );
  assert.doesNotMatch(blocked, /value="confirm"/u);
  // Up to the very moment the next one begins it is free.
  const review = await page.post(DATES, typed(starts, at(24)));
  assert.match(review, /data-task-prepared/u, review);
  const between = await w.agreedRental(make, 'Between', at(22), at(23));
  await w.book(between, unit, at(22), at(23));
  const late = await page.post(DATES, {
    taskStage: 'confirm',
    preparedId: preparedId(review),
  });
  assert.match(late, /was taken for part of these hours/u, late);
  assert.deepEqual(await w.booked(rental), [starts, ends]);
  assert.deepEqual(await w.dates(rental), [starts, ends]);
});

test('once handed over only the end changes, also when the start was a moment and not a minute', async () => {
  const w = await shared();
  const make = await w.setting('H3');
  const unit = await w.stocked(make, 'Loader H3');
  const [starts, ends] = [at(-1, '00:00'), at(3)];
  const rental = await w.agreedRental(make, 'Rental H3', starts, ends);
  const held = await w.press(rental, 'hold', {
    resourceId: unit,
    quantity: '1',
    interval: { kind: 'now', end: ends },
  });
  const agreed = await w.press(rental, 'confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  const start0 = pageOf(w.world, RENTAL, rental);
  const handOver = await start0.post('unit_start', { taskStage: 'prepare' });
  const out = await start0.post('unit_start', {
    taskStage: 'confirm',
    preparedId: preparedId(handOver),
  });
  assert.match(out, /data-task-result/u, out);
  const before = await w.booking(rental);
  assert.equal(before.state, 'inUse');
  assert.ok(agreed.revision < before.revision);
  const start = await w.wall(before.start);
  const page = pageOf(w.world, RENTAL, rental);
  const moved = await page.post(DATES, typed(at(1), at(4)));
  assert.match(moved, /its booking can no longer change/u, moved);
  const review = await page.post(DATES, typed(start, at(4)));
  assert.ok(
    review.includes(`Price if it comes back on ${shown(at(4))}: CAD `),
    review,
  );
  const done = await page.post(DATES, {
    taskStage: 'confirm',
    preparedId: preparedId(review),
  });
  assert.match(done, /data-task-result/u, done);
  const now = await w.booking(rental);
  assert.deepEqual(now.start, before.start);
  assert.equal(await w.wall(now.end), at(4));
  // The order's own start was another one, and stays.
  assert.deepEqual(await w.dates(rental), [starts, at(4)]);
});

test('the same press twice is one change; of two people one wins; a press that did not read whether the order follows is refused', async () => {
  const { w, rental, starts, booked } = await hired('H4', 30, 32);
  const press = (end: string, key: string, ownerDates?: boolean) =>
    w.world.invoke(
      `${RENTAL}_unit_change_interval`,
      {
        recordId: rental,
        expectedRevision: revision,
        arguments: {
          bookingId: booked.bookingId,
          bookingRevision: booked.revision,
          interval: { kind: 'time', start: starts, end },
          ...(ownerDates !== undefined && { ownerDates }),
        },
      },
      { idempotencyKey: key },
    );
  const revision = await w.revision(rental);
  assert.match(
    await refused(press(at(33), randomUUID())),
    /datesReviewRequired/u,
  );
  assert.match(
    await refused(press(at(33), randomUUID(), false)),
    /datesReviewChanged/u,
  );
  const key = randomUUID();
  const both = await Promise.allSettled([
    press(at(33), key, true),
    press(at(33), key, true),
    press(at(34), randomUUID(), true),
  ]);
  const won = both.filter((one) => one.status === 'fulfilled');
  assert.ok(won.length >= 1, JSON.stringify(both));
  const after = await w.booking(rental);
  assert.equal(after.revision, booked.revision + 1);
  assert.deepEqual(await w.dates(rental), await w.booked(rental));
  assert.equal(await w.revision(rental), revision + 1);
});

test('a second booking by the same dates of the order is named, and nothing moves', async () => {
  const { w, make, rental, starts, ends, booked } = await hired('H6', 50, 52);
  const spare = (await make.unit('Loader H6 spare')).recordId;
  await w.world.invoke(`${RENTAL}_spare_hold`, {
    recordId: rental,
    expectedRevision: await w.revision(rental),
    arguments: {
      resourceId: spare,
      quantity: '1',
      interval: { kind: 'time', start: starts, end: ends },
    },
  });
  const page = pageOf(w.world, RENTAL, rental);
  const review = await page.post(DATES, typed(starts, at(53)));
  assert.ok(
    review.includes(
      `The dates of this Rental orders are also those of Loader H6 spare (booked ${shown(starts)} to ${shown(ends)}), which would be left behind.`,
    ),
    review,
  );
  assert.match(
    await refused(
      w.press(rental, 'change_interval', {
        bookingId: booked.bookingId,
        bookingRevision: booked.revision,
        interval: { kind: 'time', start: starts, end: at(53) },
        ownerDates: true,
      }),
    ),
    /datesShared/u,
  );
  assert.deepEqual(await w.booked(rental), [starts, ends]);
  assert.deepEqual(await w.dates(rental), [starts, ends]);
});

test('when the order cannot be written the booking does not move either', async () => {
  const { w, rental, starts, ends, booked } = await hired('H5', 40, 42);
  const table = await w.tableOf(RENTAL);
  await w.admin.query(
    `CREATE FUNCTION public.no_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'kept'; END $$`,
  );
  await w.admin.query(
    `CREATE TRIGGER no_write BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION public.no_write()`,
  );
  try {
    assert.notEqual(
      await refused(
        w.press(rental, 'change_interval', {
          bookingId: booked.bookingId,
          bookingRevision: booked.revision,
          interval: { kind: 'time', start: starts, end: at(43) },
          ownerDates: true,
        }),
      ),
      'done',
    );
  } finally {
    await w.admin.query(`DROP TRIGGER no_write ON ${table}`);
  }
  assert.deepEqual(await w.booked(rental), [starts, ends]);
  assert.deepEqual(await w.dates(rental), [starts, ends]);
  assert.equal((await w.booking(rental)).revision, booked.revision);
});
