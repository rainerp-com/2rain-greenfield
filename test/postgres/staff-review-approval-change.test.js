"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-179 (estimate 443 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const orders = ns + 'entity.purchase_order';
const approveRight = ns + 'permission.purchase_order_approve_release_order';
const on = {
    kind: 'requireApproval',
    entity: orders,
    action: 'Release order',
};
const named = (roleKey) => ({
    ...on,
    approver: { kind: 'role', roleKey },
});
const off = { ...on, required: false };
const NOTE = {
    kind: 'addField',
    entity: ns + 'entity.location',
    field: { type: 'text', label: 'Dock note' },
    screens: 'record',
};
// APPROVAL-FORM-2, slice 1: the approval of a move goes through staff review.
// Real request, worker and decision functions on their own logins: an owner
// puts an approval on, names the role that decides and takes it off, each
// live after another person's decision. Around it, what must not get through.
(0, node_test_1.default)('an approval of a move is reviewed in its exact shape, and only an owner’s change takes it off', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        const { pool, realm } = f;
        const { tenantId, environmentId } = realm;
        const enter = (handle) => (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const owner = await enter(await (0, staff_preview_client_js_1.ownerSession)(f));
        const base = async (actor) => {
            const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
            strict_1.default.ok(live);
            return {
                pointerId: live.pointerId,
                releaseId: live.releaseId,
                fence: live.fence,
            };
        };
        const drafted = async (change, actor = owner) => {
            const outcome = await review.drafting.draftStaffPreview(change, actor, await base(actor));
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome
                .patchId;
        };
        /** Draft, ask for the review, one worker pass: what became of it. */
        const reviewed = async (change, actor = owner) => {
            const patch = await drafted(change, actor);
            await review.drafting.requestStaffReview(patch, actor, await base(actor));
            const [outcome] = await review.prepareRequested();
            const { rows } = await pool.query(`SELECT preparation_id FROM platform.release_activation_preparations
            WHERE staff_review_patch_id=$1`, [patch]);
            return { patch, outcome, preparation: rows[0]?.preparation_id };
        };
        const terms = async (preparation, client = pool) => (await client.query(`SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`, [tenantId, environmentId, preparation])).rows[0].terms;
        /** What a reviewer would be shown were the stored rows different. */
        const termsIf = async (preparation, sql, values) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role = 'replica'");
                const { rowCount } = await client.query(sql, [...values]);
                strict_1.default.ok(rowCount, 'the altered row was not found');
                await client.query("SET LOCAL session_replication_role = 'origin'");
                return await terms(preparation, client);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        const termsForChange = ({ patch, preparation, }, change) => termsIf(preparation, `UPDATE platform.customization_patches k SET payload=c.bytes, patch_kind=$2::jsonb->>'kind', payload_digest=encode(sha256(c.bytes),'hex')
             FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`, [patch, JSON.stringify(change)]);
        const goLive = async (done, author = owner) => {
            const { candidate } = (await terms(done.preparation));
            await review.approve(done.preparation, author.principalId);
            const outcomes = await review.activations();
            strict_1.default.equal((await base(owner)).releaseId, candidate, 'the approved change is not live: ' + JSON.stringify(outcomes));
        };
        const liveApproval = async () => (await pool.query(`SELECT move->'approval' AS approval
               FROM jsonb_array_elements(platform.document_app($1,$2,$3)->'stateMachines') machine
              CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') move
              WHERE machine->'entity'->>'targetId'=$4 AND move->>'label'='Release order'`, [tenantId, environmentId, (await base(owner)).releaseId, orders])).rows[0].approval;
        /** What a reviewer is shown once the author holds no owner seat. */
        const termsUnseated = (preparation) => termsIf(preparation, `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
              AND r.role_key='staff-owner' AND m.principal_id=$1 AND m.revoked_at IS NULL`, [owner.principalId]);
        // Refused by the worker: a change the form would not have built. Values
        // the asker enters are told to no reviewer.
        const fields = [ns + 'field.purchase_order_supplier_reference'];
        const collecting = await reviewed({ ...on, argumentFields: fields });
        strict_1.default.deepEqual([collecting.outcome?.code, collecting.preparation], ['KIND_NOT_ADMITTED', undefined], 'an approval that also collects values was prepared for review');
        // On, by the owner: no storage, and the reviewer reads the sentence.
        const put = await reviewed({ ...on, requesterMayDecide: true });
        strict_1.default.equal(put.outcome?.status, 'PREPARED', JSON.stringify(put.outcome));
        strict_1.default.match((await terms(put.preparation)).diff, /"Release order": now needs an approval, decided by anyone who may "purchase order approve release order"/u);
        const { rows: stored } = await pool.query(`SELECT p.transition_plan_digest IS NULL AS unplanned, NOT EXISTS (
            SELECT FROM north_star_internal.module_storage_generations g WHERE g.preparation_id=p.preparation_id) AS unstaged
           FROM platform.release_activation_preparations p WHERE p.preparation_id=$1`, [put.preparation]);
        strict_1.default.deepEqual(stored, [{ unplanned: true, unstaged: true }]);
        // The database asks again, whatever the worker let through.
        for (const other of [
            NOTE,
            { kind: 'declarePermissionLimit' },
            { kind: 'changeSet', patches: [on] },
        ])
            strict_1.default.equal(await termsForChange(put, other), null, 'a change without storage that is not on the list is reviewable: ' +
                JSON.stringify(other));
        for (const extra of [
            { ...on, argumentFields: fields },
            { ...on, whileIn: ['Draft'] },
            { kind: on.kind, entity: on.entity, changes: true, whileIn: ['Draft'] },
            { ...on, action: null },
        ])
            strict_1.default.equal(await termsForChange(put, extra), null, 'an approval with more than the reviewer is told is reviewable: ' +
                JSON.stringify(extra));
        strict_1.default.ok(await termsForChange(put, on), 'the exact shape is reviewable');
        // Putting it on only limits people, so it asks for no owner seat.
        strict_1.default.ok(await termsUnseated(put.preparation), 'on needs an owner');
        // The two-person rule. Alone, the owner may approve their own design as
        // any other; beside a second approver they may not, and that one may.
        const own = () => pool.query(`SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`, [tenantId, environmentId, owner.principalId, put.preparation]);
        strict_1.default.equal((await own()).rows[0].item.ownApproval?.reason, 'sole-owner');
        await (0, staff_other_approver_js_1.anotherApprover)(pool, { tenantId, environmentId });
        await strict_1.default.rejects(own(), /separate approver/u, 'the author may approve their own approval change beside a second approver');
        await goLive(put);
        const approval = await liveApproval();
        strict_1.default.equal(approval?.requesterMayDecide, true);
        strict_1.default.equal(approval?.approver, undefined);
        // A change the engine itself refuses never becomes a draft.
        const again = await review.drafting.draftStaffPreview(on, owner, await base(owner));
        strict_1.default.notEqual(again.status, 'drafted', 'a live approval was loosened');
        // The role that decides: composed with the new right, then named.
        await goLive(await reviewed({
            kind: 'saveStaffRole',
            role: {
                roleKey: 'order-desk',
                label: 'Order desk',
                applicationPermissions: [
                    approveRight,
                    ns + 'permission.purchase_order_read',
                ],
            },
        }));
        const naming = { ...named('order-desk'), requesterMayDecide: true };
        const name = await reviewed(naming);
        strict_1.default.equal(name.outcome?.status, 'PREPARED', JSON.stringify(name.outcome));
        strict_1.default.match((await terms(name.preparation)).diff, /the staff role "Order desk"/u);
        strict_1.default.equal(await termsUnseated(name.preparation), null, 'a change naming an approver is reviewable after its author lost the owner seat');
        await goLive(name);
        strict_1.default.deepEqual((await liveApproval())?.approver, {
            kind: 'role',
            roleKey: 'order-desk',
        });
        // Off: shown while its author holds the owner seat, and not after.
        const take = await reviewed(off);
        strict_1.default.equal(take.outcome?.status, 'PREPARED');
        strict_1.default.match((await terms(take.preparation)).diff, /"Release order": no longer needs an approval/u);
        strict_1.default.equal(await termsUnseated(take.preparation), null, 'a change taking an approval off is reviewable after its author lost the owner seat');
        await goLive(take);
        strict_1.default.equal(await liveApproval(), null, 'the move still needs approval');
    }, { drafts: true });
});
