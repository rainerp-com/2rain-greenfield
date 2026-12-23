// postgres-suite: postgres-155 (estimate 75 s)
/**
 * PAUSE-RENT-1: time in which the booked one did not work is not charged, on
 * PostgreSQL. 30.00 a day, billed every seven days, worked out by hand.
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
  'a pause recorded on a booking takes its time off the charge',
  { timeout: 600_000 },
  async () => {
    await withBillingDraftsWorld(
      'pause-rent',
      { possession: { maxBackdateDays: 14, pause: true } },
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
        const out = async (name: string, starts: number, ends: number) => {
          const hire = await w.service(name, undefined, {
            starts,
            ends,
            midnight: true,
          });
          const unit = await hire.equipment();
          await clock(starts, -HOUR);
          const held = await hire.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: {
              kind: 'time',
              start: midnight(starts).civil,
              end: midnight(ends).civil,
            },
          });
          const agreed = await hire.book('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
          });
          await clock(starts);
          return { ...hire, booking: await hire.book('start', step(agreed)) };
        };
        const amounts = async (hire: Awaited<ReturnType<typeof out>>) => {
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
          return (await hire.lines()).map((line) => line.amount);
        };

        // Seven days out, two whole days of them down (09:00 to 09:00):
        // 5 x 30.00 = 150.00.
        const whole = await out('Whole days', -10, -3);
        await clock(-8, 9 * HOUR);
        const down = await whole.book('pause', {
          ...step(whole.booking),
          pauseReason: 'serviceInterrupted',
        });
        await clock(-6, 9 * HOUR);
        const works = await whole.book('resume', step(down));
        await clock(-3);
        await whole.book('return', step(works));
        assert.deepEqual(await amounts(whole), ['150.00']);
      },
    );
  },
);
