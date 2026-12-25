import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import type { OwnerClicks } from './owner-clicks.js';
import { openBuilder, saveAndSend } from './owner-clicks-designs.js';
import { companyToday } from './owner-clicks-journey.js';

/**
 * OWNER-DISTRIBUTION-1. The clicks an order shipped in parts adds to
 * OWNER-JOURNEYS-5: the refund design, a slip taken for the part that is
 * there, a bill typed for what one slip took, its payment, the return of a
 * slip, and the refund. Every control is found by the words a person reads.
 */

/** The refund the owner designs for the customer receipt. */
export const REFUND_DESIGN = {
  entry: 'Customer refund',
  title:
    'Customer refund and Refund application: new record types and 7 more changes',
};

export async function clickRefundDesign(o: OwnerClicks) {
  await openBuilder(o);
  const form = () => o.form('Preview refund');
  await o.reveal('New customer refund');
  await o.fill('Refund record name', 'Customer refund', form());
  await o.fill('Customer credit', 'Customer receipt · Party', form());
  await o.fill('Refund number prefix', 'RF', form());
  await o.fill('Refund application record name', 'Refund application', form());
  await o.press('Preview refund');
  return saveAndSend(o, 'Customer refund', REFUND_DESIGN.title);
}

/** An order with one line, saved and opened. */
export async function clickOrder(
  o: OwnerClicks,
  order: {
    readonly name: string;
    readonly quantity: string;
    readonly price: string;
    readonly total: string;
    readonly perSlip: string;
  },
) {
  await o.sidebar('Dispatch orders');
  await o.press('New');
  await o.fill('Name', order.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Customer', 'Customer', 'Customer A');
  await o.fill('Line 1 description', 'Seal kits');
  await o.fill('Line 1 requested', order.quantity);
  await o.fill('Line 1 quote', order.price);
  await o.fill('Line 1 charge', order.total);
  await o.fill('Line 1 batch size', order.perSlip);
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  await o.press('Save draft');
  assert.equal(await o.heading(), order.name);
  await o.press('Open');
  await o.press('Confirm Open');
}

/** TAKE-QUANTITY-1: what a person types into the one box of the Take page. */
export interface TypedTake {
  /** The box, by its words: the line, its item and what is left. */
  readonly box: string;
  /** Too much: the page must refuse it at Review in these words. */
  readonly refused?: readonly [quantity: string, sentence: RegExp];
  readonly quantity: string;
}

/** Prepare a slip of what the order still needs, or of the typed quantity. */
export async function prepareSlip(
  o: OwnerClicks,
  order: string,
  typed?: TypedTake,
) {
  await o.sidebar('Dispatch orders');
  await o.open(order);
  await o.press('Take entries from stock');
  if (typed?.refused) {
    await o.fill(typed.box, typed.refused[0]);
    await o.press('Review Take entries from stock');
    assert.match(await o.text(), typed.refused[1]);
  }
  if (typed) await o.fill(typed.box, typed.quantity);
  await o.press('Review Take entries from stock');
  await o.press('Confirm Take entries from stock');
  return o.text();
}

/** Ship the next slip of `order`, whose review shows exactly `expected`. */
export async function shipNext(
  o: OwnerClicks,
  order: string,
  expected: readonly (readonly string[])[],
  typed?: TypedTake,
) {
  assert.match(
    await prepareSlip(o, order, typed),
    /Take entries from stock: done/u,
    'no slip was prepared for what the order still needs',
  );
  await o.press('Back to order');
  await o.openRow(order + '/', 'Ready');
  const slip = o.record();
  await o.press('Take from stock');
  assert.deepEqual(
    (await o.preview()).rows,
    expected,
    'the slip is not what the order still needs at its cost',
  );
  await o.press('Confirm Take from stock');
  assert.match(await o.text(), /Take from stock complete\./u);
  return slip;
}

/** LINE-OWED-1: the order page's own row: ordered, taken, back and owed. */
export async function owedOnOrder(o: OwnerClicks, order: string) {
  await o.sidebar('Dispatch orders');
  await o.open(order);
  const table = await o.table('Entries taken and still owed');
  assert.deepEqual(table.columns, [
    'Line',
    'Unit',
    'Ordered',
    'Taken',
    'Put back',
    'Still owed',
    // BILL-TAKEN-1: the order has a button that bills by quantity.
    'Billed by button',
    // QUANTITY-1: out and on no bill.
    'Still to bill by button',
  ]);
  return table.rows;
}

/** The minute now, as Received at takes it, once it is after `instant`. */
export async function minuteAfter(instant: number) {
  for (;;) {
    const minute = Math.floor(Date.now() / 60_000) * 60_000;
    if (minute > instant)
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Edmonton',
        dateStyle: 'short',
        timeStyle: 'short',
      })
        .format(minute)
        .replace(' ', 'T');
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/** Press the order's billing button; what the task answered. */
export async function pressBillTaken(o: OwnerClicks, order: string) {
  await o.sidebar('Dispatch orders');
  await o.open(order);
  await o.press('Bill what was taken');
  await o.press('Review Bill what was taken');
  assert.match(
    await o.text(),
    /Bill what this Dispatch orders took from stock and has not billed yet, onto a draft Customer bill\./u,
  );
  await o.press('Confirm Bill what was taken');
  return o.text();
}

/**
 * BILL-TAKEN-1: the bill of what one slip took, drafted by the order's
 * button, dated and issued. Nothing is typed but its date.
 */
export async function billTaken(
  o: OwnerClicks,
  order: string,
  expected: { readonly line: string; readonly amount: string },
) {
  assert.match(
    await pressBillTaken(o, order),
    /Bill what was taken: done/u,
    'no bill was drafted for what the slip took',
  );
  await o.sidebar('Customer bill');
  await o.openRow('Customer A', 'Draft');
  const record = o.record();
  const page = await o.text();
  for (const part of [expected.line, `${expected.amount} CAD`])
    assert.ok(page.includes(part), `the drafted bill does not show ${part}`);
  await o.press('Edit');
  await o.fill('Document date', companyToday());
  await o.press('Save draft');
  await o.press('Issue');
  const { rows } = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return { record, rows };
}

/** Money in or out: the ordinary form of a payment type, saved and opened. */
export async function clickMoney(
  o: OwnerClicks,
  entry: string,
  name: string,
  amount: string,
) {
  await o.sidebar(entry);
  await o.press('New');
  await o.fill('Customer', 'Customer A');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.fill('Amount', amount);
  await o.press('Save');
  await o.open(name);
  return o.record();
}

/** The refund's Issue: pick the receipt it repays, review, confirm. */
export async function issueRefund(o: OwnerClicks, page: Page, receipt: string) {
  await o.press('Issue');
  await page.getByLabel(receipt, { exact: true }).check();
  await o.press('Review');
  const reviewed = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return reviewed;
}

/** The one item's row of a stock page, by its column words. */
export async function stockPage(
  o: OwnerClicks,
  name: 'Stock by item' | 'Inventory value',
) {
  await o.sidebar(name);
  const table = await o.table();
  const row = table.rows.find((cells) => cells.includes('Seal kit'));
  assert.ok(row, name + ' does not show the item');
  return Object.fromEntries(table.columns.map((c, i) => [c, row[i] ?? '']));
}
