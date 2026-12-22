// postgres-suite: postgres-255 (estimate 760 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickedDocument,
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  BOOKING,
  CUSTOMER,
  VISIT,
  VISIT_DESIGNS,
  VISIT_HOLD,
  VISIT_MONEY_DESIGN,
  visitClicks,
  wall,
} from '../helpers/owner-clicks-contract.js';
import {
  chooseCredit,
  clickCreditUseDesign,
  clickMoney,
  confirmIssue,
  HOLD_DESIGN,
  legs,
  REFUND_DESIGN,
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { chargesOf } from '../helpers/owner-clicks-rental-reads.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// BOOKED-STAGES-1, the second of two journeys: the money of one booked record,
// in a company of its own, by the owner alone. Six designs are clicked, sent,
// approved and live: the one form (stages, amounts; no stock and nothing to
// sign, which owner-clicks-contract.test.ts shows), its two price rules, the
// customer receipt, the held deposit and the refund. Then one visit: quote,
// prices, approval, contract, deposit held, booked, out, back, billed once,
// the deposit applied and the rest given back, closed.
//
// Read on the way: hours the record's own dates could not bill are said
// before they are recorded, and Close says what is still held and not billed.
//
// By a fixture and not by a person: the hosting company's two steps and the
// passkeys. No clock is moved: the booking starts two minutes ahead and the
// test waits. The owner goes on at a second computer with a spare passkey,
// because one address may send 30 sign-in and decision requests in 15
// minutes. Tools and visits are a test case only (rule 17).
const UNIT = 'Pressure tester 1';

test('an owner alone holds a deposit, books, bills the time once and gives the rest of the deposit back', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = true;
  const pages: Record<string, OwnerClicks> = {};
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        let { page } = await ownerPageFor(browser, f);
        let o = (pages.owner = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        // ---- Six designs.
        const goLive = async (title: string, entry: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
          clock.mark(title);
        };
        for (const design of [VISIT_MONEY_DESIGN, ...VISIT_DESIGNS.slice(1)])
          await goLive(
            design.kind === 'form'
              ? await clickFormDesign(o, design)
              : await clickSettlementDesign(o, design),
            design.entry,
          );
        await page.goto(realm.identityOrigin + '/account');
        await page
          .getByRole('button', { name: 'Enroll a spare passkey' })
          .click();
        const spare = (
          await page.getByLabel('Enrollment link').inputValue()
        ).split('#invite=')[1];
        assert.ok(spare, 'Manage sign-in handed over no enrolment link');
        recording = false;
        const office = await (
          await secondComputer(f, '127.0.0.5')
        ).newContext();
        page = await office.newPage();
        page.setDefaultTimeout(15000);
        await passkeyDevice(office, page);
        await enroll(page, f, spare);
        await signIn(page, f);
        await page.waitForLoadState('networkidle');
        recording = true;
        o = pages.office = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        );
        await o.watch();
        for (const design of [{ ...HOLD_DESIGN, ...VISIT_HOLD }, REFUND_DESIGN])
          await goLive(await clickCreditUseDesign(o, design), design.entry);
        await assertOwnApprovals(pool, realm, 6);

        // ---- The books, the customer and one tool.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        // A refund needs one cash account: the unused one is switched off.
        const unused = {
          'Account code': '1000',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Cash on hand',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Cash on hand',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', unused, unused);
        await o.sidebar('Customers and suppliers');
        await o.press('New');
        await o.fill('Number', 'C-01');
        await o.fill('Name', CUSTOMER);
        await o.press('Save');
        await o.sidebar('Tool');
        await o.press('New');
        await o.fill('Name', UNIT);
        await o.press('Save');
        clock.mark('books and one tool');

        const { approve, open, task, withheld } = visitClicks(o);
        // ---- The quote, with its amounts and its two prices.
        await o.sidebar('Visit');
        await o.press('New');
        await o.fill('Name', VISIT);
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', CUSTOMER);
        await o.fill('Starts at', wall(-10));
        await o.fill('Ends at', wall(2 * 24 * 60));
        await o.fill('Agreed price', '40.00');
        await o.fill('Deposit', '300.00');
        await o.press('Save');
        await open();
        const visit = o.record();
        await o.press('Show prices');
        for (const [rule, words, price] of [
          ['Daily rate', 'per day', '45'],
          ['Delivery fee', 'once, at the start', '25.00'],
        ] as const) {
          await o.fill(`${rule} ${words} (CAD)`, price);
          await o.fill(`${rule} applies from`, '2026-01-01');
          await o.press(`Review ${rule} price`);
          await o.press('Confirm price');
        }
        await withheld('Quote', [...BOOKING, 'Contract', 'Close']);

        await approve('Alone here; price checked');
        await o.press('Contract');
        await o.press('Confirm Contract');
        assert.match(await o.text(), /Contract complete\./u);
        clock.mark('quoted, approved and contracted');

        // ---- The deposit comes in and is held for the visit.
        const money = await clickMoney(
          o,
          'Customer receipt',
          'Money received',
          '300',
        );
        await o.press('Issue');
        await confirmIssue(o);
        const credit = 'Money received · RC-000001';
        const hold = await clickMoney(
          o,
          'Held money',
          'Held for the visit',
          '300',
          VISIT,
        );
        await chooseCredit(o, page, credit);
        await confirmIssue(o);
        const RECEIVED = ['1050', 'Undeposited funds', '300.00', '0.00'];
        assert.deepEqual(await trialBalance(o), [
          RECEIVED,
          ['2500', 'Other current liabilities', '0.00', '300.00'],
        ]);
        await open();
        assert.match(
          await o.text(),
          /CAD 300\.00 still held for this record and owed back\./u,
        );
        clock.mark('deposit held');

        // ---- Booked, out and back. Hours that start before the record are
        // said to be unbillable at the review, before anybody records them.
        const opens = wall(2);
        await open();
        await o.press('Hold Tool');
        await o.fill('Start', wall(-30));
        await o.fill('End', wall(2 * 24 * 60));
        await o.fill('Which Tool', UNIT);
        await o.press('Review Hold Tool');
        assert.match(
          await o.text(),
          /The record starts at .*\. These hours can be billed only after the record is changed: press “Change the contract” once it is back\./u,
          'hours that cannot be billed are not said',
        );
        await task('Hold Tool', [
          ['Start', opens],
          ['End', wall(2 * 24 * 60)],
          ['Which Tool', UNIT],
        ]);
        await task('Confirm Tool');
        while (wall(0) < opens)
          await new Promise((resolve) => setTimeout(resolve, 1000));
        assert.doesNotMatch(
          await task('Hand over Tool'),
          /can be billed only after/u,
          'hours the record bills are said to be unbillable',
        );
        await task('Return Tool');
        clock.mark('booked, out and back');

        // ---- Closing now would leave money open: the page says how much.
        await open();
        await o.press('Close');
        const closing = await o.text();
        assert.match(closing, /Not billed yet: CAD 70\.00 before tax\./u);
        assert.match(
          closing,
          /Still booked as held for this record and owed back: CAD 300\.00\./u,
        );

        // ---- The time out and the fee, once.
        await open();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        assert.deepEqual(
          (await o.table()).rows.map((row) => [row[0], row[3]]),
          [
            ['Daily rate', 'CAD 45.00'],
            ['Delivery fee', 'CAD 25.00'],
          ],
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        // A second press: its review has nothing left, and confirming it adds
        // nothing.
        await open();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        assert.match(
          await o.text(),
          /Nothing new to charge\./u,
          'the same time was billed twice',
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        const billed = await chargesOf(f, visit);
        assert.deepEqual(
          billed.map(({ plan, cents }) => [plan, cents]),
          [
            ['Daily rate', '4500'],
            ['Delivery fee', '2500'],
          ],
          'the same time was billed twice',
        );
        await o.home();
        await o.sidebar('Rental invoice');
        await o.openRow(CUSTOMER, 'Draft');
        const invoice = o.record();
        await o.press('Edit');
        await o.fill('Document date', companyToday());
        await o.press('Save draft');
        await o.press('Issue');
        assert.deepEqual(legs(await confirmIssue(o)), [
          ['1100 Accounts receivable', '70.00', ''],
          ['4000 Revenue', '', '70.00'],
        ]);
        clock.mark('billed');

        // ---- The deposit: released, its hold voided, CAD 70.00 of it pays
        // the invoice, and the rest goes back.
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show held amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await o.sidebar('Held money');
        await o.open('Held for the visit');
        await o.press('Void');
        await o.press('Confirm Void');
        assert.match(
          await o.text(),
          /Void complete\./u,
          'the deposit is still on the books: its hold was not voided',
        );
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show open balances');
        await o.fill('Document', 'RI-000001 · CAD 70.00');
        await o.fill('Amount to apply (CAD)', '70.00');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 70\.00 CAD Balance 230\.00 CAD/u);
        const refund = await clickMoney(
          o,
          'Customer refund',
          'Deposit returned',
          '230.00',
        );
        await chooseCredit(o, page, credit);
        assert.deepEqual(legs(await confirmIssue(o)), [
          ['1010 Bank', '', '230.00'],
          ['1100 Accounts receivable', '230.00', ''],
        ]);
        await open();
        assert.match(
          await o.text(),
          /Nothing is held for this record now\./u,
          'the visit still shows a deposit',
        );
        await o.press('Close');
        await o.press('Confirm Close');
        assert.match(await o.text(), /Close complete\./u);
        clock.mark('deposit used and given back, closed');

        // ---- The books on the page (it says "Balanced"), then storage.
        assert.deepEqual(
          await trialBalance(o),
          [
            ['1010', 'Bank', '0.00', '230.00'],
            RECEIVED,
            ['4000', 'Revenue', '0.00', '70.00'],
          ],
          'the deposit is still on the books',
        );
        assert.deepEqual(await netByRole(f), {
          cash: '-23000',
          other_current_liability: '0',
          receivable: '0',
          revenue: '-7000',
          undeposited_funds: '30000',
        });
        const settled = (number: string) => ({
          state: 'settled',
          number,
          balance: '0',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_rental_invoice', invoice),
            await clickedDocument(f, 'custom_customer_receipt', money),
            await clickedDocument(f, 'custom_customer_refund', refund),
            await clickedDocument(f, 'custom_held_money', hold),
          ],
          [
            settled('RI-000001'),
            settled('RC-000001'),
            settled('RF-000001'),
            { state: 'void', number: 'HM-000001', balance: '0' },
          ],
        );
        const { rows: size } = await pool.query<{ mb: number }>(
          `SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
             + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`,
        );
        t.diagnostic('databases and write-ahead log, MB: ' + size[0]!.mb);

        for (const clicks of Object.values(pages))
          clicks.assertClean('during the visit');
        const all = Object.values(pages);
        assertBrowserOnly(
          requests,
          all.flatMap((clicks) => clicks.takeRequests()),
          all.flatMap((clicks) => clicks.aborted()),
        );
        for (const clicks of all) clicks.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        clientAddresses: true,
        debts,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message += Object.entries(pages)
        .map(
          ([who, clicks]) =>
            `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'),
        )
        .join('');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
