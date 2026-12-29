// postgres-suite: postgres-672 (estimate 300 s)
/**
 * BATCH-276, LOST-UNIT-2 beside EXCHANGE-ASKS-1 and MOVE-IN-BOOKS-1. A unit
 * that came by an exchange is reported lost: no exchange takes it back until
 * the loss itself is taken back. And a lost one stands at no yard: what is left
 * there can still be handed over. Each stock is [kept, out, second yard].
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { op } from '../helpers/booking-edges-world.js';
import { linkedRecords } from '../helpers/exchange-asks-world.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';
import { LOST_BESIDE_STEPS, SWAP } from '../helpers/lost-beside-steps.js';
import {
  at,
  lostWorld,
  REPORT,
  UNDO,
  type LostWorld,
} from '../helpers/lost-unit-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const RENTAL = TYPES.rental;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** Pieces of the item at a place, by its movements. */
const pieces = async (w: LostWorld, place: string) =>
  Number(
    (
      await w.admin.query<{ n: string }>(
        'SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts WHERE item_id=$1 AND location_id=$2',
        [w.make.item, place],
      )
    ).rows[0]!.n,
  );

test(
  'a lost unit, its exchange and its yard',
  { timeout: 1_200_000 },
  async (t) => {
    const w = await lostWorld('batch-276-lost-beside', {
      steps: LOST_BESIDE_STEPS,
    });
    t.after(() => w.admin.end());
    const gateway = w.world.runtime.operationGateway;
    const mediation = w.world.runtime.operationMediation;
    const second = (await w.setting('YARD2')).kept;
    const stock = async () => [
      await pieces(w, w.make.kept),
      await pieces(w, w.make.out),
      await pieces(w, second),
    ];
    const swaps = linkedRecords({ pool: w.admin });
    const written = async (order: string) =>
      Promise.all(
        (await swaps(SWAP, order)).map(({ recordId }) =>
          w.state(SWAP, recordId),
        ),
      );
    /** One exchange, now or some days ago at 09:00, as its page makes it. */
    const exchange = async (
      order: string,
      other: string,
      reason: string,
      daysAgo?: number,
    ) => {
      const effectiveAt =
        daysAgo === undefined ? undefined : await w.instant(at(-daysAgo));
      const operationId = op(`${RENTAL}_unit_exchange`);
      const booked = await w.booking(order);
      return w.world.runtime.entry.run(MANAGER, async (view) => {
        const moves = await gateway.previewUnitStock(
          view,
          operationId,
          order,
          booked.id,
          COMPANY,
          other,
        );
        const input = {
          recordId: order,
          expectedRevision: (await w.world.read(RENTAL, order)).revision,
          arguments: {
            bookingId: booked.id,
            bookingRevision: booked.revision,
            replacementResourceId: other,
            reason,
            ...(effectiveAt && { effectiveAt }),
            ...moves?.arguments,
          },
        } as Record<string, ImmutableJsonValue>;
        const done = await gateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant: mediation.issueOrdinaryGrant(
              view,
              operationId,
              input,
            ),
          },
          mediation.issueInvocation(view, 'UI', COMPANY),
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      });
    };

    // Ten loose pieces at the second yard, no unit; ten pieces and ten units at
    // the first.
    await seedInventoryValuation(
      {
        item: w.make.item,
        location: second,
        customer: w.make.customer,
        scope: COMPANY,
        invoke: w.world.invoke,
        create: (local, values, relations) =>
          w.world.create(local, values, relations),
      },
      {
        costs: ['9400'],
        effectiveAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
      },
    );
    await w.receive(['9400']);
    const units: string[] = [];
    for (let n = 1; n <= 10; n += 1)
      units.push(await w.unit(`L-${String(n)}`, n === 2 ? '8800' : '11300'));
    const [first, other, third, fourth] = units as [
      string,
      string,
      string,
      string,
    ];
    const order = await w.out('Order 1', first, 3);
    assert.deepEqual(await stock(), [9, 1, 10]);

    await t.test(
      'exchanged for a reason, then lost: no exchange back, and nothing moves',
      async () => {
        await exchange(order, other, 'The boom is cracked', 2);
        assert.deepEqual(await stock(), [9, 1, 10]);
        assert.deepEqual(await written(order), ['open']);
        await w.report(order, w.day(-1));
        // Out three days ago at 09:00, exchanged a day later, lost yesterday and
        // charged until its 24:00: two days and fifteen hours are three days,
        // 300.00, over both units; the delivery; and the second one's price.
        const [bill, ...more] = await w.bills();
        assert.deepEqual(more, []);
        assert.ok(bill!.lines.some(({ amount }) => Number(amount) === 8800));
        assert.equal(
          bill!.lines.reduce((sum, { amount }) => sum + Number(amount), 0),
          9125,
        );
        assert.equal(await w.state(TYPES.unit, other), 'lost');
        assert.deepEqual(await stock(), [9, 0, 10]);
        await assert.rejects(
          exchange(order, first, 'It was found after all'),
          /booking\.(?:closed|lossFirst)/u,
        );
        assert.deepEqual(await stock(), [9, 0, 10]);
        assert.deepEqual(await written(order), ['open']);
        assert.equal((await w.booking(order)).state, 'returned');
      },
    );

    await t.test(
      'the loss taken back, then the first one back: one Swap, taken back',
      async () => {
        await w.undo(order);
        assert.equal(await w.state(TYPES.unit, other), 'available');
        assert.deepEqual(await stock(), [9, 1, 10]);
        assert.deepEqual(await written(order), ['open'], 'the loss touched it');
        assert.deepEqual(
          (await w.bills()).map(({ state }) => state),
          ['void'],
        );
        await exchange(order, first, 'It was found after all');
        assert.deepEqual(await stock(), [9, 1, 10]);
        assert.deepEqual(await written(order), ['taken_back']);
        assert.equal((await w.booking(order)).state, 'inUse');
      },
    );

    await t.test(
      'L-1 is lost and loose pieces lie at the second yard: L-3 still goes out',
      async () => {
        await w.report(order, w.day(0));
        // Nine pieces at the yard, and nine of its ten units: L-1 is lost.
        assert.deepEqual(await stock(), [9, 0, 10]);
        const next = await w.out('Order 2', third, 1);
        assert.equal((await w.booking(next)).state, 'inUse');
        assert.deepEqual(await stock(), [8, 1, 10]);
        await w.out('Order 3', fourth, 1);
        assert.deepEqual(await stock(), [7, 2, 10]);
      },
    );

    await t.test(
      'the loss taken back with both others out: L-1 is out again and comes home',
      async () => {
        const reviewed = await w.review(UNDO, order);
        assert.ok(reviewed.grant, w.said(reviewed));
        await w.undo(order);
        assert.deepEqual(await stock(), [7, 3, 10], 'all three units are out');
        await w.moveUnit(order, 'return');
        assert.deepEqual(await stock(), [8, 2, 10]);
        assert.ok(REPORT);
      },
    );
  },
);
