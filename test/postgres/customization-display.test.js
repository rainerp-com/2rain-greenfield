"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-320 (estimate 126 s)
require("../helpers/use-orders-design.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const calculated_display_draft_js_1 = require("../../packages/customization/src/calculated-display-draft.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('calculated margin is exact through item reads, lists and operation read-back and disappears on rollback', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-calculated-display', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-calculated-display',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const target = (await opened.service.targets()).calculatedDisplayTargets?.find(({ recordSurfaceId }) => recordSurfaceId === 'northstar.app:surface.item_detail');
            strict_1.default.ok(target);
            const price = 'northstar.app:field.item_price_cad';
            const cost = 'northstar.app:field.item_standard_cost_cad';
            const itemList = 'northstar.app:query.item_list';
            const patch = (0, calculated_display_draft_js_1.calculatedDisplayDraft)(target, {
                label: 'Margin CAD',
                operator: 'subtract',
                leftFieldId: price,
                rightFieldId: cost,
                listSurfaceId: 'northstar.app:surface.item_list',
            });
            const fieldId = patch.field.fieldId;
            const readPhysicalColumns = () => pool
                .query(`SELECT table_schema, table_name, column_name
          FROM information_schema.columns
          WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
          ORDER BY table_schema, table_name, ordinal_position`)
                .then(({ rows }) => rows);
            const columns = await readPhysicalColumns();
            const draft = await opened.service.draft(patch, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            strict_1.default.match(draft.renderedDiff, /Price \(CAD\) − Standard cost \(CAD\)/u);
            await opened.service.approve(draft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('61c8afb1dd760c854bc5bc33890f1e85fc2a0e99', async (run) => {
                await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(draft.patchId);
                const refusal = await read();
                strict_1.default.equal(refusal.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refusal.message ?? '', /query-catalog requires version 4/u);
            });
            strict_1.default.deepEqual(await readPhysicalColumns(), columns);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const recordId = (0, node_crypto_1.randomUUID)();
            const issue = (sku, id, value) => world.invoke('item_create', {
                recordId: id,
                relations: {},
                values: {
                    'northstar.app:field.item_sku': sku,
                    'northstar.app:field.item_name': sku,
                    'northstar.app:field.item_base_unit': 'EA',
                    [price]: '1.230000000000000001',
                    ...(value ? { [cost]: value } : {}),
                },
            }, { actor: 'buyer' });
            const created = await issue('MARGIN-PG', recordId, '0.230000000000000002');
            strict_1.default.equal(created.readBack?.values[fieldId], '0.999999999999999999');
            strict_1.default.equal((await world.read('item', recordId)).values[fieldId], '0.999999999999999999');
            const personHeaders = { cookie: 'northstar-demo-actor=manager' };
            const list = await app.runtime.entry.run({ headers: personHeaders }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: itemList,
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 50,
                        relationLabels: [],
                        schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                    },
                },
            }));
            const listed = list.records.find((row) => row.recordId === recordId);
            strict_1.default.equal(listed?.values[fieldId], '0.999999999999999999');
            const absent = await issue('MARGIN-ABSENT', (0, node_crypto_1.randomUUID)());
            strict_1.default.equal(absent.readBack?.values[fieldId], null);
            const agent = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders,
                approve: () => Promise.resolve(true),
            });
            const discover = () => agent.call('erp_discover', {
                mode: 'contracts',
                canonicalIds: ['northstar.app:query.item_get'],
            });
            strict_1.default.match(JSON.stringify((await discover()).content), /Margin CAD/u);
            const assistantRead = await agent.call('erp_query', {
                queryId: 'northstar.app:query.item_get',
                arguments: { recordId },
                selection: [fieldId],
            });
            strict_1.default.equal(assistantRead.isError, false, JSON.stringify(assistantRead.content));
            strict_1.default.match(JSON.stringify(assistantRead.content), /0\.999999999999999999/u);
            await opened.service.rollback();
            strict_1.default.equal(Object.hasOwn((await world.read('item', recordId)).values, fieldId), false);
            strict_1.default.doesNotMatch(JSON.stringify((await discover()).content), /Margin CAD/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
