// postgres-suite: postgres-449 (estimate 100 s)
/**
 * BOOKED-STOCK-1, part (b): what an exchange of the booked unit bills, both
 * ways it can be recorded today, at 30.00 a day over seven days.
 *
 * - One booking, exchanged by the booking engine (`swap`): one run of time.
 *   No Customize form makes this step yet; the fixture adds it by hand.
 * - Two records, one for each unit, returned and handed over at one stated
 *   instant: every hour belongs to exactly one of them, and each record is
 *   billed on its own.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  civil,
  withBillingDraftsWorld,
  type BookingStep,
} from '../helpers/billing-drafts-world.js';

const HOUR = 3_600_000;

test(
  'a unit exchanged in one booking is billed as one run of time; on two records the day of the change is on both',
  { timeout: 1_200_000 },
  async () => {
    await withBillingDraftsWorld(
      'billing-exchange',
      { possession: { maxBackdateDays: 2, exchange: true } },
      { daily: '30' },
      async (w) => {
        await w.pool.query(
          'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
        );
        await w.pool.query(
          'INSERT INTO public.booking_test_clock VALUES (now())',
        );
        await w.pool.query(
          'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
        );
        const midnight = (days: number) =>
          civil(days, true) as { civil: string; zone: string };
        /** The booking clock at local midnight, `offset` later. */
        const clock = async (days: number, offset = 0) => {
          const value = midnight(days);
          const { rows } = await w.pool.query<{ at: Date }>(
            "UPDATE public.booking_test_clock SET instant = ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond' RETURNING instant AS at",
            [value.civil, value.zone, offset],
          );
          return rows[0]!.at.toISOString();
        };
        const step = (b: BookingStep) => ({
          bookingId: b.bookingId,
          bookingRevision: b.revision,
          reason: null,
        });
        const booked = async (name: string, starts: number) => {
          const hire = await w.service(name, undefined, {
            starts,
            ends: -3,
            midnight: true,
          });
          const unit = await hire.equipment();
          await clock(starts, -HOUR);
          const hold = await hire.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: {
              kind: 'time',
              start: midnight(starts).civil,
              end: midnight(-3).civil,
            },
          });
          const { bookingId, bookingRevision } = step(hold);
          const confirmed = await hire.book('confirm', {
            bookingId,
            bookingRevision,
          });
          return { ...hire, confirmed };
        };
        const amounts = async (hire: {
          hire: { recordId: string };
          lines: () => Promise<readonly { amount: string }[]>;
        }) => {
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          return (await hire.lines()).map((line) => line.amount);
        };
        const NOON = 12 * HOUR;

        // One booking, exchanged at noon of the fifth day.
        const one = await booked('Exchanged', -10);
        const spare = await one.equipment();
        await clock(-10);
        const out = await one.book('start', step(one.confirmed));
        const at = await clock(-6, NOON);
        const swapped = await one.book('exchange', {
          ...step(out),
          replacementResourceId: spare,
        });
        assert.equal(swapped.state, 'inUse');
        await clock(-3);
        await one.book('return', step(swapped));
        const legs = await one.possession(swapped.bookingId);
        assert.equal(legs.length, 2);
        const same = (a: string | null, b: string | null) =>
          assert.equal(Date.parse(a!), Date.parse(b!));
        same(legs[0]!.end, legs[1]!.start);
        same(legs[0]!.end, at);
        assert.deepEqual(await amounts(one), ['210.00']);

        // Two records, one instant.
        const first = await booked('First unit', -10);
        await clock(-10);
        const firstOut = await first.book('start', step(first.confirmed));
        const second = await booked('Second unit', -6);
        const change = await clock(-6, NOON);
        await first.book('return', { ...step(firstOut), effectiveAt: change });
        const secondOut = await second.book('start', {
          ...step(second.confirmed),
          effectiveAt: change,
        });
        await clock(-3);
        await second.book('return', step(secondOut));
        const [[a], [b]] = [
          await first.possession(firstOut.bookingId),
          await second.possession(secondOut.bookingId),
        ];
        same(a!.end, b!.start);
        // Four and a half days and two and a half: a started day is a day, so
        // the day of the change is on both. No hour is, but 240.00 is not the
        // 210.00 of one booking: why an exchange belongs in one booking.
        assert.deepEqual(
          [await amounts(first), await amounts(second)],
          [['150.00'], ['90.00']],
        );

        // UNIT-EXCHANGE-1: a hire billed for its first week, then exchanged
        // twice, back to the first unit. 30.00 a day, fourteen days:
        //   week 1 (days 1-7)   7 x 30.00 = 210.00, billed and issued first
        //   week 2 (days 8-14)  7 x 30.00 = 210.00, over two exchanges at noon
        // Nothing is billed again, nothing is left out: 420.00 in all.
        const long = await w.service('Exchanged twice', undefined, {
          starts: -16,
          ends: -2,
          midnight: true,
        });
        const [unit, other] = [await long.equipment(), await long.equipment()];
        await clock(-16, -HOUR);
        const held = await long.book('hold', {
          resourceId: unit,
          quantity: '1',
          interval: {
            kind: 'time',
            start: midnight(-16).civil,
            end: midnight(-2).civil,
          },
        });
        const agreed = await long.book('confirm', {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
        });
        await clock(-16);
        const gone = await long.book('start', step(agreed));
        await clock(-9);
        assert.equal(await w.generate(long.hire.recordId), 'succeeded');
        const [week] = await long.lines();
        assert.equal(week!.amount, '210.00');
        await w.dateNote(week!.note);
        assert.equal(await w.issue(week!.note, '210.00'), 'succeeded');
        await clock(-6, NOON);
        const once = await long.book('exchange', {
          ...step(gone),
          replacementResourceId: other,
        });
        await clock(-4, NOON);
        const twice = await long.book('exchange', {
          ...step(once),
          replacementResourceId: unit,
        });
        await clock(-2);
        await long.book('return', step(twice));
        assert.equal((await long.possession(twice.bookingId)).length, 3);
        assert.deepEqual(
          await amounts(long),
          ['210.00', '210.00'],
          'an exchange must not bill a week again or leave one out',
        );
      },
    );
  },
);
