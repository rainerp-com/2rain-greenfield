"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-645 (estimate 300 s)
/**
 * WRITTEN-AT-APPLY-1, the migration, where people signed: what an approval
 * named before it is taken from the change as it stands, and only if that is
 * what they signed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const before_approved_changes_js_1 = require("../helpers/before-approved-changes.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const field = (label) => ({
    kind: 'addField',
    entity: 'northstar.app:entity.location',
    field: { type: 'text', label },
    screens: 'record',
});
(0, node_test_1.default)('a change people signed before the migration goes on when it is what they signed, and waits when it is not', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        strict_1.default.ok(review);
        const { tenantId, environmentId } = f.realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const live = async () => {
            const serving = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(serving);
            const { pointerId, releaseId, fence } = serving;
            return { pointerId, releaseId, fence };
        };
        const save = async (label) => review.drafting.draftStaffPreview(field(label), owner, await live());
        const published = [];
        for (const label of ['Dock note', 'Yard note']) {
            const saved = await save(label);
            strict_1.default.ok(saved.status === 'drafted', JSON.stringify(saved));
            await review.drafting.requestStaffReview(saved.patchId, owner, await live());
            strict_1.default.deepEqual((await review.prepareRequested()).map(({ status }) => status), ['PREPARED']);
            const { rows } = await f.pool.query('SELECT preparation_id FROM platform.staff_customize_review_requests WHERE patch_id=$1', [saved.patchId]);
            await review.approve(rows[0].preparation_id, owner.principalId);
            strict_1.default.deepEqual((await review.activations()).map(({ status }) => status), ['SWAPPED_VERIFIED']);
            published.push(saved.patchId);
        }
        const approvals = async () => (await f.pool.query(`SELECT p.staff_review_patch_id::text AS patch, a.customization_reconciliation_required AS waits,
                    CASE WHEN a.approved_changes IS NOT NULL THEN
                      array(SELECT jsonb_array_elements(a.approved_changes)->>'patch') END AS named
               FROM platform.release_approvals a
               JOIN platform.release_activation_preparations p USING (tenant_id, environment_id, preparation_id)
              WHERE p.staff_review_patch_id IS NOT NULL ORDER BY a.decided_at`)).rows;
        const named = published.map((patch) => ({
            patch,
            named: [patch],
            waits: false,
        }));
        strict_1.default.deepEqual(await approvals(), named);
        // As the migration finds them: the terms people signed say the same.
        await (0, before_approved_changes_js_1.beforeApprovedChanges)(f.pool);
        await (0, before_approved_changes_js_1.approvedChanges)(f.pool);
        strict_1.default.deepEqual(await approvals(), named);
        const saved = await save('Gate note');
        strict_1.default.equal(saved.status, 'drafted', JSON.stringify(saved));
        // A change altered with its digest before the migration ran: what they
        // signed says otherwise, so it is not taken over.
        await (0, before_approved_changes_js_1.beforeApprovedChanges)(f.pool);
        const client = await f.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role = 'replica'");
            const { rowCount } = await client.query(`UPDATE platform.customization_patches p SET payload = c.bytes, payload_digest = encode(sha256(c.bytes),'hex')
             FROM (SELECT convert_to(replace(convert_from(payload,'UTF8'),'Dock note','Date note'),'UTF8') AS bytes
                     FROM platform.customization_patches WHERE patch_id = $1) c
            WHERE p.patch_id = $1`, [published[0]]);
            strict_1.default.equal(rowCount, 1);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        await (0, before_approved_changes_js_1.approvedChanges)(f.pool);
        strict_1.default.deepEqual(await approvals(), [{ patch: published[0], named: null, waits: true }, named[1]], 'an altered change was taken for the one people signed');
        await strict_1.default.rejects(save('Shed note'), /requires reconciliation/u);
    }, { drafts: true });
});
