/**
 * FORTY-AGAIN-1: tasks 15 and 17 of the forty, by clicking in the real sign-in,
 * in the repair shop of `tasks-repair-steps.ts`: Ilse, the technician, takes a
 * generator in with two photos, and Priya, the office, orders and receives the
 * pumps for that job, enters the bill and pays it. Invented names only.
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';

import { lineOf, type OwnerClicks } from './owner-clicks.js';
import {
  companyTask,
  companyToday,
  stockAccounting,
} from './owner-clicks-journey.js';
import { REPAIR_OFFICE as OFFICE } from './forty-again-design.js';
import { setStaffPart } from './staff-parts.js';
import { TECHNICIAN } from './tasks-repair-steps.js';
import { balances, nextMinute, shelf, unpaid } from './forty-again-ten.js';
import {
  applyTo,
  invitePerson,
  issue,
  move,
  newItem,
  newParty,
  ownList,
  setUpCompany,
  task,
  type Shop,
  wall,
} from './three-in-one.js';

export interface RepairPeople {
  readonly ilse: OwnerClicks;
  readonly ilsePage: Page;
  readonly priya: OwnerClicks;
}
/** The books, a pump, two contacts, the generator, and two colleagues. */
export async function openRepairShop(shop: Shop): Promise<RepairPeople> {
  const { o } = shop;
  const company = await setUpCompany(shop, []);
  await companyTask(
    o,
    'Set up stock accounting',
    ...stockAccounting('Send goods back (Returned to supplier)'),
  );
  await newItem(o, { sku: 'PUMP', name: 'Fuel pump' });
  await newParty(o, 'S-01', 'Supplier A');
  await newParty(o, 'C-01', 'Casey Lund');
  await o.sidebar('Machines');
  await o.press('New');
  await o.fill('Name', 'Generator');
  await o.fill('Customer', 'Casey Lund');
  await o.press('Save');
  let ilsePage: Page | undefined;
  const ilse = await invitePerson(shop, {
    name: 'Ilse Crane',
    role: TECHNICIAN.name,
    company,
    onPage: (page) => {
      ilsePage = page;
    },
  });
  await ilse.home();
  const priya = await invitePerson(shop, {
    name: 'Priya Holt',
    role: OFFICE.name,
    company,
    computer: '127.0.0.4',
  });
  await priya.home();
  assert.ok(ilsePage);
  return { ilse, ilsePage, priya };
}

/** One pixel. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const photo = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: PIXEL,
});

/** 15. Ilse opens the job with its story and two photos; Priya sees both. One
 * is taken off with a reason, and put back; another job is cancelled. */
export async function takenIn(
  shop: Shop,
  { ilse, ilsePage, priya }: RepairPeople,
) {
  // The part waits for its yes; the installer's command opens it.
  await setStaffPart(shop.f, 'open-kinds', 'takeOffFiles');
  const open = async (name: string) => {
    await ilse.sidebar('Jobs');
    await ilse.press('New');
    await ilse.fill('Name', name);
    await ilse.fill('Currency', 'CAD');
    await ilse.fill('Story', 'does not start');
    await ilse.choose('Location', 'North', 'North depot');
    await ilse.choose('Customer', 'Casey', 'Casey Lund');
    await ilse.choose('Unit', 'Gen', 'Generator');
    // The form begins with a line for a part; none is known yet.
    await ilse.removeOnlyLine();
    await ilse.press('Save draft');
    await move(ilse, 'Open');
    return ilse.address();
  };
  const trial = await open('J-0');
  await ilse.visit(trial);
  await move(ilse, 'Cancel');

  const job = await open('J-1');
  await ilse.visit(job);
  await ilsePage
    .locator('[data-files-input]')
    .setInputFiles(['front.png', 'plate.png'].map(photo));
  const shown = (page: Page, count: number) =>
    page.waitForFunction(
      (n) =>
        document.querySelectorAll('[data-files-grid] [data-file-link]')
          .length === n,
      count,
    );
  await shown(ilsePage, 2);
  const told = async () => {
    await priya.visit(job);
    const page = await priya.text();
    assert.match(page, /Current Open\b/u);
    assert.match(page, /Story does not start/u);
    return page;
  };
  const both = await told();
  for (const name of ['front.png', 'plate.png'])
    assert.ok(both.includes(name + ' Download'), name + ' is not shown to her');

  await ilse.visit(job);
  await ilsePage.getByRole('button', { name: 'Take off plate.png' }).click();
  const off = ilsePage.locator('section[data-files-off]');
  await off.getByRole('textbox').fill('wrong machine');
  await off.getByRole('button', { name: 'Take off', exact: true }).click();
  await shown(ilsePage, 1);
  assert.match(
    await told(),
    /Taken off plate\.png .*taken off by Ilse Crane: wrong machine/u,
  );
  // Ilse's page still stands where it was: she puts it back there.
  await ilsePage.getByRole('button', { name: 'Put back plate.png' }).click();
  await shown(ilsePage, 2);
  assert.deepEqual(await balances(shop), {});
  return job;
}

