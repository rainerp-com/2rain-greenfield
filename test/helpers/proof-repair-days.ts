/**
 * PROOF-1, SCENARIOS-REPAIR.md: each scenario with its amounts, stock and
 * undo, one job each in one workshop. Amounts owed and stock are compared
 * with what they were before the scenario, so the order does not matter.
 */
import assert from 'node:assert/strict';

import {
  FILTER,
  payHours,
  sellHours,
  type Line,
  type repairDay,
} from './proof-repair.js';
import { applyTo, daysAgo, money, move, type Shop } from './three-in-one.js';

type Day = ReturnType<typeof repairDay>;
export type Scenario = (shop: Shop, day: Day) => Promise<void>;
const by = (after: string, before: string) =>
  (Number(after) - Number(before)).toFixed(2);

/** Pieces and value an item gained or lost since. */
async function shelfSince(day: Day, item: string) {
  const [pieces, value] = (await day.shelf(item)).split(' / ');
  return async () => {
    const [now, worth] = (await day.shelf(item)).split(' / ');
    return `${String(Number(now) - Number(pieces))} / ${by(worth!, value!)}`;
  };
}
async function owedSince(day: Day) {
  const before = await day.owed();
  return async () => by(await day.owed(), before);
}

/** S1 steps 1 to 3: 3 filters and 2:00, completed, billed and issued. */
async function billedOnce(shop: Shop, day: Day, name: string) {
  const { o } = shop;
  const job = await day.job(name, [FILTER('3')]);
  const slip = await day.take(job);
  await day.clocked(job, 120);
  assert.deepEqual(await day.costs(job), { parts: '22.50', labour: '60.00' });
  await o.visit(job);
  await move(o, 'Complete');
  await day.bill(job);
  const invoice = await day.issue(job);
  assert.equal(invoice.total, '182.00');
  return { job, slip, invoice };
}
const reopened = async ({ o }: Shop, job: string) => {
  await o.visit(job);
  await move(o, 'Reopen');
};
const completed = async ({ o }: Shop, job: string) => {
  await o.visit(job);
  await move(o, 'Complete');
};
const raise = async (
  { o }: Shop,
  day: Day,
  job: string,
  needed: string,
  price: string,
) =>
  day.edit(job, async () => {
    await o.fill('Line 1 needed', needed);
    await o.fill('Line 1 price', price);
    await o.fill('Line 1 charge', (Number(needed) * Number(price)).toFixed(2));
  });

/** Runs first: this company has no price and no cost of an hour yet. */
export const unpriced: Scenario = async (shop, day) => {
  const { o } = shop;
  const job = await day.job('Unpriced', [FILTER('1')]);
  await day.clocked(job, 60, 6);
  await o.visit(job);
  // S25: an hour without a cost is told, never counted as 0.00.
  assert.match(
    await o.text(),
    /1 (?:time )?entr(?:y|ies)[^.]*no (?:pay )?rate/iu,
  );
  await completed(shop, job);
  const said = await day.refusedBill(job, 'Bill time');
  assert.match(said, /Pilot owner|Ana Tech/u);
  assert.equal((await day.invoiced(job)).drafts, 0);
  await sellHours(o, '64');
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '64.00');
  // Undo: the draft away, and the hour can be billed again.
  await day.removeDraft(job);
  assert.equal((await day.invoiced(job)).drafts, 0);
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '64.00');
  await day.removeDraft(job);
  await payHours(o, job, '30');
  assert.equal((await day.costs(job)).labour, '30.00');
};

