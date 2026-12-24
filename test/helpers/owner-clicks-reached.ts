import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { reading } from '../../packages/canonical-model/src/billing-refusals.js';
import { assertDebts, DebtLedger } from './from-blank-debts.js';
import { netByRole, phaseClock } from './from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
} from './owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from './owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from './owner-clicks-designs.js';
import {
  BOOKED_RECORD_DESIGN,
  type TIME_RATES_DESIGN,
} from './owner-clicks-rental-designs.js';
import { chargesOf } from './owner-clicks-rental-reads.js';
import { withStaffBrowser } from './staff-browser-fixture.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from './staff-worker-process.js';

/**
 * BILL-AT-CAP-1, FEE-28-1: one price rule with several time prices, made,
 * priced, billed from "Ready to bill" on day 16 of a machine still out, and
 * issued, all by the owner's own clicks.
 */
export interface ClickedRule {
  readonly design: typeof TIME_RATES_DESIGN;
  /** What each price is for, as typed, as shown, and what it is in. */
  readonly prices: readonly (readonly [string, string, string, string?])[];
  /** As the list shows it. */
  readonly total: string;
  readonly why: string;
  /** The cents of each line, sorted as text. */
  readonly lines: readonly string[];
  readonly reasons: readonly string[];
  readonly posted: string;
}
/** The company's calendar day, `back` days before today. */
const day = (back: number) => {
  const at = new Date(companyToday() + 'T00:00Z');
  at.setUTCDate(at.getUTCDate() - back);
  return at.toISOString().slice(0, 10);
};
export const dayWords = (back: number) => reading('UTC')(day(back));

export async function billReachedByClicks(
  t: TestContext,
  rule: ClickedRule,
): Promise<void> {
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

        const designs = [BOOKED_RECORD_DESIGN, rule.design];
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
        for (const [unit, typed, , of = 'CAD'] of rule.prices)
          await o.fill(`Time rates ${unit} (${of})`, typed);
        await o.fill('Time rates applies from', '2026-01-01');
        await o.press('Review Time rates price');
        const all = rule.prices
          .map(([unit, , shown]) => `${shown} ${unit}`)
          .join(', ');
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
          [['Order 1', 'Customer A', `CAD ${rule.total}`, rule.why]],
          'the list does not say what is due and why',
        );
        await o.press('Make the draft invoices of the picked records');
        assert.match(
          await o.text(),
          new RegExp(
            `Order 1: draft invoice of CAD ${rule.total.replace('.', '\\.')} made\\.`,
            'u',
          ),
        );
        assert.match(await o.text(), /Nothing to bill on these records\./u);
        const drafted = await chargesOf(f, order);
        assert.deepEqual(
          drafted.map(({ plan, cents }) => [plan, cents]).sort(),
          rule.lines.map((cents) => ['Time rates', cents]),
        );
        clock.mark('charges');

        await o.sidebar('Rental invoice');
        await o.openRow('Customer A', 'Draft');
        assert.equal(o.record(), drafted[0]!.invoice);
        const said = async () => {
          const text = await o.text();
          for (const reason of rule.reasons)
            assert.ok(
              text.includes(reason),
              'the invoice line does not say which rate was used and why',
            );
        };
        await said();
        await o.press('Edit');
        await o.fill('Document date', companyToday());
        await o.press('Save draft');
        await o.press('Issue');
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number RI-000001/u);
        await said();
        assert.deepEqual(await netByRole(f), {
          receivable: rule.posted,
          revenue: `-${rule.posted}`,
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
}
