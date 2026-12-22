import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { assertDebts, DebtLedger } from './from-blank-debts.js';
import { phaseClock } from './from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  STARTER_CHART,
  stockAccounting,
} from './owner-clicks-journey.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickRecordDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from './owner-clicks-designs.js';
import { clickOrder, prepareSlip } from './owner-clicks-distribution.js';
import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import { SALE_DESIGNS } from './owner-clicks-purchase-designs.js';
import {
  type BrowserStaffFixture,
  withStaffBrowser,
} from './staff-browser-fixture.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from './staff-worker-process.js';

/**
 * OWNER-COUNT-1. What both count journeys click before and around the count:
 * from a blank company, one owner alone builds the request, the arrival and
 * the order, receives two items at two costs in two places, and ships some.
 */
export interface CountingOwner {
  readonly f: BrowserStaffFixture;
  readonly o: OwnerClicks;
  readonly mark: (phase: string) => void;
}

export async function withCountingOwner(
  t: TestContext,
  /** Whether the owner sets the company up to keep stock in the books. */
  books: boolean,
  run: (owner: CountingOwner) => Promise<void>,
) {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        // Everything from the first click on is the owner's browser.
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'SOUTH');
        await o.fill('Name', 'South yard');
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
        clock.mark('sign-in and warehouses');

        let designs = 0;
        for (const design of SALE_DESIGNS) {
          if (design.kind !== 'record') continue;
          const title = await clickRecordDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
          designs++;
        }
        await assertOwnApprovals(f.pool, realm, designs);
        clock.mark('designs');

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        for (const [action, cost] of books
          ? ([
              ['Receive stock (Arrivals)'],
              ['Take from stock (Dispatch orders entries slip)', '5000'],
            ] as const)
          : []) {
          const [values, chosen] = stockAccounting(action, cost);
          await companyTask(o, 'Set up stock accounting', values, chosen);
        }
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
        ]);
        await o.sidebar('Items');
        await o.press('New');
        await o.fill('SKU', 'PART-HS20');
        await o.fill('Name', 'Hose clamp');
        await o.fill('Base unit', 'EA');
        await o.fill('Inventory policy', 'Stocked');
        await o.press('Save');
        clock.mark('company, items and parties');

        for (const [lot, quantity, cost, product, place] of [
          ['1', '10', '2.5', 'Seal kit', 'North depot'],
          ['2', '6', '3.25', 'Hose clamp', 'North depot'],
          ['3', '4', '3.1', 'Seal kit', 'South yard'],
        ] as const) {
          await clickSupply(o, {
            request: 'Purchase ' + lot,
            line: 'Lot ' + lot,
            quantity,
            rate: '3',
            amount: String(3 * Number(quantity)),
            arrival: 'Delivery ' + lot,
            cost,
            product,
            place,
          });
          await o.press('Receive stock');
          await o.press('Confirm Receive stock');
          assert.match(await o.text(), /Receive stock complete\./u);
        }
        await ship(o, 'Order 1', '3');
        clock.mark('stock in two places, some shipped');

        await run({ f, o, mark: (phase) => clock.mark(phase) });

        o.assertClean('while stock was counted');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    // Ruling 8b: where a failed journey was, for a run no one can repeat.
    t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
}

/** An order for `quantity` seal kits at the north depot, shipped whole. */
export async function ship(o: OwnerClicks, order: string, quantity: string) {
  await clickOrder(o, {
    name: order,
    quantity,
    price: '5',
    total: String(5 * Number(quantity)),
    perSlip: quantity,
  });
  await prepareSlip(o, order);
  await o.press('Back to order');
  await o.openRow(order + '/', 'Ready');
  await o.press('Take from stock');
  await o.press('Confirm Take from stock');
  assert.match(await o.text(), /Take from stock complete\./u);
}

/** The count's own page, opened from the list by its number. */
export async function openCount(o: OwnerClicks, count = 'CNT-000001') {
  await o.sidebar('Stock counts');
  await o.open(count);
}

/**
 * Its lines as shown, by product: expected, counted, difference and its
 * value. A count lists its products in no order a person can predict, so the
 * line number of each is read from the page too (`lineOf`).
 */
export async function countedLines(o: OwnerClicks) {
  return (await countTable(o))
    .map((row) => row.slice(1, 6))
    .sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
}

async function countTable(o: OwnerClicks) {
  const table = (await o.tables()).find((one) =>
    one.columns.includes('Physical count'),
  );
  assert.ok(table, 'the count shows no lines');
  assert.deepEqual(table.columns, [
    'Line',
    'Product',
    'Expected',
    'Physical count',
    'Variance',
    'Value of variance',
    'Unit',
  ]);
  return table.rows;
}

/** The number of the line that counts `product`, on the count's page. */
async function lineOf(o: OwnerClicks, product: string) {
  const row = (await countTable(o)).find((cells) => cells[1] === product);
  assert.ok(row, 'the count has no line for ' + product);
  return row[0]!;
}

/** A task of the count page, opened and confirmed; what it then says. */
export async function countTask(o: OwnerClicks, name: string) {
  await o.inDialog(name, 'Confirm ' + name);
  return o.inDialog('Confirm ' + name);
}

/** A task the count refuses: what its dialog says, then back to the count. */
export async function refusedTask(o: OwnerClicks, name: string) {
  const said = await countTask(o, name);
  assert.doesNotMatch(
    said,
    /Retry same request|Earlier steps may have committed|INVENTORY_/u,
    'a refusal with a reason still speaks in codes or offers a retry',
  );
  await o.press('Back to order');
  assert.equal(await o.heading(), 'CNT-000001');
  return said;
}

