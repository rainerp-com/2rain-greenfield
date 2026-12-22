// postgres-suite: postgres-185 (estimate 90 s)
/**
 * RUNNING-CHARGE-2 on PostgreSQL, a record billed from its unit's hand-over to
 * its return: before the hand-over the page says why there is no figure, a
 * corrected return shows at the next look, a drafted charge that the
 * correction made stale is owed again and not counted twice, and 25 such
 * rows read within the page's time.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  civil,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import { cellsOf, cents, chargeReads } from '../helpers/charge-so-far-reads.js';

const HOUR = 3_600_000;

test(
  'RUNNING-CHARGE-2: the charge so far of time billed from hand-over to return',
  { timeout: 1_200_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'charge-so-far-possession',
      { possession: { maxBackdateDays: 2 }, chargeColumn: true },
      { daily: '30' },
      async (w) => {
        const { read, charge, drafted } = chargeReads(w);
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
        const clock = async (days: number, offset = 0) => {
          const value = civil(days, true) as { civil: string; zone: string };
          await w.pool.query(
            "UPDATE public.booking_test_clock SET instant = ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond'",
            [value.civil, value.zone, offset],
          );
        };
        const day = (days: number) =>
          (civil(days, true) as { civil: string }).civil;
        // Agreed for five days from 20 days ago, back after `held` days.
        const rental = async (name: string, held: number) => {
          const s = await w.service(name, undefined, {
            starts: -20,
            ends: -15,
            midnight: true,
          });
          const unit = await s.equipment();
          await clock(-20, -HOUR);
          const hold = await s.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'time', start: day(-20), end: day(-15) },
          });
          const confirmed = await s.book('confirm', {
            bookingId: hold.bookingId,
            bookingRevision: hold.revision,
          });
          const start = async () => {
            await clock(-20);
            return s.book('start', {
              bookingId: confirmed.bookingId,
              bookingRevision: confirmed.revision,
              reason: null,
            });
          };
          const back = async (out: { bookingId: string; revision: number }) => {
            await clock(-20 + held);
            return s.book('return', {
              bookingId: out.bookingId,
              bookingRevision: out.revision,
              reason: null,
            });
          };
          return { s, start, back };
        };

        await t.test(
          'no hand-over: the reason; returned: the time held, drafted once, then billed',
          async () => {
            const { s, start, back } = await rental('Juniper', 6);
            const id = s.hire.recordId;
            const none = cellsOf(await read([id]))[id]!;
            assert.ok(none.status === 'refused', JSON.stringify(none));
            assert.match(none.reason, /No hand-over is recorded/u);
            await back(await start());
            const owed = await charge(id);
            assert.deepEqual([owed.billed, owed.unbilled], ['0.00', '180.00']);
            assert.equal(await w.generate(id), 'succeeded');
            assert.equal(await drafted(s), cents(owed.unbilled));
            const billed = await charge(id);
            assert.deepEqual(
              [billed.billed, billed.unbilled, billed.total],
              ['180.00', '0.00', '180.00'],
            );
          },
        );

        await t.test(
          'a unit still out: every closed week shows, and Generate drafts them one by one',
          async () => {
            const { s, start } = await rental('Larch', 0);
            await start();
            const id = s.hire.recordId;
            // Out for 20 days: two whole weeks have closed.
            const out = await charge(id);
            assert.deepEqual(
              [out.billed, out.unbilled],
              ['0.00', '420.00'],
              'every closed week must be in the part not yet billed',
            );
            // One press drafts one closed week; the total never moves.
            for (const [billed, unbilled] of [
              ['210.00', '210.00'],
              ['420.00', '0.00'],
              ['420.00', '0.00'],
            ]) {
              assert.equal(await w.generate(id), 'succeeded');
              assert.equal(await drafted(s), cents(billed!));
              const now = await charge(id);
              assert.deepEqual(
                [now.billed, now.unbilled, now.total],
                [billed, unbilled, '420.00'],
              );
            }
          },
        );

        await t.test(
          'a return recorded after a draft: the stale draft is owed again, once',
          async () => {
            const { s, start, back } = await rental('Maple', 8);
            const out = await start();
            const id = s.hire.recordId;
            assert.equal(await w.generate(id), 'succeeded');
            assert.equal(await drafted(s), 21000n);
            await back(out);
            const now = await charge(id);
            assert.deepEqual(
              [now.billed, now.unbilled, now.total],
              ['0.00', '240.00', '240.00'],
              'the eight days held, the stale draft not counted beside them',
            );
            assert.equal(await w.generate(id), 'succeeded');
            assert.equal(await w.generate(id), 'succeeded');
            assert.equal(await drafted(s), 24000n);
            assert.equal((await charge(id)).billed, '240.00');
          },
        );

        await t.test('25 rows read within 3 seconds', async () => {
          const ids: string[] = [];
          while (ids.length < 25) {
            const { s, start, back } = await rental(
              `Row ${String(ids.length)}`,
              6,
            );
            await back(await start());
            ids.push(s.hire.recordId);
          }
          const timings: number[] = [];
          for (let run = 0; run < 4; run += 1) {
            const started = performance.now();
            const cells = cellsOf(await read(ids));
            timings.push(performance.now() - started);
            for (const id of ids) {
              const cell = cells[id]!;
              assert.ok(
                cell.status === 'charge' && cell.total === '180.00',
                JSON.stringify(cell),
              );
            }
          }
          t.diagnostic(
            `25 charges from use: ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms`,
          );
          assert.ok(Math.max(...timings) < 3_000, timings.join(', '));
        });
      },
    );
  },
);
