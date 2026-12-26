// postgres-suite: postgres-599 (estimate 150 s)
/**
 * RECORD-FOLLOWS-2 on a database: the end of a booking is the date that is
 * followed. "Change dates" moves the booking, the order's own dates and the job
 * that brings the thing back, in one commit and with one yes; nobody types the
 * day twice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../packages/runtime/src/record-follows.js';
import { pageOf } from '../helpers/booking-edges-world.js';
import { bookedPairs, JOB } from '../helpers/booked-pairs.js';
import {
  at,
  correctWorld,
  datesChange,
  preparedId,
  RENTAL,
  typed,
} from '../helpers/hire-correct-world.js';
import { act } from '../helpers/record-follows-fixture.js';
import { pressFollowed } from '../helpers/press-followed.js';

const DATES = 'unit_change_dates';
const day = (days: number) => at(days).slice(0, 10);

test('the end of a booking is followed', { timeout: 900_000 }, async (t) => {
  const w = await correctWorld('record-pairs-booked', (authored) => [
    datesChange(authored),
    ...bookedPairs(),
  ]);
  /** The rides of an order, by day: which way, its stage, its day. */
  const rides = async (rental: string) => {
    const { rows } = await w.admin.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(f) AS row FROM ${await w.tableOf(`custom_${JOB}`)} f WHERE to_jsonb(f)::text LIKE '%' || $1 || '%'`,
      [rental],
    );
    return rows
      .map(({ row }) => {
        const cells = Object.values(row).map(String);
        const last = (part: string) =>
          cells.find((v) => v.includes(`:${part}.`))?.split(`${JOB}_`)[1];
        return {
          recordId: String(row.record_id),
          words: `${String(last('option')).replace('direction_', '')} ${String(last('state'))} ${String(cells.find((v) => /^\d{4}-\d\d-\d\d$/u.test(v)))}`,
        };
      })
      .sort((a, b) => (a.words.slice(-10) < b.words.slice(-10) ? -1 : 1));
  };
  const words = async (rental: string) =>
    (await rides(rental)).map((one) => one.words);
  let prices: Promise<unknown> | undefined;
  /** A confirmed booking of one thing; the order's dates are typed once, and
   * the two rides are asked for with them. */
  const hired = async (code: string, from: number, until: number) => {
    await (prices ??= w.publishPrices());
    const make = await w.setting(code);
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const { recordId: rental } = await make.rental(
      `Rental ${code}`,
      at(from),
      at(until),
    );
    const agree = act(RENTAL.replace('custom_', ''), 'agree');
    await w.approved(RENTAL, rental, 'agree');
    await pressFollowed(w.world.runtime, agree, {
      recordId: rental,
      expectedRevision: await w.revision(rental),
    });
    const booked = await w.book(rental, unit, at(from), at(until));
    return { make, unit, rental, booked };
  };
  try {
    await t.test(
      'the page says the ride moves, before one yes; booking, order and ride move together, once',
      async () => {
        const { rental } = await hired('P1', 10, 12);
        assert.deepEqual(await words(rental), [
          `out planned ${day(10)}`,
          `back planned ${day(12)}`,
        ]);
        const before = await rides(rental);
        const page = pageOf(w.world, RENTAL, rental);
        const review = await page.post(DATES, typed(at(10), at(14)));
        assert.match(
          review,
          /<section data-follows>.*<li>Ride \(Back\) “Rental P1” moves from [^<]+<\/li><\/ul>/u,
          review,
        );
        assert.doesNotMatch(review, /Ride \(Out\)/u);
        // Nothing before the yes.
        assert.deepEqual(await w.booked(rental), [at(10), at(12)]);
        assert.deepEqual(await words(rental), [
          `out planned ${day(10)}`,
          `back planned ${day(12)}`,
        ]);
        const confirm = {
          taskStage: 'confirm',
          preparedId: preparedId(review),
        };
        const done = await page.post(DATES, confirm);
        assert.match(done, /data-task-result/u, done);
        assert.match(done, /Ride \(Back\) “Rental P1” moves from/u);
        const { revision } = await w.booking(rental);
        await page.post(DATES, confirm);
        assert.equal((await w.booking(rental)).revision, revision);
        assert.deepEqual(await w.booked(rental), [at(10), at(14)]);
        assert.deepEqual(await w.dates(rental), [at(10), at(14)]);
        assert.deepEqual(await words(rental), [
          `out planned ${day(10)}`,
          `back planned ${day(14)}`,
        ]);
        assert.deepEqual(
          (await rides(rental)).map((one) => one.recordId),
          before.map((one) => one.recordId),
          'the same two rides',
        );
        // Another hour of the same day moves the booking and no ride.
        const hour = await pageOf(w.world, RENTAL, rental).post(
          DATES,
          typed(at(10), at(14, '15:00')),
        );
        assert.match(hour, /data-task-prepared/u, hour);
        assert.doesNotMatch(hour, /data-follows/u, hour);
      },
    );

    await t.test(
      'without the yes, or by an assistant, neither the booking nor anything else moves',
      async () => {
        const { rental, booked } = await hired('P2', 20, 22);
        const press = (channel?: 'AGENT') =>
          w.press(
            rental,
            'change_interval',
            {
              bookingId: booked.bookingId,
              bookingRevision: booked.revision,
              interval: { kind: 'time', start: at(20), end: at(25) },
              ownerDates: true,
            },
            channel ? { channel } : {},
          );
        await assert.rejects(
          press(),
          (error: unknown) =>
            error instanceof RecordFollowsReview &&
            error.sentences.length === 1,
        );
        await assert.rejects(
          press('AGENT'),
          (error: unknown) => error instanceof RecordFollowsRefusal,
        );
        assert.deepEqual(await w.booked(rental), [at(20), at(22)]);
        assert.deepEqual(await w.dates(rental), [at(20), at(22)]);
        assert.deepEqual(await words(rental), [
          `out planned ${day(20)}`,
          `back planned ${day(22)}`,
        ]);
      },
    );

    await t.test(
      'the ride has begun: the dates change all the same, and it is named',
      async () => {
        const { rental } = await hired('P3', 30, 32);
        const [, back] = await rides(rental);
        await pressFollowed(w.world.runtime, act(JOB, 'start'), {
          recordId: back!.recordId,
          expectedRevision: (
            await w.world.read(`custom_${JOB}`, back!.recordId)
          ).revision,
        });
        const page = pageOf(w.world, RENTAL, rental);
        const review = await page.post(DATES, typed(at(30), at(34)));
        assert.match(
          review,
          /is started already, so it stays as it is/u,
          review,
        );
        const done = await page.post(DATES, {
          taskStage: 'confirm',
          preparedId: preparedId(review),
        });
        assert.match(done, /data-task-result/u, done);
        assert.deepEqual(await w.booked(rental), [at(30), at(34)]);
        assert.deepEqual(await words(rental), [
          `out planned ${day(30)}`,
          `back under_way ${day(32)}`,
        ]);
      },
    );

    await t.test(
      'two people at once: one change, and the ride stands where the booking ends',
      async () => {
        const { rental } = await hired('P4', 40, 42);
        const [a, b] = [43, 44].map((end) => ({
          end,
          page: pageOf(w.world, RENTAL, rental),
        }));
        const reviews = await Promise.all(
          [a!, b!].map(({ page, end }) =>
            page.post(DATES, typed(at(40), at(end))),
          ),
        );
        await Promise.all(
          [a!, b!].map(({ page }, n) =>
            page.post(DATES, {
              taskStage: 'confirm',
              preparedId: preparedId(reviews[n]!),
            }),
          ),
        );
        const [, end] = await w.booked(rental);
        assert.ok([at(43), at(44)].includes(end!), end);
        assert.deepEqual(await w.dates(rental), [at(40), end]);
        assert.deepEqual(await words(rental), [
          `out planned ${day(40)}`,
          `back planned ${end!.slice(0, 10)}`,
        ]);
      },
    );
  } finally {
    await w.close();
  }
});
