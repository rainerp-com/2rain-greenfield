// postgres-suite: postgres-703 (estimate 107 s)
/**
 * MERGE-RECORDS-1, review round 3, on PostgreSQL in a company without stock
 * accounting: a slip put back whole after its part was merged away; a built-in
 * receipt that is sent back, before the merge (nobody owes a bill for that)
 * and after it (refused, and what the refusal says to do really works).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import type { MergePair } from '../../packages/postgres-provider/src/record-merge.js';
import { mergeEffects } from '../../packages/postgres-provider/src/record-merge-words.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { holdsBy } from '../helpers/stock-hold-world.js';

type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];
const ITEM = 'northstar.app:entity.item';

let w: World;
let supplier: string;
let release = () => {};
let closed: Promise<void> = Promise.resolve();
before(
  async () => {
    await new Promise<void>((ready, failed) => {
      closed = withStockDocuments(
        true,
        async (world) => {
          w = world;
          supplier = await w.master('party');
          await w.world.invoke('party_role_create', {
            recordId: randomUUID(),
            values: {
              [w.ns + 'field.party_role_kind']: w.ns + 'option.supplier',
              [w.ns + 'field.party_role_status']: w.ns + 'option.active',
            },
            relations: { [w.ns + 'relation.party_role_party']: supplier },
          });
          ready();
          await new Promise<void>((done) => {
            release = done;
          });
        },
        true,
      );
      closed.catch(failed);
    });
  },
  { timeout: 300_000 },
);
after(async () => {
  release();
  await closed;
});

let made = 0;
const newItem = async () => {
  const recordId = randomUUID();
  made += 1;
  const created = await w.world.invoke('item_create', {
    recordId,
    values: {
      [w.ns + 'field.item_sku']: 'MR-' + String(made),
      [w.ns + 'field.item_name']: 'Part ' + String(made),
      [w.ns + 'field.item_base_unit']: 'EA',
    },
    relations: {},
  });
  assert.equal(created.outcome, 'succeeded');
  return recordId;
};
const row = async <T extends object>(sql: string, values: unknown[]) =>
  (await w.pool.query<T>(sql, values)).rows[0]!;
const revision = async (entity: string, recordId: string) =>
  Number(
    (
      await row<{ revision: string }>(
        `SELECT revision::text FROM ${w.table(w.ns + 'entity.' + entity)} WHERE record_id=$1`,
        [recordId],
      )
    ).revision,
  );
const press = async (entity: string, action: string, recordId: string) => {
  const done = await w.world.invoke(`${entity}_${action}`, {
    recordId,
    expectedRevision: await revision(entity, recordId),
  });
  assert.equal(done.outcome, 'succeeded');
};
const column = (entity: string, field: string) =>
  '"' +
  w.f.storage.entities
    .find((e) => e.entityId === w.ns + 'entity.' + entity)!
    .columns.find((c) => c.canonicalFieldId === w.ns + 'field.' + field)!
    .physicalName +
  '"';

/** A released order for 10 at 2.00, and the documents made on it. */
const order = async (item: string) => {
  const header = await w.world.create('purchase_order', {
    supplier_party_id: supplier,
    order_date: new Date().toISOString(),
    expected_date: null,
    currency: 'CAD',
    notes: null,
    freight_amount: null,
    other_fee_amount: null,
  });
  const line = await w.world.create(
    'purchase_order_line',
    {
      line_number: '1',
      item_id: item,
      ordered_quantity: '10',
      unit_price: '2',
      tax_rate_percent: '0',
    },
    { order: header.recordId },
  );
  await press('purchase_order', 'release', header.recordId);
  const draft = async (
    kind: 'initial' | 'supplier_return',
    quantity: string,
    from?: { receipt: string; movement: string },
  ) => {
    const receipt = await w.world.create(
      'goods_receipt',
      {
        state: w.ns + 'option.goods_receipt_state_draft',
        kind: w.ns + 'option.goods_receipt_kind_' + kind,
        effective_at: new Date().toISOString(),
        location_id: w.location,
        reason_code: kind.toUpperCase(),
        reason_narrative: 'Merge proof',
      },
      {
        order: header.recordId,
        ...(from ? { supersedes: from.receipt } : {}),
      },
    );
    await w.world.create(
      'goods_receipt_line',
      {
        line_number: '1',
        item_id: item,
        quantity,
        unit_id: 'EA',
        cost_status: w.ns + 'option.goods_receipt_line_cost_status_known',
        unit_cost: '2',
        currency: 'CAD',
        reversal_of_movement_id: from?.movement ?? null,
      },
      { receipt: receipt.recordId, order_line: line.recordId },
    );
    return receipt.recordId;
  };
  return {
    id: header.recordId,
    draft,
    async receive(quantity: string) {
      const receipt = await draft('initial', quantity);
      await press('goods_receipt', 'post', receipt);
      const { id } = await row<{ id: string }>(
        `SELECT record_id::text AS id FROM ${w.table(w.ns + 'entity.inventory_movement')}
          WHERE ${column('inventory_movement', 'inventory_movement_source_id')}=$1`,
        [receipt],
      );
      return { receipt, movement: id };
    },
    async sendBack(
      from: { receipt: string; movement: string },
      quantity: string,
    ) {
      await press(
        'goods_receipt',
        'return',
        await draft('supplier_return', '-' + quantity, from),
      );
    },
    /** The supplier's bill for what came and is on no bill, paid. */
    async bill(total: string) {
      const at = new Date().toISOString();
      const bill = await w.world.create(
        'vendor_bill',
        {
          state: w.ns + 'option.vendor_bill_state_draft',
          bill_date: at,
          supplier_total: total,
        },
        { order: header.recordId },
      );
      await press('vendor_bill', 'post', bill.recordId);
      const payment = await w.world.create(
        'vendor_payment',
        {
          state: w.ns + 'option.vendor_payment_state_draft',
          payment_date: at,
          amount: total,
          method: w.ns + 'option.vendor_payment_method_cheque',
        },
        { bill: bill.recordId },
      );
      await press('vendor_payment', 'post', payment.recordId);
    },
    close: () => press('purchase_order', 'close', header.recordId),
  };
};

