/**
 * SUPPLIER-CREDIT-1: one company on the finished design (`supplier-credit-design`),
 * and the clicks of its signed-in owner. Every press is made in a real browser
 * and found by the words a person reads; what the database holds is only read.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Page } from '@playwright/test';

import { assertDebts, DebtLedger } from './from-blank-debts.js';
import { phaseClock } from './from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
  stockAccounting,
} from './owner-clicks-journey.js';
import { ownList } from './owner-clicks-starter.js';
import { lineOf, ownerClicks, type OwnerClicks } from './owner-clicks.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from './staff-browser-fixture.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';
import { NAMES, supplierCreditApplication } from './supplier-credit-design.js';
import { dayOf as companyDay } from './supplier-credit-world.js';

export interface CreditShop {
  readonly f: BrowserStaffFixture;
  readonly o: OwnerClicks;
  readonly page: Page;
  readonly mark: (phase: string) => void;
}

/** The company, its owner signed in, no record in it yet. */
export async function withCreditShop(
  t: TestContext,
  run: (shop: CreditShop) => Promise<void>,
  /**
   * An earlier step, for the owner to click the next change on Customize. The
   * deployed drafting service knows the shipped release only, so the fixture
   * hosts the one save here, a recorded debt.
   */
  upTo?: 'starter' | 'goodsBack',
  /** BILL-FIRST-1: the same company on another finished design. */
  initial = supplierCreditApplication(upTo),
) {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = false;
  let owner: OwnerClicks | undefined;
  clock.mark('design compiled');
  try {
    await withStaffBrowser(
      async (f) => {
        clock.mark('installed');
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = ownerClicks(page, f.realm.erpOrigin, f.realm.identityOrigin);
        owner = o;
        recording = true;
        await o.watch();
        await run({ f, o, page, mark: (phase) => clock.mark(phase) });
        o.assertClean('during the daily work');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
      },
      {
        drafts: true,
        blank: true,
        ...(!upTo && { deployed: true }),
        debts,
        initial,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast steps:\n' +
        (owner?.trace().slice(-14).join('\n') ?? 'none') +
        '\nproblems: ' +
        JSON.stringify(owner?.problems().slice(-4));
    throw error;
  }
  t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
    ...(upTo && { fixtureHostsStaffDraftWriter: 1 }),
  });
}

/** The warehouse, the books and the stock accounts of these actions. */
export async function setUpBooks(
  o: OwnerClicks,
  actions: readonly string[] = [
    'Receive stock (Goods receipts)',
    `Send goods back (${NAMES.sent})`,
    `Take goods in again (${NAMES.again})`,
  ],
) {
  await clickFirstLocation(o);
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
  await companyTask(o, 'Set books start', start, start);
  await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
  for (const [values, chosen] of actions.map((one) => stockAccounting(one)))
    await companyTask(o, 'Set up stock accounting', values, chosen);
}

export async function newItem(o: OwnerClicks, sku: string, name: string) {
  await o.sidebar('Items');
  await o.press('New');
  await o.fill('SKU', sku);
  await o.fill('Name', name);
  await o.fill('Base unit', 'EA');
  await o.fill('Inventory policy', 'Stocked');
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + name);
}

export async function newSupplier(
  o: OwnerClicks,
  number: string,
  name: string,
) {
  await o.sidebar('Customers and suppliers');
  await o.press('New');
  await o.fill('Number', number);
  await o.fill('Name', name);
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + name);
}

/** One move of the record on screen, reviewed and confirmed. */
export async function move(o: OwnerClicks, label: string) {
  await o.press(label);
  const review = await o.preview();
  await o.press('Confirm ' + label);
  assert.match(await o.text(), new RegExp(label + ' complete\\.', 'u'));
  return review;
}

export interface Lot {
  readonly name: string;
  readonly item: string;
  readonly quantity: string;
  readonly cost: string;
  readonly amount: string;
  readonly supplier?: string;
}

/** Ordered and received at cost; the addresses of the order and the receipt. */
export async function buy(o: OwnerClicks, lot: Lot) {
  const line = 'Goods of ' + lot.name;
  const search = lot.item.split(' ')[0]!;
  await ownList(o, 'Purchase orders');
  await o.press('New');
  await o.fill('Name', lot.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', lot.supplier ?? 'Supplier A');
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 ordered', lot.quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit price', lot.cost);
  await o.fill('Line 1 amount', lot.amount);
  await o.choose('Line 1 product', search, lot.item);
  await o.press('Save draft');
  const order = o.address();
  await move(o, 'Open');
  await ownList(o, 'Goods receipts');
  await o.press('New');
  await o.fill('Name', 'Delivery of ' + lot.name);
  await o.fill('Currency', 'CAD');
  await o.fill(
    'Received at',
    // Noon of the company's own day before.
    companyDay(new Date(Date.now() - 86_400_000)) + 'T12:00',
  );
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Purchase order', 'Lot', lot.name);
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 received', lot.quantity);
  await o.fill('Line 1 unit cost', lot.cost);
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 product', search, lot.item);
  await o.choose('Line 1 stock location', 'North', 'North depot');
  await o.choose('Line 1 origin', 'Goods', lineOf(line));
  await o.press('Save draft');
  const receipt = o.address();
  await move(o, 'Mark ready');
  await move(o, 'Receive stock');
  return { order, receipt };
}

