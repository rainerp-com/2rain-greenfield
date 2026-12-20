// postgres-suite: postgres-154 (estimate 670 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickedDocument,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  companyToday,
  ISSUE_COLUMNS,
  recordNamed,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { grantStock } from '../helpers/staff-fulfilled-sale.js';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import {
  assertEnrolledAuthor,
  ownerOnlySession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import {
  assertColumns,
  assertShownRows,
  RECEIVE_PREVIEW_COLUMNS,
  TAKE_PREVIEW_COLUMNS,
} from '../helpers/staff-record-pages.js';
import { publishSupplyForSale } from '../helpers/staff-supply-for-sale.js';

// OWNER-JOURNEYS-4, the sale clicked in a browser. From a blank company the
// owner enrols and signs in, then clicks the first warehouse on the Location
// form in its own Chromium page (scripts and styles on, the cookie its
// sign-in set, real navigation to the staff ERP on one server process: two
// in-process instances behind a sticky test balancer, the owner pinned to
// one). The designs are then reached exactly as the from-blank sale reaches
// them (the order with its stock issue and invoice, the customer receipt,
// the supply plan and priced receipt): four Builder forms the test
// assembles and posts, each approved by an invited second person (whose id,
// and each design's, the test reads from storage) and made live by the
// staff worker process; these are the named, counted debts at the end.
// After that, in the same page, the owner clicks every step by its visible
// or accessible name: books start, chart and stock accounting for receiving
// and for the sale on the company page; a product, a supplier and a
// customer; a request and an arrival of 10 at CAD 2.50, received; an order
// for 6, opened; Take entries from stock and its slip; Take from stock;
// Bill lines; the invoice's date and Issue; a receipt, its Issue and its
// application. Each amount and quantity is read from the page before it is
// confirmed. The page's own request log matches the ERP listener's one for
// one in both clicked stretches, and any console error, failed resource or
// error answer fails the journey.
test('an owner clicks through a sale in a browser', async (t) => {
  const clock = phaseClock();
  const ns = 'northstar.app:';
  const local = 'custom_dispatch_orders';
  const stock = deriveLineStockIds(ns + 'entity.' + local + '_lines');
  const debts = new DebtLedger();
  let sticky = false;
  let recording = false;
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        // The first click: the owner creates the first warehouse on the
        // Location form. The page's request log and the listener's are
        // compared for this stretch, and again for everything after the
        // designs; in between the test posts the designs itself (named debts).
        const session = await ownerOnlySession(f, async (page) => {
          clicks = ownerClicks(page, f.realm.erpOrigin);
          sticky = recording = true;
          await clicks.watch();
          await clickFirstLocation(clicks);
          clicks.assertClean('while the first location was clicked');
          assertBrowserOnly(requests.splice(0), clicks.takeRequests());
          clicks.stop();
          sticky = recording = false;
          return recordNamed(f, 'location', 'location_name', 'North depot');
        });
        await assertEnrolledAuthor(session);
        const { handle, visit, builder, actor } = session;
        clock.mark('sign-in and invitation');

        // The designs, as the from-blank sale reaches them (no seeding).
        const ordered = await publishThroughReview(
          session,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Dispatch orders',
            previewHeaderLink: ns + 'entity.party',
            previewHeaderLinkLabel: 'Customer',
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Entries',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTakeWithCost',
            previewStockLimit: 'Batch size',
            previewColumn1: 'Quote',
            previewFormat1: 'money',
            previewColumn2: 'Charge',
            previewFormat2: 'money',
            previewInvoice: 'Customer bill',
            previewInvoiceAmount: 'Charge',
            previewInvoicePrefix: 'CB',
          }),
          'priced order',
        );
        const grant = planGrant(f, ordered.permissions);
        for (const suffix of ['create', 'lines_create', 'action_open'])
          await grant(ns + 'permission.' + local + '_' + suffix);
        await grantStock(grant, stock);
        for (const permission of [
          local + '_customer_bill_generate',
          'custom_customer_bill_update',
          'custom_customer_bill_action_issue',
        ])
          await grant(ns + 'permission.' + permission);
        const receipts = await publishThroughReview(
          session,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Customer receipt',
            previewReceiptTarget: ns + 'entity.custom_customer_bill',
            previewReceiptPrefix: 'RC',
            previewApplication: 'Payment allocation',
            previewType: 'text',
          }),
          'customer receipt',
        );
        const grantReceipt = planGrant(f, receipts.permissions);
        for (const permission of [
          'custom_customer_receipt_create',
          'custom_customer_receipt_action_issue',
          'custom_payment_allocation_create',
        ])
          await grantReceipt(ns + 'permission.' + permission);
        await publishSupplyForSale(f, session, stock.takeOperationId, false);
        clock.mark('designs');

        // From here on, only the owner's browser talks to the ERP.
        sticky = recording = true;
        const o = clicks!;
        await o.watch();
        await o.home();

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
        await o.fill('Document', 'CB-000001 · CAD 33.06');
        await o.fill('Amount to apply (CAD)', '33.06');
        await o.press('Review payment');
        assert.deepEqual(await o.preview(), {
          title: 'Confirm payment application',
          summary: 'Apply CAD 33.06 from RC-000001 to CB-000001?',
          columns: ['Payment available', 'Document balance', 'Amount to apply'],
          rows: [['CAD 33.06', 'CAD 33.06', 'CAD 33.06']],
        });
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 33\.06 CAD Balance 0\.00 CAD/u);
        clock.mark('invoice, payment and application');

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
          'the sale did not book revenue, cost of sales, receivable, cash and stock',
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
        assertBrowserOnly(requests, o.takeRequests());
        o.stop();
        await assertReviewerApprovals(f, actor.principalId, 4);
      },
      {
        drafts: true,
        blank: true,
        debts,
        sticky: () => sticky,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    // Ruling 8b: where a failed journey was, for a run no one can repeat.
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('last clicked steps:');
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
    // The same in the error itself, which is all a runner that keeps no
    // output (the expected-red gate) reports.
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
  // OWNER-JOURNEYS-4 (ruling 3): every step not done by the owner on a
  // page, by name and counted. The first two are the hosting company's.
  // fixtureHostsStaffDraftWriter: on the deployed product an owner cannot
  // yet save or submit a design; the test runs that service itself, as
  // database superuser (one save and one submit per design).
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
    fixtureHostsStaffDraftWriter: 8,
    designsPostedNotClicked: 4,
    reviewerIdReadFromStorage: 1,
    designChosenByStoredId: 4,
  });
});
