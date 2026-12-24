import assert from 'node:assert/strict';
import type { Locator, Page } from '@playwright/test';
import type pg from 'pg';

import {
  openBuilder,
  saveAndSend,
  type ClickedRecordDesign,
} from './owner-clicks-designs.js';
import { clickBooks, VISIT_DESIGN } from './owner-clicks-contract.js';
import { companyTask, stockAccounting } from './owner-clicks-journey.js';
import { move } from './three-in-one.js';
import {
  BOOKED_RECORD_DESIGN,
  RENTAL_DESIGNS,
  TIME_RATES_DESIGN,
  type RentalDesign,
} from './owner-clicks-rental-designs.js';
import { SUPPLY_DESIGNS } from './owner-clicks-purchase-designs.js';
import { JOB_DESIGN } from './owner-clicks-repair.js';
import type { OwnerClicks } from './owner-clicks.js';

/**
 * WHOLE-SHOPS-1. Two whole businesses, each set up by its owner on Customize
 * from a blank company: a hire business that repairs its own machines, and an
 * appliance repair shop, for which nothing was ever built. Every value is a
 * word the owner types or an option picked by its visible text. The names are
 * test cases only (rule 17).
 */
type FormDesign = Extract<RentalDesign, { kind: 'form' }>;
const SUPPLY = SUPPLY_DESIGNS.filter((design) => design.kind === 'record');

/** What a person's hands did, counted at the browser and not in the helpers. */
export interface HandCount {
  clicks: number;
  /** Fields typed into and options picked from a list. */
  entries: number;
}

/**
 * Counts every click, tick, typed field and picked option the test's browser
 * pages are given, whichever helper gives them. Passkey prompts are answered
 * by a virtual device and are not counted.
 */
export function countHands(page: Page) {
  const total: HandCount = { clicks: 0, entries: 0 };
  const proto = Object.getPrototypeOf(page.locator('html')) as Record<
    string,
    (...given: unknown[]) => Promise<unknown>
  >;
  const kept: [string, (...given: unknown[]) => Promise<unknown>][] = [];
  for (const [name, what] of [
    ['click', 'clicks'],
    ['check', 'clicks'],
    ['fill', 'entries'],
    ['selectOption', 'entries'],
  ] as const) {
    const real = proto[name]!;
    kept.push([name, real]);
    proto[name] = function (this: Locator, ...given) {
      total[what]++;
      return real.apply(this, given);
    };
  }
  return {
    total,
    stop() {
      for (const [name, real] of kept) proto[name] = real;
    },
  };
}

/** Every read of "now" that a hire, its charge and its invoice share takes. */
const HIRE_CLOCKS = [
  'billing_quote_terms',
  'billing_quote_terms_page',
  'booking_owner_live',
  'booking_owner_usage',
];

/**
 * FIXTURE: nobody can wait five weeks. The clock of the booking engine and of
 * a charge review is set ahead, in the database only, and keeps running; what a
 * person sees and types is not touched. The same reads as proof-world.ts. It
 * only goes forward: a price is found from the day it was published on, and
 * stock is recorded in the order it moves.
 */
export async function hireClock(pool: pg.Pool) {
  const { rows } = await pool.query<{ sql: string }>(
    `SELECT pg_get_functiondef(p.oid) AS sql
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE (n.nspname='north_star_internal' AND p.proname='booking_now')
         OR (n.nspname='platform' AND p.proname = ANY($1))
         OR (n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
             AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp')`,
    [HIRE_CLOCKS],
  );
  assert.ok(rows.length > HIRE_CLOCKS.length, 'the clocks were not found');
  const back = async () => {
    for (const { sql } of rows) await pool.query(sql);
  };
  return {
    /** `hours` ahead of the real time, from this moment on. */
    async ahead(hours: number) {
      const now = `(clock_timestamp() + interval '${String(hours)} hours')`;
      for (const { sql } of rows) {
        const own = sql.includes('FUNCTION north_star_internal.booking_now()')
          ? sql.replace(/AS (\$\w*\$)[\s\S]*\1/u, `AS $1 SELECT ${now} $1`)
          : sql.replace(
              HIRE_CLOCKS.some((name) => sql.includes(`platform.${name}(`))
                ? /statement_timestamp\(\)/gu
                : /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu,
              now,
            );
        assert.notEqual(own, sql, sql.slice(0, 120));
        await pool.query(own);
      }
    },
    back,
  };
}