const pairOf = (duplicateId: string, keepId: string): MergePair => ({
  entityId: ITEM,
  duplicateId,
  keepId,
});
const preview = async (pair: MergePair) => {
  const answer = await w.runtime.entry.run(w.manager, (view) =>
    w.runtime.recordMerges.preview(view, pair),
  );
  assert.ok(answer.kind === 'preview', JSON.stringify(answer));
  return answer;
};
const merge = async (pair: MergePair) => {
  const seen = await preview(pair);
  assert.ok(seen.confirmation, JSON.stringify(seen));
  const answer = await w.runtime.entry.run(w.manager, (view) =>
    w.runtime.recordMerges.confirm(view, {
      ...pair,
      ...seen.confirmation!,
      requestKey: randomUUID(),
    }),
  );
  assert.equal(answer.kind, 'merged', JSON.stringify(answer));
  return seen;
};
const onHand = async (item: string) =>
  (
    await row<{ quantity: string }>(
      `SELECT trim_scale(coalesce(sum(${column('inventory_movement', 'inventory_movement_quantity_delta')}),0))::text AS quantity
         FROM ${w.table(w.ns + 'entity.inventory_movement')}
        WHERE ${column('inventory_movement', 'inventory_movement_item_id')}::text=$1`,
      [item],
    )
  ).quantity;

test('what went back to the supplier is not owed a bill, and what stayed is', async () => {
  const [old, kept] = [await newItem(), await newItem()];
  const o = await order(old);
  await o.receive('7');
  await o.bill('14');
  const rest = await o.receive('3');
  await o.sendBack(rest, '2');
  // Two more for the two that went back: the order asks for 10.
  await o.receive('2');
  await o.close();
  // 12 came, 2 went back, 7 are billed: three are still owed.
  const named = await preview(pairOf(old, kept));
  assert.deepEqual(
    named.blockers.map((g) => g.shown.map((s) => s.recordId)),
    [[o.id]],
    'three pieces that were kept and never billed were taken for billed',
  );
  await press('purchase_order', 'reopen', o.id);
  await o.bill('6');
  await o.close();
  // 10 kept, 10 billed, though 12 came.
  assert.deepEqual((await preview(pairOf(old, kept))).blockers, []);
});

test('a slip put back whole after the merge comes in as the part that stayed', async () => {
  const [old, kept] = [await newItem(), await newItem()];
  const o = await order(old);
  await o.receive('10');
  await o.bill('20');
  await o.close();
  const slip = await w.draft('4', undefined, false, old);
  assert.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
  await merge(pairOf(old, kept));
  assert.deepEqual([await onHand(old), await onHand(kept)], ['0', '6']);
  const putBack = w.f.fullReturn!.operation.operationId;
  const reviewed = await w.review(await w.createReturn(slip.id), putBack);
  await w.post(reviewed, randomUUID(), reviewed.grant, putBack);
  assert.deepEqual(
    [await onHand(old), await onHand(kept)],
    ['0', '10'],
    'a whole return did not reach the part that stayed',
  );
  const { minor } = await row<{ minor: string }>(
    `SELECT sum(k.minor_delta)::text AS minor FROM platform.inventory_movement_facts m
       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1`,
    [kept],
  );
  assert.equal(minor, '2000');
});

