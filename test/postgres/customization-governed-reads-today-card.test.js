"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-483 (estimate 207 s)
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('an approved Today card reads the exact sum before pagination and disappears on rollback', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-metric', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-metric',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            seedProfile: 'distributor',
            port: 0,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const field = 'northstar.app:field.item_price_cad';
            for (const [suffix, price] of [
                ['A', '0.1'],
                ['B', '0.2'],
            ]) {
                const created = await world.invoke('item_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {},
                    values: {
                        'northstar.app:field.item_name': `Metric witness ${suffix}`,
                        'northstar.app:field.item_sku': `METRIC-${suffix}`,
                        'northstar.app:field.item_base_unit': 'EA',
                        [field]: price,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded');
            }
            const draft = await opened.service.draft({
                kind: 'addMetricCard',
                surface: 'northstar.app:surface.item_list',
                label: 'Catalog prices in CAD',
                sumField: field,
            }, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const actor = { cookie: 'northstar-demo-actor=manager' };
            const readSum = (search) => app.runtime.entry.run({ headers: actor }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: 'northstar.app:query.item_list',
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 1,
                        relationLabels: [],
                        schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                        search,
                        sort: [],
                        sumField: field,
                    },
                },
            }));
            const result = await readSum('Metric witness');
            strict_1.default.equal(result.records.length, 1);
            strict_1.default.equal(result.listCoverage?.totalCount, 2);
            strict_1.default.deepEqual(result.listCoverage?.sum, { fieldId: field, value: '0.3' }, 'the exact sum covers the matching rows beyond the first page');
            const agent = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: actor,
                approve: () => Promise.resolve(true),
            });
            const discover = () => agent.call('erp_discover', {
                mode: 'contracts',
                canonicalIds: ['northstar.app:query.item_list'],
            });
            strict_1.default.match(JSON.stringify((await discover()).content), /Catalog prices in CAD/u);
            const metricId = 'northstar.app:metric.custom_catalog_prices_in_cad';
            const readCard = () => agent.call('erp_query', {
                queryId: 'northstar.app:query.item_list',
                arguments: { metric: metricId },
            });
            const answer = await readCard();
            strict_1.default.equal(answer.isError, false, JSON.stringify(answer.content));
            strict_1.default.deepEqual(answer.content, {
                queryId: 'northstar.app:query.item_list',
                metricId,
                label: 'Catalog prices in CAD',
                outcome: 'exact',
                value: (await readSum('')).listCoverage?.sum?.value,
            });
            await opened.service.rollback();
            strict_1.default.doesNotMatch(JSON.stringify((await discover()).content), /Catalog prices in CAD/u);
            strict_1.default.equal((await readCard()).isError, true);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