/** Several goods bought on one request and received on one arrival. */
export async function buyGoods(
  o: OwnerClicks,
  name: string,
  goods: readonly {
    readonly item: string;
    readonly quantity: string;
    readonly cost: string;
  }[],
  /** Received at, as typed. */
  receivedAt: string,
) {
  const lines = goods.map((one, index) => ({
    ...one,
    at: `Line ${String(index + 1)}`,
    words: `Goods ${String(index + 1)} of ${name}`,
    search: one.item.split(' ')[0]!,
    amount: (Number(one.quantity) * Number(one.cost)).toFixed(2),
  }));
  await o.sidebar('Source requests');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  for (const line of lines) {
    if (line !== lines[0]) await o.press('Add line');
    await o.fill(`${line.at} description`, line.words);
    await o.fill(`${line.at} requested`, line.quantity);
    await o.fill(`${line.at} unit`, 'EA');
    await o.fill(`${line.at} unit rate`, line.cost);
    await o.fill(`${line.at} amount`, line.amount);
    await o.choose(`${line.at} product`, line.search, line.item);
  }
  await o.press('Save draft');
  await move(o, 'Open');
  await receiveGoods(o, name, lines, receivedAt);
}

/** What was ordered on `order` arrives, line by line, at its cost. */
export async function receiveGoods(
  o: OwnerClicks,
  order: string,
  lines: readonly {
    readonly item: string;
    readonly quantity: string;
    readonly cost: string;
    /** The words of the order's line it answers. */
    readonly words: string;
  }[],
  receivedAt: string,
) {
  await o.sidebar('Arrivals');
  await o.press('New');
  await o.fill('Name', 'Delivery of ' + order);
  await o.fill('Currency', 'CAD');
  await o.fill('Received at', receivedAt);
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Source', order.split(' ')[0]!, order);
  for (const [index, line] of lines.entries()) {
    const at = `Line ${String(index + 1)}`;
    if (index) await o.press('Add line');
    await o.fill(`${at} description`, line.words);
    await o.fill(`${at} arrived`, line.quantity);
    await o.fill(`${at} unit cost`, line.cost);
    await o.fill(`${at} unit`, 'EA');
    await o.choose(`${at} product`, line.item.split(' ')[0]!, line.item);
    await o.choose(`${at} stock location`, 'North', 'North depot');
    await o.choose(`${at} origin`, line.words.split(' ')[0]!, line.words);
  }
  await o.press('Save draft');
  await move(o, 'Mark ready');
  await o.press('Receive stock');
  const { rows } = await o.preview();
  await o.press('Confirm Receive stock');
  assert.match(await o.text(), /Receive stock complete\./u);
  return rows;
}

/** The books, the chart and the accounts each stock action posts to. */
export async function startBooks(
  o: OwnerClicks,
  actions: readonly (readonly [action: string, cost?: string])[],
) {
  await clickBooks(o);
  for (const [action, cost] of actions)
    await companyTask(
      o,
      'Set up stock accounting',
      ...stockAccounting(action, cost),
    );
}

const said = (text: string) =>
  text.replaceAll('Visit', 'Rentals').replaceAll('Tool', 'Machines');
export const CONTRACT = 'Rental contract';
const CONSENT = 'I agree to the terms of this rental contract.';
/** The booked record's own answers, where the hire shop's differ. */
const HIRE_WORDS: Readonly<Record<string, string>> = {
  'Amount 1 name (optional)': 'Price per day',
  'Amount 2 name (optional)': 'Price per week',
  'Document name': CONTRACT,
  'Text printed under the name':
    'We hire out what is named here at these prices.',
  'Fields to print, one name on each line':
    'Name\nCurrency\nStarts at\nEnds at\nPrice per day\nPrice per week\nPrice per 28 days',
  'Consent title': 'Rental contract consent',
  [VISIT_DESIGN.fields.at(-1)![0]]: CONSENT,
};
export const LONG = 'per 4 weeks (28 days)';
const DECIMAL = 'Decimal (up to 20 whole digits and 9 decimal places)';

