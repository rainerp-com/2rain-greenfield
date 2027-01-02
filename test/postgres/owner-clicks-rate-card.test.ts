// postgres-suite: postgres-265 (estimate 386 s)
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
import { dayOfCompany } from '../helpers/one-day.js';

// RATE-CARD-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: one price rule with four time prices, all
// four typed and published together, a hand-over and a return recorded late
// (BOOKING-TIMES-1), and Generate charges, whose review, invoice line and
// record page say that six hours cost the day price because six hour prices
// cost more. Only the booking engine's clock is set back, while the late
// booking is held and confirmed: a hold cannot start in the past. Machines
// and orders are a test case only (rule 17).
const PRICES = [
  ['per hour', '25', 'CAD 25.00'],
  ['per day', '100', 'CAD 100.00'],
  ['per week', '400', 'CAD 400.00'],
  ['per month', '1000', 'CAD 1000.00'],
] as const;
/** The company's calendar day, `back` days before today. */
const day = (back: number) => dayOfCompany(-back);
/** The rule is priced as one stretch from the hand-over (RATE-START-1), an
 * hour after the agreed start. */
const REASON = `6 hours, counted from the hand-over on ${reading('UTC')(day(1))}, 10:00: daily rate 100.00, cheaper than 6 x 25.00.`;

test('RATE-CARD-1: an owner sets hourly, daily, weekly and monthly prices in one rule and bills the cheapest by clicking', async (t) => {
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

        const designs = [BOOKED_RECORD_DESIGN, TIME_RATES_DESIGN];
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

        const [from, until] = [day(1) + 'T09:00', day(-2) + 'T09:00'];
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
        assert.match(
          review.summary,
          /With these prices: 3 weeks: monthly rate 1,000\.00, cheaper than 3 x 400\.00\./u,
        );
        await o.press('Confirm price');
        assert.ok(
          (await o.text()).includes(`From Price 2026-01-01 ${all}`),
          'the record page does not list all four prices',
        );
        clock.mark('prices');

        const { rows: engineClock } = await f.pool.query<{ sql: string }>(
          "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
        );
        await f.pool.query(
          "CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() - interval '3 days' $$",
        );
        const task = async (
          label: string,
          fields: readonly (readonly [string, string])[] = [],
        ) => {
          await openOrder();
          await o.press(label);
          for (const [name, value] of fields) await o.fill(name, value);
          await o.press('Review ' + label);
          const confirm = /^Confirm\b/iu.test(label)
            ? label
            : 'Confirm ' + label;
          // Verify that this is the actual review confirmation, not the same
          // named command that merely opens the Task on the record.
          const dialog = page.locator('dialog[open]');
          const review = (await dialog.count()) ? dialog : page.locator('main');
          const confirmation = review.locator(
            'button[name="taskStage"][value="confirm"]:visible',
          );
          assert.equal(await confirmation.count(), 1);
          assert.equal((await confirmation.innerText()).trim(), confirm);
          await o.press(confirm);
          assert.match(await o.text(), new RegExp(label + ': done', 'u'));
        };
        try {
          await task('Hold Machines', [
            ['Start', from],
            ['End', until],
            ['Which Machines', 'Loader 7'],
          ]);
          await task('Confirm Machines');
        } finally {
          await f.pool.query(engineClock[0]!.sql);
        }
        await task('Hand over Machines', [
          ['When it was handed over', day(1) + 'T10:00'],
          ['Note', 'Collected while the office was closed'],
        ]);
        await task('Return Machines', [
          ['When it came back', day(1) + 'T16:00'],
          ['Note', 'Left at the gate'],
        ]);
        clock.mark('booked, out and back');

        await openOrder();
        const reasonText = `How the part not yet billed is worked out: ${REASON}`;
        assert.ok(
          !(await o.text()).includes(reasonText),
          'the explanation should not clutter the default page',
        );
        const explanation = page
          .locator('main details.part-explanation')
          .filter({ hasText: REASON });
        assert.equal(
          await explanation.count(),
          1,
          'the exact reason is still available',
        );
        assert.equal(await explanation.getAttribute('open'), null);
        const reason = explanation.getByText(REASON, { exact: true });
        assert.equal(await reason.isVisible(), false);
        await explanation.getByText('How it works', { exact: true }).click();
        assert.equal(await reason.isVisible(), true);
        assert.ok(
          (await o.text()).includes(reasonText),
          'the order does not say which rate was used and why',
        );
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        const lines = await o.table();
        assert.deepEqual(lines.columns, [
          'Price rule',
          'From',
          'To',
          'Amount',
          'Rates used and why',
        ]);
        assert.deepEqual(
          lines.rows.map((row) => [row[0], row[3], row[4]]),
          [['Time rates', 'CAD 100.00', REASON]],
          'the review does not show the day price and why it was used',
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        const drafted = await chargesOf(f, order);
        assert.deepEqual(
          drafted.map(({ plan, cents }) => [plan, cents]),
          [['Time rates', '10000']],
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
          receivable: '10000',
          revenue: '-10000',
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
