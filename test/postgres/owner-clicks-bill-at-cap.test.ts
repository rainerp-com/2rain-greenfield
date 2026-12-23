// postgres-suite: postgres-265 (estimate 250 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { reading } from '../../packages/canonical-model/src/billing-refusals.js';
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
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  BOOKED_RECORD_DESIGN,
  TIME_RATES_DESIGN,
} from '../helpers/owner-clicks-rental-designs.js';
import { chargesOf } from '../helpers/owner-clicks-rental-reads.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// BILL-AT-CAP-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: a price rule with an hourly, a daily, a
// weekly and a 4-week price, billed as the form proposes for them; a machine
// out for sixteen days and still out; "Ready to bill" beside the orders says
// that the whole 28 days are owed and since when; one press drafts them, and
// the invoice is issued twelve days before those 28 days end. Only the booking
// engine's clock is set back, while the machine is held and handed over.
// Machines and orders are a test case only (rule 17).
const LONG = 'per 4 weeks (28 days)';
const PRICES = [
  ['per hour', '25', 'CAD 25.00'],
  ['per day', '100', 'CAD 100.00'],
  ['per week', '400', 'CAD 400.00'],
  [LONG, '1000', 'CAD 1000.00'],
] as const;
/** The company's calendar day, `back` days before today. */
const day = (back: number) => {
  const at = new Date(companyToday() + 'T00:00Z');
  at.setUTCDate(at.getUTCDate() - back);
  return at.toISOString().slice(0, 10);
};
const on = (back: number) => reading('UTC')(day(back));
const REASON = `Whole 28 days, ${on(16)} to ${on(-12)}: the 28-day price was reached on ${on(1)}. 4 weeks, counted from the hand-over on ${on(16)}, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.`;
const DESIGN = {
  ...TIME_RATES_DESIGN,
  ticks: ['Also per day', 'Also per week', `Also ${LONG}`],
  says: [
    `per hour, per day, per week and ${LONG}`,
    'When it is billed: at least every 28 days, and as soon as the 28-day price is reached.',
    'Coming back later in that period costs nothing more and gives nothing back.',
  ],
};

test('BILL-AT-CAP-1: an owner bills a whole 28 days on day 16, from the list of what is ready to bill, by clicking', async (t) => {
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

        const designs = [BOOKED_RECORD_DESIGN, DESIGN];
        for (const design of designs) {
          const title = await clickFormDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
          clock.mark(design.name);
        }
        await assertOwnApprovals(f.pool, realm, designs.length);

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
          await o.press('Confirm ' + label);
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

        await o.sidebar('Rental orders');
        await o.press('Ready to bill');
        const ready = await o.table('Due now');
        assert.deepEqual(
          ready.rows.map((row) => row.slice(1, 5)),
          [['Order 1', 'Customer A', 'CAD 1,000.00', REASON]],
          'the list does not say what is due and why',
        );
        await o.press('Make the draft invoices of the picked records');
        assert.match(
          await o.text(),
          /Order 1: draft invoice of CAD 1,000\.00 made\./u,
        );
        assert.match(await o.text(), /Nothing to bill on these records\./u);
        const drafted = await chargesOf(f, order);
        assert.deepEqual(
          drafted.map(({ plan, cents }) => [plan, cents]),
          [['Time rates', '100000']],
        );
        clock.mark('charges');

        await o.sidebar('Rental invoice');
        await o.openRow('Customer A', 'Draft');
        assert.equal(o.record(), drafted[0]!.invoice);
        assert.ok(
          (await o.text()).includes(REASON),
          'the invoice line does not say which rate was used and why',
        );
        await o.press('Edit');
        await o.fill('Document date', companyToday());
        await o.press('Save draft');
        await o.press('Issue');
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number RI-000001/u);
        assert.ok((await o.text()).includes(REASON));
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
