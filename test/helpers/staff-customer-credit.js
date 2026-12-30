"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishThroughReview = publishThroughReview;
exports.publishCustomerCredit = publishCustomerCredit;
exports.activateReviewed = activateReviewed;
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
async function publishThroughReview(session, form, what) {
    const { visit, builder } = session;
    const proposal = await visit(builder, form);
    strict_1.default.equal(proposal.status, 200, 'expected a ' + what + ' preview');
    form.set('previewSave', (0, staff_preview_client_js_1.field)(proposal.html, 'previewSave'));
    const saved = await visit(builder, form);
    strict_1.default.equal(saved.status, 200, 'expected a saved ' + what);
    form.delete('previewSave');
    const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
    form.set('previewReview', token);
    const sent = await visit(builder, form);
    strict_1.default.equal(sent.status, 200);
    strict_1.default.match(sent.html, /Sent for review/u);
    // OWNER-JOURNEYS-4: the Builder form above was assembled by the test.
    session.debts?.record('designsPostedNotClicked');
    return activateReviewed(session, token.split('.')[0]);
}
// A priced customer bill, then a posted customer receipt applied to it.
async function publishCustomerCredit(f, start = staff_planning_session_js_1.planningSession) {
    const session = await start(f);
    const { handle, visit, builder } = session;
    const ns = 'northstar.app:';
    const order = await publishThroughReview(session, new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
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
        previewColumn1: 'Discount',
        previewFormat1: 'money',
        previewColumn2: 'Charge',
        previewFormat2: 'money',
        previewInvoice: 'Customer bill',
        previewInvoiceAmount: 'Charge',
        previewInvoicePrefix: 'CB',
    }), 'priced order');
    await (0, staff_planning_session_js_1.planGrant)(f, order.permissions)(ns + 'permission.custom_customer_bill_read');
    const paid = await publishThroughReview(session, new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
        previewLabel: 'Customer receipt',
        previewReceiptTarget: ns + 'entity.custom_customer_bill',
        previewReceiptPrefix: 'RC',
        previewApplication: 'Payment allocation',
        previewType: 'text',
    }), 'customer receipt');
    await (0, staff_planning_session_js_1.planGrant)(f, paid.permissions)(ns + 'permission.custom_customer_receipt_read');
    return { session, paid };
}
async function activateReviewed(session, patch) {
    const { pool, review, tenantId, environmentId, actor } = session;
    const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch]);
    const requests = await pool.query(`SELECT status, refusal_code, attempts FROM platform.staff_customize_review_requests
      WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, patch]);
    strict_1.default.equal(pending.rowCount, 1, 'the patch was not prepared for review: ' + JSON.stringify(requests.rows));
    const terms = pending.rows[0].terms;
    strict_1.default.equal(terms.patches[0].patch, patch);
    const before = await session.active();
    strict_1.default.equal(terms.source, before.release, 'reviewed against another release');
    strict_1.default.deepEqual(terms.patches.map((p) => p.author), [actor.principalId], 'the reviewed patch has another author');
    const decision = await review.approve(terms.preparation, actor.principalId);
    strict_1.default.notEqual(decision.approver, actor.principalId, 'the author approved their own patch');
    // OWNER-JOURNEYS-2: the staff worker process already made it live.
    if (!decision.live)
        strict_1.default.equal((await review.activate(patch)).status, 'activated');
    const published = await session.active();
    strict_1.default.equal(published.release, terms.candidate);
    return published;
}