export const reopenedJob: Scenario = async (shop, day) => {
  const { o } = shop;
  const shelf = await shelfSince(day, 'Oil filter');
  const owed = await owedSince(day);
  const { job } = await billedOnce(shop, day, 'Pump');
  assert.equal(await shelf(), '-3 / -22.50');
  assert.equal(await owed(), '182.00');
  // 3: nothing more to bill.
  assert.match(await day.bill(job), /Nothing new to bill/u);
  assert.equal((await day.invoiced(job)).drafts, 0);
  // Variation d: opened again and completed with nothing added.
  await reopened(shop, job);
  await completed(shop, job);
  await day.bill(job);
  assert.equal((await day.invoiced(job)).drafts, 0);
  // 4 and 5: raised, taken, half an hour.
  await reopened(shop, job);
  await raise(shop, day, job, '5', '18.00');
  const slip = await day.take(job);
  await day.clocked(job, 30);
  assert.equal(await shelf(), '-5 / -37.50');
  assert.deepEqual(await day.costs(job), { parts: '37.50', labour: '75.00' });
  await completed(shop, job);
  await day.bill(job);
  const second = await day.issue(job);
  assert.equal(second.total, '68.00');
  assert.equal(await owed(), '250.00');
  // 6
  await day.bill(job);
  assert.deepEqual(await day.invoiced(job), {
    issued: '250.00',
    draft: '0.00',
    papers: 2,
    drafts: 0,
  });
  // Undo.
  await o.visit(second.address);
  await move(o, 'Void');
  assert.equal(await owed(), '182.00');
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '68.00');
  await day.putBack(
    slip,
    'Oil filter',
    ['2', '2'],
    'No, they are no longer owed',
  );
  assert.equal(await shelf(), '-3 / -22.50');
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '32.00');
  await day.removeDraft(job);
};

export const newLine: Scenario = async (shop, day) => {
  const { o } = shop;
  const { job } = await billedOnce(shop, day, 'Pump a');
  await reopened(shop, job);
  await day.edit(job, async () => {
    await o.press('Add line');
    await day.fillLine(2, FILTER('2'));
  });
  await day.take(job);
  await day.clocked(job, 30);
  await completed(shop, job);
  await day.bill(job);
  assert.equal((await day.issue(job)).total, '68.00');
};

export const newPrice: Scenario = async (shop, day) => {
  const { job } = await billedOnce(shop, day, 'Pump b');
  await reopened(shop, job);
  await raise(shop, day, job, '5', '20.00');
  await day.take(job);
  await day.clocked(job, 30);
  await completed(shop, job);
  await day.bill(job);
  assert.equal((await day.issue(job)).total, '72.00');
  assert.equal((await day.invoiced(job)).issued, '254.00');
};

export const draftGrows: Scenario = async (shop, day) => {
  const job = await day.job('Pump e', [FILTER('3')]);
  await day.take(job);
  await day.clocked(job, 120);
  await completed(shop, job);
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '182.00');
  await reopened(shop, job);
  await raise(shop, day, job, '5', '18.00');
  await day.take(job);
  await day.clocked(job, 30);
  await completed(shop, job);
  await day.bill(job);
  assert.deepEqual(await day.invoiced(job), {
    issued: '0.00',
    draft: '250.00',
    papers: 0,
    drafts: 1,
  });
  assert.equal((await day.issue(job)).total, '250.00');
};

const VISIT = (charge: string): Line => ({
  words: 'Visit',
  needed: '1',
  price: charge,
  charge,
  product: 'Site visit',
});
/**
 * S1 f cannot be set up on a job that bills what was taken: a line that takes
 * no stock is never billed by a button there. It is said in words.
 */
export const visitUnbilled: Scenario = async (shop, day) => {
  const job = await day.job('Pump f', [VISIT('90.00')]);
  await completed(shop, job);
  assert.match(
    await day.bill(job),
    /Visit on Pump f, 90\.00, does not come from stock and is not billed by this button\./u,
  );
  assert.equal((await day.invoiced(job)).drafts, 0);
};

export const chargeOnce: Scenario = async (shop, day) => {
  const { o, page } = shop;
  const charge = await day.charge('Travel', '85.00');
  const first = await day.collect('Charges');
  assert.deepEqual(first.lines, ['— Travel 85.00 CAD']);
  await o.press('Issue');
  await o.press('Confirm Issue');
  const nothing = async (name: string) => {
    const again = await day.collect(name);
    assert.match(
      again.said,
      /Nothing new to collect for this customer and period\./u,
    );
    assert.deepEqual(again.lines, []);
  };
  await nothing('Charges again');
  await o.visit(charge);
  await o.press('Edit');
  await o.fill('Amount', '95.00');
  await o.press('Save');
  await nothing('After the edit');
  await o.visit(charge);
  await o.press('Archive');
  await o.press('Confirm Archive');
  await o.sidebar('Charges');
  await o.press('Show archived');
  await o.open('Travel');
  await o.press('Restore');
  if (await page.getByRole('button', { name: 'Confirm Restore' }).count())
    await o.press('Confirm Restore');
  await nothing('After the restore');
};

