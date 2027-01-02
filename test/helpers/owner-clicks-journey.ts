import { dayText } from '../../packages/canonical-model/src/day-text.js';
import { booksAct } from '../../packages/canonical-model/src/books-acts.js';
import { buttonEntry } from '../../packages/canonical-model/src/step-catalog.js';
import { booksActCalled } from './books-act-press.js';
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { lineOf, type OwnerClicks } from './owner-clicks.js';

// OWNER-JOURNEYS-4. Reads only: what the clicked steps stored, and the ERP
// listener's record of who sent each request.
const ns = 'northstar.app:';

export { ISSUE_PREVIEW_COLUMNS as ISSUE_COLUMNS } from './from-blank-journey.js';

/** The one live record of `entity` whose `field` is `name`. */
export async function recordNamed(
  f: BrowserStaffFixture,
  entity: string,
  field: string,
  name: string,
) {
  const { rows } = await f.pool.query<{ id: string }>(
    `SELECT record_id AS id FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
        AND ${physicalNameFor('column', ns + 'field.' + field)}=$3`,
    [f.realm.tenantId, f.realm.environmentId, name],
  );
  assert.equal(rows.length, 1, 'expected one ' + entity + ' named ' + name);
  return rows[0]!.id;
}

/** Every stock movement of the company: its document, quantity and value. */
export async function stockMovements(f: BrowserStaffFixture) {
  const { rows } = await f.pool.query<{
    record: string;
    quantity: string;
    value: string;
  }>(
    `SELECT m.source_record_id::text AS record,
            trim_scale(m.quantity_delta)::text AS quantity,
            trim_scale(c.minor_delta / power(10::numeric, c.minor_scale))::text AS value
       FROM platform.inventory_movement_facts m
       LEFT JOIN platform.inventory_cost_components c
         USING (tenant_id, environment_id, company_id, movement_id)
      WHERE (m.tenant_id, m.environment_id, m.company_id) = ($1,$2,$3)
      ORDER BY m.recorded_at, m.movement_id`,
    [f.realm.tenantId, f.realm.environmentId, f.company],
  );
  return rows;
}

/** State, number and balance of a stored document (null where it has none). */
export async function clickedDocument(
  f: BrowserStaffFixture,
  type: string,
  id: string,
) {
  const table = physicalNameFor('table', ns + 'entity.' + type);
  const column = (name: string) =>
    physicalNameFor('column', ns + 'field.' + type + '_' + name);
  const present = new Set(
    (
      await f.pool.query<{ name: string }>(
        `SELECT column_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND table_name=$1`,
        [table],
      )
    ).rows.map((row) => row.name),
  );
  const optional = (name: string, cast: string) =>
    present.has(column(name))
      ? cast.replaceAll('$', () => column(name))
      : 'NULL';
  const { rows } = await f.pool.query<{
    state: string;
    number: string | null;
    balance: string | null;
  }>(
    `SELECT ${physicalNameFor('column', ns + 'derived_state_field.machine.' + type)} AS state,
            ${optional('number', '$')} AS number,
            ${optional('balance', 'trim_scale($)::text')} AS balance
       FROM north_star_module.${table}
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`,
    [f.realm.tenantId, f.realm.environmentId, f.company, id],
  );
  assert.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
  const row = rows[0]!;
  return { ...row, state: row.state.replace(ns + 'state.' + type + '_', '') };
}

/** What remains of `from` after taking out each of `taken` once. */
const without = (from: readonly string[], taken: readonly string[]) => {
  const left = [...from];
  for (const entry of taken) {
    const at = left.indexOf(entry);
    if (at >= 0) left.splice(at, 1);
  }
  return left.sort();
};

/**
 * OWNER-JOURNEYS-4 (review M1, ruling 5). The ERP listener's log of one
 * clicked stretch, compared one for one (method and path) with the owner's
 * page's own log of the requests it sent. A request the test sends itself
 * (whatever headers it declares, a browser's user agent included) is in the
 * first and not the second and fails here; so does a request the page made
 * that never reached the listener.
 */
export function assertBrowserOnly(
  listener: readonly { method: string; path: string }[],
  browser: readonly string[],
  /** Searches dropped during a fast pick: they may never reach the ERP. */
  aborted: readonly string[] = [],
  /** Whose log `listener` is, for the message. */
  service = 'ERP',
) {
  assert.ok(browser.length > 0, 'the browser sent nothing');
  const received = listener.map(
    (request) => request.method + ' ' + request.path,
  );
  assert.deepEqual(
    without(received, browser),
    [],
    `a request reached the ${service} beside the browser`,
  );
  assert.deepEqual(
    without(without(browser, received), aborted),
    [],
    `a request the browser sent never reached the ${service} listener`,
  );
}

