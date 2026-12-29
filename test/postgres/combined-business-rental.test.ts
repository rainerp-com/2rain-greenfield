// postgres-suite: postgres-540 (estimate 230 s)
/**
 * COMBINED-BUSINESS-1, operating shard: rental. The combined rental, repair
 * and distribution application (all fifteen publishable changes installed;
 * each is published through review and activation in its own publishing
 * shard, combined-business-publish-*) rents one unit out and back: the quote
 * is approved, accepted and reserved; the tracked Unit booking is held,
 * confirmed, handed over and returned; the order moves Out and Returned. Who
 * approves the quote is named in combined-business-rental-approval. Every
 * step the combined business cannot do through owner-configurable blocks is
 * observed as a named gap (test/helpers/combined-business-gaps.ts), never
 * worked around.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { q } from '../agent/arrange.js';
import {
  assertGapsSeen,
  civil,
  EMPLOYEE,
  ORDER,
  rentalOrder,
} from '../helpers/combined-business-rental.js';
import {
  combinedBatches,
  withCombinedBusiness,
} from '../helpers/combined-business-world.js';

test(
  'the combined business rents a unit out and back',
  { timeout: 470_000 },
  async (t) => {
    const batches = combinedBatches();
    await withCombinedBusiness(
      'combined-rental',
      { from: batches.length, to: batches.length },
      async (w) => {
        const { world, app } = w;
        const observed = new Set<string>();
        const movements = async () =>
          (await world.list(q('inventory_movement_list'))).length;
        const startMovements = await movements();

        // G10: no rate-plan binding survives into the combined application.
        assert.ok(
          batches
            .flatMap((b) => (b.kind === 'changeSet' ? b.patches : [b]))
            .every((m) => m.kind !== 'bindRatePlan'),
        );
        observed.add('G10-rental-charges');

        const unit = await world.create('custom_equipment', {
          name: 'Excavator 7',
          serial: 'EX-7',
          status: `${NS}:option.custom_equipment_status_ready`,
        });
        const { order, revision, move, viewAs, ask } = await rentalOrder(w);
        // Approved by whoever may approve, as the installed design says.
        const approvalId = await ask();
        assert.equal(
          await viewAs('manager', (view) =>
            app.runtime.recordApprovals.decide(
              view,
              approvalId,
              'APPROVED',
              'Rate and dates checked',
            ),
          ),
          'decided',
        );
        for (const action of ['approve', 'accept', 'reserve'])
          await move(action, order);

        await t.test(
          'the unit is booked, handed over and returned; the order goes Out and back',
          async () => {
            const call = async (
              verb: string,
              args: Record<string, unknown>,
            ) => {
              const r = await world.invoke(
                `${ORDER}_unit_${verb}`,
                {
                  recordId: order,
                  expectedRevision: await revision(order),
                  arguments: args,
                } as never,
                EMPLOYEE,
              );
              assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
              return r.capabilityResult as {
                bookingId: string;
                revision: number;
                state: string;
              };
            };
            // Booked from the next whole minute (a booking cannot start in
            // the past); the hand-over waits for it (it must fall inside the
            // agreed hours). The booking engine reads the database clock.
            const next = Math.ceil(Date.now() / 60_000) * 60_000;
            const from = next - Date.now() < 15_000 ? next + 60_000 : next;
            const held = await call('hold', {
              resourceId: unit.recordId,
              quantity: '1',
              interval: {
                kind: 'time',
                start: civil(new Date(from)),
                end: civil(new Date(from + 8 * 3_600_000)),
              },
            });
            assert.equal(held.state, 'hold');
            const confirmed = await call('confirm', {
              bookingId: held.bookingId,
              bookingRevision: held.revision,
            });
            assert.equal(confirmed.state, 'confirmed');
            await new Promise((done) =>
              setTimeout(done, Math.max(0, from - Date.now()) + 3_000),
            );
            const out = await call('start', {
              bookingId: held.bookingId,
              bookingRevision: confirmed.revision,
              effectiveAt: new Date(Date.now() - 1_000).toISOString(),
              reason: 'Handed over at the yard',
            });
            assert.equal(out.state, 'inUse');
            await move('send_out', order);
            const back = await call('return', {
              bookingId: held.bookingId,
              bookingRevision: out.revision,
              reason: null,
            });
            assert.equal(back.state, 'returned');
            await move('return', order);
            // G12: the unit went out and came back with no stock movement.
            assert.equal(await movements(), startMovements);
            observed.add('G12-rental-not-stock');
          },
        );

        assertGapsSeen('postgres/combined-business-rental.test.ts', observed);
      },
    );
  },
);
