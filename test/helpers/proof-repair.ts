/**
 * PROOF-1, SCENARIOS-REPAIR.md: the clicks of a workshop day on the signed-in
 * pages, over the jobs of `proof-jobs.ts`. Time is clocked by the page's own
 * buttons while the time clock of the database is held by the test, so hours
 * are exact; everything else runs by the real clock.
 */
import assert from 'node:assert/strict';

import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import {
  companyTask,
  companyToday,
  stockAccounting,
} from './owner-clicks-journey.js';
import { linkStaffRecord } from './owner-clicks-repair.js';
import { netByRole } from './from-blank-journey.js';
import {
  buy,
  daysAgo,
  issue as issueShown,
  move,
  newItem,
  newParty,
  ownList,
  setUpCompany,
  stockOf,
  task,
  wall,
  type Shop,
} from './three-in-one.js';

export interface Line {
  readonly words: string;
  readonly needed: string;
  readonly price: string;
  readonly charge: string;
  readonly product: string;
}
export interface Billed {
  readonly address: string;
  readonly number: string;
  readonly total: string;
}
const cents = (value: string | undefined) =>
  (value ?? '').replaceAll(',', '').replace(/^CAD\s*/u, '');

/** What the job "Pump" of S1 is sold at, unless a scenario says otherwise. */
export const FILTER = (needed: string, price = '18.00'): Line => ({
  words: 'Filter',
  needed,
  price,
  charge: (Number(needed) * Number(price)).toFixed(2),
  product: 'Oil filter',
});

/**
 * The workshop: books, stock accounts, items at cost, one customer, and the
 * signed-in owner as the person whose hours are clocked. No price of an hour
 * yet: the first scenario needs a company without one.
 */
export async function openWorkshop(
  shop: Shop,
  stock: readonly (readonly [string, string, string])[],
) {
  const { o, page, f } = shop;
  await setUpCompany(shop, []);
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  for (const source of [
    'Take from stock (Jobs parts slip)',
    'Put back in stock (Jobs parts return)',
  ])
    await companyTask(
      o,
      'Set up stock accounting',
      ...stockAccounting(source, '5000'),
    );
  for (const [n, [name]] of stock.entries())
    await newItem(o, { sku: `P-${String(n + 1)}`, name });
  await newItem(o, { sku: 'VISIT', name: 'Site visit', policy: 'Non-stocked' });
  await newParty(o, 'S-01', 'Supplier A');
  await newParty(o, 'C-01', 'Customer A');
  await newParty(o, 'W-01', 'Ana Tech');
  await o.sidebar('Customers and suppliers');
  await o.open('Ana Tech');
  const contact = o.record();
  await o.taskWindow('Add role', { Role: 'Worker' });
  const { rows } = await f.pool.query<{ id: string }>(
    'SELECT principal_id::text AS id FROM platform.staff_accounts',
  );
  assert.equal(rows.length, 1, 'only the owner is on the staff');
  await shop.unwatched(async () => {
    await page.goto(f.realm.identityOrigin + '/staff');
    await linkStaffRecord(page, rows[0]!.id, contact);
    await o.home();
  });
  for (const [n, [item, quantity, cost]] of stock.entries())
    await buy(o, { name: `Lot ${String(n + 1)}`, item, quantity, cost });
}
/** What an hour of the technician is sold at. */
export async function sellHours(o: OwnerClicks, rate: string) {
  await o.sidebar('Billing rates');
  await o.press('New');
  await o.fill('Name', 'Ana');
  await o.fill('Rate per hour', rate);
  await o.fill('Person', 'Ana Tech');
  await o.press('Save');
}
/** What an hour of the technician costs, from a day on; on any job. */
export const payHours = async (
  o: OwnerClicks,
  job: string,
  rate: string,
  from = '2026-01-01',
) => {
  await o.visit(job);
  await task(o, 'Add a pay rate', {
    Person: 'Ana Tech',
    'From date (YYYY-MM-DD)': from,
    'Rate per hour': rate,
    'Currency (for example CAD)': 'CAD',
  });
};

