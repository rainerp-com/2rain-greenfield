/**
 * STARTER-2: what a person does on the company a starter made, by clicking,
 * with the names that starter gives its records. The figures are the brief's.
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';
import type { Pool, PoolClient } from 'pg';

import {
  booksOnScreen,
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
} from './owner-clicks-journey.js';
import { lineOf, type OwnerClicks } from './owner-clicks.js';
import {
  operatorDesignatesCostOfSales,
  operatorDesignatesStockAccounts,
  operatorEnablesStockBooksRoute,
} from './stock-operator-fixture.js';

export const COMPANY = '74000000-0000-4000-8000-000000000001';

/** The names a starter gives, as a person reads them. */
export interface TradeWords {
  readonly orders: string;
  readonly order: string;
  readonly customer: string;
  readonly lines: string;
  readonly quantity: string;
  readonly item: string;
  readonly price: string;
  readonly amount: string;
  readonly invoices: string;
  readonly invoicePrefix: string;
  readonly payments: string;
  readonly purchases: string;
  readonly receipts: string;
  readonly bills: string;
  readonly supplierPayments: string;
  /** Goods sent back to the supplier, and taken in again. */
  readonly sentBack: string;
  readonly takenAgain: string;
}
/** A repair shop with a counter (`starter-repair-shop.ts`). */
export const REPAIRS: TradeWords = {
  orders: 'Repairs',
  order: 'repairs',
  customer: 'Owner',
  lines: 'parts and work',
  quantity: 'needed',
  item: 'part',
  price: 'charge each',
  amount: 'charge',
  invoices: 'Counter invoices',
  invoicePrefix: 'CI',
  payments: 'Counter payments',
  purchases: 'Parts orders',
  receipts: 'Parts received',
  bills: 'Parts bills',
  supplierPayments: 'Parts payments',
  sentBack: 'Parts sent back',
  takenAgain: 'Parts taken again',
};
export const DISTRIBUTOR: TradeWords = {
  orders: 'Sales orders',
  order: 'sales orders',
  customer: 'Customer',
  lines: 'order lines',
  quantity: 'ordered',
  item: 'product',
  price: 'unit price',
  amount: 'amount',
  invoices: 'Customer invoices',
  invoicePrefix: 'INV',
  payments: 'Customer payments',
  purchases: 'Purchase orders',
  receipts: 'Goods receipts',
  bills: 'Supplier bills',
  supplierPayments: 'Supplier payments',
  sentBack: 'Returned to supplier',
  takenAgain: 'Return taken back',
};

const local = (name: string) =>
  'custom_' + name.toLowerCase().replaceAll(' ', '_');
const ns = 'northstar.app:';
/** What is typed to search for a name: fewer words than the name. */
const word = (name: string) => name.split(' ')[0]!;
/** The starter's own list, beside a built-in one of that name. */
export const list = (o: OwnerClicks, name: string) =>
  o.sidebar(name, local(name));

/** The first place, the books' start and chart, an item and its two parties. */
export async function setUpCompany(
  o: OwnerClicks,
  limit: string,
): Promise<void> {
  await clickFirstLocation(o);
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
  await companyTask(o, 'Set books start', start, start);
  await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
  // One account for money that is paid, so no payment asks which.
  const retire = {
    'Account code': '1010',
    'Kind (a core role name, such as cash)': 'cash',
    Name: 'Bank',
    'Active (yes or no)': 'no',
    'Current name (empty for a new code)': 'Bank',
    'Currently active (yes or no; empty for a new code)': 'yes',
  };
  await companyTask(o, 'Put account', retire, retire);
  await o.sidebar('Items');
  await o.press('New');
  await o.fill('SKU', 'PART-AX19');
  await o.fill('Name', 'Seal kit');
  await o.fill('Base unit', 'EA');
  await o.fill('Inventory policy', 'Stocked');
  await o.fill('Price (CAD)', '10');
  await o.press('Save');
  for (const [number, name] of [
    ['S-01', 'Supplier A'],
    ['C-01', 'Customer A'],
    ['C-02', 'Customer B'],
  ] as const) {
    await o.sidebar('Customers and suppliers');
    await o.press('New');
    await o.fill('Number', number);
    await o.fill('Name', name);
    await o.press('Save');
    assert.equal(await o.heading(), 'Edit ' + name);
  }
  await o.sidebar('Customers and suppliers');
  await o.open('Customer B');
  await o.inDialog('Set credit limit');
  await o.fill(
    'Credit limit (0 for nothing on credit, empty for no limit)',
    limit,
  );
  await o.fill('Currency', 'CAD · Canadian dollar');
  await o.inDialog('Set credit limit');
}

