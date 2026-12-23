import assert from 'node:assert/strict';
import { companyToday } from './owner-clicks-journey.js';
import { openBuilder, saveAndSend } from './owner-clicks-designs.js';
import type { OwnerClicks } from './owner-clicks.js';

/**
 * FREIGHT-COST-1. The clicks of a bill whose cost becomes part of what goods
 * cost: its design with the box ticked, the bill, the page that spreads it and
 * its undo. Every control is found by the words a person reads.
 */
export const COST_BILL_DESIGN = {
  entry: 'Carrier bill',
  title:
    'Carrier bill, Carrier payment and Carrier allocation: new record types and 11 more changes',
};
export const STOCK_COST_BOX =
  'Costs on these bills, such as freight or duty, can be added to the goods in stock';

export async function clickCostBillDesign(o: OwnerClicks) {
  await openBuilder(o);
  const form = () => o.form('Preview bills and payments');
  await o.reveal('New supplier bills and payments');
  await o.fill('Supplier record type', 'Party', form());
  await o.fill('Bill record name', 'Carrier bill', form());
  await o.fill('Bill number prefix', 'CR', form());
  await o.fill('Payment record name', 'Carrier payment', form());
  await o.fill('Payment number prefix', 'CP', form());
  await o.fill(
    'Payment application record name',
    'Carrier allocation',
    form(),
  );
  await o.tick(STOCK_COST_BOX, form());
  await o.press('Preview bills and payments');
  assert.match(
    await o.text(),
    /It moves the amount from expense to stock, and to cost of sales for goods already gone.*They are given by name only: you hold them, and nobody else until you name them on a role/u,
    'the design does not say what the box does and who may use it',
  );
  return saveAndSend(o, 'Carrier bill', COST_BILL_DESIGN.title);
}

/** One bill of one line, saved and issued; its record. */
export async function issueCostBill(
  o: OwnerClicks,
  name: string,
  amount: string,
) {
  await o.sidebar('Carrier bill');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Carrier', 'Carrier A');
  await o.fill('Line 1 item', 'Freight in');
  await o.fill('Line 1 amount', amount);
  await o.press('Save draft');
  const record = o.record();
  await o.press('Issue');
  const { rows } = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return { record, rows };
}
