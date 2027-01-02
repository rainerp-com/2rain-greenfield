// postgres-suite: postgres-344 (estimate 144 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PREPARED_DRAFTS_SOURCE,
  PREPARED_RUNS_SOURCE,
} from '../../packages/canonical-model/src/prepared-source.js';
import { reading } from '../../packages/canonical-model/src/billing-refusals.js';
import {
  draftBookedRecord,
  draftPriceRule,
} from '../../packages/customization/src/index.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import { notOffered, withInstalled } from '../helpers/installed-design.js';
import { TIME_RATES_DESIGN } from '../helpers/owner-clicks-rental-designs.js';
import { chargesOf } from '../helpers/owner-clicks-rental-reads.js';
import { readyList } from '../helpers/source-lists.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import { dayOfCompany } from '../helpers/one-day.js';

// REPEAT-BILL-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes, in a company whose price rule has its drafts
// prepared when they are due; a machine out for sixteen days and still out.
// "Prepare what is due" above the invoice list makes the draft of the whole 28
// days; in the list "Ready to check" the owner ticks it, reads the figures and
// issues it. No daily run exists here.
// Only the booking engine's clock is set back, while the machine is held and
// handed over. Machines and orders are a test case only (rule 17).
const LONG = 'per 4 weeks (28 days)';
const PRICES = [
  ['per hour', '25', 'CAD 25.00'],
  ['per day', '100', 'CAD 100.00'],
  ['per week', '400', 'CAD 400.00'],
  [LONG, '1000', 'CAD 1000.00'],
] as const;
/** The company's calendar day, `back` days before today. */
const day = (back: number) => dayOfCompany(-back);
const on = (back: number) => reading('UTC')(day(back));
const NS = 'northstar.app:';
const ORDERS = 'custom_rental_orders';
/** The two forms' own drafts, the second with the choice that a signed-in owner
 * may not make until it has a review of its own (BATCH-268). */
const INSTALLED = [
  {
    name: 'Machines and orders',
    draft: (authored: unknown) =>
      draftBookedRecord(authored, {
        label: 'Rental orders',
        customer: { target: NS + 'entity.party', label: 'Customer' },
        booked: { newLabel: 'Machines' },
      }),
  },
  {
    name: 'Time rates',
    draft: (authored: unknown) =>
      draftPriceRule(authored, {
        record: `${NS}entity.${ORDERS}`,
        name: 'Time rates',
        unit: 'hour',
        also: ['day', 'week', 'fourWeek'],
        schedule: 'days28Reached',
        currency: 'CAD',
        customer: `${NS}relation.${ORDERS}_customer`,
        currencyField: `${NS}field.${ORDERS}_currency`,
        start: `${NS}field.${ORDERS}_starts_at`,
        end: `${NS}field.${ORDERS}_ends_at`,
        zone: 'America/Edmonton',
        slot: `${NS}slot.${ORDERS}_machines`,
        early: 'actualEnd',
        earlyStart: 'agreedStart',
        prepared: true,
        invoice: { newLabel: 'Rental invoice', prefix: 'RI' },
      }),
  },
  // TICK-ACT-1: the ready-made lists over what was prepared, with their buttons.
  ...[PREPARED_DRAFTS_SOURCE, PREPARED_RUNS_SOURCE].map((source) => ({
    name: `A list over ${source}`,
    draft: readyList(source) as (authored: unknown) => unknown,
  })),
] as Parameters<typeof withInstalled>[0];