type Clicks = OwnerClicks;
const onOrdersDesign = () =>
  (globalThis as unknown as Record<symbol, unknown>)[
    Symbol.for('north-star.test.orders-design')
  ] === true;

/** An act of the books by its button on the company page, filled in, up to what
 * its review says. The questions are named as its Task named them. */
export async function reviewAct(
  o: Clicks,
  label: string,
  values: Readonly<Record<string, string>>,
  /** The form is open already. */
  opened = false,
) {
  const { kind, labels } = booksActCalled(label)!;
  if (!opened) await o.press(buttonEntry(kind)!.button.label);
  const { asks } = booksAct(kind)!;
  for (const [name, value] of Object.entries(values)) {
    const label = labels[name] ?? name;
    // What the books know already is not asked (BOOKS-EASE-1).
    const ask = asks.find((one) => one.label === label);
    if (ask && (await o.isKnown(label))) continue;
    await o.fill(
      label,
      value === 'yes'
        ? 'Yes'
        : value === 'no'
          ? 'No'
          : (ask?.options?.[value] ?? value),
    );
  }
  await o.press('Review');
  return o.reviewed();
}
/** The yes to it, and what the page says then. */
const yesTo = (label: string) =>
  buttonEntry(booksActCalled(label)!.kind)!.button.label;
export async function sayYes(o: Clicks, label: string): Promise<string> {
  await o.press(yesTo(label));
  return o.text();
}
/** The same where the books refuse it: the page says why. */
export const yesRefused = (o: Clicks, label: string): Promise<string> =>
  o.pressRefused(yesTo(label));

/**
 * A task on the company record page: press it, type each value, press
 * Review, check what the review page shows, press Confirm, read "done".
 */
export async function companyTask(
  o: Clicks,
  label: string,
  values: Readonly<Record<string, string>>,
  shown: Readonly<Record<string, string>>,
) {
  const act = booksActCalled(label);
  if (act && !onOrdersDesign()) {
    const read = await reviewAct(o, label, values);
    for (const [name, value] of Object.entries(shown)) {
      const asked = act.labels[name] ?? name;
      const ask = booksAct(act.kind)!.asks.find((one) => one.label === asked);
      const says = read[asked];
      // BOOKS-EASE-1: a day as every page writes it, an account by its number
      // and name, a choice by its words.
      assert.ok(
        says !== undefined &&
          (says === value ||
            says === dayText(value) ||
            says === ask?.options?.[value] ||
            says.startsWith(value + ' ') ||
            (['yes', 'no'].includes(value) && says.toLowerCase() === value)),
        `${label} review: ${name} says ${String(says)}, not ${value}`,
      );
    }
    assert.match(await sayYes(o, label), /Done: /u, label + ' did not finish');
    await o.press('Back');
    return;
  }
  await o.press(label);
  for (const [name, value] of Object.entries(values)) await o.fill(name, value);
  await o.press('Review ' + label);
  const reviewed = await o.reviewed();
  for (const [name, value] of Object.entries(shown))
    assert.equal(reviewed[name], value, label + ' review: ' + name);
  await o.press(/^Confirm\b/iu.test(label) ? label : 'Confirm ' + label);
  assert.match(
    await o.text(),
    new RegExp(label + ': done', 'u'),
    label + ' did not finish',
  );
  await o.press('Back');
}

export const STARTER_CHART = Object.freeze({
  'Starter (canada)': 'canada',
  'Starter version (3 includes inventory, customer credits and Price difference)':
    '3',
  'Country or province (CA, or CA-BC, CA-SK, CA-MB)': 'CA',
});

/** Stock accounting for one stock action, by account code. */
export function stockAccounting(action: string, cost?: string) {
  return [
    {
      'Stock action to enable': action,
      'Inventory account code': '1200',
      'Goods received not billed account code': '2400',
      ...(cost && {
        'Cost of sales account code (only for an action that sells or issues stock)':
          cost,
      }),
      'These accounts cannot be changed later. Type yes to confirm': 'yes',
    },
    { 'Stock action to enable': action },
  ] as const;
}

/**
 * OWNER-JOURNEYS-4 (review B1, ruling 1): the first warehouse, clicked on
 * the ordinary Location form (Locations > New), before any design exists.
 */
export async function clickFirstLocation(o: Clicks) {
  await o.home();
  await o.sidebar('Locations');
  await o.press('New');
  await o.fill('Code', 'NORTH');
  await o.fill('Name', 'North depot');
  await o.fill('Type', 'Warehouse');
  await o.press('Save');
  assert.equal(await o.heading(), 'North depot');
}

