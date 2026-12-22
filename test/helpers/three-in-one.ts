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
import {
  giveRole,
  inviteStaff,
  linkStaffRecord,
} from './owner-clicks-repair.js';
import { ownList } from './owner-clicks-starter.js';
import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from './staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from './staff-browser-sign-in.js';
import { startStaffWorkerProcess } from './staff-worker-process.js';
import { COST_STEPS, threeInOneInitial } from './three-in-one-setup.js';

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
  readonly unwatched: <T>(
    run: () => Promise<T>,
    /** False when the journey ends with it. */
    again?: boolean,
  ) => Promise<T>;
}

/** One configured company, its owner signed in, no record in it yet. */
export async function withThreeInOne(
  t: TestContext,
  run: (shop: Shop) => Promise<void>,
  options: { readonly worker?: true; readonly costs?: true } = {},
) {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  const people: OwnerClicks[] = [];
  let recording = false;
  let output = () => '';
  const initial = threeInOneInitial(options.costs ? COST_STEPS : undefined);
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
        // Whether the last stretch of the journey was already compared.
        let compared = false;
        await run({
          f,
          o,
          page,
          mark: (phase) => clock.mark(phase),
          joins: (person) => {
            people.push(person);
          },
          unwatched: async (work, again = true) => {
            compare();
            compared = true;
            recording = false;
            try {
              return await work();
            } finally {
              recording = true;
              for (const one of people) one.takeRequests();
              compared = !again;
            }
          },
        });
        for (const one of people) one.assertClean('during the daily work');
        if (!compared) compare();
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
  /** Only with `costs`: a rental's supplies. */
  rental: 'Take from stock (Rental orders supplies slip)',
} as const;

/** The first warehouse, the books, one cash account and the stock accounts. */
export async function setUpCompany(
  shop: Shop,
  takes: readonly (keyof typeof TAKES)[],
) {
  await clickFirstLocation(shop.o);
  return setUpBooks(shop, takes);
}

/** The same without the warehouse, for a company that already has one. */
export async function setUpBooks(
  { o }: Shop,
  takes: readonly (keyof typeof TAKES)[],
) {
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

/**
 * The owner invites a person, who enrols and signs in at their own computer
 * and is given one company role; `contact` links them to their record.
 */
export async function invitePerson(
  shop: Shop,
  given: {
    readonly name: string;
    readonly role: string;
    readonly company: string;
    readonly contact?: string;
  },
): Promise<OwnerClicks> {
  const { f, page } = shop;
  return shop.unwatched(async () => {
    const { token, staffId } = await inviteStaff(page, f, given.name);
    const context = await (await secondComputer(f)).newContext();
    const theirs = await context.newPage();
    theirs.setDefaultTimeout(15000);
    await passkeyDevice(context, theirs);
    await enroll(theirs, f, token);
    await signIn(theirs, f);
    if (given.contact) await linkStaffRecord(page, staffId, given.contact);
    await giveRole(page, f, { ...given, staffId, person: given.name });
    const person = ownerClicks(
      theirs,
      f.realm.erpOrigin,
      f.realm.identityOrigin,
    );
    await person.watch();
    shop.joins(person);
    await shop.o.home();
    return person;
  });
}

/** A minute on the company's wall clock, `minutes` from now. */
export const wall = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');

/** The place a unit is at while a customer has it. */
export const OUT = 'Out with customers';
export async function newFleetUnit(o: OwnerClicks, name: string, item: string) {
  await o.sidebar('Locations');
  await o.press('New');
  await o.fill('Code', 'OUT');
  await o.fill('Name', OUT);
  await o.fill('Type', 'Warehouse');
  await o.press('Save');
  await o.sidebar('Fleet units');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Stock item', item);
  await o.fill('Kept at', 'North depot');
  await o.fill('Out at', OUT);
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + name);
}

