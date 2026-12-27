// postgres-suite: postgres-22 (estimate 791 s)
import '../helpers/use-orders-design.js';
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
  clickSupply,
  companyTask,
  companyToday,
  ISSUE_COLUMNS,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  openDecisionsFromCustomize,
  clickBillDesign,
  clickRecordDesign,
  clickSettlementDesign,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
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
  assertColumns,
  assertShownRows,
  RECEIVE_PREVIEW_COLUMNS,
  TAKE_PREVIEW_COLUMNS,
} from '../helpers/staff-record-pages.js';
import { SALE_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';

// OWNER-JOURNEYS-5, the sale clicked by the owner alone. As the purchase
// (owner-clicks-purchase): two hosting steps first (BATCH-250B, review R1:
// the hosting company installed the company and invited the owner; changes that
// add storage are sent for review by default, STORAGE-ON-1), then, through the
// deployed staff ERP, identity and worker processes, the owner clicks the
// first warehouse and designs each record type on Customize: the order with
// its customer link, lines, fields, product link, stock issue at moving
// average cost, slip limit and customer invoice; the customer receipt
// applied to that invoice; the source request with its supply plan and the
// arrival with its priced receipt. Each is saved, sent for review, found on
// Decisions by the words its row shows, approved by the owner as the only
// person who may approve (passkey; the page's own-approval sentences read
// word for word), and watched on Customize until its line says Live. Then
// the sale as OWNER-JOURNEYS-4 clicked it on those record types, with the
// same amounts and balances. At the end the owner reads stock on hand and
// the trial balance on the product's pages; the database read agrees and
// shows what is left over: CAD 25 of goods received from the supplier and
// not billed (review R2). The page's request log matches the
// ERP listener's one for one for the whole journey.
test('an owner alone builds and runs a sale by clicking', async (t) => {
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
        // Everything from the first click on is the owner's browser.
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        // The four designs, each clicked, sent, approved alone and live.
        for (const design of SALE_DESIGNS) {
          const title =
            design.kind === 'record'
              ? await clickRecordDesign(o, design)
              : design.kind === 'bill'
                ? await clickBillDesign(o, design)
                : await clickSettlementDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
        }
        // BATCH-250B (review R3): read only, the designs' four approvals are
        // the owner's own, the owner being the only person on Staff.
        await assertOwnApprovals(f.pool, realm, 4);
        clock.mark('designs');

        // The company page: books start, chart, stock accounting for the
        // receipt and for the sale (with cost of sales).
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        assert.equal(await o.heading(), 'Default legal entity');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const [receiving, receivingChosen] = stockAccounting(
          'Receive stock (Arrivals)',
        );
        await companyTask(o, 'Set up stock accounting', receiving, {
          ...receivingChosen,
          'Inventory account code': '1200 · Inventory · Inventory asset',
          'Goods received not billed account code':
            '2400 · Accrued liabilities · Goods received not billed',
        });
        const [selling, sellingChosen] = stockAccounting(
          'Take from stock (Dispatch orders entries slip)',
          '5000',
        );
        await companyTask(o, 'Set up stock accounting', selling, {
          ...sellingChosen,
          'Inventory account code':
            '1200 · Inventory · Inventory asset (already set)',
          'Cost of sales account code (only for an action that sells or issues stock)':
            '5000 · Cost of sales · Cost of sales',
        });
        clock.mark('company page');

        // A product, a supplier and a customer; 10 received at CAD 2.50.
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
        ]);
        const supply = await clickSupply(o, {
          request: 'Purchase 1',
          line: 'Ten pieces',
          quantity: '10',
          rate: '3',
          amount: '30',
          arrival: 'Delivery 1',
          cost: '2.5',
        });
        await o.press('Receive stock');
        const received = await o.preview();
        // OWNER-JOURNEYS-4 (review M2): the title and the sentence a person
        // reads above the row, as in the purchase.
        assert.equal(received.title, 'Confirm Receive stock');
        assert.match(
          received.summary,
          /Debit inventory and credit the accrued liability/u,
          'the receipt page did not say inventory is debited',
        );
        assertColumns(received.columns, RECEIVE_PREVIEW_COLUMNS);
        assertShownRows(
          received.rows,
          [
            [
              'Seal kit (PART-AX19)',
              'North depot (NORTH)',
              '10',
              'EA',
              'Purchase 1',
              'CAD 2.5',
              'complete',
              'CAD 25.00',
              '0/1',
            ],
          ],
          'the receipt page did not show ten units at CAD 2.50',
        );
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        clock.mark('receive');

        // An order for 6 at CAD 33.06, opened; its slip; Take from stock.
        await o.sidebar('Dispatch orders');
        await o.press('New');
        await o.fill('Name', 'Order 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 description', 'Six pieces');
        await o.fill('Line 1 requested', '6');
        await o.fill('Line 1 quote', '1.23');
        await o.fill('Line 1 charge', '33.06');
        await o.fill('Line 1 batch size', '8');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        assert.equal(await o.heading(), 'Order 1');
        assert.deepEqual(
          (await o.table('Entries')).rows,
          [['1', 'Six pieces', '6', '1.23 CAD', '33.06 CAD', '8', 'Seal kit']],
          'the saved order did not show its line',
        );
        await o.press('Open');
        assert.equal((await o.preview()).title, 'Confirm Open');
        await o.press('Confirm Open');
        await o.press('Take entries from stock');
        await o.press('Review Take entries from stock');
        assert.match(
          await o.text(),
          /Prepare a slip of the entries on these lines\. Nothing leaves stock until a person confirms the slip\./u,
        );
        await o.press('Confirm Take entries from stock');
        assert.match(await o.text(), /Take entries from stock: done/u);
        await o.press('Back to order');
        await o.press('Open entries slip');
        assert.equal(await o.heading(), 'Order 1/1');
        const slip = o.record();
        assert.deepEqual(
          await stockMovements(f),
          [{ record: supply.arrival, quantity: '10', value: '25' }],
          'the slip moved stock before it was confirmed',
        );
        await o.press('Take from stock');
        const shipment = await o.preview();
        assert.match(
          shipment.summary,
          /Debit cost of sales and credit inventory/u,
        );
        assertColumns(shipment.columns, TAKE_PREVIEW_COLUMNS);
        // Six of the ten received at CAD 2.50: CAD 15.00 leaves inventory.
        assertShownRows(
          shipment.rows,
          [
            [
              'Seal kit (PART-AX19)',
              'North depot (NORTH)',
              '6',
              'EA',
              'Order 1',
              'complete',
              'CAD -15.00',
              '0/1',
            ],
          ],
          'the shipment page did not show six units at their received value',
        );
        await o.press('Confirm Take from stock');
        assert.match(await o.text(), /Take from stock complete\./u);
        assert.deepEqual(
          await stockMovements(f),
          [
            { record: supply.arrival, quantity: '10', value: '25' },
            { record: slip, quantity: '-6', value: '-15' },
          ],
          'Take from stock did not post one shipment of 6 worth CAD 15',
        );
        clock.mark('order and ship');

        // Bill lines, the invoice's date, Issue.
        await o.press('Open Dispatch orders');
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        assert.match(
          await o.text(),
          /Bill this Dispatch orders's lines onto an Customer bill\./u,
        );
        await o.press('Confirm Bill lines');
        assert.match(await o.text(), /Bill lines: done/u);
        await o.sidebar('Customer bill');
        await o.openRow('Customer A', 'Draft');
        assert.match(await o.text(), /33\.06 CAD/u);
        const invoice = o.record();
        await o.press('Edit');
        const today = companyToday();
        await o.fill('Document date', today);
        await o.press('Save draft');
        await o.press('Issue');
        const issued = await o.preview();
        assertColumns(issued.columns, ISSUE_COLUMNS);
        assert.deepEqual(
          [issued.summary, issued.rows],
          [
            'Total CAD 33.06. Account map 0.',
            [
              ['1100 Accounts receivable', 'receivable', '', '33.06', ''],
              ['4000 Revenue', 'revenue', '', '', '33.06'],
            ],
          ],
          'the invoice page did not move CAD 33.06 from revenue to the receivable',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number CB-000001/u);

        // The customer's payment, issued and applied to the invoice.
        await o.sidebar('Customer receipt');
        await o.press('New');
        await o.fill('Customer', 'Customer A');
        await o.fill('Name', 'Transfer');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Amount', '33.06');
        await o.press('Save');
        await o.open('Transfer');
        const payment = o.record();
        await o.press('Issue');
        const paid = await o.preview();
        assertColumns(paid.columns, ISSUE_COLUMNS);
        assert.deepEqual(
          [paid.summary, paid.rows],
          [
            'Total CAD 33.06. Account map 0.',
            [
              ['1100 Accounts receivable', 'receivable', '', '', '33.06'],
              ['1050 Undeposited funds', 'undeposited funds', '', '33.06', ''],
            ],
          ],
          'the receipt page did not move CAD 33.06 from the receivable to undeposited funds',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number RC-000001/u);
        await o.press('Show open balances');
        await o.fill(
          'Document',
          `Customer A · CAD 33.06 on ${today} · CB-000001 · CAD 33.06`,
        );
        await o.fill('Amount to apply (CAD)', '33.06');
        await o.press('Review payment');
        assert.deepEqual(await o.preview(), {
          title: 'Confirm payment application',
          summary: `Apply CAD 33.06 from RC-000001 to Customer A · CAD 33.06 on ${today} · CB-000001?`,
          columns: ['Payment available', 'Document balance', 'Amount to apply'],
          rows: [['CAD 33.06', 'CAD 33.06', 'CAD 33.06']],
        });
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 33\.06 CAD Balance 0\.00 CAD/u);
        clock.mark('invoice, payment and application');

        // BATCH-250B: the owner reads the stock and the books on the
        // product's own pages, by clicking: 4 on hand, and a balanced trial
        // balance with revenue, cost of sales, the receipt not yet deposited,
        // CAD 10 of stock and, left over (review R2), CAD 25 received from the
        // supplier and not billed.
        const onScreen = await booksOnScreen(o, 'Seal kit');
        t.diagnostic('books on screen: ' + JSON.stringify(onScreen));
        assert.equal(onScreen.stock?.['On hand'], '4', 'Stock by item');
        assert.equal(onScreen.value?.['On hand'], '4', 'Inventory value');
        // OWNER-DISTRIBUTION-1: with its cost, as the ledger has it.
        assert.equal(onScreen.value?.['Known value'], 'CAD 10.00');
        assert.deepEqual(
          onScreen.trial.map((table) => [table.caption, table.rows]),
          [
            [
              'Account balances',
              [
                ['CAD', '1050', 'Undeposited funds', 'asset', '33.06', '0.00'],
                ['CAD', '1200', 'Inventory', 'asset', '10.00', '0.00'],
                [
                  'CAD',
                  '2400',
                  'Accrued liabilities',
                  'liability',
                  '0.00',
                  '25.00',
                ],
                ['CAD', '4000', 'Revenue', 'income', '0.00', '33.06'],
                ['CAD', '5000', 'Cost of sales', 'expense', '15.00', '0.00'],
              ],
            ],
            [
              'Whole trial balance',
              [['CAD', '58.06', '58.06', '0.00', 'Balanced']],
            ],
          ],
          'the trial balance on the company page',
        );
        clock.mark('books and stock on screen');

        // Stock, ledger and documents, with the exact amounts.
        assert.deepEqual(
          await stockMovements(f),
          [
            { record: supply.arrival, quantity: '10', value: '25' },
            { record: slip, quantity: '-6', value: '-15' },
          ],
          'expected one receipt of 10 and one shipment of 6',
        );
        assert.deepEqual(
          await netByRole(f),
          {
            accrued_liability: '-2500',
            cost_of_sales: '1500',
            inventory_asset: '1000',
            receivable: '0',
            revenue: '-3306',
            undeposited_funds: '3306',
          },
          'the sale did not book revenue, cost of sales, receivable, cash and stock; CAD 25 received and not billed',
        );
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_customer_bill', invoice),
            await clickedDocument(f, 'custom_customer_receipt', payment),
          ],
          [
            { state: 'settled', number: 'CB-000001', balance: '0' },
            { state: 'settled', number: 'RC-000001', balance: '0' },
          ],
        );
        o.assertClean('during the sale');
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
    // Ruling 8b: where a failed journey was, for a run no one can repeat.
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
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  // BATCH-250B (review R5): the slowest page loads, for the record.
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  // OWNER-JOURNEYS-5: only the hosting company's two steps remain. The
  // draft writer the test hosted (fixtureHostsStaffDraftWriter), the posted
  // designs, the reviewer's stored id and the design chosen by stored id are
  // gone; any of them returning fails here.
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
