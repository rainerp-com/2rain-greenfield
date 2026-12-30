"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-29 (estimate 746 s)
const node_test_1 = __importDefault(require("node:test"));
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_fulfilled_sale_js_1 = require("../helpers/staff-fulfilled-sale.js");
const staff_return_refund_js_1 = require("../helpers/staff-return-refund.js");
// SALE-RETURN-REFUND-1: the signed-in owner's own stock sale is shipped,
// billed CAD 33.06 and paid with the owner-published customer receipt. The
// stock comes back and the allocation is released. The invoice is then
// reversed, and the same customer is refunded that payment in cash through a
// refund the owner publishes in the Builder (approved by another person),
// settled once from the same receipt, which stays posted as received.
(0, node_test_1.default)('a signed-in owner refunds the payment for a returned stock sale in cash, from the same receipt', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        // Enrollment, sign-in, invitation and five browser decisions use all
        // 30 source requests. Check the extra pre-grant refusal with the same
        // signed-in identity service as the post-approval check. The stock sale
        // also checks the pre-grant refusal over HTTP.
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f, 'identity');
        await (0, staff_planning_session_js_1.assertEnrolledAuthor)(session);
        await (0, staff_fulfilled_sale_js_1.staffFulfilledSale)(f, { opening: 'owner', session }, 'Charge', t, staff_return_refund_js_1.refundReturnedSale);
        await (0, staff_passkey_review_js_1.assertReviewerApprovals)(f, session.actor.principalId, 5);
    }, { drafts: true });
});
