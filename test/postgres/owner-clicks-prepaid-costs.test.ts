// postgres-suite: postgres-576 (estimate 200 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { draftSupplierSettlement } from '../../packages/customization/src/index.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  companyTask,
  companyToday,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import { withInstalled } from '../helpers/installed-design.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// PREPAID-SPREAD-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: a bill of 1,200.00 for twelve months waits in
// Prepaid expenses, the month that is due is read and booked, the bill is not
// voided under it, and the rest is booked once when the cost ends early. A
// signed-in owner may not make the choice yet, so the design is installed.
const NS = 'northstar.app:';
const BOOK = 'Book the months that are due';
/**
 * The first day of the month `n` months from the one that is due first. One month
 * is due and no other: that is the last one, and on the last day of a month, when
 * it is due itself, this one.
 */
const month = (() => {
  const [y, m, d] = companyToday().split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const first = d === new Date(Date.UTC(y, m, 0)).getUTCDate() ? m - 1 : m - 2;
  return (n: number) =>
    new Date(Date.UTC(y, first + n, 1)).toISOString().slice(0, 10);
})();
const INSTALLED = [
  {
    name: 'Supplier bills',
    draft: (authored: unknown) => {
      const change = draftSupplierSettlement(authored, 'Office bill', {
        target: NS + 'entity.party',
        prefix: 'OB',
        paymentLabel: 'Office payment',
        paymentPrefix: 'OP',
        applicationLabel: 'Office allocation',
      })!;
      return {
        ...change,
        patches: change.patches.map((member) =>
          (member as { kind?: string; entity?: string }).kind ===
            'declareOpenItemPosting' &&
          (member as { entity?: string }).entity ===
            NS + 'entity.custom_office_bill'
            ? {
                ...(member as object),
                spreadCosts: 'northstar.ledger:role.prepaid_expense',
              }
            : member,
        ),
      };
    },
  },
];

test('PREPAID-SPREAD-1: an owner books a cost month by month and ends it early, by clicking', async (t) => {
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
          await o.home();
          const openCompany = async () => {
            await o.sidebar('Companies');
            await o.open('DEFAULT');
          };
          await openCompany();
          const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
          await companyTask(o, 'Set books start', start, start);
          await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
          await o.sidebar('Customers and suppliers');
          await o.press('New');
          await o.fill('Number', 'S-01');
          await o.fill('Name', 'Insurer A');
          await o.press('Save');
          clock.mark('company and supplier');

          await o.sidebar('Office bill');
          await o.press('New');
          await o.fill('Name', 'Policy of the year');
          await o.fill('Currency', 'CAD');
          await o.fill('Document date', month(0));
          await o.choose('Supplier', 'Insurer', 'Insurer A');
          await o.fill('Line 1 item', 'Insurance for twelve months');
          await o.fill('Line 1 amount', '1200');
          await o.fill('Line 1 cost from', month(0));
          await o.fill('Line 1 number of months', '12');
          await o.press('Save draft');
          await o.press('Issue');
          const issue = await o.preview();
          assert.match(
            issue.summary,
            /CAD 1200\.00 waits in Prepaid expenses and is booked as a cost in 12 monthly shares, .*: 100\.00 a month\./u,
          );
          await o.press('Confirm Issue');
          assert.match(await o.text(), /Issue complete\./u);
          assert.deepEqual(await netByRole(f), {
            prepaid_expense: '120000',
            payable: '-120000',
          });
          clock.mark('bill');

          await openCompany();
          await o.press(BOOK);
          await o.press('Review');
          const share = await o.table();
          assert.match(await o.text(), /\(1 of 12\): 100\.00\./u);
          assert.deepEqual(
            share.rows.map((row) => row.slice(1)),
            [
              ['100.00', ''],
              ['', '100.00'],
            ],
          );
          assert.deepEqual(
            (await netByRole(f)).expense,
            undefined,
            'a month was booked before the yes',
          );
          await o.press(BOOK);
          assert.deepEqual(await netByRole(f), {
            expense: '10000',
            prepaid_expense: '110000',
            payable: '-120000',
          });
          clock.mark('one month');

          await o.sidebar('Office bill');
          await o.open('Policy of the year');
          await o.pressVoid('Entered by mistake');
          const refused = await o.pressRefused('Confirm Void');
          assert.match(
            refused,
            /cannot be voided while months of its cost are in the books: \d{4}-\d\d-\d\d 100\.00\. Undo them first/u,
          );
          clock.mark('void refused');

          await o.home();
          await openCompany();
          await o.press(BOOK);
          assert.match(
            await o.pressRefused('Review'),
            /No month is due\. A cost can be booked/u,
          );
          await o.fill(
            'Which cost ends early (only when no month is due)',
            `OB-000001: CAD 1100.00 left, 11 months, the last ${month(11).slice(0, 7)}`,
          );
          await o.press('Review');
          const rest = await o.table();
          const read = await o.text();
          assert.ok(
            read.includes(
              `OB-000001: ${month(1).slice(0, 7)} to ${month(11).slice(0, 7)}, CAD 1100.00 in all. No month of this bill comes after it.`,
            ),
            read,
          );
          assert.deepEqual(
            rest.rows.map((row) => row.slice(1)),
            [
              ['1100.00', ''],
              ['', '1100.00'],
            ],
          );
          await o.press(BOOK);
          assert.deepEqual(await netByRole(f), {
            expense: '120000',
            prepaid_expense: '0',
            payable: '-120000',
          });
          clock.mark('ended early');
          o.assertClean('during the journey');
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