/** What a refused void says today, whatever the reason was. */
const NO_REASON =
  'SOMETHING WENT WRONG Save unavailable The semantic operation could not be completed safely. Check the record, then ask for this operation again. Reference: OPERATION_UNAVAILABLE';

/** S2's job: 5 hoses at 4.00 sold at 11.00, and three hours: 247.00. */
async function tractor(shop: Shop, day: Day, name: string) {
  const job = await day.job(name, [
    {
      words: 'Hose',
      needed: '5',
      price: '11.00',
      charge: '55.00',
      product: 'Rubber hose',
    },
  ]);
  const slip = await day.take(job);
  await day.clocked(job, 180);
  await completed(shop, job);
  await day.bill(job);
  const invoice = await day.issue(job);
  assert.equal(invoice.total, '247.00');
  assert.deepEqual(await day.costs(job), { parts: '20.00', labour: '90.00' });
  return { job, slip, invoice };
}

export const hoseBack: Scenario = async (shop, day) => {
  const { o } = shop;
  const shelf = await shelfSince(day, 'Rubber hose');
  const owed = await owedSince(day);
  const { job, slip } = await tractor(shop, day, 'Tractor a');
  await day.putBack(
    slip,
    'Rubber hose',
    ['5', '1'],
    'No, they are no longer owed',
  );
  assert.equal(await shelf(), '-4 / -16.00');
  const credit = await day.credit(job);
  assert.equal(credit.total, '11.00');
  assert.equal(await owed(), '236.00');
  assert.equal((await day.costs(job)).parts, '16.00');
  assert.equal(await day.creditAgain(job), 0);
  // Undo: the credit away, 247.00 again. TODAY WRONG: a credit that is used
  // on its invoice must be released first, and nothing says so.
  await o.visit(credit.address);
  await o.press('Void');
  await o.press('Confirm Void');
  assert.equal(await o.text(), NO_REASON);
  await o.visit(credit.address);
  await o.press('Show applied amounts');
  await o.press('Release');
  await o.press('Confirm release of an applied amount');
  await o.visit(credit.address);
  await move(o, 'Void');
  assert.equal(await owed(), '247.00');
};

export const hoseForgotten: Scenario = async (shop, day) => {
  const { o } = shop;
  const shelf = await shelfSince(day, 'Rubber hose');
  const owed = await owedSince(day);
  const { job } = await tractor(shop, day, 'Tractor b');
  await reopened(shop, job);
  await raise(shop, day, job, '6', '11.00');
  await day.take(job);
  await completed(shop, job);
  await day.bill(job);
  const second = await day.issue(job);
  assert.equal(second.total, '11.00');
  assert.equal(await owed(), '258.00');
  assert.equal(await shelf(), '-6 / -24.00');
  assert.equal((await day.costs(job)).parts, '24.00');
  await o.visit(second.address);
  await move(o, 'Void');
  assert.equal(await owed(), '247.00');
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '11.00');
  await day.removeDraft(job);
};

/** Runs second: a person's entries only ever run forward in time. */
export const payRates: Scenario = async (shop, day) => {
  const { o } = shop;
  const job = await day.job('Two rates', [FILTER('1')]);
  await payHours(o, job, '33', daysAgo(4).slice(0, 10));
  await payHours(o, job, '30', daysAgo(3).slice(0, 10));
  await day.clocked(job, 120, 5);
  await day.clocked(job, 60, 4);
  assert.equal((await day.costs(job)).labour, '93.00');
  await completed(shop, job);
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '192.00');
  await day.removeDraft(job);
};

