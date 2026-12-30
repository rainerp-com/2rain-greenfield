"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-232 (estimate 406 s)
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_patch_record_js_1 = require("../helpers/customization-patch-record.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('a live saved view batches exact counts and the assistant reads its filtered order', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-views', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-views',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            seedProfile: 'distributor',
            port: 0,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const type = 'northstar.app:field.location_type';
            const name = 'northstar.app:field.location_name';
            const code = 'northstar.app:field.location_code';
            const warehouse = 'northstar.app:option.warehouse';
            const store = 'northstar.app:option.store';
            for (const [suffix, value] of [
                ['Alpha', warehouse],
                ['Zulu', warehouse],
                ['Store', store],
            ]) {
                const created = await world.invoke('location_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {},
                    values: {
                        [code]: `C3-${suffix.toUpperCase()}`,
                        [name]: `Customize view ${suffix}`,
                        [type]: value,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded');
            }
            const draft = await opened.service.draft({
                kind: 'saveListView',
                surface: 'northstar.app:surface.location_list',
                label: 'Warehouses',
                columns: [
                    'northstar.app:list_column.location_list_name',
                    'northstar.app:list_column.location_list_code',
                ],
                sort: [
                    {
                        column: 'northstar.app:list_column.location_list_name',
                        direction: 'descending',
                    },
                ],
                filters: [{ field: type, value: warehouse }],
            }, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted');
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const viewId = 'northstar.app:list_view.custom_location_list_warehouses';
            const counts = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (snapshot) => app.runtime.queryGateway.invoke(snapshot, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: 'northstar.app:query.location_list',
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 1,
                        relationLabels: [],
                        schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                        search: 'Customize view',
                        sort: [],
                        viewCounts: [
                            {
                                viewId,
                                filters: [{ fieldId: type, value: warehouse }],
                            },
                            {
                                viewId: 'northstar.app:list_view.test_store_count',
                                filters: [{ fieldId: type, value: store }],
                            },
                        ],
                    },
                },
            }));
            strict_1.default.deepEqual(counts.listCoverage?.viewCounts?.map((count) => [
                count.viewId,
                count.totalCount,
            ]), [
                [viewId, 2],
                ['northstar.app:list_view.test_store_count', 1],
            ]);
            const agent = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                approve: () => Promise.resolve(true),
            });
            const read = () => agent.call('erp_query', {
                queryId: 'location_list',
                arguments: { view: viewId, search: 'Customize view' },
            });
            const answer = await read();
            strict_1.default.equal(answer.isError, false, JSON.stringify(answer.content));
            const records = answer.content.records;
            strict_1.default.deepEqual(records.map((row) => row.values), [
                { [code]: 'C3-ZULU', [name]: 'Customize view Zulu' },
                { [code]: 'C3-ALPHA', [name]: 'Customize view Alpha' },
            ]);
            await opened.service.rollback();
            strict_1.default.equal((await read()).isError, true);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a role restriction denies the actual operation and rollback restores its permission', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-role', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-role',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            seedProfile: 'distributor',
            port: 0,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const roleKey = 'local-demo-full-release';
            const createId = 'northstar.app:operation.item_create';
            const updateId = 'northstar.app:operation.item_update';
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const preview = (operationId, asManager = false) => app.runtime.entry.run({ headers: asManager ? headers : {} }, (view) => app.runtime.operationGateway.previewTaskEligibility(view, [operationId], null));
            const recordId = (0, node_crypto_1.randomUUID)();
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const create = () => world.invoke('item_create', {
                recordId,
                relations: {},
                values: {
                    'northstar.app:field.item_name': 'Role restriction witness',
                    'northstar.app:field.item_sku': 'ROLE-RESTRICTION',
                    'northstar.app:field.item_base_unit': 'EA',
                },
            }, { actor: 'buyer' });
            const manager = await app.runtime.entry.run({ headers }, async (view) => (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view));
            strict_1.default.notEqual(manager.principalId, app.runtime.identity.principalId);
            strict_1.default.ok((await opened.service.targets(manager)).permissionRoleKeys?.includes(roleKey));
            strict_1.default.equal(await preview(createId), 'eligible');
            const draft = await opened.service.draft({
                kind: 'narrowPermission',
                roleKey,
                target: { kind: 'operation', id: createId },
            }, 'visualBuilder', undefined, manager);
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            strict_1.default.equal((await (0, customization_patch_record_js_1.recordedPatch)(pool, draft.patchId)).authored_by, manager.principalId);
            await opened.service.approve(draft.patchId);
            const setRoleAvailability = (active) => pool.query(`UPDATE platform.current_policy_roles
                  SET revoked_at = CASE WHEN $4::boolean THEN NULL ELSE clock_timestamp() END
                WHERE tenant_id = $1 AND environment_id = $2 AND role_key = $3`, [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
                roleKey,
                active,
            ]);
            await setRoleAvailability(false);
            await strict_1.default.rejects(() => opened.service.activate(draft.patchId), {
                code: 'CUSTOMIZE_TARGET_NOT_FOUND',
            });
            await setRoleAvailability(true);
            await opened.service.activate(draft.patchId);
            await strict_1.default.rejects(create, { name: 'SemanticOperationPolicyDeniedError' }, 'the selected role cannot perform the live operation');
            strict_1.default.equal(await preview(createId), 'ineligible');
            strict_1.default.equal(await preview(updateId), 'eligible');
            strict_1.default.equal(await preview(createId, true), 'eligible');
            const removal = await opened.service.draft({
                kind: 'unNarrowPermission',
                roleKey,
                target: { kind: 'operation', id: createId },
            }, 'visualBuilder');
            strict_1.default.ok(removal.status === 'drafted', JSON.stringify(removal));
            await opened.service.approve(removal.patchId);
            await opened.service.activate(removal.patchId);
            strict_1.default.equal(await preview(createId), 'eligible');
            await opened.service.rollback();
            strict_1.default.equal(await preview(createId), 'ineligible');
            await opened.service.approve(removal.patchId);
            await opened.service.activate(removal.patchId);
            strict_1.default.equal(await preview(createId), 'eligible');
            strict_1.default.equal((await create()).outcome, 'succeeded');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
