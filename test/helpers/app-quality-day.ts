/**
 * APP-QUALITY-1: a day's work in one configured company, done the shortest
 * way its pages offer, each page measured and drawn as the person meets it.
 * A trailer rental and repair shop is a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';

import { companyToday } from './owner-clicks-journey.js';
import { ownList } from './owner-clicks-starter.js';
import type { OwnerClicks } from './owner-clicks.js';
import { pageQuality, type PageQuality } from './app-quality-page.js';
import { countHands } from './whole-shops.js';
import {
  buyTogether,
  newFleetUnit,
  newItem,
  newParty,
  publishRentalPrices,
  setUpCompany,
  twoDays,
  wall,
  type Shop,
} from './three-in-one.js';

export interface JobCount {
  readonly job: string;
  readonly clicks: number;
  readonly entries: number;
  readonly pages: number;
}
export interface SeenPage extends PageQuality {
  readonly step: string;
}
type Draw = (name: string, picture: Buffer) => void;
export const TRAILER = 'Trailer 101';
const KIT = 'Wheel bearing kit';
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

/** Measures and draws each page a press, a link or the menu leads to. */
function watcher(
  o: OwnerClicks,
  page: Page,
  draw: Draw,
  tell: (one: SeenPage) => void,
) {
  const drawn = new Set<string>();
  let job = '';
  let pages = 0;
  const look = async (step: string) => {
    pages++;
    const at = `${job} ${String(pages).padStart(2, '0')} ${step}`;
    const desk = await pageQuality(page);
    tell({ step: at, ...desk });
    const key = `${desk.surface}|${step}`;
    if (drawn.has(key)) return;
    drawn.add(key);
    const shot = () =>
      page.screenshot({ type: 'jpeg', quality: 50, fullPage: true });
    draw(`${at} desk`, await shot());
    await page.setViewportSize(PHONE);
    tell({ step: at, ...(await pageQuality(page)) });
    draw(`${at} phone`, await shot());
    await page.setViewportSize(DESK);
  };
  const watched = ['press', 'open', 'openRow', 'sidebar'] as const;
  const kept = new Map<string, unknown>();
  const verbs = o as unknown as Record<
    string,
    (...given: unknown[]) => Promise<unknown>
  >;
  return {
    start(name: string) {
      job = name;
      pages = 0;
      for (const verb of watched) {
        const real = verbs[verb]!.bind(o);
        kept.set(verb, verbs[verb]);
        verbs[verb] = async (...given) => {
          const answer = await real(...given);
          await look(`${verb} ${String(given[0])}`);
          return answer;
        };
      }
    },
    stop() {
      for (const [verb, real] of kept) verbs[verb] = real as never;
      kept.clear();
      return pages;
    },
  };
}

/** A task as a person presses it, and the way back to its record. */
async function act(
  o: OwnerClicks,
  page: Page,
  label: string,
  fields:
    | Readonly<Record<string, string>>
    | (() => Readonly<Record<string, string>>) = {},
  opens = false,
) {
  await o.press(label);
  for (const [name, value] of Object.entries(
    typeof fields === 'function' ? fields() : fields,
  ))
    await o.fill(name, value);
  // A person reads for a second; by then a page that reviews by itself has.
  await page.waitForTimeout(1500);
  const confirm = /^Confirm /u.test(label) ? label : 'Confirm ' + label;
  if (!(await o.offers(confirm))) await o.press('Review ' + label);
  await o.press(confirm);
  // What the press made is one press away; else back to the record.
  const made = page.locator('[data-task-made]:visible');
  if (opens && (await made.count()) > 0) await o.press(await made.innerText());
  else await o.press('Back');
}

/** A person leaves alone what a box already holds. */
async function need(o: OwnerClicks, page: Page, name: string, value: string) {
  const box = page.getByLabel(name, { exact: true }).first();
  if ((await box.count()) > 0 && (await box.inputValue()) === value) return;
  await o.fill(name, value);
}

/** The bill a press made, where the press did not open it. */
async function openDraft(o: OwnerClicks) {
  if (await o.offers('Issue')) return;
  await ownList(o, 'Customer invoices');
  await o.openRow('Customer A', 'Draft');
}