/** S2 f: a paid invoice is not voided; the credit of S2 a is the way out. */
export const paidInvoice: Scenario = async (shop, day) => {
  const { o } = shop;
  const owed = await owedSince(day);
  const { job, slip, invoice } = await tractor(shop, day, 'Tractor f');
  await money(o, 'Job payments', {
    name: 'Payment f',
    customer: 'Customer A',
    amount: '247.00',
  });
  await move(o, 'Issue');
  await applyTo(o, `${invoice.number} · CAD 247.00`, '247.00');
  assert.equal(await owed(), '0.00');
  await o.visit(invoice.address);
  await o.press('Void');
  await o.press('Confirm Void');
  assert.equal(await o.text(), NO_REASON);
  await o.home();
  assert.equal(await owed(), '0.00');
  await day.putBack(
    slip,
    'Rubber hose',
    ['5', '1'],
    'No, they are no longer owed',
  );
  assert.equal((await day.credit(job)).total, '11.00');
  assert.equal(await owed(), '-11.00');
};

/** S1 c: two windows press Bill at the same moment. */
export const twoPress: Scenario = async (shop, day) => {
  const { o } = shop;
  const { job } = await billedOnce(shop, day, 'Pump c');
  await reopened(shop, job);
  await raise(shop, day, job, '5', '18.00');
  await day.take(job);
  await day.clocked(job, 30);
  await completed(shop, job);
  await day.billTogether(job);
  await o.home();
  assert.deepEqual(await day.invoiced(job), {
    issued: '182.00',
    draft: '68.00',
    papers: 1,
    drafts: 1,
  });
  await day.removeDraft(job);
};

/** S30, S31: what comes back comes back at what it left at. */
export const averages: Scenario = async (shop, day) => {
  const { o } = shop;
  const line = (needed: string): Line => ({
    words: 'Hose',
    needed,
    price: '11.00',
    charge: '11.00',
    product: 'Garden hose',
  });
  const at = () => day.shelf('Garden hose');
  const job = await day.job('Averages', [line('3')]);
  await day.take(job);
  assert.equal(await at(), '7 / 28.00');
  await day.buyNow('Garden hose', '7', '6');
  assert.equal(await at(), '14 / 70.00');
  await day.edit(job, () => o.fill('Line 1 needed', '5'));
  const last = await day.take(job);
  assert.equal(await at(), '12 / 60.00');
  assert.equal((await day.costs(job)).parts, '22.00');
  await day.putBack(
    last,
    'Garden hose',
    ['2', '2'],
    'No, they are no longer owed',
  );
  assert.equal(await at(), '14 / 70.00');
  assert.equal((await day.costs(job)).parts, '12.00');
};
export const thirds: Scenario = async (shop, day) => {
  const { o } = shop;
  const at = () => day.shelf('Short hose');
  const line = (needed: string): Line => ({
    words: 'Short',
    needed,
    price: '9.00',
    charge: '9.00',
    product: 'Short hose',
  });
  const job = await day.job('Thirds', [line('1')]);
  const one = await day.take(job);
  assert.equal((await day.costs(job)).parts, '3.33');
  assert.equal(await at(), '2 / 6.67');
  await day.edit(job, () => o.fill('Line 1 needed', '3'));
  const two = await day.take(job);
  assert.equal(await at(), '0 / 0.00');
  assert.equal((await day.costs(job)).parts, '10.00');
  for (const [slip, count] of [
    [two, '2'],
    [one, '1'],
  ] as const)
    await day.putBack(
      slip,
      'Short hose',
      [count, count],
      'No, they are no longer owed',
    );
  assert.equal(await at(), '3 / 10.00');
};

/** S37: an open job is billed; a separate charge joins the same draft. */
export const oneDraft: Scenario = async (shop, day) => {
  const { o } = shop;
  const job = await day.job('Month end', [FILTER('3')]);
  await day.take(job);
  await day.clocked(job, 120);
  await day.bill(job);
  assert.equal((await day.invoiced(job)).draft, '182.00');
  await day.charge('Hire of a mixer', '95.00');
  await day.collectOnto(job);
  assert.equal((await day.issue(job)).total, '277.00');
  await day.bill(job);
  assert.equal((await day.invoiced(job)).drafts, 0);
  assert.deepEqual((await day.collect('Nothing left')).lines, []);
};
