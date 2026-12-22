/**
 * THREE-IN-ONE-1: the configured company (`three-in-one-setup.ts`) installed
 * as a deployment's own application, and the daily work its people do on the
 * signed-in staff pages. Every press is made in a real browser and found by
 * the words a person reads (`owner-clicks.ts`); the ERP, the identity service
 * and, where a role is given, the staff worker are the deployed processes.
 * What the database holds is only read.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Page } from '@playwright/test';

import { DebtLedger, assertDebts } from './from-blank-debts.js';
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
import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from './staff-browser-fixture.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';
import { startStaffWorkerProcess } from './staff-worker-process.js';
import { threeInOneInitial } from './three-in-one-setup.js';

export { ownList };

export interface Shop {
  readonly f: BrowserStaffFixture;
  /** The owner, signed in. */
  readonly o: OwnerClicks;
  readonly page: Page;
  readonly mark: (phase: string) => void;
  /** Another person's page joins the request log and the failure trace. */
  readonly joins: (person: OwnerClicks) => void;
  /** Requests are not compared while `run` runs (sign-in, refusal pages). */
  readonly unwatched: <T>(run: () => Promise<T>) => Promise<T>;
}

/** One configured company, its owner signed in, no record in it yet. */
export async function withThreeInOne(
  t: TestContext,
  run: (shop: Shop) => Promise<void>,
  options: { readonly worker?: true } = {},
) {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  const people: OwnerClicks[] = [];
  let recording = false;
  let output = () => '';
  const initial = threeInOneInitial();
  clock.mark('configuration compiled');
  // The deployment's own setting: the installed application is this
  // company's, so the worker does not stage the shipped one over it.
  const upgrades = process.env.STAFF_WORKER_UPGRADES;
  process.env.STAFF_WORKER_UPGRADES = 'hold';
  try {
    await withStaffBrowser(
      async (f) => {
        clock.mark('installed');
        if (options.worker) output = startStaffWorkerProcess(f).output;
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = ownerClicks(page, f.realm.erpOrigin, f.realm.identityOrigin);
        people.push(o);
        recording = true;
        await o.watch();
        const compare = () => {
          assertBrowserOnly(
            requests.splice(0),
            people.flatMap((one) => one.takeRequests()),
            people.flatMap((one) => one.aborted()),
          );
        };
        await run({
          f,
          o,
          page,
          mark: (phase) => clock.mark(phase),
          joins: (person) => {
            people.push(person);
          },
          unwatched: async (work) => {
            compare();
            recording = false;
            try {
              return await work();
            } finally {
              recording = true;
              for (const one of people) one.takeRequests();
            }
          },
        });
        for (const one of people) one.assertClean('during the daily work');
        compare();
        for (const one of people) one.stop();
        const { rows } = await f.pool.query<{ size: string }>(
          'SELECT pg_database_size(current_database())::text AS size',
        );
        t.diagnostic('database bytes at the end: ' + rows[0]!.size);
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        clientAddresses: true,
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
        '\nstaff worker: ' +
        output().slice(-1500) +
        people
          .map(
            (one, index) =>
              `\nlast steps of person ${String(index + 1)}:\n` +
              one.trace().slice(-14).join('\n'),
          )
          .join('');
    throw error;
  } finally {
    if (upgrades === undefined) delete process.env.STAFF_WORKER_UPGRADES;
    else process.env.STAFF_WORKER_UPGRADES = upgrades;
  }
  t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
}

const RECEIVE = 'Receive stock (Goods receipts)';
const TAKES = {
  sale: 'Take from stock (Sales orders order lines slip)',
  saleBack: 'Put back in stock (Sales orders order lines return)',
  job: 'Take from stock (Jobs work lines slip)',
} as const;

/** The first warehouse, the books, one cash account and the stock accounts. */
export async function setUpCompany(
  { o }: Shop,
  takes: readonly (keyof typeof TAKES)[],
) {
  await clickFirstLocation(o);
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const company = o.record();
  const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
  await companyTask(o, 'Set books start', start, start);
  await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
  // The starter chart has two cash accounts and a refund needs one.
  const unused = {
    'Account code': '1000',
    'Kind (a core role name, such as cash)': 'cash',
    Name: 'Cash on hand',
    'Active (yes or no)': 'no',
    'Current name (empty for a new code)': 'Cash on hand',
    'Currently active (yes or no; empty for a new code)': 'yes',
  };
  await companyTask(o, 'Put account', unused, unused);
  for (const [values, chosen] of [
    stockAccounting(RECEIVE),
    ...takes.map((take) => stockAccounting(TAKES[take], '5000')),
  ])
    await companyTask(o, 'Set up stock accounting', values, chosen);
  return company;
}

/** An item of the one item master. */
export async function newItem(
  o: OwnerClicks,
  item: { sku: string; name: string; unit?: string; policy?: string },
) {
  await o.sidebar('Items');
  await o.press('New');
  await o.fill('SKU', item.sku);
  await o.fill('Name', item.name);
  await o.fill('Base unit', item.unit ?? 'EA');
  await o.fill('Inventory policy', item.policy ?? 'Stocked');
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + item.name);
}

export async function newParty(o: OwnerClicks, number: string, name: string) {
  await o.sidebar('Customers and suppliers');
  await o.press('New');
  await o.fill('Number', number);
  await o.fill('Name', name);
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + name);
}

