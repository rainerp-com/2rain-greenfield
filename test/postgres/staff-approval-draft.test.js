"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-381 (estimate 164 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_approval_draft_js_1 = require("../../packages/postgres-provider/src/staff-approval-draft.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const orders = ns + 'entity.purchase_order';
const on = {
    kind: 'requireApproval',
    entity: orders,
    action: 'Release order',
};
const choice = {
    entity: orders,
    action: 'Release order',
    required: true,
    requesterMayDecide: false,
};
const target = {
    recordSurfaceId: ns + 'surface.location_detail',
    builderSurfaceId: ns + 'surface.location_detail_preview',
    queryId: ns + 'query.location_get',
    entityId: ns + 'entity.location',
};
const AUTHOR = 'northstar.runtime:permission.customize_author';
/** READ-RIGHT-1: a live role that may approve an order but not read one. */
const APPROVE_LINES = ns + 'permission.purchase_order_approve_line_changes';
const withoutRead = [
    {
        kind: 'requireApproval',
        entity: ns + 'entity.purchase_order_line',
        changes: true,
        whileIn: ['Released'],
    },
    {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'checker',
            label: 'Checker',
            applicationPermissions: [APPROVE_LINES],
        },
    },
].map((change) => index_js_1.CustomizationPatchSchema.parse(change));
/** The shipped application with that role. */
const withBlindRole = () => {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const result = (0, index_js_1.applyCustomizationPatches)(base, withoutRead);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = { ...result.authored, package: base.package };
    return {
        authored,
        compiled: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, result.permissionBindings),
    };
};
// APPROVAL-FORM-2, after its review: the provider behind the form, called as
// the ERP calls it. A person who is not the owner is offered only record types
// they may read. One approval has one spelling, so a draft the assistant wrote
// with the default settings spelled out, the older stored kind included, stays
// one change that can be sent.
(0, node_test_1.default)('the approval form shows an author only what they may read, and one approval is one saved change', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        const { pool, realm } = f;
        const { tenantId, environmentId } = realm;
        const formOf = async (handle) => {
            const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
            const draft = (0, staff_approval_draft_js_1.staffApprovalDraft)(review.runtime, queryGateway, {
                key: (0, node_crypto_1.randomBytes)(32),
                write: review.drafting.draftStaffPreview,
                submit: review.drafting.requestStaffReview,
            });
            return (request) => (0, request_context_js_1.withReadSnapshot)(review.runtime, () => entry.run({}, (view) => draft(view, target, request)));
        };
        const ownerHandle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await formOf(ownerHandle);
        // Another author: every permission of the owner's but one, the read of
        // purchase orders (disclosed fixture; the product gives the author
        // grant with the owner seat).
        const person = (0, node_crypto_1.randomUUID)();
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query("INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Second author','attended','active')", [tenantId, environmentId, person, (0, node_crypto_1.randomBytes)(32)]);
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [tenantId, environmentId, role, 'second-author']);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
           FROM platform.current_policy_permission_grants g
           JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
          WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,'staff-owner') AND r.revoked_at IS NULL
            AND g.revoked_at IS NULL AND g.permission_id<>$4`, [tenantId, environmentId, role, ns + 'permission.purchase_order_read']);
        await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)', [tenantId, environmentId, person, role]);
        const other = await formOf(await (0, staff_preview_client_js_1.sessionFor)(f, person));
        const seen = async (form) => (await form())?.types.map(({ entity }) => entity) ?? [];
        const all = await seen(owner);
        strict_1.default.ok(all.includes(orders), 'the owner is not offered the order: ' + String(all));
        const theirs = await seen(other);
        // READ-RIGHT-1: the role without the read is named to the owner, never
        // to an author who may not read the type the sentence names.
        const blind = async (form) => (await form())?.blind ?? [];
        const named = await blind(owner);
        strict_1.default.equal(named.length, 1, JSON.stringify(named));
        strict_1.default.match(named[0], /^The staff role “Checker” holds .* may not read/u);
        strict_1.default.deepEqual(await blind(other), [], 'an author reads the name of a record type they may not read');
        strict_1.default.ok(theirs.length, 'the second author is offered no record type');
        strict_1.default.ok(!theirs.includes(orders), 'an author is shown the moves of a record type they may not read');
        strict_1.default.deepEqual(all.filter((entity) => !theirs.includes(entity)), [orders]);
        const refused = await other(choice);
        strict_1.default.ok(refused?.status === 'invalid', 'an author composed an approval on a record type they may not read');
        strict_1.default.equal(refused.refusal.message, 'Choose a move from the list.');
        await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4)`, [tenantId, environmentId, role, AUTHOR]);
        strict_1.default.equal(await other(), null, 'a person without the author grant is shown the form');
        // The assistant writes the default out; the stored change does not.
        const actor = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(ownerHandle),
            foreground: false,
        })).enter({});
        const drafted = await review.draftByAi({ ...on, required: true, requesterMayDecide: false }, actor);
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        const stored = async () => (await pool.query(`SELECT patch_id, convert_from(payload,'UTF8')::jsonb AS change
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_kind='requireApproval'`, [tenantId, environmentId])).rows;
        strict_1.default.deepEqual(await stored(), [{ patch_id: drafted.patchId, change: on }], 'the default settings of an approval are stored in a second spelling');
        // A draft from before this rule holds the default. The same draft,
        // stored as the assistant used to write it.
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role = 'replica'");
            const bytes = Buffer.from(`{"action":"Release order","entity":"${orders}","kind":"requireApproval","requesterMayDecide":false}`);
            const { rowCount } = await client.query(`UPDATE platform.customization_patches SET payload=$2, payload_digest=encode(sha256($2),'hex') WHERE patch_id=$1`, [drafted.patchId, bytes]);
            strict_1.default.equal(rowCount, 1);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        const opened = await owner();
        strict_1.default.deepEqual(opened?.status === 'ready' && opened.saved, choice, 'the old draft does not open on the form');
        const shown = await owner(choice);
        strict_1.default.ok(shown?.status === 'preview');
        const saved = await shown.draft.save(shown.draft.token);
        strict_1.default.equal((await stored()).length, 1, 'saving an old draft again made a second change of it');
        strict_1.default.ok(typeof saved === 'object' && 'reviewToken' in saved, 'nothing to send: ' + JSON.stringify(saved));
        strict_1.default.equal(saved.status, 'reused');
        strict_1.default.equal(await shown.draft.submit(saved.reviewToken), 'submitted', 'the old draft cannot be sent for review');
        const [prepared] = await review.prepareRequested();
        strict_1.default.equal(prepared?.status, 'PREPARED', JSON.stringify(prepared));
    }, { drafts: true, initial: withBlindRole() });
});
