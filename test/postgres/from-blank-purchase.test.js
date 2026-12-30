"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-44 (estimate 706 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const posted_delivery_js_1 = require("../../packages/canonical-model/src/posted-delivery.js");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_fresh_inflow_js_1 = require("../helpers/staff-fresh-inflow.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_payment_form_js_1 = require("../helpers/staff-payment-form.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_record_pages_js_1 = require("../helpers/staff-record-pages.js");
const staff_stored_receipt_js_1 = require("../helpers/staff-stored-receipt.js");
const staff_open_accounts_js_1 = require("../helpers/staff-open-accounts.js");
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
(0, node_test_1.default)('from a blank company, a signed-in owner sets up and runs a purchase', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const ns = 'northstar.app:';
    const bill = 'custom_supplier_bill';
    const payment = 'custom_outgoing_funds';
    const allocation = 'custom_allocate_funds';
    const debts = new from_blank_debts_js_1.DebtLedger();
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.ownerOnlySession)(f);
        await (0, staff_planning_session_js_1.assertEnrolledAuthor)(session);
        const { handle, visit, builder, actor, active } = session;
        const pages = await (0, staff_record_pages_js_1.staffPages)(f, visit);
        t.after(() => pages.close());
        clock.mark('sign-in and invitation');
        // Supply plan and priced receipt, each approved and activated.
        const { grant: authorize } = await (0, staff_fresh_inflow_js_1.publishInflowDesign)(f, session, 'booked', false, false);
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
        const received = await (0, staff_stored_receipt_js_1.storePostedReceipt)(f, handle, supplier, actor.principalId, 'canada-v2', pages);
        strict_1.default.ok(received.accounts);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), { accrued_liability: '-2000', inventory_asset: '2000' }, 'the receipt did not book CAD 20 of stock against received-not-billed');
        clock.mark('books and receipt');
        // Supplier bill matched to the receipt.
        const path = (0, posted_delivery_js_1.postedDeliveryPath)((await active()).definition, ns + 'entity.custom_arrivals_lines');
        strict_1.default.ok(path);
        const billed = await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Supplier bill',
            chargeTarget: path.deliveryLineEntityId,
            chargeAccount: ns + 'entity.party',
            chargeProduct: ns + 'entity.item',
            chargePrefix: 'SB',
            chargeComparison: ns +
                'relation.custom_source_requests_supplier|' +
                ns +
                'field.custom_source_requests_lines_unit_rate',
        }), 'supplier bill');
        const grantBill = (0, staff_planning_session_js_1.planGrant)(f, billed.permissions);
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
        const paid = await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Outgoing funds',
            previewReceiptTarget: ns + 'entity.' + bill,
            previewReceiptPrefix: 'OUT',
            previewApplication: 'Allocate funds',
        }), 'supplier payment');
        const grantPayment = (0, staff_planning_session_js_1.planGrant)(f, paid.permissions);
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
        const invoice = await pages.enterDocument('Supplier bill', bill, {
            values: {
                name: 'First batch',
                currency: 'CAD',
                document_date: (0, from_blank_journey_js_1.today)(),
            },
            links: { supplier: { search: 'Supplier A', id: supplier } },
        }, [
            {
                values: { billed: '5', unit: 'EA', price: '4', amount: '20' },
                links: {
                    request: { search: 'First request line', id: received.orderLine },
                    delivery: { search: 'First batch', id: received.deliveryLine },
                    product: { search: 'Seal kit', id: received.item },
                },
            },
        ]);
        const issuedBill = await (0, from_blank_journey_js_1.issueThroughForm)(f, session, pages, 'Supplier bill', bill, invoice, (shown) => strict_1.default.deepEqual(shown, {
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
        }, 'the bill page did not move CAD 20 from received-not-billed to the payable'));
        strict_1.default.equal(issuedBill.balance, '20');
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), { accrued_liability: '0', inventory_asset: '2000', payable: '-2000' }, 'the bill did not move received-not-billed to the payable');
        clock.mark('bill');
        // Pay CAD 20 from the one active cash account: the owner retires the
        // starter chart's second cash account on the company page first.
        await (0, from_blank_journey_js_1.ownerRetiresAccount)(f, session, {
            code: '1010',
            kind: 'cash',
            label: 'Bank',
        });
        const outgoing = await (0, staff_payment_form_js_1.enterStaffPayment)(f, visit, payment, {
            name: 'Supplier A payment',
            currency: 'CAD',
            amount: '20',
            document_date: (0, from_blank_journey_js_1.today)(),
        }, { relation: 'supplier', recordId: supplier });
        const issuedPayment = await (0, from_blank_journey_js_1.issueThroughForm)(f, session, pages, 'Outgoing funds', payment, outgoing, (shown) => strict_1.default.deepEqual(shown, {
            summary: 'Total CAD 20.00. Account map 0.',
            rows: [
                ['1000 Cash on hand', 'cash', '', '', '20.00'],
                ['2000 Accounts payable', 'payable', '', '20.00', ''],
            ],
        }, 'the payment page did not move CAD 20 from the payable to cash'));
        const books = await (0, from_blank_journey_js_1.netByRole)(f);
        strict_1.default.deepEqual(books, {
            accrued_liability: '0',
            cash: '-2000',
            inventory_asset: '2000',
            payable: '0',
        }, 'the payment did not move the payable to cash');
        const apply = await (0, staff_payment_form_js_1.checkOpenBalances)(f, visit, payment, outgoing, issuedPayment.number, allocation, bill, invoice, issuedBill.number, '20');
        await apply.confirm();
        strict_1.default.deepEqual([
            await (0, from_blank_journey_js_1.documentOf)(f, bill, invoice),
            await (0, from_blank_journey_js_1.documentOf)(f, payment, outgoing),
        ].map((d) => [d.state, d.balance]), [
            ['settled', '0'],
            ['settled', '0'],
        ], 'the application did not settle the bill and the payment');
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), books, 'applying posted money');
        await (0, staff_open_accounts_js_1.assertOwnerOpenAccounts)(visit, f.company, 'payable', supplier, '20.00');
        clock.mark('payment and application');
        await (0, staff_passkey_review_js_1.assertReviewerApprovals)(f, actor.principalId, 4);
    }, { drafts: true, blank: true, debts });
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
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
        fixtureHostsStaffDraftWriter: 8,
        designsPostedNotClicked: 4,
        reviewerIdReadFromStorage: 1,
        designChosenByStoredId: 4,
    });
});
