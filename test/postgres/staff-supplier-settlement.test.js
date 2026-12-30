"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-412 (estimate 176 s)
require("../helpers/use-orders-design.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
const staff_supplier_settlement_js_1 = require("../helpers/staff-supplier-settlement.js");
(0, node_test_1.default)('a signed-in owner publishes an expense bill and payment with separate settlement', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, tenantId, environmentId, actor, active, } = session;
        const before = await active();
        const ns = 'northstar.app:';
        const prefix = ns + 'permission.custom_supplier_';
        strict_1.default.equal(before.permissions.some((p) => p.permissionId === prefix + 'bill_action_issue'), false);
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200);
        strict_1.default.doesNotMatch(opened.html, /Saved supplier bills and payments/u);
        strict_1.default.match(opened.html, /name="previewPayableTarget"/u, 'no payable choices in the signed-in Builder');
        const form = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
            previewLabel: 'Supplier bill',
            previewType: 'text',
            previewPayableTarget: ns + 'entity.party',
            previewBillPrefix: 'SB',
            previewPayment: 'Supplier payment',
            previewPaymentPrefix: 'SP',
            previewAllocation: 'Supplier allocation',
        });
        const preview = await visit(builder, form);
        strict_1.default.equal(preview.status, 200, 'expected a supplier bill preview');
        form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
        const changedTerms = async () => {
            const changed = new URLSearchParams(form);
            changed.set('previewPaymentPrefix', 'OTHER');
            strict_1.default.equal((await visit(builder, changed)).status, 409, 'the supplier decision accepted a changed payment prefix');
        };
        await changedTerms();
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200, 'expected a saved payable proposal');
        form.delete('previewSave');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.set('previewReview', token);
        await changedTerms();
        // Open the Builder again through the other request. Read the values
        // from the returned controls, not the preview we already hold.
        const reopened = await visit(builder);
        strict_1.default.equal(reopened.status, 200);
        const section = reopened.html.match(/<summary>Saved supplier bills and payments<\/summary>([\s\S]*?)<\/details>/u)?.[1];
        strict_1.default.ok(section, 'reopen: no saved supplier form');
        strict_1.default.doesNotMatch(section, /previewSave|previewReview/u);
        strict_1.default.ok(!section.includes(token.split('.')[0]));
        const filled = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(section, 'previewBase'),
        });
        for (const key of [
            'previewPayableTarget',
            'previewLabel',
            'previewBillPrefix',
            'previewPayment',
            'previewPaymentPrefix',
            'previewAllocation',
        ]) {
            const value = key === 'previewPayableTarget'
                ? section.match(/<option value="([^"]+)" selected>/u)?.[1]
                : section.match(new RegExp('name="' + key + '"[^>]*value="([^"]*)"', 'u'))?.[1];
            strict_1.default.ok(value, 'reopen: missing ' + key);
            strict_1.default.equal(form.get(key), value);
            filled.set(key, value);
        }
        const edited = new URLSearchParams(filled);
        edited.set('previewPaymentPrefix', 'EDIT');
        const editedPage = await visit(builder, edited);
        strict_1.default.equal(editedPage.status, 200);
        strict_1.default.match(editedPage.html, /name="previewPaymentPrefix" value="EDIT"/u);
        strict_1.default.doesNotMatch(editedPage.html, /Saved supplier bills and payments/u);
        const repeated = await visit(builder, filled);
        strict_1.default.equal(repeated.status, 200);
        filled.set('previewSave', (0, staff_preview_client_js_1.field)(repeated.html, 'previewSave'));
        const reused = await visit(builder, filled);
        strict_1.default.equal(reused.status, 200);
        const fresh = (0, staff_preview_client_js_1.field)(reused.html, 'previewReview');
        strict_1.default.equal(fresh.split('.')[0], token.split('.')[0], 'reopening created another draft');
        filled.delete('previewSave');
        filled.set('previewReview', fresh);
        strict_1.default.equal((await active()).release, before.release);
        const sent = await visit(builder, filled);
        strict_1.default.equal(sent.status, 200, 'expected a submitted payable');
        strict_1.default.match(sent.html, /Sent for review/u);
        strict_1.default.equal((await active()).release, before.release);
        const patch = token.split('.')[0];
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch]);
        strict_1.default.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        const { approver, attempt } = await review.approve(terms.preparation, actor.principalId);
        strict_1.default.notEqual(approver, actor.principalId);
        // The verifier may see an approval before the storage worker runs.
        // Two early deliveries must leave that same attempt usable.
        const verify = () => (0, staff_decisions_js_1.runDecisionVerifier)(review.verifier, f.realm, attempt);
        const outcomes = async () => (await pool.query(`SELECT outcome_code FROM platform.release_activation_attempt_outcomes
              WHERE activation_attempt_id=$1`, [attempt])).rows;
        for (let i = 0; i < 2; i++) {
            strict_1.default.deepEqual(await verify(), [
                { attempt, status: 'STORAGE_NOT_READY' },
            ]);
            strict_1.default.deepEqual(await outcomes(), []);
            strict_1.default.equal((await active()).release, before.release);
        }
        // One tick of the activation worker prepares storage and swaps the
        // release. The test holds no publishing-service call and no attempt id.
        strict_1.default.deepEqual(await review.activations(), [
            { attempt, status: 'SWAPPED_VERIFIED' },
        ]);
        strict_1.default.deepEqual(await outcomes(), [{ outcome_code: 'SWAPPED' }]);
        strict_1.default.deepEqual(await verify(), [
            { attempt, status: 'SWAPPED_VERIFIED' },
        ]);
        const model = await active();
        strict_1.default.equal(model.release, terms.candidate);
        strict_1.default.notEqual(model.release, before.release);
        strict_1.default.deepEqual(model.flows, before.flows, 'an expense created a stock plan');
        const grant = (0, staff_planning_session_js_1.planGrant)(f, model.permissions);
        for (const suffix of [
            'bill_read',
            'bill_create',
            'bill_lines_read',
            'bill_lines_create',
            'bill_action_issue',
            'payment_read',
            'payment_create',
            'payment_action_issue',
            'allocation_read',
            'allocation_create',
        ])
            await grant(prefix + suffix);
        const scope = [tenantId, environmentId, f.company];
        await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
        await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
        for (const [code, role] of [
            ['1000', 'cash'],
            ['2000', 'payable'],
            ['5000', 'expense'],
        ])
            await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, 'northstar.ledger:role.' + role]);
        const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
        const supplier = await create('party', {
            number: 'S-02',
            name: 'Supplier B',
        });
        // The unapply is granted only when the release journey asks for it,
        // after its refusal without that permission has been checked.
        // OWNER-SEAT-1: the seat holds it from the verified design; unseat it.
        await (0, staff_books_start_js_1.unseatOwner)(pool, f.realm, prefix + 'allocation_archive');
        await (0, staff_supplier_settlement_js_1.staffSupplierSettlement)(f, session, supplier, () => grant(prefix + 'allocation_archive'));
        strict_1.default.equal((await pool.query('SELECT FROM platform.inventory_movement_facts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3', scope)).rowCount, 0, 'a manual expense moved physical stock');
    }, { drafts: true });
});
