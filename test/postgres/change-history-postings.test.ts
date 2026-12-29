// postgres-suite: postgres-508 (estimate 220 s)
/**
 * HISTORY-1, review B2 on PostgreSQL: a stock posting is one row with what was
 * done, the person and the time, from the change document it left. It is never
 * told as a stage the record does not have, nor as something nobody recorded.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import {
  ids,
  openingStock,
  purchaseOrder,
  salesOrder,
  ship,
} from '../agent/arrange.js';
import {
  UNIT,
  withPostingsWorld,
} from '../helpers/change-history-postings-world.js';
import { PEOPLE } from '../helpers/change-history-world.js';

const { buyer: ANNA, manager: BEN } = PEOPLE;
const now = () => new Date().toISOString();

test('a stock posting is told once, by what was done and by whom', async (t) => {
  await withPostingsWorld(async ({ world, units, told, step }) => {
    const { notebook, calgary, cascade, lethbridge } = ids();
    const newest = async (local: string) => {
      const rows = await world.list(`${NS}:query.${local}_list`);
      assert.equal(rows.length, 1, `one ${local}`);
      return rows[0]!.recordId;
    };

    await t.test(
      'a stocked unit with stages, handed over and returned',
      async () => {
        const stocked = await units.stockedUnit();
        await step('custom_equipment', 'action_send_to_repair', stocked.unit);
        await step('custom_equipment', 'action_back_in_service', stocked.unit);
        const visit = await units.confirmedVisit(stocked.unit);
        const out = await visit.handOver();
        await visit.giveBack(out.revision);
        assert.deepEqual(await told(UNIT, stocked.unit), {
          cells: [
            [BEN, 'Returned', '', ''],
            [BEN, 'Handed over', '', ''],
            [BEN, 'State', 'In repair', 'Available'],
            [BEN, 'State', 'Available', 'In repair'],
            [BEN, 'Created', '', ''],
          ],
          notes: [],
        });
      },
    );

    await t.test('a goods receipt', async () => {
      const order = await purchaseOrder(world, cascade, [
        { item: notebook, quantity: '5', price: '3' },
      ]);
      const receipt = await world.create(
        'goods_receipt',
        {
          state: `${NS}:option.goods_receipt_state_draft`,
          kind: `${NS}:option.goods_receipt_kind_initial`,
          effective_at: now(),
          location_id: calgary,
          reason_code: 'RECEIVE',
          reason_narrative: 'Arranged',
        },
        { order: order.recordId },
      );
      await world.create(
        'goods_receipt_line',
        {
          line_number: '1',
          item_id: notebook,
          quantity: '5',
          unit_id: 'EA',
          cost_status: `${NS}:option.goods_receipt_line_cost_status_absent`,
          unit_cost: null,
          currency: null,
          reversal_of_movement_id: null,
        },
        { receipt: receipt.recordId, order_line: order.lines[0]! },
      );
      await step('goods_receipt', 'post', receipt.recordId, 'buyer');
      const { cells, notes } = await told(
        `${NS}:entity.goods_receipt`,
        receipt.recordId,
      );
      assert.deepEqual(cells, [
        [ANNA, 'Posted', '', ''],
        [BEN, 'Receipt line no. 1: added', '', ''],
        [BEN, 'Created', '', ''],
      ]);
      assert.deepEqual(notes, []);
    });

    await t.test('a shipment', async () => {
      const order = await salesOrder(world, lethbridge, [
        { item: notebook, quantity: '2', price: '20' },
      ]);
      await ship(world, order, notebook, '2', calgary);
      const { cells, notes } = await told(
        `${NS}:entity.shipment`,
        await newest('shipment'),
      );
      assert.deepEqual(cells, [
        [BEN, 'Posted', '', ''],
        [BEN, 'Shipment line no. 1: added', '', ''],
        [BEN, 'Created', '', ''],
      ]);
      assert.deepEqual(notes, []);
    });

    await t.test('a stock adjustment', async () => {
      const place = await units.location('Shelf');
      await openingStock(world, notebook, place, '3');
      const rows = await world.list(`${NS}:query.inventory_transaction_list`);
      const own = [];
      for (const { recordId } of rows)
        own.push(await told(`${NS}:entity.inventory_transaction`, recordId));
      const adjusted = own.filter(({ cells }) => cells.length === 3);
      assert.ok(adjusted.length > 0, JSON.stringify(own));
      for (const { cells, notes } of adjusted) {
        assert.deepEqual(cells[0], [BEN, 'Posted', '', '']);
        assert.deepEqual(cells[2], [BEN, 'Created', '', '']);
        assert.deepEqual(notes, []);
      }
    });

    await t.test('a stock count', async () => {
      const place = await units.location('Counted shelf');
      await openingStock(world, notebook, place, '4');
      const option = (name: string) => `${NS}:option.stock_count_${name}`;
      const { recordId } = await world.create('stock_count', {
        state: option('state_draft'),
        kind: option('kind_initial'),
        counted_at: now(),
        location_id: place,
        count_type: option('count_type_cycle'),
        counting_mode: option('counting_mode_open'),
        reason_code: 'CYCLE',
        reason_narrative: 'Counted',
      });
      await step('stock_count', 'start', recordId);
      const [line] = await world.list(`${NS}:query.stock_count_line_list`, {
        parentScope: {
          recordId,
          relationId: `${NS}:relation.stock_count_line_session`,
        },
      });
      await world.invoke('stock_count_line_update', {
        recordId: line!.recordId,
        expectedRevision: line!.revision,
        patch: { [`${NS}:field.stock_count_line_physical_quantity`]: '3' },
      });
      await step('stock_count', 'review', recordId);
      await step('stock_count', 'post', recordId, 'buyer');
      const { cells, notes } = await told(`${NS}:entity.stock_count`, recordId);
      assert.deepEqual(
        cells[0],
        [ANNA, 'Posted', '', ''],
        JSON.stringify(cells),
      );
      assert.ok(
        !cells.some(([who]) => who === 'Not recorded'),
        JSON.stringify(cells),
      );
      assert.deepEqual(
        cells.filter(([, what]) => what === 'Count state'),
        [
          [BEN, 'Count state', 'counting', 'reviewed'],
          [BEN, 'Count state', 'draft', 'counting'],
        ],
      );
      assert.deepEqual(notes, []);
    });
  });
});