test('LOT-TRACE-1: goods of a merged part come back to a held place, and stay held there', async () => {
  const [old, kept] = [await newItem(), await newItem()];
  const o = await order(old);
  await o.receive('10');
  await o.bill('20');
  await o.close();
  const slip = await w.draft('4', undefined, false, old);
  assert.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
  await merge(pairOf(old, kept));
  const { tenantId, environmentId } = w.runtime.identity;
  const { hold, release } = await holdsBy(w.pool, {
    tenant: tenantId,
    environment: environmentId,
    principal: await w.runtime.entry.run(w.manager, (view) =>
      Promise.resolve(view.principalId),
    ),
  });
  await hold({ place: w.location });
  const putBack = w.f.fullReturn!.operation.operationId;
  const reviewed = await w.review(await w.createReturn(slip.id), putBack);
  await w.post(reviewed, randomUUID(), reviewed.grant, putBack);
  assert.deepEqual([await onHand(old), await onHand(kept)], ['0', '10']);
  const next = await w.draft('1', undefined, false, kept);
  const asked = await w.review(next.id);
  await assert.rejects(
    w.post(asked),
    /Everything at this place is held since .*“Cracked seals”/u,
  );
  await release();
  assert.equal((await w.post(await w.review(next.id))).outcome, 'succeeded');
});

test('goods do not come back into a part that is kept by number since', async () => {
  const [old, kept] = [await newItem(), await newItem()];
  const o = await order(old);
  await o.receive('10');
  await o.bill('20');
  await o.close();
  const slip = await w.draft('10', undefined, false, old);
  assert.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
  await merge(pairOf(old, kept));
  // The part that stayed never had stock, so its owner may still choose this.
  const { tenantId, environmentId } = w.runtime.identity;
  const at = { tenantId, environmentId };
  await switchStockTracking(
    w.pool,
    at,
    await seatStaffAccount(w.pool, at, 'staff-owner'),
    COMPANY,
  );
  const tracked = await w.world.invoke('item_update', {
    recordId: kept,
    expectedRevision: await revision('item', kept),
    patch: {
      [w.ns + 'field.item_tracking']: w.ns + 'option.item_tracking_unit',
    },
  });
  assert.equal(tracked.outcome, 'succeeded');
  const putBack = w.f.fullReturn!.operation.operationId;
  const reviewed = await w.review(await w.createReturn(slip.id), putBack);
  await assert.rejects(
    w.post(reviewed, randomUUID(), reviewed.grant, putBack),
    /could not be taken in there: one of the two is kept by lot or serial number/u,
  );
  assert.deepEqual([await onHand(old), await onHand(kept)], ['0', '0']);
});

test('a receipt of a part merged away is not sent back on; what the refusal says to do works', async () => {
  const [old, kept] = [await newItem(), await newItem()];
  const o = await order(old);
  const received = await o.receive('10');
  await o.bill('20');
  await o.close();
  const seen = await merge(pairOf(old, kept));
  assert.deepEqual(seen.laterReturns, {
    land: false,
    refused: true,
    sendBack: false,
    inBooks: false,
  });
  assert.ok(
    mergeEffects(seen).some((effect) =>
      /record them on .+ with a stock adjustment\. What they cost before is not restored\./u.test(
        effect,
      ),
    ),
  );
  await assert.rejects(
    o.draft('supplier_return', '-2', received),
    /record these goods on that one with a stock adjustment\. What they cost before is not restored\./u,
    'the refusal sent the person to an item this line cannot name',
  );
  // What it says: a stock adjustment on the part that stayed.
  const stock = randomUUID();
  const at = new Date().toISOString();
  await w.world.create(
    'inventory_transaction',
    {
      actor_id: 'fixture',
      effective_at: at,
      recorded_at: at,
      reason_code: 'SENT_BACK',
      reason_narrative: 'Sent back to the supplier',
      source_id: stock,
      source_type: 'inventoryTransaction',
      state: w.ns + 'option.inventory_transaction_state_draft',
      type: w.ns + 'option.inventory_transaction_type_adjustment',
    },
    {},
    stock,
  );
  await w.world.create(
    'inventory_transaction_line',
    {
      item_id: kept,
      from_location_id: w.location,
      line_number: '1',
      quantity: '-2',
      unit_id: 'EA',
    },
    { transaction: stock },
  );
  await press('inventory_transaction', 'post', stock);
  assert.deepEqual([await onHand(old), await onHand(kept)], ['0', '8']);
});
