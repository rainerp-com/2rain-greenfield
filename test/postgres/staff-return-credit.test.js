"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-522 (estimate 221 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
// RETURN-CREDIT-1: the box "Offer a filled-in credit draft when billed goods
// came back" goes live on a record type in use through the staff Builder's own
// form, review and approval, and is then not offered again. (Dispatch orders
// are an example only.)
const ns = 'northstar.app:';
(0, node_test_1.default)('the credit draft is published through review on a type in use', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const { handle, visit, builder } = session;
        const plain = await visit(builder);
        strict_1.default.match(plain.html, /name="previewAddReturnCredit" value="yes"/u);
        const form = () => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(plain.html, 'previewBase'),
            previewLabel: 'Dispatch orders',
            previewAdd: `${ns}entity.${staff_held_money_js_1.ORDER}`,
            previewAddReturnCredit: 'yes',
        });
        const shown = await visit(builder, form());
        strict_1.default.match(shown.html, /Nothing is issued, refunded or used by itself, and a line never takes back more than was billed less what is credited already\./u, 'the author does not read what the button does');
        const live = await (0, staff_customer_credit_js_1.publishThroughReview)(session, form(), 'credit for what came back');
        const made = live.permissions.find((p) => p.permissionId === `${ns}permission.${staff_held_money_js_1.ORDER}_bill_credit_generate`);
        strict_1.default.ok(made, 'the button did not go live');
        const after = await visit(builder);
        strict_1.default.match(after.html, /Dispatch orders already has [^.]*a drafted credit for billed goods that came back/u);
        strict_1.default.doesNotMatch(after.html, /name="previewAddReturnCredit"/u);
    }, {
        drafts: true,
        initial: (0, staff_credit_lines_js_1.billInitialWith)({ order: { stock: 'demandAndTake', partReturns: true } }, 'lineCredit'),
    });
});
