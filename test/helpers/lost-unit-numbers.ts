/**
 * LOST-UNIT-2 (1): units of an item followed by serial number, in a company of
 * `lost-unit-world.ts`: received one by one, each under its number and at its
 * own cost, and what stock holds of each number.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { NS } from '../agent/agent-world.js';
import { governedStorageTarget } from './governed-storage-target.js';
import type { LostWorld } from './lost-unit-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';

const followed = new WeakSet<object>();

export async function numberedItem(
  w: LostWorld,
  /** Each number with what it cost. */
  pieces: Readonly<Record<string, string>>,
  mode: 'unit' | 'batch' = 'unit',
) {
  const {
    rows: [scope],
  } = await w.admin.query<{ tenantId: string; environmentId: string }>(
    'SELECT tenant_id::text AS "tenantId",environment_id::text AS "environmentId" FROM platform.active_release_pointers LIMIT 1',
  );
  if (!followed.has(w)) {
    await switchStockTracking(
      w.admin,
      scope!,
      await seatStaffAccount(w.admin, scope!, 'staff-owner'),
      w.company,
    );
    followed.add(w);
  }
  const item = randomUUID();
  const sku = `SN-${item.slice(0, 6)}`;
  await w.world.invoke('item_create', {
    recordId: item,
    values: Object.fromEntries(
      Object.entries({
        sku,
        name: `Item ${sku}`,
        base_unit: 'EA',
        tracking: `${NS}:option.item_tracking_${mode}`,
      }).map(([name, value]) => [`${NS}:field.item_${name}`, value]),
    ),
  });
  const effective = new Date(Date.now() - 40 * 86_400_000).toISOString();
  for (const [number, cost] of Object.entries(pieces)) {
    const quantity = mode === 'unit' ? '1' : '5';
    const order = await w.world.create('purchase_order', {
      supplier_party_id: w.make.customer,
      order_date: new Date().toISOString(),
      expected_date: null,
      currency: 'CAD',
      notes: null,
      freight_amount: '0',
      other_fee_amount: '0',
    });
    const line = await w.world.create(
      'purchase_order_line',
      {
        line_number: '1',
        item_id: item,
        ordered_quantity: quantity,
        unit_price: cost,
      },
      { order: order.recordId },
    );
    await w.world.invoke('purchase_order_release', {
      recordId: order.recordId,
      expectedRevision: order.revision,
    });
    const receipt = await w.world.create(
      'goods_receipt',
      {
        state: `${NS}:option.goods_receipt_state_draft`,
        kind: `${NS}:option.goods_receipt_kind_initial`,
        effective_at: effective,
        location_id: w.make.kept,
        reason_code: 'RECEIVE',
        reason_narrative: 'One piece under its number',
      },
      { order: order.recordId },
    );
    await w.world.create(
      'goods_receipt_line',
      {
        line_number: '1',
        item_id: item,
        quantity,
        unit_id: 'EA',
        cost_status: `${NS}:option.goods_receipt_line_cost_status_known`,
        unit_cost: cost,
        currency: 'CAD',
        reversal_of_movement_id: null,
        tracking_number: number,
      },
      { receipt: receipt.recordId, order_line: line.recordId },
    );
    const posted = await w.world.invoke('goods_receipt_post', {
      recordId: receipt.recordId,
      expectedRevision: receipt.revision,
    });
    assert.equal(posted.outcome, 'succeeded');
  }
  const movement = (await governedStorageTarget()).entities.find(
    ({ entityId }) => entityId === `${NS}:entity.inventory_movement`,
  )!;
  const column = (name: string) =>
    pg.escapeIdentifier(
      movement.columns.find(
        ({ canonicalFieldId }) =>
          canonicalFieldId === `${NS}:field.inventory_movement_${name}`,
      )!.physicalName,
    );
  /** `{ 'S-1 out': 1 }`: what stands where, by number. */
  const stands = async () =>
    Object.fromEntries(
      (
        await w.admin.query<{ key: string; n: string }>(
          `SELECT ${column('tracking_number')}||' '||CASE ${column('location_id')}::text WHEN $2 THEN 'home' WHEN $3 THEN 'out' ELSE 'elsewhere' END AS key,
                  sum(${column('quantity_delta')})::text AS n
             FROM ${await w.table('inventory_movement')}
            WHERE ${column('item_id')}::text=$1 AND archived_at IS NULL GROUP BY 1 HAVING sum(${column('quantity_delta')})<>0 ORDER BY 1`,
          [item, w.make.kept, w.make.out],
        )
      ).rows.map(({ key, n }) => [key, Number(n)]),
    );
  return { item, sku, stands };
}
