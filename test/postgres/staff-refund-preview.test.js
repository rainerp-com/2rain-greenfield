"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-588 (estimate 105 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_2 = require("../../packages/postgres-provider/src/serving-gateways.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/observability/src/index.js");
const index_js_2 = require("../../packages/platform-runtime/src/index.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
// BUILDER-REFUND-ACTIVE-1: the refund preview reads only the active, verified
// release the issued staff view pins, for a live environment author, over a
// paired Builder and record surface. It returns display fields and saves nothing.
(0, node_test_1.default)('staff refund preview reads the active release for a live author over a paired target and saves nothing', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const pool = f.review.runtime;
        const { tenantId, environmentId } = f.realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        await (0, staff_builder_preview_js_1.withoutSeatAuthor)(f);
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const preview = (0, staff_field_preview_js_1.staffRefundActivePreview)(pool, queryGateway);
        const app = 'northstar.app:';
        const target = {
            recordSurfaceId: app + 'surface.location_detail',
            builderSurfaceId: app + 'surface.location_detail_preview',
            queryId: app + 'query.location_get',
            entityId: app + 'entity.location',
        };
        // As in the web host, one read snapshot holds each request's reads.
        const run = (t, refund) => (0, request_context_js_1.withReadSnapshot)(pool, () => entry.run({}, (view) => preview(view, t, refund)));
        const ready = { status: 'ready', entityLabel: 'Location', choices: [] };
        strict_1.default.equal(await run(target), null, 'non-author saw a refund preview');
        const grant = await (0, staff_builder_preview_js_1.grantPreview)(f, f.company);
        strict_1.default.equal(await run(target), null, 'company-only author grant opened a refund preview');
        strict_1.default.equal((await grant.widen()).rowCount, 1);
        const before = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const shown = await run(target);
        strict_1.default.deepEqual(shown, ready, 'live author was refused the preview');
        strict_1.default.equal(await entry.run({}, (view) => preview(view, target)), null, 'refund preview read outside a request snapshot');
        strict_1.default.doesNotMatch(JSON.stringify(shown), /change|patch|desired_state|definition/u);
        // A choice of credit outside the release's readable credits is refused
        // and shows no refund terms.
        strict_1.default.deepEqual(await run(target, {
            credit: app + 'entity.location',
            label: 'Refund',
            applicationLabel: 'Refund application',
            prefix: 'RF',
        }), { status: 'invalid', entityLabel: 'Location', choices: [] }, 'refund of an unavailable credit was previewed');
        for (const [reason, mismatched] of [
            [
                'swapped surfaces',
                {
                    ...target,
                    recordSurfaceId: target.builderSurfaceId,
                    builderSurfaceId: target.recordSurfaceId,
                },
            ],
            [
                'record surface only',
                { ...target, builderSurfaceId: target.recordSurfaceId },
            ],
            [
                'unknown builder',
                { ...target, builderSurfaceId: app + 'surface.other' },
            ],
            ['other query', { ...target, queryId: app + 'query.item_get' }],
            ['other entity', { ...target, entityId: app + 'entity.item' }],
        ])
            strict_1.default.equal(await run(mismatched), null, 'refund preview accepted a mismatched target: ' + reason);
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), before, 'refund preview changed persistent business, grant or release rows');
        // A service request, not a signed-in staff member, is refused before
        // any release read, even when its principal holds a live author grant.
        const serviceRole = [tenantId, environmentId, (0, node_crypto_1.randomUUID)()];
        await f.pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'service-author')", serviceRole);
        await f.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id)
          VALUES($1,$2,$3,gen_random_uuid(),$4,NULL)`, [...serviceRole, index_js_2.SYSTEM_EXECUTION_PRINCIPAL.principalId]);
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`, serviceRole);
        const granted = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const service = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            tenantId,
            environmentId,
            principalId: index_js_2.SYSTEM_EXECUTION_PRINCIPAL.principalId,
        })).enter({});
        const pointer = await (0, serving_gateways_js_1.readVerifiedServing)(pool, service);
        strict_1.default.ok(pointer);
        const serving = await (0, serving_gateways_js_2.loadServingRelease)(pool, service, pointer.releaseId);
        const { policy } = (0, serving_gateways_js_2.composeServingGateways)(pool, pool, service, serving, new index_js_1.ObservabilityMetrics(), {
            approvalPool: f.review.approvals,
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        const serviceEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            tenantId,
            environmentId,
            principalId: index_js_2.SYSTEM_EXECUTION_PRINCIPAL.principalId,
        })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(pool), policy);
        strict_1.default.equal(await (0, request_context_js_1.withReadSnapshot)(pool, () => serviceEntry.run({}, (view) => preview(view, target))), null, 'a non-staff request saw a refund preview');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), granted);
        // A withheld author grant or a retired membership closes the preview.
        strict_1.default.equal((await grant.revoke()).rowCount, 1);
        strict_1.default.equal(await run(target), null, 'revoked author saw a refund preview');
        const restore = (table) => f.pool.query(`UPDATE platform.${table} AS g SET revoked_at=NULL
             FROM platform.current_policy_roles AS r
            WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2
              AND r.role_key='preview-author'`, [tenantId, environmentId]);
        strict_1.default.equal((await restore('current_policy_permission_grants')).rowCount, 1);
        strict_1.default.deepEqual(await run(target), ready);
        strict_1.default.equal((await grant.retireMembership()).rowCount, 1);
        strict_1.default.equal(await run(target), null, 'retired author membership saw a refund preview');
        strict_1.default.equal((await restore('current_policy_memberships')).rowCount, 1);
        strict_1.default.deepEqual(await run(target), ready);
        // The view pins the pointer fence it was issued at. Once the pointer
        // moves on, that view has no active release left to preview.
        let issued;
        await (0, request_context_js_1.withReadSnapshot)(pool, () => entry.run({}, (view) => {
            issued = view;
        }));
        strict_1.default.ok(issued);
        strict_1.default.deepEqual(await (0, request_context_js_1.withReadSnapshot)(pool, () => preview(issued, target)), ready);
        await f.pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
        try {
            const moved = await f.pool.query(`UPDATE platform.active_release_pointers SET fence = fence + 1
            WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]);
            strict_1.default.equal(moved.rowCount, 1);
        }
        finally {
            await f.pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
        }
        strict_1.default.equal(await (0, request_context_js_1.withReadSnapshot)(pool, () => preview(issued, target)), null, 'refund preview read a stale release');
    }, { drafts: true });
});
