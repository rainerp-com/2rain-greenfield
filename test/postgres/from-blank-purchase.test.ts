// postgres-suite: postgres-113 (estimate 440 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { postedDeliveryPath } from '../../packages/canonical-model/src/posted-delivery.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import {
  documentOf,
  issueThroughForm,
  netByRole,
  ownerRetiresAccount,
  today,
  phaseClock,
} from '../helpers/from-blank-journey.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { publishInflowDesign } from '../helpers/staff-fresh-inflow.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import {
  checkOpenBalances,
  enterStaffPayment,
} from '../helpers/staff-payment-form.js';
import {
  assertEnrolledAuthor,
  passkeyPlanningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { storePostedReceipt } from '../helpers/staff-stored-receipt.js';

// FROM-BLANK-JOURNEYS-1, the purchase scoreboard. One owner enrolls and signs
// in on a blank company, designs the supply plan, the priced receipt, the
// supplier bill and the supplier payment, each approved by an invited second
// person, then receives 5 units at CAD 4, bills, pays and applies the payment.
// Every step that is not a signed-in request is a named debt; the exact set
// is asserted at the end.
test('from a blank company, a signed-in owner sets up and runs a purchase', async (t) => {
  const clock = phaseClock();
  const ns = 'northstar.app:';
  const bill = 'custom_supplier_bill';
  const payment = 'custom_outgoing_funds';
  const allocation = 'custom_allocate_funds';
  const debts = new DebtLedger();
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      await assertEnrolledAuthor(session);
      const { handle, visit, builder, actor, active } = session;

      clock.mark('sign-in and invitation');
      // Supply plan and priced receipt, each approved and activated.
      const { grant: authorize } = await publishInflowDesign(
        f,
        session,
        'booked',
        false,
        false, // the refusal probes stay with the staff inflow tests
      );
      for (const id of [
        'custom_source_requests_create',
        'custom_source_requests_lines_create',
        'custom_source_requests_action_open',
        'custom_arrivals_create',
        'custom_arrivals_read',
        'custom_arrivals_lines_create',
        'custom_arrivals_lines_read',
        'custom_arrivals_action_mark_ready',
        'custom_arrivals_action_receive_stock',
      ])
        await authorize(ns + 'permission.' + id);
      const supplier = await (
        await staffStockCommands(f, handle)
      ).create('party', { number: 'S-01', name: 'Supplier A' });

      clock.mark('supply designs');
      // Books start and the Canadian starter chart through the company
      // page, then a request for 5 and a receipt of 5 units at CAD 4.
      const received = await storePostedReceipt(
        f,
        handle,
        supplier,
        actor.principalId,
        'canada-v2',
      );
      assert.ok(received.accounts);
      assert.deepEqual(
        await netByRole(f),
        { accrued_liability: '-2000', inventory_asset: '2000' },
        'the receipt did not book CAD 20 of stock against received-not-billed',
      );

      clock.mark('books and receipt');
      // Supplier bill matched to the receipt.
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
      for (const suffix of [
        'read',
        'create',
        'lines_read',
        'lines_create',
        'action_issue',
      ])
        await grantBill(ns + 'permission.' + bill + '_' + suffix);

      clock.mark('bill design');
      // Supplier payment and its application to the bill.
      const paid = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Outgoing funds',
          previewReceiptTarget: ns + 'entity.' + bill,
          previewReceiptPrefix: 'OUT',
          previewApplication: 'Allocate funds',
        }),
        'supplier payment',
      );
      const grantPayment = planGrant(f, paid.permissions);
      for (const permission of [
        payment + '_read',
        payment + '_create',
        payment + '_action_issue',
        allocation + '_read',
        allocation + '_create',
      ])
        await grantPayment(ns + 'permission.' + permission);

      clock.mark('payment design');
      // Bill the 5 received units at CAD 4 and issue it.
      const { create } = await staffStockCommands(f, handle);
      const invoice = await create(
        bill,
        { name: 'First batch', currency: 'CAD', document_date: today() },
        { supplier },
      );
      await create(
        bill + '_lines',
        { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' },
        {
          parent: invoice,
          request: received.orderLine,
          delivery: received.deliveryLine,
          product: received.item,
        },
      );
      const issuedBill = await issueThroughForm(f, session, bill, invoice);
      assert.equal(issuedBill.balance, '20');
      assert.deepEqual(
        await netByRole(f),
        { accrued_liability: '0', inventory_asset: '2000', payable: '-2000' },
        'the bill did not move received-not-billed to the payable',
      );

      clock.mark('bill');
      // Pay CAD 20 from the one active cash account: the owner retires the
      // starter chart's second cash account on the company page first.
      await ownerRetiresAccount(f, session, {
        code: '1010',
        kind: 'cash',
        label: 'Bank',
      });
      const outgoing = await enterStaffPayment(
        f,
        visit,
        payment,
        {
          name: 'Supplier A payment',
          currency: 'CAD',
          amount: '20',
          document_date: today(),
        },
        { relation: 'supplier', recordId: supplier },
      );
      const issuedPayment = await issueThroughForm(
        f,
        session,
        payment,
        outgoing,
      );
      const books = await netByRole(f);
      assert.deepEqual(
        books,
        {
          accrued_liability: '0',
          cash: '-2000',
          inventory_asset: '2000',
          payable: '0',
        },
        'the payment did not move the payable to cash',
      );
      const apply = await checkOpenBalances(
        f,
        visit,
        payment,
        outgoing,
        issuedPayment.number,
        allocation,
        bill,
        invoice,
        issuedBill.number,
        '20',
      );
      await apply.confirm();
      assert.deepEqual(
        [
          await documentOf(f, bill, invoice),
          await documentOf(f, payment, outgoing),
        ].map((d) => [d.state, d.balance]),
        [
          ['settled', '0'],
          ['settled', '0'],
        ],
        'the application did not settle the bill and the payment',
      );
      assert.deepEqual(await netByRole(f), books, 'applying posted money');

      clock.mark('payment and application');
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
    'operatorGrantsOwnerInstalledPermissions',
    'operatorGrantsCustomizeAuthor',
    'operatorMakesReviewerEligible',
    'serviceAppliesReviewerDecision',
    'serviceActivatesApprovedRelease',
    'operatorGrantsPublishedPermission',
    'operatorGrantsTemporaryBookkeeper',
    'operatorDesignatesStockAccounts',
    'operatorEnablesStockBooksRoute',
    'serviceSendsOwnerCommand',
  ]);
});