/** The quantity typed for each product, saved from the count's Edit page. */
export async function enterCounts(
  o: OwnerClicks,
  entries: Readonly<Record<string, string>>,
) {
  const lines: [string, string][] = [];
  for (const [product, quantity] of Object.entries(entries))
    lines.push([await lineOf(o, product), quantity]);
  await o.press('Edit');
  for (const [line, quantity] of lines)
    await o.fill('Line ' + line + ' physical count', quantity);
  await o.press('Save draft');
}

/** Every row of a stock page, without its selection box. */
export async function stockRows(
  o: OwnerClicks,
  name: 'Stock by location' | 'Inventory value',
) {
  await o.sidebar(name);
  const { rows } = await o.table();
  return rows
    .map((row) =>
      name === 'Stock by location' ? row.slice(1, 4) : row.slice(1, 6),
    )
    .sort((a, b) => (a.join() < b.join() ? -1 : 1));
}

/**
 * A blind count of the north depot, clicked up to its review: started,
 * counted one seal kit short and two hose clamps over, passed by a shipment,
 * refused at Review for that, and counted again. Ends on a reviewed count.
 */
export async function clickBlindCount(owner: CountingOwner) {
  await startBlindCount(owner.o);
  await countAndReview(owner);
}

export async function startBlindCount(o: OwnerClicks) {
  await o.sidebar('Stock counts');
  await o.press('New');
  await o.choose('Location', 'North', 'North depot', 'North depot NORTH');
  await o.fill('Counting mode', 'Blind: hide what is expected until review');
  // Start counting lists what is there; the empty first line is taken off.
  await o.removeOnlyLine();
  await o.press('Save draft');
  assert.equal(await o.heading(), 'CNT-000001');
  assert.match(await countTask(o, 'Start counting'), /Start counting: done/u);
}

export async function countAndReview({ o, mark }: CountingOwner) {
  await openCount(o);
  assert.deepEqual(
    await countedLines(o),
    [
      ['Hose clamp', '—', '—', '—', '—'],
      ['Seal kit', '—', '—', '—', '—'],
    ],
    'a blind count shows what is expected before it is counted',
  );
  const seal = await lineOf(o, 'Seal kit');
  // The book says 7 and 6. The shelves hold 6 and 8.
  await enterCounts(o, { 'Seal kit': '6', 'Hose clamp': '8' });
  const entered = [
    ['Hose clamp', '—', '8', '—', '—'],
    ['Seal kit', '—', '6', '—', '—'],
  ];
  assert.deepEqual(await countedLines(o), entered);
  assert.match(
    await refusedTask(o, 'Review'),
    /Say why this count is made: press Edit, choose a Reason, write a short Narrative and save\. Then review it again\./u,
    'Review does not say what is missing',
  );
  await o.press('Edit');
  await o.fill('Narrative', 'Monthly count');
  await o.press('Save draft');
  mark('counted blind');

  // One seal kit ships before the review: the shelf is 5 now, the book 6.
  await ship(o, 'Order 2', '1');
  await openCount(o);
  const refused = await refusedTask(o, 'Review');
  assert.ok(
    refused.includes(
      'Stock moved here after it was counted: line ' +
        seal +
        '. Count again: press Edit, empty the physical count and save, then enter what is there now and save. Then review it again.',
    ),
    'a count its stock moved past was reviewed, and the missing one is lost: ' +
      refused,
  );
  assert.deepEqual(
    await countedLines(o),
    entered,
    'a refused review changed the count',
  );
  await enterCounts(o, { 'Seal kit': '5' });
  assert.match(await countTask(o, 'Review'), /Review: done/u);
  await openCount(o);
  assert.deepEqual(await countedLines(o), REVIEWED, 'the reviewed differences');
  mark('moved, counted again and reviewed');
}

/** What the reviewed count shows: one missing at its cost, two found. */
export const REVIEWED = [
  ['Hose clamp', '6', '8', '2', '—'],
  ['Seal kit', '6', '5', '-1', 'CAD -2.67'],
];

/** The stock pages before the count posts: 10 seal kits, 6 hose clamps. */
export const BEFORE = {
  places: [
    ['Hose clamp', 'NORTH', '6'],
    ['Seal kit', 'NORTH', '6'],
    ['Seal kit', 'SOUTH', '4'],
  ],
  values: [
    ['Hose clamp', '6', 'CAD 3.25', 'CAD 19.50', '0'],
    ['Seal kit', '10', 'CAD 2.672', 'CAD 26.72', '0'],
  ],
} as const;

/**
 * Read only: every stored movement that names `count` as its source, as
 * product and quantity. (`stockMovements` reads the cost facts, which a count
 * writes none of.)
 */
export async function countMovements(f: BrowserStaffFixture, count: string) {
  const ns = 'northstar.app:';
  const column = (field: string) =>
    physicalNameFor('column', ns + 'field.' + field);
  const { rows } = await f.pool.query<{ item: string; quantity: string }>(
    `SELECT i.${column('item_name')} AS item,
            trim_scale(m.${column('inventory_movement_quantity_delta')})::text AS quantity
       FROM north_star_module.${physicalNameFor('table', ns + 'entity.inventory_movement')} m
       JOIN north_star_module.${physicalNameFor('table', ns + 'entity.item')} i
         ON (i.tenant_id, i.environment_id, i.record_id)
          = (m.tenant_id, m.environment_id, m.${column('inventory_movement_item_id')})
      WHERE (m.tenant_id, m.environment_id, m.legal_entity_id) = ($1,$2,$3)
        AND m.${column('inventory_movement_source_id')}::text = $4
      ORDER BY 1, 2`,
    [f.realm.tenantId, f.realm.environmentId, f.company, count],
  );
  return rows.map((row) => [row.item, row.quantity]);
}
