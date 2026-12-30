"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_SETUP_ACTION = void 0;
exports.stockActionName = stockActionName;
exports.staffStockSetup = staffStockSetup;
const strict_1 = __importDefault(require("node:assert/strict"));
const visible_text_js_1 = require("./visible-text.js");
const stock_setup_review_js_1 = require("../../packages/postgres-provider/src/stock-setup-review.js");
const staff_books_form_js_1 = require("./staff-books-form.js");
exports.STOCK_SETUP_ACTION = 'northstar.app:action.bookkeeping_stock_setup';
/** The plain name the task offers for a released stock action. */
async function stockActionName(pool, realm, operationId) {
    const { rows } = await pool.query(`SELECT p.release_id::text AS release, op AS operation
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
         AND blob.artifact_kind = 'projectionChunk'
      CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'operations') op
      WHERE (p.tenant_id, p.environment_id) = ($1,$2)
        AND projection.projection_family_id = 'northstar.compiler:projection-family.operation-catalog'`, [realm.tenantId, realm.environmentId]);
    strict_1.default.ok(rows.length > 0, 'no released operation catalog');
    const app = (await pool.query('SELECT platform.document_app($1,$2,$3) AS app', [
        realm.tenantId,
        realm.environmentId,
        rows[0].release,
    ])).rows[0].app;
    const actions = (0, stock_setup_review_js_1.stockActions)(rows[0].release, rows.map((r) => r.operation), Object.fromEntries((app.entities ?? []).map((entity) => [entity.entityId, entity.label])));
    const action = actions.find((a) => a.operationId === operationId);
    strict_1.default.ok(action, operationId + ' is not offered as a stock action');
    strict_1.default.equal(actions.filter((a) => a.label === action.label).length, 1, 'two stock actions share the name ' + action.label);
    return action.label;
}
/** The values the review step resolved and showed, in input order. */
const reviewedValues = (html) => [...html.matchAll(/<dd data-task-reviewed>([^<]*)<\/dd>/gu)].map((m) => (0, visible_text_js_1.decodeEntities)(m[1]));
/**
 * STOCK-ACCOUNT-SETUP-1: the signed-in owner picks one released stock action
 * by the plain name the task offers, names the stock accounts by code on the
 * company record page's "Set up stock accounting" task, sees each account's
 * code, name and kind on the review step, confirms, then sends the same
 * confirm form again and receives the same receipt. The owner holds the
 * app permission and `stock_setup` through the install seat (OWNER-SEAT-1,
 * owner ruling 2): no fixture grants it.
 */
async function staffStockSetup(f, handle, principal) {
    for (const permission of [
        'northstar.app:permission.bookkeeping_stock_setup',
        'northstar.ledger:permission.stock_setup',
    ])
        strict_1.default.equal((await f.pool.query(`SELECT FROM platform.current_policy_memberships m
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
            WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND r.role_key='staff-owner'
              AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
              AND g.permission_id=$4`, [f.realm.tenantId, f.realm.environmentId, principal, permission])).rowCount, 1, 'the install seat did not give the owner ' + permission);
    const form = (0, staff_books_form_js_1.staffBooksForm)(f, handle);
    return async (choice) => {
        const name = await stockActionName(f.pool, f.realm, choice.operation);
        const sent = await form.run(f.company, exports.STOCK_SETUP_ACTION, {
            operation: name,
            inventory: choice.inventory,
            clearing: choice.clearing,
            cost: choice.cost ?? '',
            permanent: 'yes',
        });
        strict_1.default.ok(/<datalist id="[^"]+" data-task-offered>/u.test(sent.entry) &&
            sent.entry.includes(`<option value="${name}">`), 'the task did not offer the stock action ' + name + ' by name');
        strict_1.default.ok(!sent.entry.includes('its identifier'), 'the task asked for an operation identifier');
        const shown = reviewedValues(sent.review);
        strict_1.default.equal(shown[0], name, 'the review did not show the action name');
        for (const [code, kind] of [
            [choice.inventory, 'Inventory asset'],
            [choice.clearing, 'Goods received not billed'],
        ])
            strict_1.default.ok(shown.some((s) => s.startsWith(code + ' · ') && s.includes(' · ' + kind)), `the review did not show ${kind} account ${code} by code, name and kind: ${shown.join(' | ')}`);
        if (choice.cost)
            strict_1.default.ok(shown.some((s) => s.startsWith(choice.cost + ' · ') && s.includes(' · Cost of sales')), 'the review did not show the cost of sales account');
        const receipt = (0, staff_books_form_js_1.assertBooksTaskDone)(sent.confirmed.html, exports.STOCK_SETUP_ACTION);
        const again = await form.resend(f.company, sent.confirmed, sent.confirm);
        strict_1.default.ok((0, staff_books_form_js_1.assertBooksTaskDone)(again.html, 'retry of stock setup') === receipt, 'the stock setup retry returned another receipt');
    };
}
