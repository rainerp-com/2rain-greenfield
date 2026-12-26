/**
 * TASKS-BOOKS, task 3: four people of the company of `tasks-books-company.ts`,
 * invited one after the other, each at a computer of their own with a passkey
 * and a role, all four signed in at once.
 */
import assert from 'node:assert/strict';

import { ILSE, OMAR, PRIYA, THEO } from './tasks-books-company.js';
import { giveRole, takeRole } from './owner-clicks-repair.js';
import type { OwnerClicks } from './owner-clicks.js';
import { startBlindCount } from './owner-clicks-count.js';
import { companyTask, companyToday } from './owner-clicks-journey.js';
import {
  buyTogether,
  invitePerson,
  move,
  newItem,
  newParty,
  ownList,
  setUpCompany,
  type Shop,
} from './three-in-one.js';

const DENIED = /Access denied|Company access required/u;
/** A step that shows this person nothing: a refusal page, or a page that says
 * that access is denied. */
async function denied(who: OwnerClicks, step: () => Promise<unknown>) {
  await who
    .refused(async () => {
      await step();
    })
    .catch((error: Error) => {
      if (!/the step was not refused/u.test(error.message)) throw error;
    });
  assert.match(
    await who.text(),
    DENIED,
    'a person reached what no role of theirs gives them',
  );
}

