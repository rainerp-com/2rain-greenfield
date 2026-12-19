// postgres-suite: postgres-114 (estimate 460 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { enrolBuilderBooks } from '../helpers/builder-stock-books.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import { staffAppliedReceipt } from '../helpers/staff-applied-receipt.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { grantStock, stockList } from '../helpers/staff-fulfilled-sale.js';
import {
  staffBillingCommands,
  staffIssuedInvoice,
} from '../helpers/staff-issued-invoice.js';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import {
  assertEnrolledAuthor,
  passkeyPlanningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { createMaterial, field } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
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
// applies it. Every step that is not a signed-in request is a named debt; the
// exact set is asserted at the end.
test('from a blank company, a signed-in owner sets up and runs a sale', async (t) => {
  const clock = phaseClock();
  const ns = 'northstar.app:';
  const local = 'custom_dispatch_orders';
  const stock = deriveLineStockIds(ns + 'entity.' + local + '_lines');
  const debts = new DebtLedger();
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      await assertEnrolledAuthor(session);
      const { handle, visit, builder, actor, pool, tenantId, environmentId } =
        session;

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
      const item = await createMaterial(f, handle);
      const check = stockList(f, visit, item);
      await books.check('receipt', await incoming(books, item, check));

      clock.mark('receive');
      // Order 6 for CAD 33.06 and ship them.
      const { create, invoke } = await staffStockCommands(f, handle);
      const customer = await create('party', {
        number: 'C-01',
        name: 'Customer A',
      });
      const order = await create(
        local,
        { name: 'Order 1', currency: 'CAD' },
        { location: f.locationId, customer },
      );
      await create(
        local + '_lines',
        {
          description: 'Six pieces',
          line_number: '1',
          requested: '6',
          quote: '1.23',
          charge: '33.06',
          batch_size: '8',
        },
        { parent: order, product: item },
      );
      await invoke(local + '_action_open', {
        recordId: order,
        expectedRevision: 1,
      });
      await check(0, 6, 10);
      const gateway = await staffBillingCommands(f, handle);
      const slip = (
        await gateway.invoke({
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: stock.takeOperationId,
          input: { recordId: order },
          confirmationGrant: null,
          idempotencyKey: randomUUID(),
        })
      ).readBack?.recordId;
      assert.ok(slip, 'the owner could not prepare the shipment');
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
      const { review, grant: shipment } = await gateway.entry.run({}, (view) =>
        gateway.operationGateway.prepareIssueConfirmation(
          view,
          stock.issueOperationId,
          slip,
          f.company,
        ),
      );
      assert.match(review.summary, /Debit cost of sales and credit inventory/u);
      await gateway.invoke({
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: stock.issueOperationId,
        input: review.input,
        confirmationGrant: shipment,
        idempotencyKey: randomUUID(),
      });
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
      const invoice = await staffIssuedInvoice(f, handle, order, customer);
      await staffAppliedReceipt(
        f,
        session,
        invoice,
        customer,
        accounts,
        'form',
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

      clock.mark('invoice, payment and application');
      await assertReviewerApprovals(f, actor.principalId, 4);
    },
    { drafts: true, debts },
  );
  t.diagnostic(JSON.stringify(clock.seconds));
  // The scoreboard. Delete a line here when its step becomes signed-in.
  assertDebts(debts, [
    'operatorInstallsTenantWithCompany',
    'fixtureSeedsFirstLocation',
    'operatorInvitesFirstOwner',
    'operatorMakesReviewerEligible',
    'serviceAppliesReviewerDecision',
    'serviceActivatesApprovedRelease',
    'serviceSendsOwnerCommand',
  ]);
});