/** A product and a party on their ordinary forms. */
export async function clickProductAndParties(
  o: Clicks,
  parties: readonly (readonly [number: string, name: string])[],
) {
  await o.sidebar('Items');
  await o.press('New');
  await o.fill('SKU', 'PART-AX19');
  await o.fill('Name', 'Seal kit');
  await o.fill('Base unit', 'EA');
  await o.fill('Inventory policy', 'Stocked');
  await o.press('Save');
  assert.equal(await o.heading(), 'Seal kit');
  for (const [number, name] of parties) {
    await o.sidebar('Customers and suppliers');
    await o.press('New');
    await o.fill('Number', number);
    await o.fill('Name', name);
    await o.press('Save');
    assert.equal(await o.heading(), name);
  }
}

/**
 * A request with one line, opened, and an arrival against it, marked ready;
 * the caller presses Receive stock and reads its preview. Returns the two
 * records the address bar named.
 */
export async function clickSupply(
  o: Clicks,
  spec: {
    request: string;
    line: string;
    quantity: string;
    rate: string;
    amount: string;
    arrival: string;
    cost: string;
    /** Received at, typed when reached; noon `receivedDaysAgo` when absent. */
    receivedAt?: () => Promise<string>;
    /** Whole days before today; one unless said. */
    receivedDaysAgo?: number;
    /** The product and the place, by their names (OWNER-COUNT-1). */
    product?: string;
    place?: string;
  },
) {
  const { product = 'Seal kit', place = 'North depot' } = spec;
  const words = (name: string) => name.split(' ')[0]!;
  await o.sidebar('Source requests');
  await o.press('New');
  await o.fill('Name', spec.request);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', words(place), place);
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 description', spec.line);
  await o.fill('Line 1 requested', spec.quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit rate', spec.rate);
  await o.fill('Line 1 amount', spec.amount);
  await o.choose('Line 1 product', words(product), product);
  await o.press('Save draft');
  assert.equal(await o.heading(), spec.request);
  assert.deepEqual(
    (await o.table('Entries')).rows,
    [
      [
        '1',
        spec.line,
        spec.quantity,
        'EA',
        spec.rate,
        Number(spec.amount).toFixed(2) + ' CAD',
        product,
      ],
    ],
    'the saved request did not show its line',
  );
  const request = o.record();
  await o.press('Open');
  assert.equal((await o.preview()).title, 'Confirm Open');
  await o.press('Confirm Open');
  assert.match(await o.text(), / Open complete\./u);

  await o.sidebar('Arrivals');
  await o.press('New');
  await o.fill('Name', spec.arrival);
  await o.fill('Currency', 'CAD');
  const received = new Date();
  received.setUTCDate(received.getUTCDate() - (spec.receivedDaysAgo ?? 1));
  await o.fill(
    'Received at',
    spec.receivedAt
      ? await spec.receivedAt()
      : received.toISOString().slice(0, 10) + 'T12:00',
  );
  await o.choose('Location', words(place), place);
  await o.choose('Source', spec.request.split(' ')[0]!, spec.request);
  await o.fill('Line 1 description', spec.line);
  await o.fill('Line 1 arrived', spec.quantity);
  await o.fill('Line 1 unit cost', spec.cost);
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 product', words(product), product);
  await o.choose('Line 1 stock location', words(place), place);
  await o.choose('Line 1 origin', spec.line.split(' ')[0]!, lineOf(spec.line));
  await o.press('Save draft');
  assert.equal(await o.heading(), spec.arrival);
  const arrival = o.record();
  await o.press('Mark ready');
  assert.equal((await o.preview()).title, 'Confirm Mark ready');
  await o.press('Confirm Mark ready');
  return { request, arrival };
}

/** Today in the company's time zone, as a date field takes it. */
export function companyToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
  }).format(new Date());
}

/**
 * BATCH-250B (OWNER-JOURNEYS-5 review, books and stock): what the owner reads
 * on the product's own pages at the end of a cycle, opened by clicking: the
 * stock on hand of `item` on "Stock by item", its value on "Inventory value",
 * and the company's "Trial balance" report on the company page.
 */
export async function booksOnScreen(o: Clicks, item: string) {
  await o.sidebar('Stock by item');
  const stock = await o.table();
  const stockRow = stock.rows.find((row) => row.includes(item));
  await o.sidebar('Inventory value');
  const value = await o.table();
  const valueRow = value.rows.find((row) => row.includes(item));
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  await o.open('Trial balance');
  const trial = await o.tables();
  return {
    stock:
      stockRow &&
      Object.fromEntries(stock.columns.map((c, i) => [c, stockRow[i] ?? ''])),
    value:
      valueRow &&
      Object.fromEntries(value.columns.map((c, i) => [c, valueRow[i] ?? ''])),
    trial,
  };
}
