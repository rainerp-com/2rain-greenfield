// postgres-suite: postgres-149 (estimate 60 s)
/**
 * BILLING-MANY-1 fix round 2 (B2) on PostgreSQL: an agreement billed twice
 * over, its unit's time by possession (hand-over to return) and a one-off
 * fee by its agreed dates. Before any hand-over the time cannot be worked
 * out, so the one Generate drafts nothing and says why; handed over and
 * back, both charges are drafted once.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  civil,
  withBillingDraftsWorld,
  type BillingDraftsWorld,
  type BookingStep,
} from '../helpers/billing-drafts-world.js';

const HOUR = 3_600_000;

test(
  'BILLING-MANY-1 B2: possession time beside an agreed-dates fee: never handed over drafts nothing and says so; handed over and back drafts both',
  { timeout: 1_200_000 },
  async () => {
    await withBillingDraftsWorld(
      'billing-many-possession',
      {
        possession: { maxBackdateDays: 2 },
        fees: { rates: { cleaning: '25' } },
      },
      { daily: '30' },
      async (w: BillingDraftsWorld) => {
        // Booking's decision clock, held by the test.
        await w.pool.query(
          'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
        );
        await w.pool.query(
          'INSERT INTO public.booking_test_clock VALUES (now())',
        );
        await w.pool.query(
          'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
        );
        const localMidnight = (days: number) =>
          civil(days, true) as { civil: string; zone: string };
        const clock = async (days: number, offset = 0) => {
          const value = localMidnight(days);
          await w.pool.query(
            "UPDATE public.booking_test_clock SET instant = ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond'",
            [value.civil, value.zone, offset],
          );
        };
        const step = (b: BookingStep) => ({
          bookingId: b.bookingId,
          bookingRevision: b.revision,
        });
        // Agreed for seven days, ended three days ago.
        const hire = await w.service('Juniper', undefined, {
          starts: -10,
          ends: -3,
          midnight: true,
        });
        const unit = await hire.equipment();
        await clock(-10, -HOUR);
        const hold = await hire.book('hold', {
          resourceId: unit,
          quantity: '1',
          interval: {
            kind: 'time',
            start: localMidnight(-10).civil,
            end: localMidnight(-3).civil,
          },
        });
        const confirmed = await hire.book('confirm', step(hold));

        const refused = await w.generate(hire.hire.recordId);
        assert.deepEqual(
          await hire.lines(),
          [],
          'nothing may be drafted while the unit’s time cannot be worked out (it would be missed without a word)',
        );
        assert.match(
          refused,
          /Nothing was drafted\. The charges under rate plan “agreement-weekly” cannot be drafted: no hand-over is recorded for this record yet, so its time cannot be worked out\./u,
        );

        await clock(-10);
        const out = await hire.book('start', {
          ...step(confirmed),
          reason: null,
        });
        await clock(-3);
        const back = await hire.book('return', { ...step(out), reason: null });
        assert.equal(back.state, 'returned');
        assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
        assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
        const lines = await hire.lines();
        assert.deepEqual(
          lines.map((l) => l.amount).sort(),
          ['210.00', '25.00'],
          'handed over and back, the seven days and the fee are drafted once each',
        );
        assert.equal(new Set(lines.map((l) => l.note)).size, 1);
      },
    );
  },
);
