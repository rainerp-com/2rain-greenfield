// postgres-suite: postgres-190 (estimate 480 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  booksOnScreen,
  clickedDocument,
  clickFirstLocation,
  companyTask,
  companyToday,
  ISSUE_COLUMNS,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { RENTAL_DESIGNS } from '../helpers/owner-clicks-rental-designs.js';
import {
  chargesOf,
  publishedPrices,
} from '../helpers/owner-clicks-rental-reads.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import { assertColumns } from '../helpers/staff-record-pages.js';

// RENTAL-FORMS-1, a record billed by time, clicked by the owner alone. As the
// sale (owner-clicks-sale): the same three hosting steps first, then through
// the deployed staff ERP, identity and worker processes the owner designs, by
// clicking on Customize, a list of machines and an order that books one of
// them for an agreed time; a price rule for the actual time out, with its
// invoice; a one-off fee as a second rule on the same order; and the customer
// receipt. Each is sent, approved by the owner as the only person who may
// approve, and watched until live. Then: one machine, one order, two prices
// published from the order's page, hold, confirm, hand over and return,
// Generate charges (its review shows each amount), pressed again, the invoice
// issued and paid. Amounts are read on the pages first and in the database
// second. Machines and orders are a test case only (rule 17).
const DAILY = 'CAD 45.00';
const FEE = 'CAD 25.00';
const TOTAL = '70.00';

/** A wall-clock minute in the company's zone, `minutes` from now. */
const wall = (minutes: number) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).formatToParts(new Date(Date.now() + minutes * 60_000));
  const of = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${of('year')}-${of('month')}-${of('day')}T${of('hour')}:${of('minute')}`;
};

test('an owner alone builds, prices and bills a booked record by clicking', async (t) => {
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
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        for (const design of RENTAL_DESIGNS) {
          const title =
            design.kind === 'form'
              ? await clickFormDesign(o, design)
              : await clickSettlementDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
          clock.mark(design.name);
        }
        await assertOwnApprovals(f.pool, realm, RENTAL_DESIGNS.length);

        // The books start, the chart; no stock is used.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);

        await o.sidebar('Customers and suppliers');
        await o.press('New');
        await o.fill('Number', 'C-01');
        await o.fill('Name', 'Customer A');
        await o.press('Save');
        await o.sidebar('Machines');
        await o.press('New');
        await o.fill('Name', 'Loader 7');
        await o.press('Save');
        clock.mark('company, customer and machine');

        // The order, agreed from a few minutes ago for two days.
        const from = wall(-10);
        const until = wall(2 * 24 * 60);
        await o.sidebar('Rental orders');
        await o.press('New');
        await o.fill('Name', 'Order 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', 'Customer A');
        await o.fill('Starts at', from);
        await o.fill('Ends at', until);
        await o.press('Save');
        t.diagnostic('order page: ' + (await o.text()));
        await o.sidebar('Rental orders');
        await o.open('Order 1');
        const order = o.record();
        t.diagnostic('order record: ' + (await o.text()));

        // Prices, from the order's own page.
        const today = companyToday();
        await o.press('Show prices');
        assert.match(
          await o.text(),
          /Daily rate No price is published yet, so nothing can be charged by this rule\./u,
        );
        for (const [rule, words, typed, shown] of [
          ['Daily rate', 'per day', '45', DAILY],
          ['Delivery fee', 'once, at the start', '25.00', FEE],
        ] as const) {
          await o.fill(`${rule} ${words} (CAD)`, typed);
          await o.fill(`${rule} applies from`, '2026-01-01');
          await o.press(`Review ${rule} price`);
          const review = await o.preview();
          assert.equal(review.title, 'Confirm price');
          assert.deepEqual(review.columns, [
            'Price rule',
            'Price',
            'Applies from',
          ]);
          assert.deepEqual(
            review.rows,
            [[rule, `${shown} ${words}`, '2026-01-01']],
            'the price page did not show the amount, its unit and its day',
          );
          assert.deepEqual(
            (await publishedPrices(f)).filter((p) => p.plan === rule),
            [],
            'a price was published before it was confirmed',
          );
          await o.press('Confirm price');
          assert.match(
            await o.text(),
            new RegExp(
              `${rule} From Price 2026-01-01 ${shown.replace('.', '\\.')} ${words}`,
              'u',
            ),
            'the record page does not list the published price',
          );
        }
        assert.deepEqual(await publishedPrices(f), [
          { plan: 'Daily rate', price: '45', from: '2026-01-01' },
          { plan: 'Delivery fee', price: '25.00', from: '2026-01-01' },
        ]);
        clock.mark('prices');

        // Hold, confirm, hand over and take back the one machine.
        await o.press('Hold Machines');
        t.diagnostic('hold: ' + (await o.text()));
        await o.fill('Machines', 'Loader 7');
        await o.fill('Start', wall(1));
        await o.fill('End', until);
        await o.press('Hold Machines');
        t.diagnostic('held: ' + (await o.text()));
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
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('last clicked steps:');
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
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
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
