/**
 * STARTER-2: what a person does on the company a starter made, by clicking,
 * with the names that starter gives its records. The figures are the brief's.
 */
import assert from 'node:assert/strict';

import type { Pool, PoolClient } from 'pg';

import {
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
} from './owner-clicks-journey.js';
import type { OwnerClicks } from './owner-clicks.js';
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
}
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
  'operation.custom_returned_to_supplier_action_move_goods',
  'operation.custom_return_taken_back_action_move_goods',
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
  await o.choose('Line 1 origin', word(purchase), purchase + ' kits');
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
    await o.choose(at + 'request', word(purchase), purchase + ' kits');
    await o.choose(at + 'delivery', word(line.receipt), line.receipt + ' kits');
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
