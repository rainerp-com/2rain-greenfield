/** LIST-MONEY-1: the dead ends of settlement, pressed at the gateway on PostgreSQL. It prints; it asserts only that the ways out stay shut.
 * ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test docs/design-notes/behave/acts/settlement/faults.proof.ts */
import '../../../../../test/helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { withOrderEntryFixture } from '../../../../../test/helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const now = () => new Date().toISOString();
type Rec = { recordId: string; revision: number };

test('dead ends', { timeout: 300_000 }, async () => {
  await withOrderEntryFixture(async (f) => {
    const say = async (what: string, run: () => Promise<unknown>) => {
      const answer = await run().then((r) => { const b = (r as { readBack?: { revision?: number } }).readBack; return `succeeded, revision ${String(b?.revision)}`; },
        (e: Error & { code?: string }) => `${e.code ?? e.name}: ${e.message.slice(0, 190)}`);
      console.log(`PRESS ${what} | ${answer}`);
      return answer;
    };
    const press = (op: string, r: Rec) => f.invoke(op, { recordId: r.recordId, expectedRevision: r.revision });
    const order = async (cost: string | null) => {
      const h = await f.create('purchase_order', { supplier_party_id: f.customer, order_date: now(), expected_date: null, currency: 'CAD', notes: null,
        payment_terms: null, freight_amount: null, freight_tax_code_id: null, freight_tax_rate_percent: null, other_fee_amount: null, other_fee_tax_code_id: null, other_fee_tax_rate_percent: null });
      const l = await f.create('purchase_order_line', { line_number: '1', item_id: f.item, ordered_quantity: '1', unit_price: cost, discount_percent: null, tax_code_id: null, tax_rate_percent: null }, { order: h.recordId });
      const released = (await press('purchase_order_release', h)).readBack! as Rec;
      const g = await f.create('goods_receipt', { state: `${ns}:option.goods_receipt_state_draft`, kind: `${ns}:option.goods_receipt_kind_initial`, effective_at: now(), location_id: f.location, reason_code: 'RECEIVE', reason_narrative: 'Proof' }, { order: h.recordId });
      await f.create('goods_receipt_line', { line_number: '1', item_id: f.item, quantity: '1', unit_id: 'EA', cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`, unit_cost: null, currency: null, reversal_of_movement_id: null }, { receipt: g.recordId, order_line: l.recordId });
      await press('goods_receipt_post', g);
      return { h: released, l };
    };
    const draft = (orderId: string, total: string) => f.create('vendor_bill', { state: `${ns}:option.vendor_bill_state_draft`, bill_date: now(), supplier_total: total, supplier_invoice_number: null }, { order: orderId });

    console.log('--- 1. A cost forgotten on an order that is placed and received');
    const a = await order(null);
    const bill = await draft(a.h.recordId, '5');
    const unpriced = await say('post the bill', () => press('vendor_bill_post', bill));
    const late = await say('fill in the cost now', () => f.invoke('purchase_order_line_update', { recordId: a.l.recordId, expectedRevision: a.l.revision, patch: { [`${ns}:field.purchase_order_line_unit_price`]: '5' } }));
    const cancel = await say('cancel the order', () => press('purchase_order_cancel', a.h));
    const again = await say('post the bill again', () => press('vendor_bill_post', bill));
    assert.match(unpriced, /PAYABLES_LINE_UNPRICED/u); assert.doesNotMatch(late, /succeeded/u); assert.doesNotMatch(cancel, /succeeded/u); assert.match(again, /PAYABLES_LINE_UNPRICED/u);

    console.log('--- 2. A line made by hand on a draft bill');
    const b = await order('5');
    const mine = await draft(b.h.recordId, '5');
    const line = await f.create('vendor_bill_line', { line_number: '1', item_id: f.item, unit_id: 'EA', quantity: '1', unit_price: '5', discount_percent: null, tax_rate_percent: null, amount: '5', tax: '0' }, { bill: mine.recordId, order_line: b.l.recordId });
    const withLine = await say('post it', () => press('vendor_bill_post', mine));
    const off = await say('take the line off (archive it)', () => press('vendor_bill_line_archive', line));
    const still = await say('post it again', () => press('vendor_bill_post', mine));
    assert.match(withLine, /STATE_CONFLICT/u); assert.match(off, /succeeded/u); assert.match(still, /STATE_CONFLICT/u);
    await say('a fresh draft of the same order', async () => press('vendor_bill_post', await draft(b.h.recordId, '5')));

    console.log('--- 3. A bill of nothing');
    const c = await order('0');
    const zero = (await press('vendor_bill_post', await draft(c.h.recordId, '0'))).readBack! as Rec & { values: Record<string, unknown> };
    console.log(`state after posting: ${String(zero.values[`${ns}:field.vendor_bill_state`])}`);
    await say('void it at the gateway (no page offers it)', () => press('vendor_bill_void', zero));
  });
});
