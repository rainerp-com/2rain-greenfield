import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import type { OwnerClicks, ShownPreview } from './owner-clicks.js';
import { openBuilder, saveAndSend } from './owner-clicks-designs.js';
import { companyToday } from './owner-clicks-journey.js';

/**
 * OWNER-DEPOSIT-1. The clicks that hold a customer's money against a record:
 * the design of a use of the customer's credit (held, or paid back), the
 * money documents, the hold's Issue, its release and its void. Every control
 * is found by the words a person reads.
 */

/** A use of the customer receipt's credit, on "New customer refund". */
export interface CreditUseDesign {
  readonly entry: string;
  readonly title: string;
  readonly application: string;
  readonly prefix: string;
  /** "What to do with the credit", by its words. */
  readonly use: string;
}

export const HOLD_DESIGN: CreditUseDesign = {
  entry: 'Held money',
  title: 'Held money and Hold allocation: new record types and 8 more changes',
  application: 'Hold allocation',
  prefix: 'HM',
  use: 'Hold it for a Dispatch orders (owed back, not income)',
};

export const REFUND_DESIGN: CreditUseDesign = {
  entry: 'Customer refund',
  title:
    'Customer refund and Refund application: new record types and 7 more changes',
  application: 'Refund application',
  prefix: 'RF',
  use: 'Pay it back in cash',
};

export async function clickCreditUseDesign(
  o: OwnerClicks,
  design: CreditUseDesign,
) {
  await openBuilder(o);
  const form = () => o.form('Preview refund');
  await o.reveal('New customer refund');
  await o.fill('Refund record name', design.entry, form());
  await o.fill('Customer credit', 'Customer receipt · Party', form());
  await o.fill('What to do with the credit', design.use, form());
  await o.fill('Refund number prefix', design.prefix, form());
  await o.fill('Refund application record name', design.application, form());
  await o.press('Preview refund');
  return saveAndSend(o, design.entry, design.title);
}

/** Money in, held or out: the ordinary form of its type, saved and opened. */
export async function clickMoney(
  o: OwnerClicks,
  entry: string,
  name: string,
  amount: string,
  heldFor?: string,
) {
  await o.sidebar(entry);
  await o.press('New');
  await o.fill('Customer', 'Customer A');
  if (heldFor) await o.fill('Held for', heldFor);
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.fill('Amount', amount);
  await o.press('Save');
  await o.open(name);
  return o.record();
}

/** Issue of the document on screen: what its review showed. */
export async function confirmIssue(o: OwnerClicks) {
  const reviewed = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return reviewed;
}

/** A posting review's rows in account order: account, debit, credit. */
export const legs = ({ rows }: ShownPreview) =>
  rows
    .map((row) => [row[0], row.at(-2), row.at(-1)])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));

/** Issue of a hold or a refund, up to its review: pick the receipt. */
export async function chooseCredit(
  o: OwnerClicks,
  page: Page,
  receipt: string,
) {
  await o.press('Issue');
  await page.getByLabel(receipt, { exact: true }).check();
  await o.press('Review');
}

/** The same, for a credit that cannot pay it: the page says so, no review. */
export async function creditRefused(
  o: OwnerClicks,
  page: Page,
  receipt: string,
  what: string,
) {
  await chooseCredit(o, page, receipt);
  const shown = await o.text();
  assert.match(
    shown,
    /That credit cannot pay this in full now\. Choose another\./u,
    what,
  );
  assert.equal(
    await page.locator('main[data-confirmation-step="preview"]').count(),
    0,
    what,
  );
  await o.press('Back to record');
}

/** The Held money section of the order: its sentence and its rows. */
export async function heldOnOrder(o: OwnerClicks, order: string) {
  await o.sidebar('Dispatch orders');
  await o.open(order);
  const shown = await o.text();
  return {
    /** "CAD 300.00", or none. */
    held: / (CAD [0-9.]+) still held for this record and owed back\./u.exec(
      shown,
    )?.[1],
    /** Released from its hold, which is not voided yet. */
    unvoided: /(CAD [0-9.]+) was released but is still booked as held\./u.exec(
      shown,
    )?.[1],
    none: shown.includes('Nothing is held for this record now.'),
    rows: shown.includes('Held money')
      ? (await o.table('Held money')).rows
      : [],
  };
}

/** The company's trial balance page: code, name, debit and credit. */
export async function trialBalance(o: OwnerClicks) {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  await o.open('Trial balance');
  const [accounts, whole] = await o.tables();
  assert.equal(accounts?.caption, 'Account balances');
  assert.equal(whole?.rows[0]?.at(-1), 'Balanced');
  return accounts.rows.map(([, code, name, , debit, credit]) => [
    code,
    name,
    debit,
    credit,
  ]);
}
