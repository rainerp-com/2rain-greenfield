// postgres-suite: postgres-153 (estimate 500 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { postedDeliveryPath } from '../../packages/canonical-model/src/posted-delivery.js';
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
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { publishInflowDesign } from '../helpers/staff-fresh-inflow.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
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
} from '../helpers/staff-record-pages.js';

// OWNER-JOURNEYS-4, the purchase clicked in a browser. From a blank company
// the owner enrols and signs in, then clicks the first warehouse on the
// Location form in its own Chromium page (scripts and styles on, the cookie
// its sign-in set, real navigation to the staff ERP on one server process:
// two in-process instances behind a sticky test balancer, the owner pinned
// to one). The designs are then reached exactly as the from-blank purchase
// reaches them: four Builder forms the test assembles and posts, each
// approved by an invited second person (whose id, and each design's, the
// test reads from storage) and made live by the staff worker process; these
// are the named, counted debts at the end. After that, in the same page,
// the owner clicks every step by its visible or accessible name: books
// start, chart, retiring the second cash account and stock accounting on
// the company page; a product, a supplier; a request and an arrival with
// one line each; Receive stock; a supplier bill and its Issue; a payment,
// its Issue and its application to the bill. Each amount and quantity is
// read from the page before it is confirmed. The page's own request log
// matches the ERP listener's one for one in both clicked stretches, and any
// console error, failed resource or error answer fails the journey.
test('an owner clicks through a purchase in a browser', async (t) => {
  const clock = phaseClock();
  const ns = 'northstar.app:';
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
        const { handle, visit, builder, actor, active } = session;
        clock.mark('sign-in and invitation');

        // The designs, as the from-blank purchase reaches them (no seeding).
        const { grant: authorize } = await publishInflowDesign(
          f,
          session,
          'booked',
          false,
          false,
        );
        for (const id of [
          'custom_source_requests_create',
          'custom_source_requests_lines_create',
          'custom_source_requests_action_open',
          'custom_arrivals_create',
          'custom_arrivals_lines_create',
          'custom_arrivals_action_mark_ready',
          'custom_arrivals_action_receive_stock',
        ])
          await authorize(ns + 'permission.' + id);
        const path = postedDeliveryPath(
          (await active()).definition,
          ns + 'entity.custom_arrivals_lines',
        );
        assert.ok(path);
        const billed = await publishThroughReview(
          session,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Supplier bill',
            chargeTarget: path.deliveryLineEntityId,
            chargeAccount: ns + 'entity.party',
            chargeProduct: ns + 'entity.item',
            chargePrefix: 'SB',
            chargeComparison:
              ns +
              'relation.custom_source_requests_supplier|' +
              ns +
              'field.custom_source_requests_lines_unit_rate',
          }),
          'supplier bill',
        );
        const grantBill = planGrant(f, billed.permissions);
        for (const suffix of ['create', 'lines_create', 'action_issue'])
          await grantBill(ns + 'permission.custom_supplier_bill_' + suffix);
        const paid = await publishThroughReview(
          session,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Outgoing funds',
            previewReceiptTarget: ns + 'entity.custom_supplier_bill',
            previewReceiptPrefix: 'OUT',
            previewApplication: 'Allocate funds',
          }),
          'supplier payment',
        );
        const grantPayment = planGrant(f, paid.permissions);
        for (const permission of [
          'custom_outgoing_funds_create',
          'custom_outgoing_funds_action_issue',
          'custom_allocate_funds_create',
        ])
          await grantPayment(ns + 'permission.' + permission);
        clock.mark('designs');

        // From here on, only the owner's browser talks to the ERP.
        sticky = recording = true;
        const o = clicks!;
        await o.watch();
        await o.home();

        // The company page: books start, chart, one cash account, stock books.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        assert.equal(await o.heading(), 'Default legal entity');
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
        const [receiving, chosen] = stockAccounting('Receive stock (Arrivals)');
        await companyTask(o, 'Set up stock accounting', receiving, {
          ...chosen,
          'Inventory account code': '1200 · Inventory · Inventory asset',
          'Goods received not billed account code':
            '2400 · Accrued liabilities · Goods received not billed',
          'Cost of sales account code (only for an action that sells or issues stock)':
            'Not used by this action',
        });
        clock.mark('company page');

        // A product and a supplier; a request for 5 at CAD 7, opened; an
        // arrival of 5 at CAD 4 against it, marked ready, then received.
        await clickProductAndParties(o, [['S-01', 'Supplier A']]);
        const { arrival } = await clickSupply(o, {
          request: 'Request 1',
          line: 'First request line',
          quantity: '5',
          rate: '7',
          amount: '35',
          arrival: 'First delivery',
          cost: '4',
        });
        await o.press('Receive stock');
        const receipt = await o.preview();
        assert.equal(receipt.title, 'Confirm Receive stock');
        assert.match(
          receipt.summary,
          /Debit inventory and credit the accrued liability/u,
        );
        assertColumns(receipt.columns, RECEIVE_PREVIEW_COLUMNS);
        // Five units at the arrival's CAD 4, not the request's CAD 7.
        assertShownRows(
          receipt.rows,
          [
            [
              'Seal kit (PART-AX19)',
              'North depot (NORTH)',
              '5',
              'EA',
              'Request 1',
              'CAD 4',
              'complete',
              'CAD 20.00',
              '0/1',
            ],
          ],
          'the receipt page did not show five units at the actual price',
        );
        assert.deepEqual(
          await stockMovements(f),
          [],
          'the preview moved stock',
        );
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        assert.deepEqual(
          await netByRole(f),
          { accrued_liability: '-2000', inventory_asset: '2000' },
          'the receipt did not book CAD 20 of stock against received-not-billed',
        );
        clock.mark('receive');

        // The supplier bill for the 5 received units, issued.
        const today = companyToday();
        await o.sidebar('Supplier bill');
        await o.press('New');
        await o.fill('Name', 'First batch');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.choose('Supplier', 'Supplier', 'Supplier A');
        await o.fill('Line 1 description', 'Seal kits');
        await o.fill('Line 1 billed', '5');
        await o.fill('Line 1 unit', 'EA');
        await o.fill('Line 1 price', '4');
        await o.fill('Line 1 amount', '20');
        await o.choose('Line 1 request', 'First', 'First request line');
        await o.choose('Line 1 delivery', 'First', 'First request line');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        assert.equal(await o.heading(), 'First batch');
        const bill = o.record();
        await o.press('Issue');
        const billPreview = await o.preview();
        assertColumns(billPreview.columns, ISSUE_COLUMNS);
        assert.deepEqual(
          [billPreview.summary, billPreview.rows],
          [
            'Total CAD 20.00. Account map 0.',
            [
              [
                '2400 Accrued liabilities',
                'accrued liability',
                '',
                '20.00',
                '',
              ],
              ['2000 Accounts payable', 'payable', '', '', '20.00'],
            ],
          ],
          'the bill page did not move CAD 20 from received-not-billed to the payable',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number SB-000001/u);
        clock.mark('bill');

        // Pay CAD 20, issue it and apply it to the bill.
        await o.sidebar('Outgoing funds');
        await o.press('New');
        await o.fill('Supplier', 'Supplier A');
        await o.fill('Name', 'Supplier A payment');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Amount', '20');
        await o.press('Save');
        await o.open('Supplier A payment');
        const payment = o.record();
        await o.press('Issue');
        const paymentPreview = await o.preview();
        assertColumns(paymentPreview.columns, ISSUE_COLUMNS);
        assert.deepEqual(
          [paymentPreview.summary, paymentPreview.rows],
          [
            'Total CAD 20.00. Account map 0.',
            [
              ['1000 Cash on hand', 'cash', '', '', '20.00'],
              ['2000 Accounts payable', 'payable', '', '20.00', ''],
            ],
          ],
          'the payment page did not move CAD 20 from the payable to cash',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number OUT-000001/u);
        await o.press('Show open balances');
        await o.fill('Document', 'First batch · SB-000001 · CAD 20.00');
        await o.fill('Amount to apply (CAD)', '20');
        await o.press('Review payment');
        const application = await o.preview();
        assert.deepEqual(application, {
          title: 'Confirm payment application',
          summary: 'Apply CAD 20 from OUT-000001 to First batch · SB-000001?',
          columns: ['Payment available', 'Document balance', 'Amount to apply'],
          rows: [['CAD 20.00', 'CAD 20.00', 'CAD 20']],
        });
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 20\.00 CAD Balance 0\.00 CAD/u);
        clock.mark('payment and application');

        // Stock, ledger and documents, with the exact amounts.
        assert.deepEqual(
          await stockMovements(f),
          [{ record: arrival, quantity: '5', value: '20' }],
          'expected one receipt of 5 worth CAD 20',
        );
        assert.deepEqual(
          await netByRole(f),
          {
            accrued_liability: '0',
            cash: '-2000',
            inventory_asset: '2000',
            payable: '0',
          },
          'the purchase did not end with stock paid from cash',
        );
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_supplier_bill', bill),
            await clickedDocument(f, 'custom_outgoing_funds', payment),
          ],
          [
            { state: 'settled', number: 'SB-000001', balance: '0' },
            { state: 'settled', number: 'OUT-000001', balance: '0' },
          ],
        );
        o.assertClean('during the purchase');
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