/**
 * The one step a person cannot click on the local server, which has no owner
 * seat: the accounts stock posts to (STOCK-ACCOUNT-SETUP-1 clicks it in the
 * signed-in application).
 */
export async function stockBooks(
  pool: Pool,
  principal: string,
  operations: readonly string[],
): Promise<void> {
  const db: PoolClient = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows } = await db.query<{ t: string; e: string }>(
      `SELECT tenant_id::text AS t, environment_id::text AS e
         FROM platform.active_release_pointers LIMIT 1`,
    );
    const { t, e } = rows[0]!;
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
      [t, e, principal],
    );
    const account = async (code: string) =>
      (
        await db.query<{ id: string }>(
          'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
          [COMPANY, code],
        )
      ).rows[0]!.id;
    await operatorDesignatesStockAccounts(
      db,
      COMPANY,
      await account('1200'),
      await account('2400'),
    );
    await operatorDesignatesCostOfSales(db, COMPANY, await account('5000'));
    for (const operation of operations)
      await operatorEnablesStockBooksRoute(db, COMPANY, ns + operation);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

export const stockOperations = (w: TradeWords): readonly string[] => [
  `operation.${local(w.receipts)}_action_receive_stock`,
  `operation.${local(w.orders)}_lines_stock_slip_take`,
  `operation.${local(w.orders)}_lines_stock_return_put_back`,
  `operation.${local(w.sentBack)}_action_move_goods`,
  `operation.${local(w.takenAgain)}_action_move_goods`,
];

/** An order to the supplier, opened: what is ordered at 2.50. */
export async function buy(
  o: OwnerClicks,
  w: TradeWords,
  name: string,
  quantity: string,
  amount: string,
) {
  await list(o, w.purchases);
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 description', name + ' kits');
  await o.fill('Line 1 ordered', quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit price', '2.5');
  await o.fill('Line 1 amount', amount);
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  await o.press('Save draft');
  await o.press('Open');
  await o.press('Confirm Open');
  assert.match(await o.text(), / Open Open complete\./u);
}

export async function receive(
  o: OwnerClicks,
  w: TradeWords,
  purchase: string,
  name: string,
  quantity: string,
) {
  await list(o, w.receipts);
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  const at = new Date();
  at.setUTCDate(at.getUTCDate() - 1);
  await o.fill('Received at', at.toISOString().slice(0, 10) + 'T12:00');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Purchase order', word(purchase), purchase);
  await o.fill('Line 1 description', name + ' kits');
  await o.fill('Line 1 received', quantity);
  await o.fill('Line 1 unit cost', '2.5');
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  await o.choose('Line 1 stock location', 'North', 'North depot');
  await o.choose('Line 1 origin', word(purchase), lineOf(purchase + ' kits'));
  await o.press('Save draft');
  await o.press('Mark ready');
  await o.press('Confirm Mark ready');
  await o.press('Receive stock');
  await o.press('Confirm Receive stock');
  assert.match(await o.text(), /Receive stock complete\./u);
}

/** One bill for several arrivals of one order line, issued and paid. */
export async function billAndPay(
  o: OwnerClicks,
  w: TradeWords,
  purchase: string,
  lines: readonly {
    readonly receipt: string;
    readonly quantity: string;
    readonly amount: string;
  }[],
  total: string,
) {
  await list(o, w.bills);
  await o.press('New');
  await o.fill('Name', 'Bill 1');
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  for (const [index, line] of lines.entries()) {
    const at = `Line ${String(index + 1)} `;
    if (index > 0) await o.press('Add line');
    await o.fill(at + 'description', line.receipt);
    await o.fill(at + 'billed', line.quantity);
    await o.fill(at + 'unit', 'EA');
    await o.fill(at + 'price', '2.5');
    await o.fill(at + 'amount', line.amount);
    await o.choose(at + 'request', word(purchase), lineOf(purchase + ' kits'));
    await o.choose(
      at + 'delivery',
      word(line.receipt),
      lineOf(line.receipt + ' kits'),
    );
    await o.choose(at + 'product', 'Seal', 'Seal kit');
  }
  await o.press('Save draft');
  await o.press('Issue');
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Number [A-Z]+-000001/u);
  const number = /Number ([A-Z]+-\d+)/u.exec(await o.text())![1]!;
  await payBill(o, w, number, total);
}