/** A quote for these days; the number it is called by from then on. */
async function newRental(
  o: OwnerClicks,
  page: Page,
  [from, until]: readonly [string, string],
): Promise<string> {
  await o.sidebar('Rental orders');
  const list = page.locator('main [data-declared-list]');
  if (await list.locator('tbody tr').count()) {
    assert.equal(
      await list.getByRole('columnheader', { name: /Destination/u }).count(),
      1,
    );
    assert.match(
      await list.locator('tbody').innerText(),
      /Example works site, Calgary/u,
    );
    assert.equal(
      await list.getByRole('columnheader', { name: /Fleet unit/u }).count(),
      1,
    );
    assert.match(
      await list.locator('tbody').innerText(),
      /No current booking/u,
    );
  }
  await o.press('New');
  await o.fill('Customer', 'Customer A');
  await need(o, page, 'Currency', 'CAD');
  await o.fill('Fulfilment', 'Delivery');
  await o.fill('Destination', 'Example works site, Calgary');
  await o.fill('Starts at', from);
  await o.fill('Ends at', until);
  await o.press('Save');
  return o.heading();
}

export async function dayInTheShop(
  shop: Shop,
  told: {
    readonly draw: Draw;
    readonly page: (one: SeenPage) => void;
    readonly job: (one: JobCount) => void;
  },
): Promise<void> {
  const { o, page, mark } = shop;
  await page.setViewportSize(DESK);
  const hands = countHands(page);
  const eye = watcher(o, page, told.draw, told.page);
  const stopped: string[] = [];
  const job = async (name: string, run: () => Promise<void>) => {
    await o.home();
    const before = { ...hands.total };
    eye.start(name);
    try {
      await run();
    } catch (error) {
      // The next job does not wait for this one.
      stopped.push(`${name}: ${String(error).slice(0, 600)}`);
      told.draw(
        `${name} stopped here`,
        await page.screenshot({ type: 'jpeg', quality: 50 }),
      );
    } finally {
      const pages = eye.stop();
      told.job({
        job: name,
        clicks: hands.total.clicks - before.clicks,
        entries: hands.total.entries - before.entries,
        pages,
      });
    }
    mark(name);
  };
  try {
    // The fresh session's menu, before the owner opens any groups. Its
    // remembered choices during the six jobs are measured separately.
    told.page({
      step: 'Initial configured company menu',
      ...(await pageQuality(page)),
    });
    told.draw(
      'Initial configured company menu desk',
      await page.screenshot({ type: 'jpeg', quality: 50, fullPage: true }),
    );
    // ---- Set up once, not counted as a day's work.
    await setUpCompany(shop, ['job']);
    // A fictional company name, entered on the ordinary company form;
    // never hardwired into the renderer or used in the click count.
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    await o.press('Edit');
    await o.fill('Name', 'Prairie Trailer Works');
    await o.press('Save');
    for (const [sku, name] of [
      ['TR-714', 'Cargo trailer 7x14'],
      ['WB-35', KIT],
    ] as const)
      await newItem(o, { sku, name });
    await newParty(o, 'S-01', 'Supplier A');
    await buyTogether(o, 'Lot 1', [
      { item: 'Cargo trailer 7x14', quantity: '1', cost: '8000' },
      { item: KIT, quantity: '4', cost: '45' },
    ]);
    await newFleetUnit(o, TRAILER, 'Cargo trailer 7x14');
    await newParty(o, 'C-00', 'Price list customer');
    await o.sidebar('Rental orders');
    mark('shop set up');

    // ---- The day.
    await job('1 add a customer', async () => {
      await o.sidebar('Customers and suppliers');
      await o.press('New');
      await o.fill('Number', 'C-01');
      await o.fill('Name', 'Customer A');
      await o.press('Save');
    });
    await job('2 add a product', async () => {
      await o.sidebar('Items');
      await o.press('New');
      await o.fill('SKU', 'LED-4');
      await o.fill('Name', 'LED tail light');
      await o.fill('Base unit', 'EA');
      await o.press('Save');
    });
    // The prices everybody pays are published once, from any quote.
    await newRental(o, page, twoDays());
    await publishRentalPrices(o);
    let rental = '';
    let called = '';
    const until = wall(2 * 24 * 60);
    await job('3 rent a trailer out', async () => {
      // Use one actual future period on the quote and its hold. A period
      // differing by a minute is a genuine warning, not a screen defect.
      const opens = wall(3);
      rental = await newRental(o, page, [opens, until]);
      await o.press('Agree');
      await o.press('Confirm Agree');
      const facts = page.getByRole('region', { name: 'Key facts' });
      assert.match(
        await facts.innerText(),
        /Destination\s+Example works site, Calgary/u,
      );
      assert.match(await facts.innerText(), /Fulfilment\s+Delivery/u);
      assert.match(await facts.innerText(), /Fleet unit\s+Unassigned/u);
      // Use the quote's exact hours, and refuse a stale fixture period.
      await act(o, page, 'Hold Fleet unit', () => {
        assert.ok(
          wall(0) < opens,
          'the configured quote still starts in the future',
        );
        return { Start: opens, End: until, 'Which Fleet unit': TRAILER };
      });
      assert.match(await facts.innerText(), /Fleet unit\s+Trailer 101\s+Held/u);
      await act(o, page, 'Confirm Fleet unit');
      assert.match(
        await facts.innerText(),
        /Fleet unit\s+Trailer 101\s+Booked/u,
      );
      while (wall(0) < opens) await page.waitForTimeout(500);
      await act(o, page, 'Hand over Fleet unit');
      assert.match(
        await facts.innerText(),
        /Fleet unit\s+Trailer 101\s+In use/u,
      );
    });
    await job('4 take it back and bill it', async () => {
      await o.sidebar('Rental orders');
      const rented = page
        .locator('main [data-declared-list] tbody tr')
        .filter({ hasText: rental });
      assert.equal(await rented.count(), 1);
      assert.match(await rented.innerText(), /Trailer 101\s*·\s*In use/u);
      assert.match(await rented.innerText(), /Example works site, Calgary/u);
      await o.open(rental);
      await act(o, page, 'Return Fleet unit');
      await act(o, page, 'Generate charges', {}, true);
      await openDraft(o);
      await o.press('Edit');
      await need(o, page, 'Document date', companyToday());
      await o.press('Save draft');
      called = await o.heading();
      await o.press('Issue');
      await o.press('Confirm Issue');
    });
    const number = / Number ([A-Z]+-\d+)/u.exec(await o.text())?.[1] ?? '';
    await job('5 take a payment', async () => {
      await ownList(o, 'Customer payments');
      await o.press('New');
      await o.fill('Customer', 'Customer A');
      await o.fill('Name', 'Card payment 1');
      await need(o, page, 'Currency', 'CAD');
      await need(o, page, 'Document date', companyToday());
      await o.fill('Amount', '50');
      await o.press('Save');
      await o.press('Issue');
      await o.press('Confirm Issue');
      await o.press('Show open balances');
      await o.fill(
        'Document',
        `${called === '—' ? number : `${called} · ${number}`} · CAD 50.00`,
      );
      // A suggested amount already equal in exact minor units is no extra
      // box entered. Leave it as is, including a trailing .00.
      const amount = page.getByLabel('Amount to apply (CAD)', { exact: true });
      const typed = await amount.inputValue();
      if (!/^50(?:\.0{1,2})?$/u.test(typed))
        await o.fill('Amount to apply (CAD)', '50');
      await o.press('Review payment');
      await o.press('Confirm payment application');
    });
    await job('6 repair with parts, billed', async () => {
      await o.sidebar('Jobs');
      await o.press('New');
      await o.fill('Name', 'Bearings on a boat trailer');
      await need(o, page, 'Currency', 'CAD');
      await o.choose('Location', 'North', 'North depot');
      await o.choose('Customer', 'Customer', 'Customer A');
      await o.fill('Line 1 description', 'New wheel bearings');
      await o.fill('Line 1 quantity', '2');
      await o.fill('Line 1 charge', '180');
      await o.choose('Line 1 product', 'Wheel', KIT);
      await o.press('Save draft');
      const repair = o.address();
      await o.press('Open');
      await o.press('Confirm Open');
      await act(o, page, 'Take work lines from stock', {}, true);
      // The completed task already links to the slip; no return trip to
      // the job is needed. Older surfaces without this link keep their path.
      if (!(await o.offers('Take from stock')))
        await o.press('Open work lines slip');
      await o.press('Take from stock');
      await o.press('Confirm Take from stock');
      await o.visit(repair);
      await act(o, page, 'Bill lines', {}, true);
      await openDraft(o);
      await o.press('Edit');
      await need(o, page, 'Document date', companyToday());
      await o.press('Save draft');
      await o.press('Issue');
      await o.press('Confirm Issue');
    });
  } finally {
    hands.stop();
  }
  assert.deepEqual(stopped, [], 'a job of the day stopped');
}
