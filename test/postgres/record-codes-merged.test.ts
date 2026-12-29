// postgres-suite: postgres-841 (estimate 120 s)
/**
 * SCAN-1 with MERGE-RECORDS-1 on PostgreSQL: a part bought under two numbers
 * has the maker's bars on the wrong one. Merged with its stock it can never be
 * restored, so its code has to be able to leave: it moves to the part that was
 * kept, and a scan finds that one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { recordsNamed } from '../../packages/runtime/src/named-records.js';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';

const N = 'northstar.app:';
const ITEM = `${N}entity.item`;
const BARS = '5901234123457';

/** Ten of it, received at 1.50, billed, paid, and their order closed. */
async function bought(
  w: Parameters<Parameters<typeof withStockDocuments>[1]>[0],
  item: string,
) {
  const supplier = await w.master('party');
  await w.world.invoke('party_role_create', {
    recordId: randomUUID(),
    values: {
      [`${N}field.party_role_kind`]: `${N}option.supplier`,
      [`${N}field.party_role_status`]: `${N}option.active`,
    },
    relations: { [`${N}relation.party_role_party`]: supplier },
  });
  const { receipts } = await seedInventoryValuation(
    {
      item,
      location: w.location,
      customer: supplier,
      scope: COMPANY,
      invoke: w.world.invoke,
      create: (local, values, relations) =>
        w.world.create(
          local,
          local === 'purchase_order'
            ? { ...values, freight_amount: null, other_fee_amount: null }
            : local === 'purchase_order_line'
              ? { ...values, tax_rate_percent: '0' }
              : values,
          relations,
        ),
    } satisfies Parameters<typeof seedInventoryValuation>[0],
    { costs: ['1.5'] },
  );
  const order = receipts[0]!.order.recordId;
  const at = new Date().toISOString();
  const posted = async (
    kind: 'bill' | 'payment',
    values: Record<string, string>,
    relations: Record<string, string>,
  ) => {
    const draft = await w.world.create(`vendor_${kind}`, values, relations);
    const done = await w.world.invoke(`vendor_${kind}_post`, {
      recordId: draft.recordId,
      expectedRevision: draft.revision,
    });
    assert.equal(done.outcome, 'succeeded');
    return draft.recordId;
  };
  const bill = await posted(
    'bill',
    {
      state: `${N}option.vendor_bill_state_draft`,
      bill_date: at,
      supplier_total: '990',
    },
    { order },
  );
  await posted(
    'payment',
    {
      state: `${N}option.vendor_payment_state_draft`,
      payment_date: at,
      amount: '990',
      method: `${N}option.vendor_payment_method_cheque`,
    },
    { bill },
  );
  const { rows } = await w.pool.query<{ revision: string }>(
    `SELECT revision::text FROM ${w.table(`${N}entity.purchase_order`)} WHERE record_id=$1`,
    [order],
  );
  const closed = await w.world.invoke('purchase_order_close', {
    recordId: order,
    expectedRevision: Number(rows[0]!.revision),
  });
  assert.equal(closed.outcome, 'succeeded');
}

test('the code of a part that was merged away with its stock goes to the part that was kept', async () => {
  await withStockDocuments(
    'part',
    async (w) => {
      const codes = w.runtime.recordCodes;
      const as = <T>(run: Parameters<typeof w.runtime.entry.run<T>>[1]) =>
        w.runtime.entry.run(w.manager, run);
      const item = async (sku: string) => {
        const recordId = randomUUID();
        const made = await w.world.invoke('item_create', {
          recordId,
          values: {
            [`${N}field.item_sku`]: sku,
            [`${N}field.item_name`]: `Part ${sku}`,
            [`${N}field.item_base_unit`]: 'EA',
          },
          relations: {},
        });
        assert.equal(made.outcome, 'succeeded');
        return { entityId: ITEM, recordId };
      };
      const old = await item('RC-1-OLD');
      const kept = await item('RC-1');
      await bought(w, old.recordId);
      await as((view) => codes.add(view, COMPANY, old, BARS));
      const pair = {
        entityId: ITEM,
        duplicateId: old.recordId,
        keepId: kept.recordId,
      };
      const merges = w.runtime.recordMerges;
      const seen = await as((view) => merges.preview(view, pair));
      assert.ok(
        seen.kind === 'preview' && seen.confirmation,
        JSON.stringify(seen),
      );
      const done = await as((view) =>
        merges.confirm(view, {
          ...pair,
          ...seen.confirmation!,
          requestKey: randomUUID(),
        }),
      );
      assert.ok(
        done.kind === 'merged' && done.stockMoved,
        JSON.stringify(done),
      );
      const named = () =>
        as(async (view) => {
          const { records } = await recordsNamed(
            { view, company: COMPANY, queries: w.runtime.queryGateway, codes },
            BARS,
          );
          return records.map(({ recordId, archived }) => [recordId, archived]);
        });
      assert.deepEqual(await named(), [[old.recordId, true]]);
      await assert.rejects(
        as((view) => codes.add(view, COMPANY, kept, BARS)),
        (error: { reason?: string }) => error.reason === 'taken',
      );
      const found = await as((view) => codes.codesOf(view, COMPANY, old));
      await as((view) =>
        codes.move(view, COMPANY, old, found!.codes[0]!.codeId, kept),
      );
      assert.deepEqual(await named(), [[kept.recordId, false]]);
    },
    true,
    false,
    'issue',
    undefined,
    undefined,
    (app) => {
      app.recordCodes = [{ entityId: ITEM, makes: false }];
    },
  );
});