/** The whole of an issued bill, paid. */
export async function payBill(
  o: OwnerClicks,
  w: TradeWords,
  number: string,
  total: string,
) {
  await list(o, w.supplierPayments);
  await o.press('New');
  await o.fill('Supplier', 'Supplier A');
  await o.fill('Name', 'Payment 1');
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.fill('Amount', total);
  await o.press('Save');
  await o.open('Payment 1');
  await o.press('Issue');
  await o.press('Confirm Issue');
  await o.press('Show open balances');
  await o.fill('Document', `Bill 1 · ${number} · CAD ${total}`);
  await o.fill('Amount to apply (CAD)', total);
  await o.press('Review payment');
  await o.press('Confirm payment application');
  assert.match(await o.text(), /Balance 0\.00 CAD/u);
}

/** A draft order of one line; its price is left empty and looked up. */
export async function draftOrder(
  o: OwnerClicks,
  w: TradeWords,
  name: string,
  customer: string,
  quantity: string,
  amount: string,
) {
  await list(o, w.orders);
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose(w.customer, 'Customer', customer);
  await o.fill('Line 1 description', name + ' kits');
  await o.fill('Line 1 ' + w.quantity, quantity);
  await o.fill('Line 1 ' + w.amount, amount);
  await o.choose('Line 1 ' + w.item, 'Seal', 'Seal kit');
  await o.press('Save draft');
}

/** An action pressed and confirmed on the record that is open. */
export async function act(o: OwnerClicks, name: string): Promise<string> {
  await o.press(name);
  await o.press('Confirm ' + name);
  return o.text();
}
export async function openRecord(
  o: OwnerClicks,
  type: string,
  name: string,
): Promise<string> {
  await list(o, type);
  await o.open(name);
  return o.text();
}
/** A Task on the record: pressed, reviewed, confirmed and closed. */
export async function task(o: OwnerClicks, name: string): Promise<string> {
  await o.press(name);
  await o.press('Review ' + name);
  const reviewed = await o.text();
  await o.press('Confirm ' + name);
  assert.match(await o.text(), new RegExp(name + ': done', 'u'));
  await o.press('Back to order');
  return reviewed;
}

/** The same where the starter leads on: a person stands on what it made. */
async function makes(o: OwnerClicks, name: string, standsOn: RegExp) {
  await o.press(name);
  await o.press('Review ' + name);
  await o.press('Confirm ' + name);
  const shown = await o.text();
  assert.match(shown, standsOn);
  assert.doesNotMatch(shown, new RegExp(name + ': done', 'u'));
}
/** The button that the page of the record marks as its next step. */
const marked = (o: OwnerClicks, name: string, next: string) =>
  o
    .text()
    .then((shown) =>
      assert.match(
        shown,
        new RegExp(`NEXT STEP ${name} is Open\\. ${next} `, 'u'),
      ),
    );

/** What the order holds is taken from stock and confirmed. */
export async function ship(o: OwnerClicks, w: TradeWords, order: string) {
  await openRecord(o, w.orders, order);
  const take = `Take ${w.lines} from stock`;
  await marked(o, order, take);
  await makes(o, take, /NEXT STEP .* is Ready\. Take from stock /u);
  assert.match(await act(o, 'Take from stock'), /Take from stock complete\./u);
}

/** The order's lines on an invoice, issued and collected in full. */
export async function invoiceAndCollect(
  o: OwnerClicks,
  w: TradeWords,
  order: string,
  customer: string,
  amount: string,
) {
  const today = companyToday();
  await openRecord(o, w.orders, order);
  await makes(o, 'Bill lines', /is Draft\. Issue /u);
  await o.press('Edit');
  await o.fill('Document date', today);
  await o.press('Save draft');
  assert.match(
    await act(o, 'Issue'),
    new RegExp(`Number ${w.invoicePrefix}-000001`, 'u'),
  );
  assert.match(await o.text(), new RegExp(`Total ${amount} CAD`, 'u'));
  // The invoice's own next step drafts the payment of what is open.
  await marked(o, `${customer} .*`, 'Take payment');
  await makes(o, 'Take payment', /is Draft\. Issue /u);
  assert.match(await o.text(), new RegExp(`Amount ${amount} CAD`, 'u'));
  await o.press('Edit');
  await o.fill('Document date', today);
  await o.press('Save');
  assert.match(await o.text(), /Update complete\./u);
  await o.press('Cancel');
  await act(o, 'Issue');
  await o.press('Show open balances');
  await o.fill(
    'Document',
    `${customer} · CAD ${amount} on ${today} · ${w.invoicePrefix}-000001 · CAD ${amount}`,
  );
  await o.fill('Amount to apply (CAD)', amount);
  await o.press('Review payment');
  await o.press('Confirm payment application');
  assert.match(await o.text(), /Balance 0\.00 CAD/u);
}