/** Bought and received at cost: a purchase order, then its goods receipt. */
export async function buy(
  o: OwnerClicks,
  lot: {
    readonly name: string;
    readonly item: string;
    readonly quantity: string;
    readonly cost: string;
    /** Received at; noon yesterday unless said. */
    readonly receivedAt?: () => Promise<string>;
  },
) {
  const line = 'Goods of ' + lot.name;
  const search = lot.item.split(' ')[0]!;
  await ownList(o, 'Purchase orders');
  await o.press('New');
  await o.fill('Name', lot.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 ordered', lot.quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit price', lot.cost);
  await o.fill(
    'Line 1 amount',
    (Number(lot.quantity) * Number(lot.cost)).toFixed(2),
  );
  await o.choose('Line 1 product', search, lot.item);
  await o.press('Save draft');
  await o.press('Open');
  await o.press('Confirm Open');
  assert.match(await o.text(), / Open Open complete\./u);

  await ownList(o, 'Goods receipts');
  await o.press('New');
  await o.fill('Name', 'Delivery of ' + lot.name);
  await o.fill('Currency', 'CAD');
  const yesterday = new Date(Date.now() - 86_400_000);
  await o.fill(
    'Received at',
    lot.receivedAt
      ? await lot.receivedAt()
      : yesterday.toISOString().slice(0, 10) + 'T12:00',
  );
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Purchase order', 'Lot', lot.name);
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 received', lot.quantity);
  await o.fill('Line 1 unit cost', lot.cost);
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 product', search, lot.item);
  await o.choose('Line 1 stock location', 'North', 'North depot');
  await o.choose('Line 1 origin', 'Goods', line);
  await o.press('Save draft');
  const receipt = o.record();
  await o.press('Mark ready');
  await o.press('Confirm Mark ready');
  await o.press('Receive stock');
  await o.press('Confirm Receive stock');
  assert.match(await o.text(), /Receive stock complete\./u);
  return receipt;
}

/** A task on the record's page: pressed, filled, reviewed, confirmed. */
export async function task(
  o: OwnerClicks,
  label: string,
  fields: Readonly<Record<string, string>> = {},
) {
  await o.press(label);
  for (const [name, value] of Object.entries(fields)) await o.fill(name, value);
  await o.press('Review ' + label);
  const reviewed = await o.text();
  await o.press('Confirm ' + label);
  assert.match(await o.text(), new RegExp(label + ': done', 'u'));
  await o.press('Back to order');
  return reviewed;
}

/** One move of the record on screen, reviewed and confirmed. */
export async function move(o: OwnerClicks, label: string) {
  await o.press(label);
  await o.press('Confirm ' + label);
  assert.match(await o.text(), new RegExp(label + ' complete\\.', 'u'));
}

/** Date and issue the customer's draft invoice; its record and rows. */
export async function issueDraftInvoice(o: OwnerClicks, customer: string) {
  await ownList(o, 'Customer invoices');
  await o.openRow(customer, 'Draft');
  const record = o.record();
  await o.press('Edit');
  await o.fill('Document date', companyToday());
  await o.press('Save draft');
  return { record, ...(await issue(o)) };
}

/** Issue of the document on screen: what its review showed, its number. */
export async function issue(o: OwnerClicks) {
  await o.press('Issue');
  const { rows } = await o.preview();
  await o.press('Confirm Issue');
  const shown = await o.text();
  assert.match(shown, /Issue complete\./u);
  return { rows, number: / Number ([A-Z]+-\d+)/u.exec(shown)?.[1] ?? '' };
}

/** Money in or out on its ordinary form, saved and opened, not issued. */
export async function money(
  o: OwnerClicks,
  entry: string,
  given: {
    readonly name: string;
    readonly customer: string;
    readonly amount: string;
    readonly heldFor?: string;
  },
) {
  await ownList(o, entry);
  await o.press('New');
  await o.fill('Customer', given.customer);
  if (given.heldFor) await o.fill('Held for', given.heldFor);
  await o.fill('Name', given.name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.fill('Amount', given.amount);
  await o.press('Save');
  await o.open(given.name);
  return o.record();
}

/** Use money received on an open invoice, from the payment on screen. */
export async function applyTo(
  o: OwnerClicks,
  document: string,
  amount: string,
) {
  await o.press('Show open balances');
  await o.fill('Document', document);
  await o.fill('Amount to apply (CAD)', amount);
  await o.press('Review payment');
  await o.press('Confirm payment application');
  assert.match(
    await o.text(),
    new RegExp(`Applied ${amount.replace('.', '\\.')} CAD`, 'u'),
  );
}

/** Issue of money that comes out of a payment: a refund or a held deposit. */
export async function issueFrom(o: OwnerClicks, page: Page, payment: string) {
  await o.press('Issue');
  await page.getByLabel(payment, { exact: true }).check();
  await o.press('Review');
  const { rows } = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return rows;
}

/** An item's row on "Stock by item" and "Inventory value", by column words. */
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
  assert.equal(value['Unvalued quantity'], '0', item + ' has unvalued stock');
  return {
    onHand: stock['On hand'],
    owed: stock.Committed,
    value: value['Known value'],
  };
}

/** The company's trial balance page: account, name, debit and credit. */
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
