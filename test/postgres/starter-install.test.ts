// postgres-suite: postgres-10 (estimate 894 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  booksOnScreen,
  clickedDocument,
  clickFirstLocation,
  clickProductAndParties,
  companyTask,
  companyToday,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import {
  lineCalled,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import {
  assertOwnApprovals,
  openBuilder,
} from '../helpers/owner-clicks-designs.js';
import {
  assertStates,
  installStarterStep,
  ownList,
  STARTER_STEPS,
  starterStates,
} from '../helpers/owner-clicks-starter.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// STARTER-INSTALL-1. An owner of an empty company installs the starter app
// step by step on Customize, clicks only: every step is previewed as the
// starter fills it in, saved, sent, approved by the owner as the only person
// who may approve, and watched until it is live. The panel's own account of
// each step is read as it changes. Then, on the record types it installed,
// the owner buys 10, receives, is billed and pays, sells 6, ships, invoices
// and collects, and reads the stock and a balanced trial balance on the
// product's pages. The deployed ERP, identity and worker processes run as in
// owner-clicks-purchase; the page's request log matches the ERP listener's.
test('an owner installs the starter app and buys, receives and sells on it', async (t) => {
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
        // Today, with nothing entered: the way to the starter, which first
        // asks for a location (Customize opens on a record).
        await o.home();
        assert.match(await o.text(), /Start with a ready-made app/u);
        await o.press('Add the first location');
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        await o.home();
        await o.press('Open the starter app');
        assert.equal(await o.heading(), 'Customize');
        assert.deepEqual(await starterStates(page), [
          ['Purchase orders', 'open'],
          ['Goods receipts', 'closed'],
          ['Supplier bills', 'closed'],
          ['Supplier payments', 'closed'],
          ['Sales orders', 'open'],
          ['Customer payments', 'closed'],
        ]);
        const seconds: Record<string, number> = {};
        for (const [index, step] of STARTER_STEPS.entries()) {
          const started = Date.now();
          await installStarterStep(o, page, step, async () => {
            // Sent and prepared: the panel says so and offers no second go.
            await openBuilder(o);
            assertStates(await starterStates(page), index, 'decision');
            assert.equal(await o.form('Preview step').count(), 0);
          });
          seconds[step.name] = Math.round((Date.now() - started) / 1000);
          await openBuilder(o);
          const shown = await starterStates(page);
          assert.deepEqual(shown[index], [step.name, 'live']);
          if (index === 1) {
            // Progress is read from the application, not kept by a process:
            // the staff worker is stopped and another one carries on.
            await worker.stop();
            worker = startStaffWorkerProcess(f);
            await o.home();
            assert.match(await o.text(), /2 of 6 steps are live/u);
          }
        }
        t.diagnostic('seconds per step: ' + JSON.stringify(seconds));
        assert.match(await o.text(), /Every step is live\./u);
        await assertOwnApprovals(f.pool, realm, 6);
        clock.mark('starter installed');

        // The company page: books start, chart, one cash account, stock.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const retire = {
          'Account code': '1010',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Bank',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Bank',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', retire, retire);
        const [receiving, receivingChosen] = stockAccounting(
          'Receive stock (Goods receipts)',
        );
        await companyTask(
          o,
          'Set up stock accounting',
          receiving,
          receivingChosen,
        );
        const [selling, sellingChosen] = stockAccounting(
          'Take from stock (Sales orders order lines slip)',
          '5000',
        );
        await companyTask(o, 'Set up stock accounting', selling, sellingChosen);
        clock.mark('company page');

        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
        ]);
        const today = companyToday();

        // Buy 10 at CAD 2.50.
        await ownList(o, 'Purchase orders');
        await o.press('New');
        await o.fill('Name', 'Purchase 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Supplier', 'Supplier', 'Supplier A');
        await o.fill('Line 1 description', 'Ten kits');
        await o.fill('Line 1 ordered', '10');
        await o.fill('Line 1 unit', 'EA');
        await o.fill('Line 1 unit price', '2.5');
        await o.fill('Line 1 amount', '25');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        await o.press('Open');
        await o.press('Confirm Open');
        assert.match(await o.text(), / Open Open complete\./u);

        // Receive them.
        await ownList(o, 'Goods receipts');
        await o.press('New');
        await o.fill('Name', 'Delivery 1');
        await o.fill('Currency', 'CAD');
        const yesterday = new Date();
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        await o.fill(
          'Received at',
          yesterday.toISOString().slice(0, 10) + 'T12:00',
        );
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Purchase order', 'Purchase', 'Purchase 1');
        await o.fill('Line 1 description', 'Ten kits');
        await o.fill('Line 1 received', '10');
        await o.fill('Line 1 unit cost', '2.5');
        await o.fill('Line 1 unit', 'EA');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.choose('Line 1 stock location', 'North', 'North depot');
        await o.choose(
          'Line 1 origin',
          'Ten',
          lineCalled(1, 'Seal kit', 'Ten kits'),
        );
        await o.press('Save draft');
        const receipt = o.record();
        await o.press('Mark ready');
        await o.press('Confirm Mark ready');
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        clock.mark('buy and receive');

        // The supplier's bill, paid.
        await ownList(o, 'Supplier bills');
        await o.press('New');
        await o.fill('Name', 'Bill 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.choose('Supplier', 'Supplier', 'Supplier A');
        await o.fill('Line 1 description', 'Ten kits');
        await o.fill('Line 1 billed', '10');
        await o.fill('Line 1 unit', 'EA');
        await o.fill('Line 1 price', '2.5');
        await o.fill('Line 1 amount', '25');
        await o.choose('Line 1 request', 'Ten', 'Ten kits');
        await o.choose('Line 1 delivery', 'Ten', 'Ten kits');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        const bill = o.record();
        await o.press('Issue');
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number BILL-000001/u);
        await ownList(o, 'Supplier payments');
        await o.press('New');
        await o.fill('Supplier', 'Supplier A');
        await o.fill('Name', 'Payment 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Amount', '25');
        await o.press('Save');
        await o.open('Payment 1');
        const payment = o.record();
        await o.press('Issue');
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number PAY-000001/u);
        await o.press('Show open balances');
        await o.fill('Document', 'Bill 1 · BILL-000001 · CAD 25.00');
        await o.fill('Amount to apply (CAD)', '25');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 25\.00 CAD Balance 0\.00 CAD/u);
        clock.mark('bill and payment');

        // Sell 6 for CAD 60, ship them.
        await ownList(o, 'Sales orders');
        await o.press('New');
        await o.fill('Name', 'Sale 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 description', 'Six kits');
        await o.fill('Line 1 ordered', '6');
        await o.fill('Line 1 unit price', '10');
        await o.fill('Line 1 amount', '60');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        await o.press('Open');
        await o.press('Confirm Open');
        await o.press('Take order lines from stock');
        await o.press('Review Take order lines from stock');
        await o.press('Confirm Take order lines from stock');
        await o.press('Back to order');
        await o.press('Open order lines slip');
        const slip = o.record();
        await o.press('Take from stock');
        await o.press('Confirm Take from stock');
        assert.match(await o.text(), /Take from stock complete\./u);
        clock.mark('sell and ship');

        // Invoice and collect.
        await o.press('Open Sales orders');
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        await o.press('Confirm Bill lines');
        assert.match(await o.text(), /Bill lines: done/u);
        await ownList(o, 'Customer invoices');
        await o.openRow('Customer A', 'Draft');
        const invoice = o.record();
        await o.press('Edit');
        await o.fill('Document date', today);
        await o.press('Save draft');
        await o.press('Issue');
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number INV-000001/u);
        await ownList(o, 'Money received');
        await o.press('New');
        await o.fill('Customer', 'Customer A');
        await o.fill('Name', 'Transfer');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Amount', '60');
        await o.press('Save');
        await o.open('Transfer');
        const collected = o.record();
        await o.press('Issue');
        await o.press('Confirm Issue');
        // The number prefix the owner chose for this step.
        assert.match(await o.text(), /Number MR-000001/u);
        await o.press('Show open balances');
        await o.fill(
          'Document',
          `Customer A · CAD 60.00 on ${today} · INV-000001 · CAD 60.00`,
        );
        await o.fill('Amount to apply (CAD)', '60');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 60\.00 CAD Balance 0\.00 CAD/u);
        clock.mark('invoice and collect');

        const onScreen = await booksOnScreen(o, 'Seal kit');
        assert.equal(onScreen.stock?.['On hand'], '4', 'Stock by item');
        assert.deepEqual(
          onScreen.trial.map((table) => [table.caption, table.rows]),
          [
            [
              'Account balances',
              [
                ['CAD', '1000', 'Cash on hand', 'asset', '0.00', '25.00'],
                ['CAD', '1050', 'Undeposited funds', 'asset', '60.00', '0.00'],
                ['CAD', '1200', 'Inventory', 'asset', '10.00', '0.00'],
                ['CAD', '4000', 'Revenue', 'income', '0.00', '60.00'],
                ['CAD', '5000', 'Cost of sales', 'expense', '15.00', '0.00'],
              ],
            ],
            [
              'Whole trial balance',
              [['CAD', '85.00', '85.00', '0.00', 'Balanced']],
            ],
          ],
          'the trial balance on the company page',
        );
        clock.mark('books and stock on screen');

        // The same facts in the database, with the exact amounts.
        assert.deepEqual(await stockMovements(f), [
          { record: receipt, quantity: '10', value: '25' },
          { record: slip, quantity: '-6', value: '-15' },
        ]);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '0',
          cash: '-2500',
          cost_of_sales: '1500',
          inventory_asset: '1000',
          payable: '0',
          receivable: '0',
          revenue: '-6000',
          undeposited_funds: '6000',
        });
        for (const [type, id, number] of [
          ['custom_supplier_bills', bill, 'BILL-000001'],
          ['custom_supplier_payments', payment, 'PAY-000001'],
          ['custom_customer_invoices', invoice, 'INV-000001'],
          ['custom_money_received', collected, 'MR-000001'],
        ] as const)
          assert.deepEqual(await clickedDocument(f, type, id), {
            state: 'settled',
            number,
            balance: '0',
          });
        const { rows } = await f.pool.query<{ size: string }>(
          'SELECT pg_database_size(current_database())::text AS size',
        );
        t.diagnostic('database bytes at the end: ' + rows[0]!.size);
        o.assertClean('during the install and the trade');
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
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
