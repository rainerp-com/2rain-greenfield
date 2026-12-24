// postgres-suite: postgres-246 (estimate 142 s)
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

import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import {
  cellsOf,
  cents,
  chargePages,
  chargeReads,
  chargeRentals,
  permissionGrant,
} from '../helpers/charge-so-far-reads.js';

/** The grant to read an agreement's bookings, beside its quote's own. */
const BOOKINGS = 'custom_agreement_bookings';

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
        const rental = await chargeRentals(w);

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

        const ids: string[] = [];
        await t.test('25 rows read within 3 seconds', async () => {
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

        await t.test(
          'without the bookings permission nothing is shown, and looking at 25 rows records no denial',
          async () => {
            const denials = async () =>
              (
                await w.pool.query<{ n: number }>(
                  "SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome = 'DENIED'",
                )
              ).rows[0]!.n;
            const pages = await chargePages(w);
            await permissionGrant(w, BOOKINGS, true);
            try {
              const before = await denials();
              const seen = await read(ids);
              assert.equal(
                await denials(),
                before,
                'looking at a list must record no denied read',
              );
              assert.deepEqual(
                seen,
                { status: 'withheld' },
                'a person without the bookings permission must not see the figure',
              );
              assert.doesNotMatch(await pages.list(), /Charge so far/u);
              assert.doesNotMatch(
                await pages.record(ids[0]!),
                /Charge so far/u,
              );
            } finally {
              await permissionGrant(w, BOOKINGS, false);
              await pages.close();
            }
            assert.equal((await charge(ids[0]!)).total, '180.00');
          },
        );
      },
    );
  },
);