/** The supplier's bill for a lot, issued; its address. */
export async function bill(
  o: OwnerClicks,
  lot: Lot,
  figures: { quantity: string; amount: string },
) {
  const line = 'Goods of ' + lot.name;
  await ownList(o, 'Supplier bills');
  await o.press('New');
  await o.fill('Name', 'Bill for ' + lot.name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Supplier', lot.supplier ?? 'Supplier A');
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 billed', figures.quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 price', lot.cost);
  await o.fill('Line 1 amount', figures.amount);
  await o.choose('Line 1 request', 'Goods', lineOf(line));
  await o.choose('Line 1 delivery', 'Goods', lineOf(line));
  await o.choose('Line 1 product', lot.item.split(' ')[0]!, lot.item);
  await o.press('Save draft');
  const address = o.address();
  await move(o, 'Issue');
  return address;
}

/** Part of an arrival goes back, from the button on its page. */
export async function sendBack(
  o: OwnerClicks,
  receipt: string,
  name: string,
  quantity: string,
) {
  await o.visit(receipt);
  await o.press('Send goods back');
  await o.press('Review Send goods back');
  await o.press('Confirm Send goods back');
  assert.match(await o.text(), /Send goods back: done/u);
  await ownList(o, NAMES.sent);
  await o.openRow('Delivery of', 'Draft');
  await o.press('Edit');
  await o.fill('Name', name);
  await o.fill('Line 1 quantity', quantity);
  await o.press('Save draft');
  const address = o.address();
  await move(o, 'Mark ready');
  return { address, review: await move(o, 'Send goods back') };
}

/** The supplier's credit for goods of one return, saved as a draft. */
export async function draftCredit(
  o: OwnerClicks,
  credit: {
    readonly name: string;
    readonly supplier?: string;
    readonly goods: string;
    readonly line: string;
    readonly quantity: string;
    readonly amount: string;
  },
) {
  await ownList(o, NAMES.credit);
  await o.press('New');
  await o.fill('Name', credit.name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Supplier', 'Supplier', credit.supplier ?? 'Supplier A');
  await o.choose('Goods sent back', credit.goods.split(' ')[0]!, credit.goods);
  await o.fill('Line 1 item', credit.name);
  await o.fill('Line 1 quantity', credit.quantity);
  await o.fill('Line 1 amount', credit.amount);
  await o.choose('Line 1 line sent back', 'Goods', lineOf(credit.line));
  await o.press('Save draft');
  return o.address();
}

/** An item's row on "Stock by item" and "Inventory value". */
export async function stockOf(o: OwnerClicks, item: string) {
  const row = async (name: string) => {
    await o.sidebar(name);
    const table = await o.table();
    const cells = table.rows.find((one) => one.includes(item));
    assert.ok(cells, name + ' does not show ' + item);
    return Object.fromEntries(
      table.columns.map((column, i) => [column, cells[i] ?? '']),
    );
  };
  const stock = await row('Stock by item');
  const value = await row('Inventory value');
  return {
    onHand: stock['On hand'],
    onOrder: stock['On order'],
    value: value['Known value'],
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

/** The rows of "Returned, credit expected" on a page; none when it is absent. */
export async function creditsWaiting(o: OwnerClicks, address: string) {
  await o.visit(address);
  return (await o.tables()).find((one) =>
    one.caption?.startsWith('Goods the supplier billed that went back'),
  )?.rows;
}

/** Goods of a billed return come in again, from the button on its page. */
export async function takeAgain(
  o: OwnerClicks,
  sent: string,
  name: string,
  quantity: string,
) {
  await o.visit(sent);
  await o.press('Take goods in again');
  await o.press('Review Take goods in again');
  await o.press('Confirm Take goods in again');
  assert.match(await o.text(), /Take goods in again: done/u);
  await ownList(o, NAMES.again);
  await o.openRow('Return', 'Draft');
  await o.press('Edit');
  await o.fill('Name', name);
  await o.fill('Line 1 quantity', quantity);
  await o.press('Save draft');
  await move(o, 'Mark ready');
  return move(o, 'Take goods in again');
}
