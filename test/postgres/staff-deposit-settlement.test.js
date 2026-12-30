"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-53 (estimate 655 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_refund_settlement_js_1 = require("../helpers/staff-refund-settlement.js");
// BUILDER-REFUND-SOURCE-REUSE-1: the same refund Builder step and the same
// published operations, from a second, separately published credit source.
// A customer deposit is published from the receipt blocks under its own
// name beside the customer receipt (as in staff-refund-publication), and a
// deposit return is published from it. The payout clears the deposit it was
// built from, never the customer's neighbouring receipt, through issue,
// application, over-refund refusal, unapply and void.
(0, node_test_1.default)('a signed-in owner returns a customer deposit in cash from the deposit, not a neighbouring receipt', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const ns = 'northstar.app:';
        const { session } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f, staff_planning_session_js_1.passkeyPlanningSession);
        await (0, staff_planning_session_js_1.assertEnrolledAuthor)(session);
        const { visit, builder, handle } = session;
        const deposits = await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Customer deposit',
            previewReceiptTarget: ns + 'entity.custom_customer_bill',
            previewReceiptPrefix: 'DP',
            previewApplication: 'Deposit allocation',
            previewType: 'text',
        }), 'customer deposit');
        await (0, staff_planning_session_js_1.planGrant)(f, deposits.permissions)(ns + 'permission.custom_customer_deposit_read');
        const source = {
            credit: 'custom_customer_deposit',
            creditNumber: /^DP-0*1$/u,
            label: 'Deposit return',
            application: 'Deposit return application',
            prefix: 'DR',
            refundType: 'custom_deposit_return',
            applicationType: 'custom_deposit_return_application',
        };
        const model = await (0, staff_refund_settlement_js_1.publishRefund)(session, source);
        strict_1.default.notEqual(model.release, deposits.release);
        // Both credit types stay published side by side.
        for (const entity of ['custom_customer_receipt', source.credit])
            strict_1.default.ok(model.definition.entities.some((e) => e.entityId === ns + 'entity.' + entity), 'not published: ' + entity);
        await (0, staff_refund_settlement_js_1.settleRefund)(f, session, model, source, t, {
            type: 'custom_customer_receipt',
            number: /^RC-0*1$/u,
        });
        await (0, staff_passkey_review_js_1.assertReviewerApprovals)(f, session.actor.principalId, 4);
    }, { drafts: true });
});