/** A rental quote for Customer A, agreed for two days from now, on screen. */
export async function quoteRental(o: OwnerClicks, name: string) {
  await o.sidebar('Rental orders');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Customer', 'Customer A');
  await o.fill('Currency', 'CAD');
  await o.fill('Starts at', wall(-1));
  await o.fill('Ends at', wall(2 * 24 * 60));
  await o.press('Save');
  await o.sidebar('Rental orders');
  await o.open(name);
  return o.address();
}

/** The rental prices everyone pays, from the order on screen. */
export async function publishRentalPrices(o: OwnerClicks) {
  await o.press('Show prices');
  for (const [rule, words, price] of [
    ['Daily rate', 'per day', '45'],
    ['Delivery fee', 'once, at the start', '25'],
  ] as const) {
    await o.fill(`${rule} ${words} (CAD)`, price);
    await o.fill(`${rule} applies from`, '2026-01-01');
    await o.press(`Review ${rule} price`);
    assert.deepEqual((await o.preview()).rows, [
      [rule, `CAD ${price}.00 ${words}`, '2026-01-01'],
    ]);
    await o.press('Confirm price');
  }
}

/** The quote is agreed only with the named role's approval. */
export async function agreeRental(
  o: OwnerClicks,
  approver: OwnerClicks,
  rental: { readonly name: string; readonly address: string },
) {
  await o.visit(rental.address);
  assert.ok(
    !(await o.offers('Hold Fleet unit')),
    'an unapproved quote could be booked',
  );
  await o.press('Agree');
  assert.equal(await o.heading(), 'Agree needs an approval');
  await o.press('Ask for approval');
  await approver.sidebar('Rental orders');
  await approver.open(rental.name);
  await approver.fill('Reason', 'Price and dates are fine');
  await approver.press('Approve');
  assert.match(await approver.text(), /Decision recorded\./u);
  await o.visit(rental.address);
  await move(o, 'Agree');
}

/** Book `unit` from the next minute; returns the minute it opens. */
export async function bookUnit(o: OwnerClicks, unit: string, address: string) {
  await o.visit(address);
  const opens = wall(new Date().getSeconds() > 45 ? 2 : 1);
  await task(o, 'Hold Fleet unit', {
    Start: opens,
    End: wall(2 * 24 * 60),
    'Which Fleet units': unit,
  });
  await task(o, 'Confirm Fleet unit');
  return opens;
}

/** Hand the booked unit over once its minute has come (a real clock). */
export async function handOver(o: OwnerClicks, address: string, opens: string) {
  while (wall(0) < opens) await new Promise((r) => setTimeout(r, 500));
  await o.visit(address);
  const reviewed = await task(o, 'Hand over Fleet unit');
  assert.match(
    reviewed,
    new RegExp(`Stock: 1 EA of .* moves from North depot to ${OUT}\\.`, 'u'),
  );
}

/** Money taken from Customer A and held for `rental` until it comes back. */
export async function takeDeposit(
  { o, page }: Shop,
  rental: string,
  amount: string,
  receipt: string,
) {
  await money(o, 'Customer payments', {
    name: 'Deposit in',
    customer: 'Customer A',
    amount,
  });
  assert.equal((await issue(o)).number, receipt);
  await money(o, 'Deposits held', {
    name: 'Deposit 1',
    customer: 'Customer A',
    amount,
    heldFor: rental,
  });
  assert.deepEqual(
    (await issueFrom(o, page, `Deposit in · ${receipt}`)).map((row) => row[0]),
    ['2500 Other current liabilities', '1100 Accounts receivable'],
    'a deposit is owed back, not income',
  );
}

