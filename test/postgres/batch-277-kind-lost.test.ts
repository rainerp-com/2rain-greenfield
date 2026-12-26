// postgres-suite: postgres-714 (estimate 200 s)
/**
 * BATCH-277: KIND-COUNT-1 beside LOST-UNIT-2 and MOVE-IN-BOOKS-1. One of the
 * kind that was reported lost is not free, whatever days are asked, and is
 * again once that is taken back. One that was moved to the other yard counts
 * there as soon as its record says so. Machines are a test case only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { LOST_AND_MOVED } from '../helpers/batch-277-kind-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { lostOfSeveral } from '../helpers/lost-of-several.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import { PUMP, RULE, UNIT } from '../helpers/several-units-steps.js';
import { at, N, withProofWorld } from '../helpers/proof-world.js';

test(
  'BATCH-277: a lost one of the kind, and one at the other yard',
  {
    timeout: 900_000,
  },
  async (t) =>
    withProofWorld('batch-277-kind-lost', LOST_AND_MOVED, async (w) => {
      const day = (days: number) => wall(days).slice(0, 10);
      const now = () => w.clock(Date.now());
      const start = wall(-3);
      // The pumps join their kind on that day; a hold is never older than that.
      await w.clock(start);
      const y = await kindYard(w, '', {
        since: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      });
      const [p1, p2] = y.pumps as [string, string, string];
      const l = await lostOfSeveral(w, '-B');
      const later = [wall(30), wall(32)] as const;
      const free = () => y.free(...later);
      assert.equal(await free(), 3);

      await w.edit(PUMP, p1, { replacement_price: '9400' });
      // The price of a day is published on a line that is not agreed yet.
      const draft = await (
        await y.order(await w.party('Ash'))
      ).unit(start, wall(3));
      await w.publish(UNIT, draft.line, RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
      });
      const alder = await y.lineOf('Alder', start, wall(3));
      await alder.order.move('agree');
      // Only the hold itself is made on that day: the clock goes on.
      await w.clock(start);
      await alder.unit.hold(p1);
      await alder.unit.confirm();
      await now();
      await alder.unit.out(new Date(at(start)).toISOString());
      await now();
      assert.equal(await y.pieces(), '2/1');
      assert.equal(await free(), 3, 'one that is out is back by then');

      const birk = await y.lineOf('Birk', ...later);
      await t.test('lost: two are free, and three are refused', async () => {
        await l.report(alder.unit.line, day(-1));
        assert.equal(await y.pieces(), '2/0');
        assert.equal(await free(), 2);
        assert.match(
          await birk.asks.hold('3', ...later),
          /booking\.classCapacityTaken/u,
        );
        assert.equal(await birk.asks.hold('2', ...later), 'succeeded');
        assert.equal(await free(), 0);
        assert.equal(await y.short(y.kind), null, 'both are there');
        await assert.notEqual(await birk.asks.choose(p1), 'succeeded');
        assert.equal(await birk.asks.cancel(), 'succeeded');
        assert.equal(await free(), 2);
      });

      await t.test('taken back: three are free again', async () => {
        await l.undo(alder.unit.line);
        await now();
        assert.equal(await y.pieces(), '2/1');
        assert.equal(await free(), 3);
      });

      await t.test('moved to the other yard: it counts there', async () => {
        const yard = await w.create('location', {
          code: 'YARD2',
          name: 'Second yard',
          type: `${N}option.warehouse`,
        });
        const recordId = randomUUID();
        const stamp = new Date().toISOString();
        await w.world.create(
          'inventory_transaction',
          {
            actor_id: 'batch-277',
            recorded_at: stamp,
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${N}option.inventory_transaction_state_draft`,
            effective_at: stamp,
            reason_code: 'MOVE',
            reason_narrative: 'To the second yard',
            type: `${N}option.inventory_transaction_type_transfer`,
          },
          {},
          recordId,
        );
        await w.world.create(
          'inventory_transaction_line',
          {
            from_location_id: y.depot,
            to_location_id: yard,
            item_id: y.item,
            line_number: '1',
            quantity: '1',
            unit_id: 'EA',
          },
          { transaction: recordId },
        );
        await w.press('inventory_transaction_post', {
          recordId,
          expectedRevision: await w.revision('inventory_transaction', recordId),
        });
        // P-2 and P-3 are still written down at the depot, where one piece lies.
        assert.equal(await free(), 2);
        await w.press(`${PUMP}_kept_at_change_place`, {
          ...(await w.onRecord(PUMP, p2)),
          target: yard,
        });
        assert.equal(await free(), 3);
        assert.equal(await birk.asks.hold('3', ...later), 'succeeded');
        assert.equal(await birk.asks.confirm(), 'succeeded');
        assert.equal(await y.short(y.kind), null);
        // The one at the second yard can be the one they get.
        assert.equal(await birk.asks.choose(p2), 'succeeded');
        assert.equal(await free(), 0);
      });
    }),
);