test('REPEAT-BILL-1: an owner prepares what is due, checks it and issues it, by clicking', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withInstalled(INSTALLED, (initial) =>
      withStaffBrowser(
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

          await notOffered(o, TIME_RATES_DESIGN.section, [
            'Prepare its draft invoices when they are due',
          ]);
          clock.mark('the form');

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

          const [from, until] = [day(16) + 'T10:00', day(-40) + 'T10:00'];
          await o.sidebar('Rental orders');
          await o.press('New');
          await o.fill('Name', 'Order 1');
          await o.fill('Currency', 'CAD');
          await o.fill('Customer', 'Customer A');
          await o.fill('Starts at', from);
          await o.fill('Ends at', until);
          await o.press('Save');
          const openOrder = async () => {
            await o.sidebar('Rental orders');
            await o.open('Order 1');
          };
          await openOrder();
          const order = o.record();
          clock.mark('company, customer, machine and order');

          // All four prices on one form, one review, one publication.
          await o.press('Show prices');
          for (const [unit, typed] of PRICES)
            await o.fill(`Time rates ${unit} (CAD)`, typed);
          await o.fill('Time rates applies from', '2026-01-01');
          await o.press('Review Time rates price');
          const all = PRICES.map(([unit, , shown]) => `${shown} ${unit}`).join(
            ', ',
          );
          const review = await o.preview();
          assert.deepEqual(review.rows, [['Time rates', all, '2026-01-01']]);
          await o.press('Confirm price');
          assert.ok(
            (await o.text()).includes(`From Price 2026-01-01 ${all}`),
            'the record page does not list all four prices',
          );
          clock.mark('prices');

          const { rows: engineClock } = await f.pool.query<{ sql: string }>(
            "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
          );
          /** The booking engine reads this many minutes before the hand-over. */
          const bookingClock = (before: number) =>
            f.pool.query(
              `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ('${from}'::timestamp AT TIME ZONE 'America/Edmonton') - interval '${String(before)} minutes' $$`,
            );
          await bookingClock(60);
          const task = async (
            label: string,
            fields: readonly (readonly [string, string])[] = [],
          ) => {
            await openOrder();
            await o.press(label);
            for (const [name, value] of fields) await o.fill(name, value);
            await o.press('Review ' + label);
            await o.press(
              /^Confirm\b/iu.test(label) ? label : 'Confirm ' + label,
            );
            assert.match(await o.text(), new RegExp(label + ': done', 'u'));
          };
          try {
            await task('Hold Machines', [
              ['Start', from],
              ['End', until],
              ['Which Machines', 'Loader 7'],
            ]);
            await task('Confirm Machines');
            await bookingClock(0);
            await task('Hand over Machines');
          } finally {
            await f.pool.query(engineClock[0]!.sql);
          }
          clock.mark('booked and still out');

          await o.sidebar('Daily run');
          assert.match(await o.text(), /No owner has switched it on yet/u);
          await o.sidebar('Ready to check');
          assert.match(await o.text(), /0 matching/u);
          await o.press('Prepare what is due');
          assert.match(await o.text(), /Nothing is issued or sent/u);
          await o.press('Prepare what is due');
          const prepared = companyToday();
          assert.match(await o.text(), /Drafts were prepared for 1 record\./u);
          const drafted = await chargesOf(f, order);
          assert.deepEqual(
            drafted.map(({ plan, cents }) => [plan, cents]),
            [['Time rates', '100000']],
          );
          await o.sidebar('Ready to check');
          const listed = await o.text();
          for (const said of [
            'Customer A',
            'Order 1',
            `${on(16)} to ${on(-12)}`,
            '1,000.00 CAD',
            `The price of its whole period was reached on ${reading('UTC')(prepared)}.`,
          ])
            assert.ok(listed.includes(said), `${said} is not in: ${listed}`);
          assert.match(
            listed,
            /Prepared by the system on .* for price rule “Time rates”, when .* pressed “Prepare what is due”\./u,
          );
          assert.deepEqual(await netByRole(f), {}, 'a draft is in the books');
          clock.mark('prepared');

          await o.tick('Select Ready to check Customer A (C-01)');
          await o.press('Issue');
          assert.match(await o.text(), /Customer A: CAD 1,000\.00/u);
          assert.deepEqual(await netByRole(f), {}, 'issued before the yes');
          await o.press('Confirm: Issue, CAD 1,000.00');
          assert.match(await o.text(), /Done: 1 row, CAD 1,000\.00/u);
          assert.match(await o.text(), /RI-000001/u);
          await o.sidebar('Ready to check');
          assert.match(await o.text(), /0 matching/u);
          assert.deepEqual(await netByRole(f), {
            receivable: '100000',
            revenue: '-100000',
          });
          clock.mark('invoice');
          o.assertClean('during the billing');
          assertBrowserOnly(requests, o.takeRequests(), o.aborted());
          o.stop();
        },
        {
          drafts: true,
          blank: true,
          deployed: true,
          debts,
          initial,
          onErpRequest: ({ method, path }) => {
            requests.push({ method, path });
          },
        },
      ),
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
