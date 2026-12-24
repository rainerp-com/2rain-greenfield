// postgres-suite: postgres-91 (estimate 394 s)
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
  ownerOnlySession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { staffPages } from '../helpers/staff-record-pages.js';
import { storePostedReceipt } from '../helpers/staff-stored-receipt.js';
import { assertOwnerOpenAccounts } from '../helpers/staff-open-accounts.js';

// FROM-BLANK-JOURNEYS-1, the purchase scoreboard. One owner enrolls and signs
// in on a blank company, designs the supply plan, the priced receipt, the
// supplier bill and the supplier payment, each approved by an invited second
// person, then receives 5 units at CAD 4, bills, pays and applies the payment.
// OWNER-JOURNEYS-3/4: the documents, their steps and each Issue are pressed
// on pages of the deployed ERP (staff-record-pages.ts, scripts off), each
// preview read from its page; the first location, payment entry, open
// balances and the company-page tasks are signed-in form posts the test
// assembles from a served form (owner-clicks-purchase clicks them all, the
// first location since the review round of OWNER-JOURNEYS-4). The designs
// posted by the test, the ids it reads from storage for the reviewer and
// each design, and the operator and fixture steps are named debts; the
// exact set and count of each is asserted at the end.
test('from a blank company, a signed-in owner sets up and runs a purchase', async (t) => {
  const clock = phaseClock();
  const ns = 'northstar.app:';
  const bill = 'custom_supplier_bill';
  const payment = 'custom_outgoing_funds';
  const allocation = 'custom_allocate_funds';
  const debts = new DebtLedger();
  await withStaffBrowser(
    async (f) => {
      const session = await ownerOnlySession(f);
      await assertEnrolledAuthor(session);
      const { handle, visit, builder, actor, active } = session;
      const pages = await staffPages(f, visit);
      t.after(() => pages.close());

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
      const supplier = await pages.createRecord('Customers and suppliers', {
        party_number: 'S-01',
        party_name: 'Supplier A',
      });

      clock.mark('supply designs');
      // Books start and the Canadian starter chart through the company
      // page, then a request for 5 and a receipt of 5 units at CAD 4.
      const received = await storePostedReceipt(
        f,
        handle,
        supplier,
        actor.principalId,
        'canada-v2',
        pages,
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
      const invoice = await pages.enterDocument(
        'Supplier bill',
        bill,
        {
          values: {
            name: 'First batch',
            currency: 'CAD',
            document_date: today(),
          },
          links: { supplier: { search: 'Supplier A', id: supplier } },
        },
        [
          {
            values: { billed: '5', unit: 'EA', price: '4', amount: '20' },
            links: {
              request: { search: 'First request line', id: received.orderLine },
              delivery: { search: 'First batch', id: received.deliveryLine },
              product: { search: 'Seal kit', id: received.item },
            },
          },
        ],
      );
      const issuedBill = await issueThroughForm(
        f,
        session,
        pages,
        'Supplier bill',
        bill,
        invoice,
        (shown) =>
          assert.deepEqual(
            shown,
            {
              summary: 'Total CAD 20.00. Account map 0.',
              rows: [
                [
                  '2400 Accrued liabilities',
                  'accrued liability',
                  '',
                  '20.00',
                  '',
                ],
                ['2000 Accounts payable', 'payable', '', '', '20.00'],
              ],
            },
            'the bill page did not move CAD 20 from received-not-billed to the payable',
          ),
      );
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
        pages,
        'Outgoing funds',
        payment,
        outgoing,
        (shown) =>
          assert.deepEqual(
            shown,
            {
              summary: 'Total CAD 20.00. Account map 0.',
              rows: [
                ['1000 Cash on hand', 'cash', '', '', '20.00'],
                ['2000 Accounts payable', 'payable', '', '20.00', ''],
              ],
            },
            'the payment page did not move CAD 20 from the payable to cash',
          ),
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
      await assertOwnerOpenAccounts(
        visit,
        f.company,
        'payable',
        supplier,
        '20.00',
      );

      clock.mark('payment and application');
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
