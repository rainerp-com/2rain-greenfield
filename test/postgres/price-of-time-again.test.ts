// postgres-suite: postgres-854 (estimate 90 s)
/**
 * OUTSIDE-1 on PostgreSQL: a record that was billed for a hand-over that was
 * taken back since. What it says its agreed time comes to is what is billed
 * when it really goes out, also where a price was published in between.
 *
 * Worked out by hand: 90.00 a day, then 100.00 a day. Hires are a test case
 * only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { done, put } from '../helpers/hire-corrections.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import {
  askedPrice,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
  type Hires,
} from '../helpers/rate-hires.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Day rate',
  units: ['day'],
  prices: ['90'],
  corrections: true,
} as const satisfies HireRule;
const FIRST = '2026-06-01T09:00';
const THIRD = '2026-06-03T09:00';
/** On 3 June at noon, after the hour the second booking begins at. */
const BACK = 2 * DAY + 3 * HOUR;
/** What is booked instead: from the same afternoon, for three started days. */
const AGAIN = { start: '2026-06-03T16:00', end: '2026-06-06T15:00' };
type Hire = Awaited<ReturnType<Hires['hire']>>;

test(
  'OUTSIDE-1: a hand-over that was billed and taken back leaves the price of a new one',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'price-of-time-again',
      [HIRES],
      false,
      async (w) => {
        const { app, pool, world, hire, review } = w;
        /** A price published on a day of the test's clock. */
        const publish = async (on: Hire, price: string, day: string) => {
          const shown = await review(on, [price]);
          const answer = await on.post(
            controls(shown.html, 'confirmationGrant'),
          );
          assert.equal(answer.status, 303, words(answer.html));
          const client = await pool.connect();
          try {
            await client.query('SET session_replication_role = replica');
            const changed = await client.query(
              `UPDATE platform.billing_rate_tables SET published_at=$1::timestamptz
                WHERE published_at=(SELECT max(published_at) FROM platform.billing_rate_tables)`,
              [day],
            );
            assert.equal(changed.rowCount, 1);
            await client.query('RESET session_replication_role');
          } finally {
            client.release();
          }
        };
        const step = async (on: Hire, verb: string, args: object) =>
          on.ref(await on.step(verb, args as never));
        const cents = async (on: Hire) =>
          (await on.lines()).map((line) => Number(line.cents));
        const sum = (all: readonly number[]) =>
          all.reduce((total, one) => total + one, 0);
        /** Out for three started days and billed at 90.00 a day. */
        const billed = async (issued = true) => {
          const on = await hire(HIRES, FIRST, 30);
          await on.out(BACK);
          await on.elapsed(BACK + HOUR);
          await on.generate();
          if (issued) await on.issue();
          assert.deepEqual(await cents(on), [27000]);
          return on;
        };
        const takeBack = async (on: Hire) => {
          await done((await put(on, 'never')).press());
          await done((await put(on, 'never')).press());
        };
        const standing = async (on: Hire) =>
          (
            await pool.query<{ bookingId: string; revision: number }>(
              `SELECT f.booking_id::text AS "bookingId",f.revision FROM platform.booking_commitments f
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                WHERE o.record_id=$1 AND f.state='confirmed'`,
              [on.recordId],
            )
          ).rows[0]!;
        const ask = async (on: Hire) =>
          told(
            await askedPrice(app.runtime, HIRES.local, {
              recordId: on.recordId,
              revision: (await world.read(HIRES.local, on.recordId)).revision,
            }),
          );
        const utc = (civil: string) => `${civil}:00-06:00`;
        /** The first booking is called off and another one is made, which goes
         * out and comes back; the record itself starts on another day. */
        const bookedAgain = async (on: Hire, start?: string) => {
          if (start) await on.startAt(start);
          await step(on, 'cancel', {
            ...on.ref(await standing(on)),
            reason: 'The wrong one',
          });
          const held = await step(on, 'hold', {
            resourceId: await on.unit(),
            quantity: '1',
            interval: { kind: 'time', ...AGAIN },
          });
          const agreed = await step(on, 'confirm', held);
          return async () => {
            await on.elapsed(BACK + 4 * HOUR);
            const out = await step(on, 'start', { ...agreed, reason: null });
            await on.elapsed(5 * DAY + 6 * HOUR);
            await step(on, 'return', { ...out, reason: null });
          };
        };

        const first = await hire(HIRES, FIRST, 3);
        await publish(first, '90', '2024-01-01');
        await hireInvoices({ app, pool, world });
        const moved = await billed();
        const stayed = await billed();
        const sameBooking = await billed();
        const drafted = await billed(false);
        const twice = await billed();
        for (const on of [moved, stayed, sameBooking, drafted, twice]) {
          await on.elapsed(BACK + 2 * HOUR);
          await takeBack(on);
        }
        await publish(first, '100', utc('2026-06-03T14:00'));
        await first.elapsed(BACK + 3 * HOUR);

        /** Asked, then really out, back and billed. */
        const same = async (
          on: Hire,
          goes: () => Promise<void>,
          /** The bills that count for it. */
          bills: (all: number[]) => number[],
        ) => {
          await on.elapsed(BACK + 3 * HOUR);
          const asked = await ask(on);
          const total = totalOf(asked);
          assert.ok(total, partsOf(asked).join('\n'));
          await goes();
          await on.elapsed(31 * DAY);
          const { shown, press } = await on.prepare();
          await press();
          const all = await cents(on);
          const real = `CAD ${(sum(bills(all)) / 100).toFixed(2)}`;
          t.diagnostic(`asked ${total}, billed ${real} of ${all.join()}`);
          assert.equal(
            total,
            real,
            `asked is not billed: ${shown.slice(-900)}`,
          );
          return total;
        };
        /** What was billed for the first booking is not of this one. */
        const later = (all: number[]) => {
          assert.equal(all.length, 2, all.join());
          return [sum(all) - 27000];
        };

        await t.test(
          'booked again from another day: the price of now, as the bill asks',
          async () => {
            const goes = await bookedAgain(moved, THIRD);
            assert.equal(await same(moved, goes, later), 'CAD 300.00');
          },
        );
        await t.test('booked again from the same day', async () => {
          await stayed.elapsed(BACK + 3 * HOUR);
          const goes = await bookedAgain(stayed);
          await same(stayed, goes, later);
        });
        await t.test('only a draft was made for the first one', async () => {
          await drafted.elapsed(BACK + 3 * HOUR);
          const goes = await bookedAgain(drafted, THIRD);
          await same(drafted, goes, later);
        });
        await t.test(
          'billed for two hand-overs that were both taken back: no amount, and why',
          async () => {
            await twice.elapsed(BACK + 3 * HOUR);
            await (
              await bookedAgain(twice)
            )();
            await twice.elapsed(5 * DAY + 6 * HOUR);
            await twice.generate();
            await twice.issue();
            await takeBack(twice);
            const asked = await ask(twice);
            assert.equal(totalOf(asked), null);
            assert.match(
              partsOf(asked).join(),
              /more than one hand-over that was taken back/u,
            );
          },
        );
        await t.test('out again on the same booking', async () => {
          await sameBooking.elapsed(BACK + 3 * HOUR);
          const booking = sameBooking.ref(await standing(sameBooking));
          await same(
            sameBooking,
            async () => {
              const out = await step(sameBooking, 'start', {
                ...booking,
                reason: 'Written down later',
                effectiveAt: utc(FIRST),
              });
              await sameBooking.elapsed(30 * DAY);
              await step(sameBooking, 'return', { ...out, reason: null });
            },
            // Nothing was credited, so the next bill asks the rest of it.
            (all) => all,
          );
        });
      },
      { onTestClock: true, installed: true },
    );
  },
);
