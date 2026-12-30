"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-496 (estimate 269 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const staff_ai_writer_js_1 = require("../helpers/staff-ai-writer.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
// BUILDER-SUPPLIER-CONFIRM-1 negatives. Another author's AI-channel patch is
// neither filled in nor submittable, even when the Builder save reuses it; a
// stored payload whose digest matches but whose replay fails is refused; a
// changed choice saves its own Customize patch; a held review token is stale
// after a policy-epoch or release change; and a confirmation is single-use.
(0, node_test_1.default)('the supplier confirmation admits only the author, the exact saved change and one use', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, actor, active } = session;
        const { tenantId, environmentId } = session;
        const before = await active();
        const authored = (0, index_js_1.canonicalAuthoredProjection)(before.definition);
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const stored = async (patchId) => (await pool.query(`SELECT channel, authored_by FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, patchId])).rows[0];
        const preparations = async () => (await pool.query(`SELECT count(*)::int AS n FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0].n;
        const section = (html) => html.match(/<summary>Saved supplier bills and payments<\/summary>([\s\S]*?)<\/details>/u)?.[1];
        const unavailable = (message) => (error) => {
            strict_1.default.ok(error instanceof Error &&
                'code' in error &&
                error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND', message + ': ' + String(error));
            return true;
        };
        const terms = (label, prefix) => ({
            label,
            choice: {
                target: ns + 'entity.party',
                prefix,
                paymentLabel: label + ' payment',
                paymentPrefix: prefix + 'P',
                applicationLabel: label + ' allocation',
            },
        });
        const formFor = (base, { label, choice }) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: base,
            previewType: 'text',
            previewPayableTarget: choice.target,
            previewLabel: label,
            previewBillPrefix: choice.prefix,
            previewPayment: choice.paymentLabel,
            previewPaymentPrefix: choice.paymentPrefix,
            previewAllocation: choice.applicationLabel,
        });
        // Preview, save, return the review token from the page.
        const saveThrough = async (form) => {
            const previewed = await visit(builder, form);
            strict_1.default.equal(previewed.status, 200, 'no supplier preview');
            const saving = new URLSearchParams(form);
            saving.set('previewSave', (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave'));
            const saved = await visit(builder, saving);
            strict_1.default.equal(saved.status, 200, 'no supplier save');
            return { html: saved.html, token: (0, staff_preview_client_js_1.field)(saved.html, 'previewReview') };
        };
        const target = (t) => ({
            recordSurfaceId: ns + 'surface.location_detail',
            builderSurfaceId: ns + 'surface.location_detail_preview',
            queryId: ns + 'query.location_get',
            entityId: ns + 'entity.location',
            label: t.label,
            previewBase: 'direct',
            payable: t.choice,
        });
        // A second staff member holding the same author grant (OWNER-SEAT-1:
        // the author grant is a row of the owner seat, so they join that role;
        // there is no separate preview-author role any more; batch 245).
        const otherPrincipal = (0, node_crypto_1.randomUUID)();
        await f.pool.query("INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Other author','attended','active')", [tenantId, environmentId, otherPrincipal, (0, node_crypto_1.randomBytes)(32)]);
        const joined = await f.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         SELECT tenant_id,environment_id,role_id,gen_random_uuid(),$3
           FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`, [tenantId, environmentId, otherPrincipal]);
        strict_1.default.equal(joined.rowCount, 1);
        const otherHandle = await (0, staff_preview_client_js_1.sessionFor)(f, otherPrincipal);
        const otherActor = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(otherHandle),
            foreground: false,
        })).enter({});
        const writer = await (0, staff_ai_writer_js_1.openWriter)(f);
        const seeded = {
            other: '',
            tampered: '',
            own: '',
        };
        const other = terms('Other supplier bill', 'OB');
        const tampered = terms('Tampered supplier bill', 'TB');
        const own = terms('Own supplier bill', 'WB');
        let tamperedOutcome;
        try {
            // Another principal's AI-channel save of an identical change.
            const otherDraft = await writer.service.draft((0, index_js_2.draftSupplierSettlement)(authored, other.label, other.choice), 'conversationalAi', undefined, otherActor);
            strict_1.default.ok(otherDraft.status === 'drafted', JSON.stringify(otherDraft));
            seeded.other = otherDraft.patchId;
            // The author's own AI-channel save that is not a supplier settlement
            // the replay rebuilds: the same change plus one extra field.
            const clean = (0, index_js_2.draftSupplierSettlement)(authored, tampered.label, tampered.choice);
            const extra = {
                ...clean,
                patches: [
                    ...clean.patches,
                    {
                        kind: 'addField',
                        entity: ns + 'entity.party',
                        field: { type: 'text', label: 'Tampered note' },
                        screens: 'record',
                    },
                ],
            };
            strict_1.default.equal((0, index_js_2.savedSupplierSettlement)(authored, extra), undefined);
            tamperedOutcome = await writer.service.draft(extra, 'conversationalAi', undefined, actor);
            strict_1.default.ok(tamperedOutcome.status === 'drafted', JSON.stringify(tamperedOutcome));
            seeded.tampered = tamperedOutcome.patchId;
        }
        finally {
            await writer.close();
        }
        strict_1.default.deepEqual(await stored(seeded.other), {
            channel: 'conversationalAi',
            authored_by: otherPrincipal,
        });
        const prepared = await preparations();
        // 1. Neither foreign nor tampered patch fills the Builder.
        const blank = await visit(builder);
        strict_1.default.equal(blank.status, 200);
        strict_1.default.equal(section(blank.html), undefined, 'a foreign patch filled');
        const base = (0, staff_preview_client_js_1.field)(blank.html, 'previewBase');
        // 2. Typing the other author's choices no longer hands this author
        // their patch (STAFF-DRAFTS-1, review P2): the save is refused as
        // someone else's change, so there is nothing to submit.
        const foreignPreview = await visit(builder, formFor(base, other));
        strict_1.default.equal(foreignPreview.status, 200, 'no supplier preview');
        const foreignSave = formFor(base, other);
        foreignSave.set('previewSave', (0, staff_preview_client_js_1.field)(foreignPreview.html, 'previewSave'));
        strict_1.default.equal((await visit(builder, foreignSave)).status, 403, "another author's AI patch was submitted");
        strict_1.default.equal(await preparations(), prepared);
        // 3. A screen whose save lands on the tampered patch confirms its own
        // rebuilt change; the stored bytes differ, so it is refused.
        const tamperedScreen = (0, staff_field_preview_js_1.staffFieldPreview)(review.runtime, queryGateway, {
            key: (0, node_crypto_1.randomBytes)(32),
            write: async () => tamperedOutcome,
            submit: review.prepare,
        });
        const shown = await (0, request_context_js_1.withReadSnapshot)(review.runtime, () => entry.run({}, (view) => tamperedScreen(view, target(tampered))));
        strict_1.default.ok(shown && 'draft' in shown && shown.draft.submit);
        const receipt = await shown.draft.save(shown.draft.token);
        strict_1.default.ok(typeof receipt === 'object' && 'reviewToken' in receipt);
        strict_1.default.equal(receipt.reviewToken.split('.')[0], seeded.tampered);
        await strict_1.default.rejects(shown.draft.submit(receipt.reviewToken), unavailable('a tampered AI patch was confirmed'));
        strict_1.default.equal(await preparations(), prepared);
        // 4. The author's own clean AI save is filled in and reused.
        const ownWriter = await (0, staff_ai_writer_js_1.openWriter)(f);
        try {
            const drafted = await ownWriter.service.draft((0, index_js_2.draftSupplierSettlement)(authored, own.label, own.choice), 'conversationalAi', undefined, actor);
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            seeded.own = drafted.patchId;
        }
        finally {
            await ownWriter.close();
        }
        const filled = await visit(builder);
        strict_1.default.ok(section(filled.html), 'the own AI patch was not filled in');
        const held = await saveThrough(formFor(base, own));
        strict_1.default.equal(held.token.split('.')[0], seeded.own);
        strict_1.default.match(held.html, /Draft already saved/u);
        // A changed choice cannot submit with the held token ...
        const changed = formFor(base, own);
        changed.set('previewPaymentPrefix', 'EDIT');
        changed.set('previewReview', held.token);
        strict_1.default.equal((await visit(builder, changed)).status, 409);
        // ... and saving it is a new Customize patch, not the AI one.
        changed.delete('previewReview');
        const edited = await saveThrough(changed);
        const editedPatch = edited.token.split('.')[0];
        strict_1.default.notEqual(editedPatch, seeded.own);
        strict_1.default.equal((await stored(editedPatch))?.channel, 'visualBuilder');
        strict_1.default.equal(await preparations(), prepared);
        // A policy-epoch change before submit makes the held token stale.
        // Revoke and restore one unrelated grant: same grants, newer epoch.
        const toggle = async (revoked) => {
            const result = await f.pool.query(`UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN now() ELSE NULL END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$4`, [tenantId, environmentId, revoked, ns + 'permission.item_read']);
            strict_1.default.equal(result.rowCount, 1);
        };
        await toggle(true);
        await toggle(false);
        const stale = formFor(base, own);
        stale.set('previewReview', held.token);
        strict_1.default.equal((await visit(builder, stale)).status, 409);
        strict_1.default.equal(await preparations(), prepared);
        // 5. The confirmation is single-use: the service consumes it on the
        // first call, so a second call with the same proof, during or after
        // the submission, is refused.
        let captured;
        let second;
        const screen = (0, staff_field_preview_js_1.staffFieldPreview)(review.runtime, queryGateway, {
            key: (0, node_crypto_1.randomBytes)(32),
            write: review.draft,
            submit: async (...args) => {
                captured = args;
                const result = await review.prepare(...args);
                second = await review
                    .prepare(...args)
                    .catch((error) => error);
                return result;
            },
        });
        const fresh = await (0, request_context_js_1.withReadSnapshot)(review.runtime, () => entry.run({}, (view) => screen(view, target(own))));
        strict_1.default.ok(fresh && 'draft' in fresh && fresh.draft.submit);
        const freshReceipt = await fresh.draft.save(fresh.draft.token);
        strict_1.default.ok(typeof freshReceipt === 'object' && 'reviewToken' in freshReceipt);
        strict_1.default.equal(freshReceipt.status, 'reused');
        strict_1.default.equal(freshReceipt.reviewToken.split('.')[0], seeded.own);
        strict_1.default.equal(await fresh.draft.submit(freshReceipt.reviewToken), 'submitted');
        strict_1.default.equal(await preparations(), prepared + 1);
        unavailable('a confirmation was used twice')(second);
        const heldArgs = captured;
        strict_1.default.ok(heldArgs?.[3], 'no confirmation reached the service');
        await strict_1.default.rejects(review.prepare(...heldArgs), unavailable('a held confirmation was replayed'));
        strict_1.default.equal(await preparations(), prepared + 1);
        // 6. After approval and activation the held review token is stale.
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, seeded.own]);
        strict_1.default.equal(pending.rowCount, 1);
        await review.approve(pending.rows[0].terms.preparation, actor.principalId);
        strict_1.default.equal((await review.activate(seeded.own)).status, 'activated');
        strict_1.default.notEqual((await active()).release, before.release);
        const replay = formFor(base, own);
        replay.set('previewReview', held.token);
        strict_1.default.equal((await visit(builder, replay)).status, 409);
        strict_1.default.equal(await preparations(), prepared + 1);
    }, { drafts: true });
});