export function repairDay(
  shop: Shop,
  worker: OwnerClicks,
  as: string,
  /** The first clocked minute; every later entry follows the one before. */
  first = Date.now() - 2 * 86_400_000,
) {
  const { o, page, f } = shop;
  /** Later goods, received now: after everything that moved this item. */
  const buyNow = async (item: string, quantity: string, cost: string) => {
    await buy(o, {
      name: `Lot more ${item}`,
      item,
      quantity,
      cost,
      receivedAt: async () => {
        // The field counts minutes: the next one is after every take so far.
        await page.waitForTimeout(60_500 - (Date.now() % 60_000));
        return wall(0);
      },
    });
  };
  const clock = (instant: string | null) =>
    f.pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${instant ? `'${instant}'::timestamptz` : 'clock_timestamp()'} $$`,
    );
  let last = first;
  /** Clocked in and out on a job, exactly so many minutes. */
  const clocked = async (job: string, minutes: number, daysBack?: number) => {
    const from =
      daysBack === undefined
        ? last + 60_000
        : Date.parse(`${daysAgo(daysBack, '18:00')}:00Z`);
    const until = from + minutes * 60_000;
    if (daysBack === undefined) last = until;
    await clock(new Date(from).toISOString());
    await worker.visit(job);
    await task(worker, `Clock in as ${as}`);
    await clock(new Date(until).toISOString());
    await worker.visit(job);
    await task(worker, `Clock out as ${as}`);
    await clock(null);
  };
  /** On and off the clock by the real time, seconds apart. */
  const clockIn = async (job: string) => {
    await worker.visit(job);
    await task(worker, `Clock in as ${as}`);
  };
  const clockOut = async (job: string) => {
    await worker.visit(job);
    await task(worker, `Clock out as ${as}`);
  };
  const fillLine = async (n: number, line: Line) => {
    const at = `Line ${String(n)} `;
    await o.fill(at + 'description', line.words);
    await o.fill(at + 'needed', line.needed);
    await o.fill(at + 'price', line.price);
    await o.fill(at + 'charge', line.charge);
    await o.choose(at + 'product', line.product.split(' ')[0]!, line.product);
  };
  /** A job with its lines, opened; its address. */
  const job = async (name: string, lines: readonly Line[]) => {
    await o.sidebar('Jobs');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', 'Customer', 'Customer A');
    for (const [k, line] of lines.entries()) {
      if (k) await o.press('Add line');
      await fillLine(k + 1, line);
    }
    await o.press('Save draft');
    const address = o.address();
    await move(o, 'Open');
    return address;
  };
  /** Everything owed leaves the shelf, on one slip; the slip's address. */
  const take = async (at: string) => {
    await o.visit(at);
    await task(o, 'Take parts from stock');
    await o.visit(at);
    const slips = page
      .locator('tr', { hasText: 'Ready' })
      .filter({ hasText: 'slip' });
    assert.equal(await slips.count(), 1, 'one slip waits');
    const href = await slips
      .locator('a', { hasText: 'Open parts slip' })
      .getAttribute('href');
    await o.visit(new URL(href!, page.url()).href);
    const slip = o.address();
    await o.press('Take from stock');
    await o.press('Confirm Take from stock');
    assert.match(await o.text(), /Take from stock complete\./u);
    return slip;
  };
  /** Some of a slip's one line put back on the shelf. */
  const putBack = async (
    slip: string,
    item: string,
    [out, back]: readonly [string, string],
    sendAgain: 'Yes, they are still owed' | 'No, they are no longer owed',
  ) => {
    await o.visit(slip);
    await task(o, 'Put back', {
      [`Line 1 · ${item} · ${out} EA still out`]: back,
      'Send them again?': sendAgain,
    });
    const row = page
      .locator('tr', { hasText: 'Ready' })
      .filter({ hasText: 'Open return' });
    assert.equal(await row.count(), 1, 'one return waits');
    const href = await row
      .locator('a', { hasText: 'Open return' })
      .getAttribute('href');
    await o.visit(new URL(href!, page.url()).href);
    const address = o.address();
    await move(o, 'Put back in stock');
    return address;
  };
  /** Both bill buttons; what the reviews and results said. */
  const bill = async (at: string) => {
    const said: string[] = [];
    for (const button of ['Bill what was taken', 'Bill time']) {
      await o.visit(at);
      await o.press(button);
      await o.press('Review ' + button);
      said.push(await o.text());
      await o.press('Confirm ' + button);
      said.push(await o.text());
      assert.match(
        said.at(-1)!,
        new RegExp(
          `${button}: done|(?:Nothing|No) new (?:time )?to bill|nothing new was drafted`,
          'u',
        ),
      );
    }
    return said.join('\n');
  };
  /** The draft invoices of the customer, by the list. */
  const drafts = async () => {
    await ownList(o, 'Job invoice');
    return (await o.tables()).flatMap((table) =>
      table.rows.filter((row) => row.includes('Draft')),
    ).length;
  };
  /** One bill button that must refuse; what the page says. */
  const refusedBill = async (at: string, button: string) => {
    await o.visit(at);
    await o.press(button);
    await o.press('Review ' + button);
    const said = await o.text();
    if (!/Confirm /u.test(said)) return said;
    await o.press('Confirm ' + button);
    const answered = await o.text();
    assert.doesNotMatch(answered, new RegExp(`${button}: done`, 'u'));
    return answered;
  };
  /** Both bill buttons confirmed in two windows at the same moment. */
  const billTogether = async (at: string) => {
    const other = await page.context().newPage();
    const second = ownerClicks(
      other,
      f.realm.erpOrigin,
      f.realm.identityOrigin,
    );
    await second.watch();
    shop.joins(second);
    for (const button of ['Bill what was taken', 'Bill time']) {
      for (const one of [o, second]) {
        await one.visit(at);
        await one.press(button);
        await one.press('Review ' + button);
      }
      await Promise.all([o, second].map((w) => w.press('Confirm ' + button)));
    }
    second.stop();
    // A window left behind another one is slowed down by the browser.
    await other.close();
  };
  const CREDIT = 'Draft a credit for what came back';
  /** The credit the button drafts for what came back, dated and issued. */
  const credit = async (at: string): Promise<Billed> => {
    await o.visit(at);
    await o.press(CREDIT);
    await o.press('Review ' + CREDIT);
    await o.press('Confirm ' + CREDIT);
    assert.match(await o.text(), /: done/u);
    await ownList(o, 'Credit notes');
    await o.openRow('Customer A', 'Draft');
    await o.press('Edit');
    await o.fill('Document date', companyToday());
    await o.press('Save draft');
    const address = o.address();
    await o.press('Issue');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    const shown = await o.text();
    assert.match(shown, /Issue complete\./u);
    return {
      address,
      number: / Number ([A-Z]+-\d+)/u.exec(shown)?.[1] ?? '',
      total: cents(
        rows.flatMap((row) => row.slice(-2)).find((cell) => /\d/u.test(cell)),
      ),
    };
  };
  /** How many drafts a second press of the credit button makes. */
  const creditAgain = async (at: string) => {
    await o.visit(at);
    if ((await o.text()).includes(CREDIT)) {
      await o.press(CREDIT);
      await o.press('Review ' + CREDIT);
      if (/Confirm Draft/u.test(await o.text()))
        await o.press('Confirm ' + CREDIT);
    }
    await ownList(o, 'Credit notes');
    return (await o.tables()).flatMap(({ rows }) =>
      rows.filter((row) => row.includes('Draft')),
    ).length;
  };
  /** The figures of "Invoiced from this record" on a job, and its papers. */
  const invoiced = async (at: string) => {
    await o.visit(at);
    const said = await o.text();
    const [, issued, draft] =
      /Invoiced from this record .*? CAD ([\d,.]+) ([\d,.]+) /u.exec(said) ??
      [];
    return {
      issued: cents(issued) || '0.00',
      draft: cents(draft) || '0.00',
      papers: (said.match(/JI-\d+ · CAD [\d,.]+/gu) ?? []).length,
      drafts: (said.match(/Draft job invoice · CAD [\d,.]+/gu) ?? []).length,
    };
  };
  const openDraft = async (at: string) => {
    await o.visit(at);
    await o.open('Draft job invoice');
  };
  /** Its lines and then the draft itself taken away. */
  const removeDraft = async (at: string) => {
    await openDraft(at);
    const address = o.address();
    while (/Open line/u.test(await o.text())) {
      const line = page
        .locator('main tr', { hasText: 'Open line' })
        .first()
        .locator('a', { hasText: 'Open line' });
      const href = await line.getAttribute('href');
      await o.visit(new URL(href!, page.url()).href);
      await o.press('Archive');
      await o.press('Confirm Archive');
      await o.visit(address);
    }
    await o.press('Archive');
    await o.press('Confirm Archive');
    assert.match(await o.text(), /Archive complete\./u);
  };
  /** The draft of a job dated and issued; its number and its total. */
  const issue = async (at: string): Promise<Billed> => {
    await openDraft(at);
    await o.press('Edit');
    await o.fill('Document date', companyToday());
    await o.press('Save draft');
    const address = o.address();
    await o.press('Issue');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    const shown = await o.text();
    assert.match(shown, /Issue complete\./u);
    return {
      address,
      number: / Number ([A-Z]+-\d+)/u.exec(shown)?.[1] ?? '',
      total: cents(rows[0]?.at(-2)),
    };
  };
  /** What the job's page says it cost, and what is left on the shelf. */
  const costs = async (at: string) => {
    await o.visit(at);
    const tables = await o.tables();
    const row = (caption: string) =>
      tables.find((one) => one.caption === caption)?.rows[0] ?? [];
    return {
      parts: cents(row('Posted to this record')[2]),
      labour: cents(row('Labour')[1]),
    };
  };
  /** Pieces and value of an item, by the two stock lists. */
  const shelf = async (item: string) => {
    const { onHand, value } = await stockOf(o, item);
    return `${String(onHand)} / ${cents(value)}`;
  };
  /** What the customer owes, by the books. */
  const owed = async () => {
    const net = await netByRole(f);
    return (Number(net.receivable ?? 0) / 100).toFixed(2);
  };
  /** The job's lines changed on its own form. */
  const edit = async (at: string, change: () => Promise<unknown>) => {
    await o.visit(at);
    await o.press('Edit');
    await change();
    await o.press('Save draft');
  };
  /** A charge typed as its own record, and made ready to be collected. */
  const charge = async (name: string, amount: string, of = '') => {
    await o.sidebar('Charges');
    await o.press('New');
    await o.fill('Customer', 'Customer A');
    if (of) await o.fill('Job', of);
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Quantity', '1');
    await o.fill('Amount', amount);
    await o.fill('Charged on', companyToday());
    await o.press('Save');
    await o.sidebar('Charges');
    await o.open(name);
    const address = o.address();
    await move(o, 'Make ready');
    return address;
  };
  /**
   * A new invoice of the customer for this month, and its "Collect charges"
   * button; what the lines on it say after that.
   */
  const collect = async (name: string) => {
    const today = companyToday();
    await ownList(o, 'Job invoice');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', today);
    await o.fill('Period from', today.slice(0, 8) + '01');
    await o.fill('Period to', today);
    await o.choose('Customer', 'Customer', 'Customer A');
    await page
      .locator('main')
      .getByRole('button', { name: /^Remove/u })
      .first()
      .click();
    await o.press('Save draft');
    const address = o.address();
    await o.press('Collect charges');
    await o.press('Review Collect charges');
    await o.press('Confirm Collect charges');
    const said = await o.text();
    await o.visit(address);
    const lines = (await o.tables())
      .filter(({ columns }) => columns.includes('Amount'))
      .flatMap(({ rows }) => rows.map((row) => row.join(' ')));
    return { address, said, lines };
  };
  /** An invoice typed by hand, issued. */
  const typed = async (words: string, amount: string) => {
    await ownList(o, 'Job invoice');
    await o.press('New');
    await o.fill('Name', words);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', companyToday());
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 item', words);
    await o.fill('Line 1 amount', amount);
    await o.press('Save draft');
    const address = o.address();
    const { number } = await issueShown(o);
    return { address, number };
  };
  /** What a role of the books holds, as a person reads a balance. */
  const held = async (role: string, sign = -1) => {
    const net = await netByRole(f);
    return ((sign * Number(net[role] ?? 0)) / 100).toFixed(2);
  };
  /** The draft of a job given a period, and the open charges put on it. */
  const collectOnto = async (at: string) => {
    const today = companyToday();
    await openDraft(at);
    const address = o.address();
    await o.press('Edit');
    await o.fill('Period from', today.slice(0, 8) + '01');
    await o.fill('Period to', today);
    await o.fill('Document date', today);
    await o.press('Save draft');
    await o.visit(address);
    await task(o, 'Collect charges');
  };
  return {
    bill,
    billTogether,
    buyNow,
    charge,
    collect,
    collectOnto,
    clock,
    clockIn,
    clockOut,
    clocked,
    costs,
    credit,
    creditAgain,
    drafts,
    edit,
    fillLine,
    held,
    invoiced,
    issue,
    job,
    owed,
    openDraft,
    putBack,
    refusedBill,
    removeDraft,
    shelf,
    take,
    typed,
  };
}
