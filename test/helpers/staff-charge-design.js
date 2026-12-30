"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authorizeChargeSource = authorizeChargeSource;
exports.publishChargeDesign = publishChargeDesign;
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const ns = 'northstar.app:';
const charge = ns + 'entity.custom_cost_check';
const target = ns + 'entity.custom_arrivals_lines';
const account = ns + 'entity.party';
const receiptLineRead = ns + 'permission.custom_arrivals_lines_read';
function proposal(handle, html) {
    return new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)(html, 'previewBase'),
        previewLabel: 'Cost check',
        chargeTarget: target,
        chargeAccount: account,
    });
}
function deliveryChoices(html) {
    return (html.match(/<select name="chargeTarget"[^>]*>([\s\S]*?)<\/select>/u)?.[1] ??
        '');
}
// Check access before posting a receipt, which also needs this line grant.
async function authorizeChargeSource(f, session) {
    const { builder, handle, visit, active } = session;
    // OWNER-SEAT-1: the verified design's receipt-line read is on the owner
    // seat; unseat it to observe the Builder without it (disclosed state).
    await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, receiptLineRead);
    const hidden = await visit(builder);
    strict_1.default.equal(hidden.status, 200);
    strict_1.default.ok(!deliveryChoices(hidden.html).includes(target), 'Builder exposed unreadable receipt lines');
    strict_1.default.equal((await visit(builder, proposal(handle, hidden.html))).status, 422, 'Builder accepted a charge against unreadable receipt lines');
    await (0, staff_planning_session_js_1.planGrant)(f, (await active()).permissions)(receiptLineRead);
}
async function publishChargeDesign(f, session) {
    const { active, actor, builder, handle, pool, review, tenantId, environmentId, visit, } = session;
    const before = await active();
    const opened = await visit(builder);
    strict_1.default.equal(opened.status, 200);
    strict_1.default.match(opened.html, /New charge draft/u);
    strict_1.default.ok(deliveryChoices(opened.html).includes(target), 'Builder omitted the readable receipt');
    const accounts = opened.html.match(/<select name="chargeAccount"[^>]*>([\s\S]*?)<\/select>/u)?.[1];
    strict_1.default.ok(accounts?.includes(account), 'Builder omitted the account choice');
    const form = proposal(handle, opened.html);
    strict_1.default.match(opened.html, /name="chargeProduct" value="northstar.app:entity.item"/u, 'the readable product link was not offered');
    const product = ns + 'entity.item';
    form.set('chargeProduct', product);
    const invalidProduct = new URLSearchParams(form);
    invalidProduct.set('chargeProduct', account);
    strict_1.default.equal((await visit(builder, invalidProduct)).status, 422, 'accepted another type as the receipt product');
    const alternate = new URLSearchParams(form);
    alternate.set('chargeAccount', ns + 'entity.item');
    strict_1.default.equal((await visit(builder, alternate)).status, 200, 'the alternate charge account must be valid');
    const preview = await visit(builder, form);
    strict_1.default.equal(preview.status, 200, 'could not preview the charge draft');
    form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
    const noProduct = async () => {
        const changed = new URLSearchParams(form);
        changed.delete('chargeProduct');
        strict_1.default.equal((await visit(builder, changed)).status, 409, 'the signed charge lost its product link');
    };
    await noProduct();
    const saved = await visit(builder, form);
    strict_1.default.equal(saved.status, 200, 'could not save the charge design');
    const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
    form.delete('previewSave');
    form.set('previewReview', token);
    await noProduct();
    alternate.set('previewReview', token);
    strict_1.default.equal((await visit(builder, alternate)).status, 409, 'charge review accepted a different account target');
    const sent = await visit(builder, form);
    strict_1.default.equal(sent.status, 200, 'could not submit the charge design');
    strict_1.default.match(sent.html, /Sent for review/u);
    strict_1.default.equal((await active()).release, before.release, 'charge submission published without approval');
    const patchId = token.split('.')[0];
    const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patchId]);
    strict_1.default.equal(pending.rowCount, 1);
    const terms = pending.rows[0].terms;
    strict_1.default.ok(terms.diff.includes('New required link "Request" from Cost check lines to Source requests lines.'), 'submitted charge omitted the source request');
    strict_1.default.ok(terms.diff.includes('New required link "Delivery" from Cost check lines to Arrivals lines.'), 'submitted charge omitted the selected receipt');
    strict_1.default.match(terms.diff, /New required link "Product" from Cost check lines to /u, 'approval omitted the product link');
    const decision = await review.approve(terms.preparation, actor.principalId);
    strict_1.default.notEqual(decision.approver, actor.principalId);
    strict_1.default.equal((await review.activate(patchId)).status, 'activated');
    const published = await active();
    strict_1.default.equal(published.release, terms.candidate);
    strict_1.default.notEqual(published.release, before.release);
    const { definition } = published;
    strict_1.default.ok(definition.languageVersion === 'v6' &&
        before.definition.languageVersion === 'v6');
    strict_1.default.deepEqual(definition.openItems, before.definition.openItems, 'charge draft changed open items');
    strict_1.default.deepEqual(definition.progressLinks, before.definition.progressLinks, 'charge draft changed progress accounting');
    const existing = new Set(before.definition.operations.map((op) => op.operationId));
    for (const op of definition.operations) {
        if (existing.has(op.operationId))
            continue;
        strict_1.default.doesNotMatch(op.operationId, /_action_(issue|void)$/u, 'charge draft installed issue or void');
        strict_1.default.ok(!op.documentPosting &&
            !op.stockBinding &&
            !op.lineStock &&
            op.effect.kind !== 'registeredCapabilityEffect' &&
            op.effect.kind !== 'transitionStateEffect', 'charge draft installed a posting or transition operation');
    }
    const line = charge + '_lines';
    for (const [suffix, source, destination, ownership] of [
        ['account', charge, account, 'reference'],
        ['lines_parent', line, charge, 'parentScopedChild'],
        [
            'lines_request',
            line,
            ns + 'entity.custom_source_requests_lines',
            'reference',
        ],
        ['lines_delivery', line, target, 'reference'],
        ['lines_product', line, product, 'reference'],
    ]) {
        const relation = definition.relations.find((r) => r.relationId === ns + 'relation.custom_cost_check_' + suffix);
        strict_1.default.deepEqual(relation && [
            relation.sourceEntity.targetId,
            relation.targetEntity.targetId,
            relation.ownership,
            relation.required,
        ], [source, destination, ownership, true], 'charge draft lost the required ' + suffix + ' link');
    }
    const grant = (0, staff_planning_session_js_1.planGrant)(f, published.permissions);
    for (const suffix of [
        'create',
        'read',
        'lines_create',
        'lines_read',
        'lines_update',
    ])
        await grant(ns + 'permission.custom_cost_check_' + suffix);
}
