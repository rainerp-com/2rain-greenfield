// postgres-suite: postgres-485 (estimate 160 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import {
  quoteReceiptIdentifier as q,
  receiptBinding,
  receiptColumn,
} from '../../packages/postgres-provider/src/goods-receipt.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, withAgentWorlds } from '../agent/agent-world.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';
import { costedUnitStock } from '../helpers/unit-stock-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const ns = 'northstar.app';

test(
  'SUPPLIER-RETURN-1: with stored costs, goods sent back one at a time leave no cent behind',
  { timeout: 600_000 },
  async () => {
    const { release, take, back } = costedUnitStock();
    await withAgentWorlds('supplier-return-cents', async (worlds) => {
      const world = await worlds.fresh('return-cents', release);
      const admin = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        const u = await unitStockWorld(world, admin);
        const supplier = (
          await admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
          )
        ).rows[0]!.id;
        const costed = costedStockWork({ world, admin, supplier, take, back });
        const yard = await u.location('Yard');
        const { movement: movements } = receiptBinding(
          await governedStorageTarget(),
        )!;
        // One slip with a stored cost: from here values are read in cents.
        const used = await costed.newItem();
        await costed.receive(used, yard);
        await costed.takeOut(used, yard, '2');
        const buy = async (item: string, quantity: string, cost: string) => {
          const order = await world.create('purchase_order', {
            supplier_party_id: supplier,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
          });
          const line = await world.create(
            'purchase_order_line',
            {
              line_number: '1',
              item_id: item,
              ordered_quantity: quantity,
              unit_price: cost,
            },
            { order: order.recordId },
          );
          await world.invoke('purchase_order_release', {
            recordId: order.recordId,
            expectedRevision: order.revision,
          });
          const document = async (
            kind: 'initial' | 'supplier_return',
            stated: string,
            from?: { receipt: string; movement: string },
          ) => {
            const receipt = await world.create(
              'goods_receipt',
              {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_${kind}`,
                effective_at: new Date().toISOString(),
                location_id: yard,
                reason_code: kind.toUpperCase(),
                reason_narrative: 'Cents proof',
              },
              {
                order: order.recordId,
                ...(from ? { supersedes: from.receipt } : {}),
              },
            );
            await world.create(
              'goods_receipt_line',
              {
                line_number: '1',
                item_id: item,
                quantity: stated,
                unit_id: 'EA',
                cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
                unit_cost: cost,
                currency: 'CAD',
                reversal_of_movement_id: from?.movement ?? null,
              },
              { receipt: receipt.recordId, order_line: line.recordId },
            );
            await world.invoke(
              kind === 'initial'
                ? 'goods_receipt_post'
                : 'goods_receipt_return',
              {
                recordId: receipt.recordId,
                expectedRevision: receipt.revision,
              },
            );
            return receipt.recordId;
          };
          const receipt = await document('initial', quantity);
          const movement = (
            await admin.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${u.table('inventory_movement')} WHERE ${q(receiptColumn(movements, 'inventory_movement_source_id'))}=$1`,
              [receipt],
            )
          ).rows[0]!.id;
          return () => document('supplier_return', '-1', { receipt, movement });
        };
        const value = async (item: string) => {
          const read = await world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => {
              const query = registeredSemanticQueryFromPinnedView(
                view,
                `${ns}:query.inventory_value_get`,
              )!;
              return world.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query.queryId,
                arguments: {
                  recordId: item,
                  includeArchived: false,
                  [query.legalEntityScope!.operand.parameterId]: COMPANY,
                },
              });
            },
          );
          const { values } = read.records[0]!;
          return ['on_hand', 'inventory_value'].map(
            (name) => values[`${ns}:metric.${name}`],
          );
        };
        const [alone, beside] = [
          await costed.newItem(),
          await costed.newItem(),
        ];
        const oneBack = await buy(alone, '3', '3.3333');
        assert.deepEqual(await value(alone), ['3', 'CAD 10.00']);
        for (let n = 0; n < 3; n++) await oneBack();
        assert.deepEqual(
          await value(alone),
          ['0', '0.00'],
          'a cent stayed on goods that all went back',
        );
        await buy(beside, '5', '4');
        const besideBack = await buy(beside, '3', '3.3333');
        for (let n = 0; n < 3; n++) await besideBack();
        assert.deepEqual(
          await value(beside),
          ['5', 'CAD 20.00'],
          'a cent stayed on goods that all went back',
        );
      } finally {
        await admin.end();
        await (world as typeof world & { close(): Promise<void> }).close();
      }
    });
  },
);
