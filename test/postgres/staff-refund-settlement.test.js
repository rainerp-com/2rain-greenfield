"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-143 (estimate 481 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_refund_settlement_js_1 = require("../helpers/staff-refund-settlement.js");
// BUILDER-REFUND-SETTLE-1: a signed-in owner pays a customer back the
// credit they hold, through owner-authored types only. A customer receipt
// (published from the Builder) is issued and posted as the customer's
// credit; a customer refund (published from the Builder, approved by a
// different reviewer) is issued and posted as a cash payout, and the
// credit is applied to it with the release's own application operation.
// Every write is a published operation under the staff session; issues are
// confirmed against their own reviewed postings. Only the assertions read
// the stored headers, applications and ledger directly.
(0, node_test_1.default)('a signed-in owner refunds a customer from their receipt credit in cash, once, within the credit', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const { session, paid } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f, staff_planning_session_js_1.passkeyPlanningSession);
        await (0, staff_planning_session_js_1.assertEnrolledAuthor)(session);
        const source = {
            credit: 'custom_customer_receipt',
            creditNumber: /^RC-0*1$/u,
            label: 'Customer refund',
            application: 'Refund application',
            prefix: 'RF',
            refundType: 'custom_customer_refund',
            applicationType: 'custom_refund_application',
        };
        const model = await (0, staff_refund_settlement_js_1.publishRefund)(session, source);
        strict_1.default.notEqual(model.release, paid.release);
        await (0, staff_refund_settlement_js_1.settleRefund)(f, session, model, source, t);
        await (0, staff_passkey_review_js_1.assertReviewerApprovals)(f, session.actor.principalId, 3);
    }, { drafts: true });
});
