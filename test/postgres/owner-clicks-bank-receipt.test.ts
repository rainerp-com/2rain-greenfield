// postgres-suite: postgres-342 (estimate 339 s)
/**
 * MONEY-TO-BANK-1, money that needs no trip to the bank. The owner alone,
 * from a blank company, clicks an order type with a customer invoice and a
 * payment type for it that "Goes straight to the bank account"; sends each
 * for review, approves it and sees it live. One customer then pays that way:
 * the money is in the account the owner picks and never waits for a deposit.
 * The hosting steps, the honesty rules and the request log are those of
 * owner-clicks-deposit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  clickMoney,
  confirmIssue,
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickRecordDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  clickProductAndParties,
  companyTask,
  companyToday,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { SALE_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import {
  BANK,
  depositPage,
  pickAccount,
} from '../helpers/three-in-one-money.js';

test('a payment type made in Customize goes straight to the bank: approved, live, and its money never waits', async (t) => {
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
        clock.mark('invoice type live');
        await goLive(
          await clickSettlementDesign(o, {
            ...receipt,
            name: 'Bank transfers',
            title:
              'Bank transfers and Transfer uses: new record types and 7 more changes',
            prefix: 'BT',
            application: 'Transfer uses',
            received: {
              choice: 'Goes straight to the bank account',
              says: /Issuing a receipt debits the bank account and credits receivables\. This money never waits for a deposit\./u,
            },
          }),
          'Bank transfers',
        );
        await assertOwnApprovals(f.pool, realm, 4);
        clock.mark('bank payment type live');

        // Both cash accounts of the starter chart stay in use.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        await clickProductAndParties(o, [['C-01', 'Customer A']]);

        await o.sidebar('Customer bill');
        await o.press('New');
        await o.fill('Name', 'Charge');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', companyToday());
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 item', 'Service');
        await o.fill('Line 1 amount', '15');
        await o.press('Save draft');
        await o.press('Issue');
        await confirmIssue(o);

        await clickMoney(o, 'Bank transfers', 'Transfer 1', '15');
        await o.press('Issue');
        assert.deepEqual(await pickAccount(o, page, BANK), [
          [BANK, '15.00', ''],
          ['1100 Accounts receivable', '', '15.00'],
        ]);
        await o.press('Show open balances');
        await o.fill('Document', 'Charge · CB-000001 · CAD 15.00');
        await o.fill('Amount to apply (CAD)', '15');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 15\.00 CAD Balance 0\.00 CAD/u);

        assert.deepEqual(
          await depositPage(o, page),
          {
            says: 'No payment is waiting to be banked, and undeposited funds is zero.',
            offers: [],
          },
          'money already in the bank waits for a deposit',
        );
        assert.deepEqual(await trialBalance(o), [
          ['1010', 'Bank', '15.00', '0.00'],
          ['4000', 'Revenue', '0.00', '15.00'],
        ]);
        const net = await netByRole(f);
        assert.deepEqual(
          Object.fromEntries(
            Object.entries(net).filter(([, amount]) => amount !== '0'),
          ),
          { cash: '1500', revenue: '-1500' },
        );
        clock.mark('one payment in the bank');
        o.assertClean('while a payment went straight to the bank');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
        const { rows } = await f.pool.query<{ size: string }>(
          'SELECT pg_database_size(current_database())::text AS size',
        );
        t.diagnostic('database bytes at the end: ' + rows[0]!.size);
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
    t.diagnostic('staff worker: ' + (worker?.output() ?? '').slice(-3000));
    throw error;
  }
  t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
