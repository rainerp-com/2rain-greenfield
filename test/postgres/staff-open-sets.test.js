"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-133 (estimate 495 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_open_kinds_js_1 = require("../../apps/api/src/staff-open-kinds.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const flat = (value) => Array.isArray(value)
    ? value.flatMap(flat)
    : (value.patches ?? [value]).flatMap((member) => member.patches ? flat(member) : [member]);
const set = (...parts) => ({
    kind: 'changeSet',
    patches: parts.flatMap(flat),
});
const VAN = { label: 'Van order' };
/** Three sets no ready form writes; each holds a kind with server-made IDs. */
const SETS = {
    'a button that raises a record': set((0, docgen_fixture_js_1.docgenTypes)(), (0, docgen_fixture_js_1.raiseRepairOrder)()),
    'lines filled from a pattern': set((0, line_fill_fixture_js_1.fillHostPatches)(false, {}, []), (0, bom_fill_fixture_js_1.fillMember)()),
    'lines that take stock': set((0, line_stock_fixture_js_1.hostChange)(VAN), (0, line_stock_fixture_js_1.lineStockMember)(VAN)),
};
const NOTE = {
    kind: 'addField',
    entity: ns + 'entity.location',
    field: { type: 'text', label: 'Dock note' },
};
/** A type of the owner's own, live with an approval on one action. */
const SITE = { label: 'Site order' };
const ON = {
    kind: 'requireApproval',
    entity: (0, line_stock_fixture_js_1.ent)('site_order'),
    action: 'Done',
};
const OFF = { ...ON, required: false };
/** One more action into the same stage, straight from the first one. */
const round = (label) => ({
    kind: 'extendLifecycle',
    entity: ON.entity,
    states: [],
    transitions: [{ label, from: 'Open', to: 'Done' }],
});
const note = (label) => ({ ...NOTE, field: { type: 'text', label } });
// SIGNIN-KINDS-1 (S2): a set no ready form writes is prepared only when every
// kind in it is open for this customer, and then exactly as it was drafted.
(0, node_test_1.default)('a set of opened kinds is prepared as drafted and goes live after a second person’s yes', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        const { pool, realm } = f;
        const { tenantId, environmentId } = realm;
        const scope = [tenantId, environmentId];
        const enter = (handle) => (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const owner = await enter(await (0, staff_preview_client_js_1.ownerSession)(f));
        const base = async () => {
            const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(live);
            return {
                pointerId: live.pointerId,
                releaseId: live.releaseId,
                fence: live.fence,
            };
        };
        const drafted = async (change, actor = owner) => {
            const outcome = await review.drafting.draftStaffPreview(change, actor, await base());
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome;
        };
        const sent = async (patch, actor = owner) => {
            await review.drafting.requestStaffReview(patch, actor, await base());
            const [outcome] = await review.prepareRequested();
            return outcome;
        };
        const staged = async (patch) => (await pool.query(`SELECT generation_id FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC LIMIT 1`, [patch])).rows[0].generation_id;
        const change = (opened, kinds) => 
        // The command refuses the money and stock kinds until each has its own
        // review; what they do once open is proved here, below the command.
        (0, staff_open_kinds_js_1.recordStaffKinds)(pool, realm, opened, {
            kinds,
            ruling: 'test ruling: Q2 and Q3',
        });
        // 1. Closed, as before: the press is taken and the worker refuses it.
        const [[firstName, first], ...others] = Object.entries(SETS);
        const saved = await drafted(first);
        const refused = async (patch, why, actor = owner, code = 'KIND_NOT_ADMITTED') => {
            strict_1.default.equal((await sent(patch, actor))?.code, code, why);
            strict_1.default.equal(await staged(patch), null, 'storage was staged: ' + why);
        };
        await refused(saved.patchId, 'nothing is open: ' + firstName);
        // 2. One closed member closes the set.
        const kinds = [
            ...new Set(Object.values(SETS).flatMap(({ patches }) => patches.map(({ kind }) => kind))),
            'addField',
            'extendLifecycle',
            'requireApproval',
        ];
        await change(true, kinds);
        await change(false, ['declareDocumentGeneration']);
        await refused(saved.patchId, 'one member is closed: ' + firstName);
        // 3. Open: prepared as drafted; the sole owner may approve alone, and
        // beside a second approver that one does. It goes live.
        await change(true, ['declareDocumentGeneration']);
        const ready = await sent(saved.patchId);
        strict_1.default.equal(ready?.status, 'PREPARED', firstName + ': ' + JSON.stringify(ready));
        const preparation = (await pool.query(`SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`, [saved.patchId])).rows[0].id;
        const asOwner = () => pool.query(`SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`, [...scope, owner.principalId, preparation]);
        strict_1.default.equal((await asOwner()).rows[0].item.ownApproval?.reason, 'sole-owner');
        await (0, staff_other_approver_js_1.anotherApprover)(pool, { tenantId, environmentId });
        await strict_1.default.rejects(asOwner(), /separate approver/u);
        await review.approve(preparation, owner.principalId);
        const outcomes = await review.activations();
        strict_1.default.equal((await base()).releaseId, saved.releaseId, 'the approved set is not live: ' + JSON.stringify(outcomes));
        // 4. The other kinds with server-made IDs, on the application now live.
        for (const [name, other] of others) {
            const { patchId } = await drafted(other);
            const outcome = await sent(patchId);
            strict_1.default.equal(outcome?.status, 'PREPARED', name + ': ' + JSON.stringify(outcome));
            strict_1.default.equal(await review.drafting.withdrawStaffReview(patchId, owner), true);
            await review.prepareRequested();
        }
        // 5. Loosening a live approval inside a set: the owner's is prepared,
        // the same by an author without the owner seat is not.
        const person = (0, node_crypto_1.randomUUID)();
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Second author','attended','active')`, [...scope, person, (0, node_crypto_1.randomBytes)(32)]);
        await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`, [...scope, role, 'open-sets-' + role]);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`, [...scope, role]);
        await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         VALUES($1,$2,$3,gen_random_uuid(),$4)`, [...scope, role, person]);
        const author = await enter(await (0, staff_preview_client_js_1.sessionFor)(f, person));
        const live = async () => (await pool.query(`SELECT count(*) AS n FROM jsonb_array_elements(platform.document_app($1,$2,$3)->'stateMachines') machine
              CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') move
              WHERE machine->'entity'->>'targetId'=$4 AND move->>'label'='Done' AND move->'approval' IS NOT NULL`, [...scope, (await base()).releaseId, OFF.entity])).rows[0].n;
        strict_1.default.equal(await live(), '0');
        const put = await drafted(set((0, line_stock_fixture_js_1.hostChange)(SITE), ON));
        const putReady = await sent(put.patchId);
        strict_1.default.equal(putReady?.status, 'PREPARED', JSON.stringify(putReady));
        const putPreparation = (await pool.query(`SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`, [put.patchId])).rows[0].id;
        await review.approve(putPreparation, owner.principalId);
        await review.activations();
        strict_1.default.equal(await live(), '1');
        // The database alone, for the same changes and both authors.
        const kept = async (value, who) => (await pool.query(`SELECT north_star_internal.staff_approvals_kept($1,$2,$3,$4::jsonb,$5) AS kept`, [...scope, (await base()).releaseId, JSON.stringify(value), who])).rows[0].kept;
        for (const [value, why] of [
            [round('Done now'), 'an action round a live approval'],
            [set(note('Dock note'), round('Done now')), 'the same inside a set'],
            [set(note('Gate note'), OFF), 'a live approval taken off in a set'],
        ]) {
            strict_1.default.equal(await kept(value, author.principalId), false, why);
            strict_1.default.equal(await kept(value, owner.principalId), true, why);
            await refused((await drafted(value, author)).patchId, 'sent without the owner seat: ' + why, author, 'OWNER_SEAT_REQUIRED');
        }
        strict_1.default.equal(await kept({ ...round('Done now'), entity: ns + 'entity.purchase_order' }, author.principalId), true, 'a type without an approval asks for no owner seat');
        // The owner may: an action round it, and taking it off.
        for (const value of [
            round('Done at once'),
            set(note('Yard note'), OFF),
        ]) {
            const own = await drafted(value);
            const ownReady = await sent(own.patchId);
            strict_1.default.equal(ownReady?.status, 'PREPARED', JSON.stringify(ownReady));
            strict_1.default.equal(await review.drafting.withdrawStaffReview(own.patchId, owner), true);
            await review.prepareRequested();
        }
    }, { drafts: true });
});
