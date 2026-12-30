"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-69 (estimate 617 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_fulfilled_sale_js_1 = require("../helpers/staff-fulfilled-sale.js");
(0, node_test_1.default)('a signed-in owner publishes both sides and sells stock from their own receipt', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        await (0, staff_planning_session_js_1.assertEnrolledAuthor)(session);
        await (0, staff_fulfilled_sale_js_1.staffFulfilledSale)(f, { opening: 'ownerWithStarter', session }, 'Quote', t);
        await (0, staff_passkey_review_js_1.assertReviewerApprovals)(f, session.actor.principalId, 4);
    }, {
        drafts: true,
    });
});
