// postgres-suite: postgres-28 (estimate 750 s)
import '../helpers/use-orders-design.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { enrolBuilderBooks } from '../helpers/builder-stock-books.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import { assertOwnerOpenAccounts } from '../helpers/staff-open-accounts.js';
import { staffAppliedReceipt } from '../helpers/staff-applied-receipt.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { grantStock, stockList } from '../helpers/staff-fulfilled-sale.js';
import { issueInvoiceOnPages } from '../helpers/staff-issued-invoice.js';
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
  staffPages,
  TAKE_PREVIEW_COLUMNS,
} from '../helpers/staff-record-pages.js';
import {
  checkStockChoices,
  prepareStockAccounts,
} from '../helpers/staff-stock-choices.js';
import { staffStockSetup } from '../helpers/staff-stock-setup.js';
import { publishSupplyForSale } from '../helpers/staff-supply-for-sale.js';

// FROM-BLANK-JOURNEYS-1, the sale scoreboard. One owner enrolls and signs in
// on a blank company, designs the order with its stock issue and invoice and
// the customer receipt, then the supply plan and priced receipt that bring
// the stock in, each approved by an invited second person. The owner receives
// 10 units at CAD 2.50, ships 6, invoices CAD 33.06, receives the payment and
// applies it. OWNER-JOURNEYS-3/4: the documents, their steps, both Tasks,
// the product and each Issue are pressed on pages of the deployed ERP
// (staff-record-pages.ts, scripts off), each preview read from its page; the
// first location, payment entry, open balances and the company-page tasks
// are signed-in form posts the test assembles from a served form
// (owner-clicks-sale clicks them all, the first location since the
// review round of OWNER-JOURNEYS-4). The designs posted by the test, the
// ids it reads from storage for the reviewer and each design, and the
// operator and fixture steps are named debts; the exact set and count of
// each is asserted at the end.
test('from a blank company, a signed-in owner sets up and runs a sale', async (t) => {
  const clock = phaseClock();
  const ns = 'northstar.app:';
  const local = 'custom_dispatch_orders';
  const stock = deriveLineStockIds(ns + 'entity.' + local + '_lines');
  const debts = new DebtLedger();
  await withStaffBrowser(
    async (f) => {
      const session = await ownerOnlySession(f);
      await assertEnrolledAuthor(session);
      const { handle, visit, builder, actor, pool, tenantId, environmentId } =
        session;
      const pages = await staffPages(f, visit);
      t.after(() => pages.close());

      clock.mark('sign-in and invitation');
      // Order with stock issue and invoice, approved and activated.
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
      for (const suffix of [
        'read',
        'create',
        'lines_read',
        'lines_create',
        'action_open',
      ])
        await grant(ns + 'permission.' + local + '_' + suffix);
      await grantStock(grant, stock);
      for (const permission of [
        local + '_customer_bill_generate',
        'custom_customer_bill_read',
        'custom_customer_bill_update',
        'custom_customer_bill_lines_read',
        'custom_customer_bill_action_issue',
      ])
        await grant(ns + 'permission.' + permission);

      clock.mark('order design');
      // Customer receipt and its application to the invoice.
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
        'custom_customer_receipt_read',
        'custom_customer_receipt_create',
        'custom_customer_receipt_action_issue',
        'custom_payment_allocation_create',
        'custom_payment_allocation_read',
      ])
        await grantReceipt(ns + 'permission.' + permission);

      clock.mark('receipt design');
      // Supply plan and priced receipt that bring the stock in.
      // The refusal probes stay with the staff inflow tests.
      const incoming = await publishSupplyForSale(
        f,
        session,
        stock.takeOperationId,
        false,
      );

      clock.mark('supply designs');
      // Books start and the Canadian starter chart through the company page.
      const saleStock = [stock.issueOperationId, stock.returnOperationId];
      const accounts = await prepareStockAccounts(
        f,
        handle,
        actor.principalId,
        {
          startDate: '2000-01-01',
          operations: saleStock,
          secondAsset: true,
          additional: 'canada-v2',
        },
      );
      assert.ok(
        accounts.inventory_asset &&
          accounts.accrued_liability &&
          accounts.cost_of_sales,
      );
      const scope = [tenantId, environmentId, f.company];
      const books = await enrolBuilderBooks(
        pool,
        scope,
        false,
        'receive',
        {
          asset: accounts.inventory_asset,
          clearing: accounts.accrued_liability,
          expense: accounts.cost_of_sales,
        },
        // STOCK-ACCOUNT-SETUP-1 with OWNER-SEAT-1: the seated owner chooses
        // the stock accounts and enables each stock action on the company
        // task; no operator designates or enables anything.
        await staffStockSetup(f, handle, actor.principalId),
      );

      clock.mark('books setup');
      // Receive 10 units at CAD 2.50.
      const item = await pages.createItem();
      const check = stockList(f, visit, item);
      await books.check('receipt', await incoming(books, item, check, pages));

      clock.mark('receive');
      // Order 6 for CAD 33.06 and ship them.
      const customer = await pages.createRecord('Customers and suppliers', {
        party_number: 'C-01',
        party_name: 'Customer A',
      });
      const order = await pages.enterDocument(
        'Dispatch orders',
        local,
        {
          values: { name: 'Order 1', currency: 'CAD' },
          links: {
            location: { search: 'North depot', id: f.locationId },
            customer: { search: 'Customer A', id: customer },
          },
        },
        [
          {
            values: {
              description: 'Six pieces',
              requested: '6',
              quote: '1.23',
              charge: '33.06',
              batch_size: '8',
            },
            links: { product: { search: 'Seal kit', id: item } },
          },
        ],
      );
      await pages.record('Dispatch orders', order);
      await pages.step('Open', ns + 'operation.' + local + '_action_open');
      await check(0, 6, 10);
      // "Take entries from stock" prepares the slip; nothing moves yet.
      const take = await pages.task(
        'Take entries from stock',
        ns + 'action.' + local + '_lines_stock_draft_take',
      );
      // OWNER-JOURNEYS-4 (review M3): the review page is read before it is
      // confirmed, and the last page says the Task is done.
      assert.match(
        take.shown[1] ?? '',
        /Prepare a slip of the entries on these lines\. Nothing leaves stock until a person confirms the slip\./u,
        'the Take entries review page did not say what it prepares',
      );
      assert.match(take.shown.at(-1) ?? '', /Take entries from stock: done/u);
      await pages.record('Dispatch orders', order);
      await pages.follow('Open entries slip', 'main');
      const slip = new URL(
        pages.here(),
        'https://erp.invalid',
      ).searchParams.get('record');
      assert.ok(slip, 'the owner could not prepare the shipment');
      await check(0, 6, 10);
      await books.enable(stock.issueOperationId);
      // The owner named cost of sales when enabling the sale action; every
      // sale slot is now fixed.
      await checkStockChoices(
        pool,
        f.realm,
        f.company,
        saleStock,
        accounts,
        'assigned',
      );
      await pages.open(pages.here(), 'the slip');
      const shipment = await pages.command(
        'Take from stock',
        stock.issueOperationId,
      );
      assert.ok(shipment.preview, 'Take from stock showed no preview');
      // OWNER-JOURNEYS-4: the headings a person reads above each value.
      assertColumns(shipment.preview.columns, TAKE_PREVIEW_COLUMNS);
      assert.match(
        shipment.preview.summary,
        /Debit cost of sales and credit inventory/u,
      );
      // Six of the ten received at CAD 2.50: CAD 15.00 leaves inventory.
      assertShownRows(
        shipment.preview.rows,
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
      await check(0, 6, 10);
      await shipment.confirm();
      const shipped = await pool.query<{ movement_id: string }>(
        `SELECT movement_id FROM platform.inventory_movement_facts
         WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3
           AND source_record_id=$4 AND operation_id=$5 AND quantity_delta=-6`,
        [...scope, slip, stock.issueOperationId],
      );
      assert.equal(shipped.rowCount, 1, 'expected one shipment of 6');
      await books.check('issue', shipped.rows[0]!.movement_id);
      await check(0, 0, 4);

      clock.mark('order and ship');
      // Invoice CAD 33.06, then receive and apply the customer's payment.
      const invoice = await issueInvoiceOnPages(
        f,
        session,
        pages,
        order,
        customer,
      );
      await staffAppliedReceipt(
        f,
        session,
        invoice,
        customer,
        accounts,
        'page',
        undefined,
        pages,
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
      await check(0, 0, 4);
      await assertOwnerOpenAccounts(
        visit,
        f.company,
        'receivable',
        customer,
        '33.06',
      );

      clock.mark('invoice, payment and application');
      await assertReviewerApprovals(f, actor.principalId, 4);
    },
    { drafts: true, blank: true, debts },
  );
  t.diagnostic(JSON.stringify(clock.seconds));
  // The scoreboard. Delete a line here when its step becomes signed-in.
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  // OWNER-JOURNEYS-4 (ruling 3): every step not done by the owner on a
  // page, by name and counted. The first two are the hosting company's.
  // fixtureHostsStaffDraftWriter: save and Send for review run on the
  // production drafting service inside the test's own ERP listener, and the
  // fixture runs the worker's request step (one save and one submit per
  // design); as deployed by default (no-storage) these designs could not be
  // sent for review at all (from-blank-debts.ts).
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
    fixtureHostsStaffDraftWriter: 8,
    designsPostedNotClicked: 4,
    reviewerIdReadFromStorage: 1,
    designChosenByStoredId: 4,
  });
});