/** One form: quote, approval, contract to sign, stock and exchange. */
const RENTALS: FormDesign = {
  ...VISIT_DESIGN,
  entry: 'Rentals',
  name: 'Machines',
  title: 'Machines and Rentals: new record types and 17 more changes',
  fields: [
    ...VISIT_DESIGN.fields.map(
      ([label, value]) => [label, HIRE_WORDS[label] ?? said(value)] as const,
    ),
    ['Amount 3 name (optional)', 'Price per 28 days'],
  ],
  ticks: [
    'The booked one can be exchanged for another while the booking goes on',
  ],
  says: VISIT_DESIGN.says.map((text) =>
    said(text).replace(
      'Agreed price, Deposit',
      'Price per day, Price per week, Price per 28 days',
    ),
  ),
};
/** Day, week and 28 days in one rule, billed as the form proposes. */
const RATES: FormDesign = {
  ...TIME_RATES_DESIGN,
  section: 'Price rule for Rentals',
  fields: TIME_RATES_DESIGN.fields.map(([label, value]) => [
    label,
    label === 'The price is' ? 'per day' : value,
  ]),
  ticks: ['Also per week', `Also ${LONG}`],
  says: [
    'When it is billed: at least every 28 days, and as soon as the 28-day price is reached.',
  ],
};
/** Work on one of the shop's own machines: parts, clocked time, its cost. */
const REPAIRS: ClickedRecordDesign = {
  name: 'Repairs',
  title: 'Repairs: new record type and 10 more changes',
  header: { type: 'Machines', name: 'Machine' },
  lines: 'Parts',
  value: 'Quantity',
  valueType: DECIMAL,
  line: { type: 'Item', name: 'Product' },
  boxes: ['People clock in and out on each record'],
  stock: 'Plan outgoing stock · Take at moving average cost',
  stockBoxes: ['Record the cost of taken stock on each record'],
};
const CHECKS: ClickedRecordDesign = {
  name: 'Unit checks',
  title: 'Unit checks: new record type and 3 more changes',
  header: { type: 'Machines', name: 'Machine' },
  lines: 'Questions',
  value: 'Passes',
  valueType: 'Yes or no',
};
const RECEIPT = RENTAL_DESIGNS[3]!;
/** What the hire shop's owner makes, in this order. */
export const RENTAL_SHOP = [
  RENTALS,
  RATES,
  RECEIPT,
  { ...REPAIRS, kind: 'record', entry: 'Repairs' } as const,
  { ...CHECKS, kind: 'record', entry: 'Unit checks' } as const,
  ...SUPPLY,
];

/** A job quoted line by line, opened when agreed, billed and paid. */
const SERVICE_JOBS: ClickedRecordDesign = {
  ...JOB_DESIGN,
  name: 'Service jobs',
  title: 'Service jobs and 3 more: new record types and 23 more changes',
  // No "Opening a record needs an approval": an owner who works alone could
  // never open a job (the record names the way out).
  stockBoxes: ['Record the cost of taken stock on each record'],
  invoice: {
    ...JOB_DESIGN.invoice!,
    name: 'Service invoice',
    prefix: 'SI',
    // Without them a quote nobody accepted can be billed.
    stages: ['Open', 'Closed'],
    payment: {
      name: 'Customer payment',
      prefix: 'CP',
      application: 'Payment allocation',
    },
  },
};
const VISITS: FormDesign = {
  ...BOOKED_RECORD_DESIGN,
  entry: 'Visits',
  name: 'Technicians',
  title: 'Technicians and Visits: new record types and 5 more changes',
  fields: [
    ['Booking record name', 'Visits'],
    ['Customer record type', 'Party'],
    ['Customer link name', 'Customer'],
    ['Name of what is booked', 'Technicians'],
  ],
  says: ['One of them cannot be booked twice for the same time.'],
};
/** What a job is short of is ordered from its own page. */
const ORDERED_FOR_JOBS = 'Order what a record is short of: added';
export const APPLIANCE_SHOP = [
  { ...SERVICE_JOBS, kind: 'record', entry: 'Service jobs' } as const,
  VISITS,
  ...SUPPLY,
  {
    kind: 'clicked',
    async click(o: OwnerClicks) {
      await openBuilder(o);
      await o.reveal('Add to Service jobs');
      const form = o
        .form('Preview additions')
        .filter({ has: o.valued('previewLabel', 'Service jobs') });
      await o.fill(
        'Order what its lines are short of on',
        'Source requests',
        form,
      );
      await o.press('Preview additions');
      return saveAndSend(
        o,
        'Order what a record is short of',
        ORDERED_FOR_JOBS,
        /^Order what a record is short of: added/u,
      );
    },
  } as const,
];