/** A job with one line of parts and, unless it is ours, one of labour. */
export async function newJob(
  o: OwnerClicks,
  job: {
    readonly name: string;
    readonly customer: string;
    readonly parts: string;
    readonly charge: string;
    readonly labour?: string;
    readonly unit?: string;
  },
) {
  await o.sidebar('Jobs');
  await o.press('New');
  await o.fill('Name', job.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Customer', job.customer.split(' ')[0]!, job.customer);
  if (job.unit) await o.choose('Fleet unit', 'Loader', job.unit);
  await o.fill('Line 1 description', 'Replace the seals');
  await o.fill('Line 1 quantity', job.parts);
  await o.fill('Line 1 charge', job.charge);
  await o.choose('Line 1 product', 'Seal', 'Seal kit');
  if (job.labour) {
    await o.press('Add line');
    await o.fill('Line 2 description', 'Bench work');
    await o.fill('Line 2 quantity', '2');
    await o.fill('Line 2 charge', job.labour);
    await o.choose('Line 2 product', 'Bench', 'Bench work');
  }
  await o.press('Save draft');
  const record = { record: o.record(), address: o.address() };
  await move(o, 'Open');
  return record;
}

/** The owner prepares a slip of the job's parts; `taker` confirms it. */
export async function takeParts(
  o: OwnerClicks,
  taker: OwnerClicks,
  job: string,
  expected: { readonly quantity: string; readonly value: string },
) {
  await o.visit(job);
  await task(o, 'Take work lines from stock');
  await taker.visit(job);
  await taker.press('Open work lines slip');
  const slip = taker.record();
  await taker.press('Take from stock');
  const [row, ...more] = (await taker.preview()).rows;
  assert.deepEqual(
    [row?.[2], row?.at(-2), more.length],
    [expected.quantity, expected.value, 0],
    'the parts do not leave at what they cost',
  );
  await taker.press('Confirm Take from stock');
  assert.match(await taker.text(), /Take from stock complete\./u);
  return slip;
}

interface Bought {
  readonly item: string;
  readonly quantity: string;
  readonly cost: string;
}

/** Bought and received at cost: a purchase order, then its goods receipt. */
export async function buy(
  o: OwnerClicks,
  lot: Bought & {
    readonly name: string;
    /** Received at; noon yesterday unless said. */
    readonly receivedAt?: () => Promise<string>;
  },
) {
  return buyTogether(o, lot.name, [lot], lot.receivedAt);
}

/** The same for several items on one order and one receipt. */
export async function buyTogether(
  o: OwnerClicks,
  name: string,
  items: readonly Bought[],
  receivedAt?: () => Promise<string>,
) {
  const lines = items.map((item, index) => ({
    ...item,
    at: `Line ${String(index + 1)}`,
    description:
      'Goods of ' + name + (index ? `, line ${String(index + 1)}` : ''),
    search: item.item.split(' ')[0]!,
  }));
  await ownList(o, 'Purchase orders');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  for (const line of lines) {
    if (line !== lines[0]) await o.press('Add line');
    await o.fill(`${line.at} description`, line.description);
    await o.fill(`${line.at} ordered`, line.quantity);
    await o.fill(`${line.at} unit`, 'EA');
    await o.fill(`${line.at} unit price`, line.cost);
    await o.fill(
      `${line.at} amount`,
      (Number(line.quantity) * Number(line.cost)).toFixed(2),
    );
    await o.choose(`${line.at} product`, line.search, line.item);
  }
  await o.press('Save draft');
  await o.press('Open');
  await o.press('Confirm Open');
  assert.match(await o.text(), / Open Open complete\./u);

  await ownList(o, 'Goods receipts');
  await o.press('New');
  await o.fill('Name', 'Delivery of ' + name);
  await o.fill('Currency', 'CAD');
  const yesterday = new Date(Date.now() - 86_400_000);
  await o.fill(
    'Received at',
    receivedAt
      ? await receivedAt()
      : yesterday.toISOString().slice(0, 10) + 'T12:00',
  );
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Purchase order', 'Lot', name);
  for (const line of lines) {
    if (line !== lines[0]) await o.press('Add line');
    await o.fill(`${line.at} description`, line.description);
    await o.fill(`${line.at} received`, line.quantity);
    await o.fill(`${line.at} unit cost`, line.cost);
    await o.fill(`${line.at} unit`, 'EA');
    await o.choose(`${line.at} product`, line.search, line.item);
    await o.choose(`${line.at} stock location`, 'North', 'North depot');
    await o.choose(`${line.at} origin`, 'Goods', line.description);
  }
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
