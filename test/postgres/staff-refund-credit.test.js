"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-482 (estimate 274 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
// BUILDER-REFUND-LIVE-1: against an active release that holds a posted
// customer receipt, the signed-in preview offers that credit only while the
// actor can read both the credit and its customer, and saves nothing.
async function publishThroughReview(session, form, what) {
    const { pool, review, visit, builder, tenantId, environmentId, actor } = session;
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
    const patch = token.split('.')[0];
    const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch]);
    strict_1.default.equal(pending.rowCount, 1);
    await review.approve(pending.rows[0].terms.preparation, actor.principalId);
    strict_1.default.equal((await review.activate(patch)).status, 'activated');
    return session.active();
}
(0, node_test_1.default)('staff refund preview offers a posted customer credit of the active release only while both reads are live', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const pool = f.review.runtime;
        const { tenantId, environmentId } = f.realm;
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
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
        const grant = (0, staff_planning_session_js_1.planGrant)(f, order.permissions);
        await grant(ns + 'permission.custom_customer_bill_read');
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
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const preview = (0, staff_field_preview_js_1.staffRefundActivePreview)(pool, queryGateway);
        const target = {
            recordSurfaceId: ns + 'surface.location_detail',
            builderSurfaceId: ns + 'surface.location_detail_preview',
            queryId: ns + 'query.location_get',
            entityId: ns + 'entity.location',
        };
        const run = (refund) => (0, request_context_js_1.withReadSnapshot)(pool, () => entry.run({}, (view) => preview(view, target, refund)));
        const credit = ns + 'entity.custom_customer_receipt';
        const refund = {
            credit,
            label: 'Customer refund',
            applicationLabel: 'Refund application',
            prefix: 'RF',
        };
        const before = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const offered = await run();
        strict_1.default.ok(offered && offered.status === 'ready');
        strict_1.default.deepEqual(offered.choices.map((choice) => [choice.credit, choice.label]), [[credit, 'Customer receipt']], 'the posted customer receipt was not offered for a refund');
        const shown = await run(refund);
        strict_1.default.ok(shown && shown.status === 'preview', 'no refund preview');
        strict_1.default.deepEqual('refund' in shown && shown.refund, {
            label: 'Customer refund',
            applicationLabel: 'Refund application',
            prefix: 'RF',
            credit,
            creditLabel: 'Customer receipt',
            customerLabel: offered.choices[0].customerLabel,
            debitRoleId: 'northstar.ledger:role.receivable',
            creditRoleId: 'northstar.ledger:role.cash',
        }, 'refund preview lost the cash direction or the selected credit');
        strict_1.default.deepEqual(Object.keys(shown).sort(), [
            'choices',
            'entityLabel',
            'refund',
            'status',
        ]);
        strict_1.default.doesNotMatch(JSON.stringify(shown), /patch|desired_state|"change"|definition|postings/u, 'refund preview exposed the customization change');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), before, 'a successful refund preview changed stored rows');
        strict_1.default.equal((await session.active()).release, paid.release);
        // Withhold the read of the credit, then of its customer.
        const read = async (permission, enabled) => {
            const result = await f.pool.query(`UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$4`, [tenantId, environmentId, enabled, ns + 'permission.' + permission]);
            strict_1.default.ok((result.rowCount ?? 0) >= 1, 'no grant of ' + permission);
        };
        for (const permission of ['custom_customer_receipt_read', 'party_read']) {
            await read(permission, false);
            strict_1.default.deepEqual((await run())?.choices, [], 'refund offered a credit without ' + permission);
            strict_1.default.equal((await run(refund))?.status, 'invalid', 'refund previewed a credit without ' + permission);
            await read(permission, true);
            strict_1.default.equal((await run(refund))?.status, 'preview');
        }
    }, { drafts: true });
});