export async function fourPeople(shop: Shop) {
  const { o, page, f } = shop;
  const company = await setUpCompany(shop, []);
  await newItem(o, { sku: 'PUMP', name: 'Fuel pump' });
  await newParty(o, 'S-01', 'Supplier A');
  await newParty(o, 'C-01', 'Casey Lund');
  await newParty(o, 'W-01', 'Ilse Crane');
  await o.sidebar('Customers and suppliers');
  await o.open('Ilse Crane');
  const contact = o.record();
  await o.taskWindow('Add role', { Role: 'Worker' });

  await o.sidebar('Jobs');
  await o.press('New');
  await o.fill('Name', 'J-1');
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Customer', 'Casey', 'Casey Lund');
  await o.fill('Line 1 description', 'New fuel pump');
  await o.fill('Line 1 quantity', '1');
  await o.fill('Line 1 charge', '88');
  await o.choose('Line 1 product', 'Fuel', 'Fuel pump');
  await o.press('Save draft');
  const job = o.address();
  await move(o, 'Open');
  await ownList(o, 'Customer invoices');
  const invoices = o.address();
  await o.press('New');
  await o.fill('Name', 'Invoice of J-1');
  await o.fill('Currency', 'CAD');
  await o.choose('Customer', 'Casey', 'Casey Lund');
  await o.fill('Line 1 item', 'Work and parts');
  await o.fill('Line 1 amount', '373');
  await o.press('Save draft');
  const invoice = o.address();
  shop.mark('a job and an invoice');

  const people = [
    { name: 'Ilse Crane', role: ILSE.name, computer: '127.0.0.3', contact },
    { name: 'Theo Marsh', role: THEO.name, computer: '127.0.0.4' },
    { name: 'Omar Pike', role: OMAR.name, computer: '127.0.0.5' },
    { name: 'Priya Holt', role: PRIYA.name, computer: '127.0.0.6' },
  ] as const;
  const signedIn: OwnerClicks[] = [];
  for (const one of people) {
    const person = await invitePerson(shop, { ...one, company });
    await person.home();
    signedIn.push(person);
    shop.mark(one.name);
  }
  const [ilse, theo, omar, priya] = signedIn as [
    OwnerClicks,
    OwnerClicks,
    OwnerClicks,
    OwnerClicks,
  ];
  // All four at once, each with the lists of their own role.
  // The office writes bills; the desk writes invoices and reads no bill.
  await theo.visit(invoice);
  assert.match(await theo.text(), /Invoice of J-1/u);
  await denied(theo, () => theo.sidebar('Office bill'));
  await omar.sidebar('Stock counts');
  assert.match(await omar.text(), /New/u);
  await priya.sidebar('Office bill');
  assert.match(await priya.text(), /New/u);
  shop.mark('three with their own lists');

  // Ilse: her job, with the names of the item and the customer; no invoice.
  await ilse.visit(job);
  const read = await ilse.text();
  assert.match(read, /Customer Casey Lund/u);
  assert.match(read, /New fuel pump 1 88\.00 CAD Fuel pump/u);
  assert.ok(await ilse.offers('Clock in as Ilse Crane'));
  assert.ok(await ilse.offers('Take work lines from stock'));
  // TODAY WRONG, words only: her menu still names the list she may not open,
  // and the refusal speaks of the company, not of the list.
  assert.ok(await ilse.hasSidebarEntry('Customer invoices'));
  for (const address of [invoice, invoices]) {
    await denied(ilse, () => ilse.visit(address));
    assert.match(
      await ilse.text(),
      /Company access required The requested company is unavailable, inactive, or not currently authorized/u,
    );
    assert.doesNotMatch(await ilse.text(), /373/u);
  }
  shop.mark('what Ilse may read');

  // TODAY MISSING: a role is held in one company, and customers belong to all
  // of them: the office reads their names and can add none.
  await priya.home();
  await priya.sidebar('Customers and suppliers');
  assert.match(await priya.text(), /Casey Lund/u);
  assert.ok(!(await priya.offers('New')));

  // She orders goods. TODAY WRONG: she cannot write that they arrived. The rule
  // of a received line reads the unit of the item, which no role of one company
  // may; she reads a code, and the arrival stays without its line.
  let refused = '';
  await priya.refused(async () => {
    await buyTogether(priya, 'Lot 1', [
      { item: 'Fuel pump', quantity: '2', cost: '52' },
    ]).catch(async () => {
      refused = await priya.text();
    });
  });
  assert.match(
    refused,
    /Operation refused The provider refused this operation for a reason this application cannot yet present in plain language\. .*MODULE_VALIDATION_OPERAND_UNREADABLE/u,
  );
  assert.match(refused, /Goods receipts/u);
  // Omar starts a count of the store.
  await startBlindCount(omar);
  shop.mark('what the office and the shop floor write');

  // TODAY WRONG, words only, as on the pages of `tasks-books`: the month cannot
  // be closed on its last day, and a bill or an invoice in a closed month is
  // refused without the month.
  const companyPage = async () => {
    await o.home();
    await o.sidebar('Companies');
    await o.open('DEFAULT');
  };
  const through = 'Close books through (YYYY-MM-DD)';
  await companyPage();
  await o.press('Close books through');
  await o.fill(through, companyToday());
  await o.press('Review Close books through');
  await o.press('Confirm Close books through');
  assert.match(
    await o.text(),
    /Save unavailable The semantic operation could not be completed safely\. .* Earlier steps may have committed\. The latest operation could not be verified\./u,
  );
  await companyPage();
  const closed = { [through]: '2025-12-31' };
  await companyTask(o, 'Close books through', closed, closed);
  await o.visit(invoice);
  await o.press('Edit');
  await o.fill('Document date', '2025-12-15');
  await o.press('Save draft');
  const late = await o.pressRefused('Issue');
  assert.match(
    late,
    /Save unavailable The semantic operation could not be completed safely\./u,
  );
  assert.doesNotMatch(late, /closed|2025/iu);
  await o.home();
  shop.mark('a closed month');

  // Undo: the role taken away; her next page is refused. Then given again.
  await ilse.visit(job);
  const { rows } = await f.pool.query<{ id: string }>(
    "SELECT principal_id::text AS id FROM platform.staff_accounts WHERE display_name='Ilse Crane'",
  );
  const her = { staffId: rows[0]!.id, person: 'Ilse Crane', company };
  // The sign-in takes 30 requests in 15 minutes from one address; those minutes
  // pass on the test's clock.
  await f.pool.query(
    "UPDATE platform.staff_attempts SET window_start=window_start-interval '16 minutes'",
  );
  await shop.unwatched(async () => {
    await takeRole(page, f, her);
    await o.home();
  });
  await denied(ilse, () => ilse.visit(job));
  await shop.unwatched(async () => {
    await giveRole(page, f, { ...her, role: ILSE.name });
    await o.home();
  });
  await ilse.visit(job);
  assert.match(await ilse.text(), /Casey Lund/u);
  shop.mark('taken away and given again');
}