/** Some of a slip comes back for good, and the credit for it is issued. */
export async function bringBack(
  o: OwnerClicks,
  w: TradeWords,
  order: string,
  out: string,
  back: string,
  credit: string,
) {
  await openRecord(o, w.orders, order);
  await o.press(`Open ${w.lines} slip`);
  await o.press('Put back');
  await o.fill(`Line 1 · Seal kit · ${out} EA still out`, back);
  await o.fill('Send them again?', 'No, they are no longer owed');
  await o.press('Review Put back');
  await o.press('Confirm Put back');
  await o.press('Back to order');
  await o.openRow(' return ', 'Ready');
  assert.match(
    await act(o, 'Put back in stock'),
    /Put back in stock complete\./u,
  );
  const button = 'Draft a credit for what came back';
  await o.press(button);
  await o.press('Review ' + button);
  assert.match(await o.text(), new RegExp(`CAD ${credit}`, 'u'));
  await o.press('Confirm ' + button);
  await list(o, 'Credit notes');
  await o.openRow('Goods back on ' + order, 'Draft');
  assert.match(await act(o, 'Issue'), /Number CN-000001/u);
}

/**
 * An open order is changed: one person asks, another says yes, and the first
 * takes it back to a draft, changes the line and opens it again.
 */
export async function changeWithApproval(
  asker: OwnerClicks,
  approver: OwnerClicks,
  w: TradeWords,
  order: string,
  quantity: string,
  amount: string,
): Promise<{ readonly draft: string; readonly opened: string }> {
  await openRecord(asker, w.orders, order);
  await asker.press('Change');
  assert.match(await asker.text(), /Change needs an approval/u);
  await asker.press('Ask for approval');
  await openRecord(approver, w.orders, order);
  await approver.fill('Reason', 'Agreed by phone');
  await approver.press('Approve');
  assert.match(await approver.text(), /Decision recorded/u);
  await asker.home();
  await openRecord(asker, w.orders, order);
  const draft = await act(asker, 'Change');
  await asker.press('Edit');
  await asker.fill('Line 1 ' + w.quantity, quantity);
  await asker.fill('Line 1 ' + w.amount, amount);
  await asker.press('Save draft');
  return { draft, opened: await act(asker, 'Open') };
}

/** Billed goods of an arrival go back, and the supplier's credit for them. */
export async function sendBackForCredit(
  o: OwnerClicks,
  receipt: string,
  w: TradeWords,
  quantity: string,
  amount: string,
) {
  await openRecord(o, w.receipts, receipt);
  await task(o, 'Send goods back');
  await list(o, w.sentBack);
  await o.openRow(word(receipt), 'Draft');
  await o.press('Edit');
  await o.fill('Name', 'Back 1');
  await o.fill('Line 1 quantity', quantity);
  await o.press('Save draft');
  await act(o, 'Mark ready');
  assert.match(await act(o, 'Send goods back'), /Returned, credit expected/u);
  await list(o, 'Supplier credits');
  await o.press('New');
  await o.fill('Name', 'Credit A');
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.choose('Goods sent back', 'Back', 'Back 1');
  await o.fill('Line 1 item', 'Goods back');
  await o.fill('Line 1 quantity', quantity);
  await o.fill('Line 1 amount', amount);
  await o.choose(
    'Line 1 line sent back',
    word(receipt),
    lineOf(receipt + ' kits'),
  );
  await o.press('Save draft');
  assert.match(await act(o, 'Issue'), /Number SC-000001/u);
}

/** Stock and books as their own pages show them. */
export async function shownBooks(o: OwnerClicks) {
  const shown = await booksOnScreen(o, 'Seal kit');
  const value = (name: string) =>
    Object.entries(shown.value ?? {}).find(([key]) =>
      key.startsWith(name),
    )?.[1];
  return {
    onHand: shown.stock?.['On hand'],
    reserved: shown.stock?.Reserved,
    value: value('Known value'),
    average: value('Average cost'),
    accounts: shown.trial[0]!.rows.map(([, code, , , debit, credit]) => [
      code,
      debit,
      credit,
    ]),
    whole: shown.trial[1]!.rows,
  };
}

/**
 * Money paid back from the credit note of what came back, up to the review and
 * confirmed. With `left` 'nothing' it stops at what is said instead.
 */
export async function payBack(
  o: OwnerClicks,
  page: Page,
  name: string,
  customer: string,
  amount: string,
  left: 'all' | 'nothing' = 'all',
): Promise<string> {
  await list(o, 'Customer refunds');
  await o.press('New');
  await o.fill('Customer', customer);
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.fill('Amount', amount);
  await o.press('Save');
  await o.open(name);
  await o.press('Issue');
  await page
    .getByLabel('Goods back on Sale 1 · CN-000001', { exact: true })
    .check();
  await o.press('Review');
  const reviewed = await o.text();
  if (left === 'nothing') return reviewed;
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return reviewed;
}