/** 17. Two pumps at 52.00 for J-1: ordered from the job, received, billed and
 * paid by Priya; all of it back; and again. */
export async function pumpsForTheJob(
  shop: Shop,
  { priya }: RepairPeople,
  job: string,
) {
  await priya.visit(job);
  await priya.press('Edit');
  await priya.press('Add line');
  await priya.fill('Line 1 description', 'Fuel pump');
  await priya.fill('Line 1 needed', '2');
  await priya.fill('Line 1 price', '88');
  await priya.fill('Line 1 charge', '176');
  await priya.choose('Line 1 product', 'Fuel', 'Fuel pump');
  await priya.press('Save draft');
  const bought = async (name: string) => {
    await priya.visit(job);
    await priya.press('Order for this');
    await priya.fill('Name', name);
    await priya.fill('Currency', 'CAD');
    await priya.choose('Supplier', 'Supplier', 'Supplier A');
    // Its words are offered later; two orders with the same ones cannot be
    // told apart there.
    const words = 'Pumps, ' + name;
    await priya.fill('Line 1 description', words);
    await priya.fill('Line 1 unit price', '52');
    await priya.fill('Line 1 amount', '104');
    await priya.press('Save draft');
    const order = priya.address();
    await move(priya, 'Open');
    assert.match(
      await priya.text(),
      /What these lines are for Line 1 · Fuel pump: for J-1, line 1\./u,
    );

    await ownList(priya, 'Goods receipts');
    await priya.press('New');
    await priya.fill('Name', 'Arrival of ' + name);
    await priya.fill('Currency', 'CAD');
    await priya.fill('Received at', wall(0));
    await priya.choose('Location', 'North', 'North depot');
    await priya.choose('Purchase order', 'Pumps', name);
    await priya.fill('Line 1 description', 'Arrived, ' + name);
    await priya.fill('Line 1 received', '2');
    await priya.fill('Line 1 unit cost', '52');
    await priya.fill('Line 1 unit', 'EA');
    await priya.choose('Line 1 product', 'Fuel', 'Fuel pump');
    await priya.choose('Line 1 stock location', 'North', 'North depot');
    await priya.choose('Line 1 origin', 'Pumps', lineOf(words));
    await priya.press('Save draft');
    const arrival = priya.address();
    await move(priya, 'Mark ready');
    await move(priya, 'Receive stock');
    assert.equal(await shelf(shop, 'Fuel pump'), '2 / 104.00');

    await ownList(priya, 'Supplier bills');
    await priya.press('New');
    await priya.fill('Name', 'Bill of ' + name);
    await priya.fill('Currency', 'CAD');
    await priya.fill('Document date', companyToday());
    await priya.choose('Supplier', 'Supplier', 'Supplier A');
    await priya.fill('Line 1 description', 'Fuel pump');
    await priya.fill('Line 1 amount', '104');
    await priya.fill('Line 1 billed', '2');
    await priya.fill('Line 1 price', '52');
    await priya.fill('Line 1 unit', 'EA');
    await priya.choose('Line 1 request', 'Pumps', lineOf(words));
    await priya.choose(
      'Line 1 delivery',
      'Arrived',
      lineOf('Arrived, ' + name),
    );
    await priya.choose('Line 1 product', 'Fuel', 'Fuel pump');
    await priya.press('Save draft');
    const bill = priya.address();
    const { number } = await issue(priya);

    await ownList(priya, 'Supplier payments');
    await priya.press('New');
    await priya.fill('Supplier', 'Supplier A');
    await priya.fill('Name', 'Payment of ' + name);
    await priya.fill('Currency', 'CAD');
    await priya.fill('Document date', companyToday());
    await priya.fill('Amount', '104');
    await priya.press('Save');
    await priya.open('Payment of ' + name);
    const paid = priya.address();
    await issue(priya);
    await applyTo(priya, `Bill of ${name} · ${number} · CAD 104.00`, '104.00');
    return { order, arrival, bill, paid };
  };
  const PAID = { '1010': '-104.00', '1200': '104.00' };
  const first = await bought('Pumps for J-1 once');
  assert.deepEqual(await balances(shop), PAID);
  // Undo: the payment, the bill, and the goods go back to the supplier.
  await unpaid(priya, first.paid, first.bill);
  await priya.visit(first.arrival);
  await task(priya, 'Send goods back');
  await priya.sidebar('Returned to supplier');
  await priya.openRow('Draft');
  await move(priya, 'Mark ready');
  await move(priya, 'Send goods back');
  assert.equal(await shelf(shop, 'Fuel pump'), '0 / 0.00');
  assert.deepEqual(await balances(shop), {});
  // The order counts for the job until it is closed; then it can be ordered
  // again from there.
  await priya.visit(first.order);
  await move(priya, 'Close');
  // Stock moves in the order of its moments, and the form takes minutes.
  await nextMinute();
  await bought('Pumps for J-1 again');
  assert.deepEqual(await balances(shop), PAID);
  assert.equal(await shelf(shop, 'Fuel pump'), '2 / 104.00');
}
