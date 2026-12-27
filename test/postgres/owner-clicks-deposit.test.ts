// postgres-suite: postgres-59 (estimate 650 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickedDocument,
  clickFirstLocation,
  clickProductAndParties,
  companyTask,
  companyToday,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickRecordDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  chooseCredit,
  clickCreditUseDesign,
  clickMoney,
  confirmIssue,
  creditRefused,
  heldOnOrder,
  HOLD_DESIGN,
  legs,
  REFUND_DESIGN,
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import { SALE_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';

// OWNER-DEPOSIT-1: the owner alone, from a blank company, clicks the design
// of an order type with a customer invoice, a customer receipt, a hold of
// that receipt's money for an order, and a refund of it. Then CAD 300 comes
// in, all of it is held for one order, given back, CAD 80.05 pays an invoice
// and CAD 219.95 is returned. The hosting steps before the first click, the
// honesty rules and the request log are those of owner-clicks-sale.
test("an owner alone holds a customer's money for a record, gives it back and uses it by clicking", async (t) => {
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

        // Four designs, each clicked, sent, approved alone and live.
        const goLive = async (title: string, entry: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
        };
        const [requests, arrivals, order, receipt] = SALE_DESIGNS;
        assert.ok(requests?.kind === 'record' && arrivals?.kind === 'record');
        assert.ok(order?.kind === 'record' && receipt?.kind === 'settlement');
        for (const design of [requests, arrivals])
          await goLive(await clickRecordDesign(o, design), design.entry);
        await goLive(await clickRecordDesign(o, order), order.entry);
        await goLive(await clickSettlementDesign(o, receipt), receipt.entry);
        for (const design of [HOLD_DESIGN, REFUND_DESIGN])
          await goLive(await clickCreditUseDesign(o, design), design.entry);
        await assertOwnApprovals(f.pool, realm, 6);
        clock.mark('designs');

        // The books. The starter chart has two cash accounts; a refund needs
        // one, so the owner switches off the one they do not use.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const unused = {
          'Account code': '1000',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Cash on hand',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Cash on hand',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', unused, unused);
        await clickProductAndParties(o, [['C-01', 'Customer A']]);

        // The order the money is held for, saved and opened.
        await o.sidebar('Dispatch orders');
        await o.press('New');
        await o.fill('Name', 'Order 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 description', 'Six pieces');
        await o.fill('Line 1 requested', '6');
        await o.fill('Line 1 quote', '1.23');
        await o.fill('Line 1 charge', '80.05');
        await o.fill('Line 1 batch size', '8');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        assert.equal(await o.heading(), 'Order 1');
        await o.press('Open');
        await o.press('Confirm Open');
        clock.mark('books and order');

        // ---- CAD 300 comes in and is held for the order.
        const money = await clickMoney(
          o,
          'Customer receipt',
          'Money received',
          '300',
        );
        await o.press('Issue');
        await confirmIssue(o);
        const credit = 'Money received · RC-000001';
        const RECEIVED = [['1050', 'Undeposited funds', '300.00', '0.00']];
        assert.deepEqual(await trialBalance(o), [
          ...RECEIVED,
          ['1100', 'Accounts receivable', '0.00', '300.00'],
        ]);
        const hold = await clickMoney(
          o,
          'Held money',
          'Held for order 1',
          '300',
          'Order 1',
        );
        await chooseCredit(o, page, credit);
        const taken = await confirmIssue(o);
        assert.deepEqual(
          legs(taken),
          [
            ['1100 Accounts receivable', '300.00', ''],
            ['2500 Other current liabilities', '', '300.00'],
          ],
          'the review did not book held money as owed back',
        );

        // The page and the books say the same amount.
        const HELD = [
          ...RECEIVED,
          ['2500', 'Other current liabilities', '0.00', '300.00'],
        ];
        assert.deepEqual(
          await trialBalance(o),
          HELD,
          'the held money is not owed back in the books',
        );
        assert.deepEqual(
          await heldOnOrder(o, 'Order 1'),
          {
            held: 'CAD 300.00',
            unvoided: undefined,
            none: false,
            rows: [['HM-000001', 'CAD 300.00', 'Held']],
          },
          'the order does not show the money it holds',
        );
        // Cancel warns, and is still only a warning; the owner goes back.
        await o.press('Cancel');
        assert.match(
          await page.locator('main [data-held-money]').innerText(),
          /^Still booked as held for this record and owed back: CAD 300\.00\. /u,
          'cancelling did not warn about the money it holds',
        );
        await o.press('Back to record');
        clock.mark('received and held');

        // ---- While held it is neither held again nor paid out.
        const twice = await clickMoney(
          o,
          'Held money',
          'Held twice',
          '300',
          'Order 1',
        );
        await creditRefused(o, page, credit, 'the same receipt was held twice');
        const early = await clickMoney(
          o,
          'Customer refund',
          'Returned too early',
          '219.95',
        );
        await creditRefused(
          o,
          page,
          credit,
          'money still held was offered for a refund',
        );
        assert.deepEqual(await trialBalance(o), HELD, 'a refusal posted');
        clock.mark('refusals');

        // ---- Release on the receipt, then void the hold.
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show held amounts');
        await o.press('Release');
        const release = await o.preview();
        assert.deepEqual(
          [release.summary, release.rows],
          [
            'Release CAD 300.00 applied from RC-000001 to HM-000001?',
            [['HM-000001', 'CAD 300.00']],
          ],
        );
        await o.press('Confirm release of an applied amount');
        // Between the two confirmations the page and the books agree.
        const between = await heldOnOrder(o, 'Order 1');
        assert.equal(
          between.unvoided,
          'CAD 300.00',
          'released money not yet voided is not named',
        );
        assert.equal(between.held, undefined);
        assert.deepEqual(between.rows, [
          ['HM-000001', 'CAD 300.00', 'Released, not voided yet'],
        ]);
        assert.deepEqual(await trialBalance(o), HELD);
        await o.sidebar('Held money');
        await o.open('Held for order 1');
        await o.pressVoid('Entered by mistake');
        await o.press('Confirm Void');
        assert.match(await o.text(), /Void complete\./u);
        assert.deepEqual(
          await heldOnOrder(o, 'Order 1'),
          {
            held: undefined,
            unvoided: undefined,
            none: true,
            rows: [
              [
                'HM-000001',
                'CAD 300.00',
                'Given back to the customer’s credit',
              ],
            ],
          },
          'the order still shows money after the hold was voided',
        );
        clock.mark('released and voided');

        // ---- CAD 80.05 pays an invoice, the rest goes back.
        await o.sidebar('Customer bill');
        await o.press('New');
        await o.fill('Name', 'Charge');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', companyToday());
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 item', 'Six pieces');
        await o.fill('Line 1 amount', '80.05');
        await o.press('Save draft');
        const invoice = o.record();
        await o.press('Issue');
        await confirmIssue(o);
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show open balances');
        await o.fill('Document', 'Charge · CB-000001 · CAD 80.05');
        await o.fill('Amount to apply (CAD)', '80.05');
        await o.press('Review payment');
        assert.deepEqual((await o.preview()).rows, [
          ['CAD 300.00', 'CAD 80.05', 'CAD 80.05'],
        ]);
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 80\.05 CAD Balance 219\.95 CAD/u);
        // The refund drafted while the money was held can go out now.
        await o.sidebar('Customer refund');
        await o.open('Returned too early');
        await chooseCredit(o, page, credit);
        const paid = await confirmIssue(o);
        assert.deepEqual(
          legs(paid),
          [
            ['1010 Bank', '', '219.95'],
            ['1100 Accounts receivable', '219.95', ''],
          ],
          'the refund did not pay out the rest',
        );
        // Nothing is held any more, so closing the order says nothing.
        await o.sidebar('Dispatch orders');
        await o.open('Order 1');
        await o.press('Close');
        await o.preview();
        assert.equal(await page.locator('main [data-held-money]').count(), 0);
        await o.press('Confirm Close');
        clock.mark('invoice, refund and close');

        // ---- Zero, on the pages first.
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        assert.match(
          await o.text(),
          /Applied 300\.00 CAD Balance 0\.00 CAD/u,
          'the receipt has money left over',
        );
        assert.deepEqual(
          await trialBalance(o),
          [
            ['1010', 'Bank', '0.00', '219.95'],
            ['1050', 'Undeposited funds', '300.00', '0.00'],
            ['4000', 'Revenue', '0.00', '80.05'],
          ],
          'receivable and held money are not back at zero',
        );
        // Then the database: the same, and the refused drafts never issued.
        assert.deepEqual(await netByRole(f), {
          cash: '-21995',
          other_current_liability: '0',
          receivable: '0',
          revenue: '-8005',
          undeposited_funds: '30000',
        });
        const document = (type: string, id: string) =>
          clickedDocument(f, 'custom_' + type, id);
        assert.deepEqual(
          [
            await document('customer_receipt', money),
            await document('customer_bill', invoice),
            await document('customer_refund', early),
            await document('held_money', hold),
            (await document('held_money', twice)).state,
          ],
          [
            { state: 'settled', number: 'RC-000001', balance: '0' },
            { state: 'settled', number: 'CB-000001', balance: '0' },
            { state: 'settled', number: 'RF-000001', balance: '0' },
            { state: 'void', number: 'HM-000001', balance: '0' },
            'draft',
          ],
        );
        o.assertClean('while money was held, given back and used');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
        const size = await f.pool.query<{ mb: number; wal: number }>(
          `SELECT (pg_database_size(current_database())/1048576)::int AS mb,
                  (SELECT sum(size)/1048576 FROM pg_ls_waldir())::int AS wal`,
        );
        t.diagnostic('database MB: ' + JSON.stringify(size.rows[0]));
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
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
    t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
