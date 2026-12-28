import assert from 'node:assert/strict';
import { lineOf, type OwnerClicks } from './owner-clicks.js';
import { openBuilder, saveAndSend } from './owner-clicks-designs.js';
import { companyToday } from './owner-clicks-journey.js';
import {
  PURCHASE_DESIGNS,
  type ClickedDesign,
} from './owner-clicks-purchase-designs.js';

/**
 * OWNER-PURCHASE-2. The clicks an order that arrives in parts adds to
 * OWNER-JOURNEYS-5: the credit note design, an order, an arrival of part of
 * it, a bill whose page is read before it is issued and corrected on the
 * same page, a payment, and a supplier's credit. Every control is found by
 * the words a person reads.
 */

/** The credit note the owner designs for the supplier bill. */
export const CREDIT_DESIGN = {
  entry: 'Supplier credit',
  title:
    'Supplier credit and Use supplier credit: new record types and 8 more changes',
};

/** A second type of bill for the same arrivals, beside the supplier bill. */
export const OTHER_BILL_DESIGN = {
  ...(PURCHASE_DESIGNS.find((design) => design.kind === 'bill') as Extract<
    ClickedDesign,
    { kind: 'bill' }
  >),
  entry: 'Later bill',
  name: 'Later bill',
  title: 'Later bill: new record type and 8 more changes',
  prefix: 'LB',
};

export async function clickCreditDesign(o: OwnerClicks) {
  await openBuilder(o);
  const form = () => o.form('Preview credit note');
  await o.reveal('New credit note');
  await o.fill('Credit record name', 'Supplier credit', form());
  await o.fill(
    'Apply the credit to',
    'From supplier · Supplier bill · Party',
    form(),
  );
  await o.fill('Account the credit goes against', 'Expense', form());
  await o.fill('Credit number prefix', 'SC', form());
  await o.fill('Credit application record name', 'Use supplier credit', form());
  await o.press('Preview credit note');
  assert.match(
    await o.text(),
    /Issuing a credit debits payables and credits Expense\..*A credit moves no stock and no money, does not change what stock cost and calculates no tax\./u,
    'the design does not say which account the credit goes against',
  );
  return saveAndSend(o, 'Supplier credit', CREDIT_DESIGN.title);
}

/** An order of one line, saved and opened. */
export async function clickPurchaseOrder(
  o: OwnerClicks,
  order: {
    readonly name: string;
    readonly line: string;
    readonly quantity: string;
    readonly rate: string;
    readonly amount: string;
  },
) {
  await o.sidebar('Source requests');
  await o.press('New');
  await o.fill('Name', order.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 description', order.line);
  await o.fill('Line 1 requested', order.quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit rate', order.rate);
  await o.fill('Line 1 amount', order.amount);
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  await o.press('Save draft');
  assert.equal(await o.heading(), order.name);
  await o.press('Open');
  await o.press('Confirm Open');
}

/** What arrived of `order`, received at its own cost; its review's row. */
export async function receivePart(
  o: OwnerClicks,
  arrival: {
    readonly name: string;
    /** This arrival's own words: a bill line finds it by them. */
    readonly line: string;
    readonly order: string;
    readonly orderLine: string;
    readonly quantity: string;
    readonly cost: string;
  },
) {
  await o.sidebar('Arrivals');
  await o.press('New');
  await o.fill('Name', arrival.name);
  await o.fill('Currency', 'CAD');
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  await o.fill('Received at', yesterday.toISOString().slice(0, 10) + 'T12:00');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Source', arrival.order.split(' ')[0]!, arrival.order);
  await o.fill('Line 1 description', arrival.line);
  await o.fill('Line 1 arrived', arrival.quantity);
  await o.fill('Line 1 unit cost', arrival.cost);
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  await o.choose('Line 1 stock location', 'North', 'North depot');
  await o.choose(
    'Line 1 origin',
    arrival.orderLine.split(' ')[0]!,
    lineOf(arrival.orderLine),
  );
  await o.press('Save draft');
  const record = o.record();
  await o.press('Mark ready');
  await o.press('Confirm Mark ready');
  await o.press('Receive stock');
  const { rows } = await o.preview();
  await o.press('Confirm Receive stock');
  assert.match(await o.text(), /Receive stock complete\./u);
  return { record, rows };
}

export interface ClickedBillFigures {
  readonly billed: string;
  readonly price: string;
  readonly amount: string;
}

/** The figures of a bill's one line. */
async function fillFigures(o: OwnerClicks, line: ClickedBillFigures) {
  await o.fill('Line 1 billed', line.billed);
  await o.fill('Line 1 price', line.price);
  await o.fill('Line 1 amount', line.amount);
}

/** A supplier bill for one arrival, saved as a draft; its page's words. */
export async function draftBill(
  o: OwnerClicks,
  name: string,
  orderLine: string,
  line: ClickedBillFigures & { readonly delivery: string },
  type = 'Supplier bill',
) {
  await o.sidebar(type);
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 description', name);
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 request', orderLine.split(' ')[0]!, lineOf(orderLine));
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  await o.choose(
    'Line 1 delivery',
    line.delivery.split(' ')[0]!,
    lineOf(line.delivery),
  );
  await fillFigures(o, line);
  await o.press('Save draft');
  assert.equal(await o.heading(), name);
  return { record: o.record(), page: await o.text() };
}

/** Correct the open draft's figures (its links stay); its page's words. */
export async function correctBill(o: OwnerClicks, line: ClickedBillFigures) {
  await o.press('Edit');
  await fillFigures(o, line);
  await o.press('Save draft');
  return o.text();
}

/** Issue the open document; the accounts its review names. */
export async function issueOpen(o: OwnerClicks) {
  await o.press('Issue');
  const { rows } = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return rows;
}

/** Use the open payment or credit on one open bill; the review's row. */
export async function useOnBill(o: OwnerClicks, bill: string, amount: string) {
  await o.press('Show open balances');
  await o.fill('Document', bill);
  await o.fill('Amount to apply (CAD)', amount);
  await o.press('Review payment');
  const { rows } = await o.preview();
  await o.press('Confirm payment application');
  return rows;
}

/** Money paid to the supplier, saved, opened and issued. */
export async function paySupplier(
  o: OwnerClicks,
  name: string,
  amount: string,
) {
  await o.sidebar('Outgoing funds');
  await o.press('New');
  await o.fill('Supplier', 'Supplier A');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.fill('Amount', amount);
  await o.press('Save');
  await o.open(name);
  const record = o.record();
  await issueOpen(o);
  return record;
}

/** What the supplier takes off, saved and issued; its review's accounts. */
export async function supplierCredit(
  o: OwnerClicks,
  name: string,
  item: string,
  amount: string,
) {
  await o.sidebar('Supplier credit');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 item', item);
  await o.fill('Line 1 amount', amount);
  await o.press('Save draft');
  const record = o.record();
  return { record, rows: await issueOpen(o) };
}
