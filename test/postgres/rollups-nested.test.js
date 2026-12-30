"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-318 (estimate 125 s)
/**
 * ROLLUPS-S1 on PostgreSQL (docs/design-notes/ROLLUPS.md §6): a work order
 * (the project) adds its visits' (phases') own material-cost totals, on read,
 * in two companies. Each visit's total sums only its own live materials; an
 * archived material line, an archived visit and an edited cost change the
 * next read; another order's and another company's visits never count; a
 * reader who cannot list the materials gets the total withheld, while the
 * plain total over the visits stays readable. Each assertion names the
 * check whose removal reds it (test/evidence/ROLLUPS-S1.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const rollups_nested_fixture_js_1 = require("../helpers/rollups-nested-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const MATERIALS_LIST = `${filtered_aggregates_fixture_js_1.NS}:query.custom_visit_lines_list`;
(0, node_test_1.default)('ROLLUPS-S1: a work order adds its visits’ own material totals, live and own-company only, withheld unless the materials are readable', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('rollups-nested', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'rollups-nested', {
            compiledApplication: (0, filtered_aggregates_fixture_js_1.workOrderApplication)((0, rollups_nested_fixture_js_1.projectAuthored)()),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const south = (0, node_crypto_1.randomUUID)();
            const southCreated = await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_code`]: 'SOUTH',
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_name`]: 'South',
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_status`]: `${filtered_aggregates_fixture_js_1.NS}:option.legal_entity_status_active`,
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                },
            });
            strict_1.default.equal(southCreated.outcome, 'succeeded');
            const succeeded = async (operation, input) => {
                const result = await world.invoke(operation, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const order = (company, name) => succeeded('custom_work_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: { [(0, filtered_aggregates_fixture_js_1.o)('name')]: name, [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10' },
            });
            const visit = (company, parent, hours) => succeeded('custom_visit_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [(0, filtered_aggregates_fixture_js_1.v)('status')]: 'Open',
                    [(0, filtered_aggregates_fixture_js_1.v)('hours')]: hours,
                    [(0, filtered_aggregates_fixture_js_1.v)('visit_date')]: '2026-03-05',
                },
                relations: { [filtered_aggregates_fixture_js_1.LINK]: parent },
            });
            let line = 0;
            const material = (company, parent, cost) => succeeded('custom_visit_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [(0, rollups_nested_fixture_js_1.m)('line_number')]: String(++line),
                    [(0, rollups_nested_fixture_js_1.m)('item')]: 'Plate',
                    [(0, rollups_nested_fixture_js_1.m)('cost')]: cost,
                    [(0, rollups_nested_fixture_js_1.m)('used_on')]: '2026-03-05',
                },
                relations: { [rollups_nested_fixture_js_1.MATERIALS_PARENT]: parent },
            });
            const get = (entity, recordId, company) => world.runtime.entry.run(manager, (view) => world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${filtered_aggregates_fixture_js_1.NS}:query.custom_${entity}_get`,
                arguments: {
                    recordId,
                    [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_${entity}_get_legal_entity_scope`]: company,
                },
            }));
            const orderTotals = async (recordId, company = agent_world_js_1.COMPANY) => {
                const page = await get('work_order', recordId, company);
                strict_1.default.equal(page.records.length, 1, JSON.stringify(page));
                const values = page.records[0].values;
                return [rollups_nested_fixture_js_1.ORDER_MATERIAL_COST, rollups_nested_fixture_js_1.ORDER_PLANNED_HOURS].map((id) => (0, line_totals_suite_js_1.canonical)(values[id]));
            };
            const north = await order(agent_world_js_1.COMPANY, 'North project');
            const neighbour = await order(agent_world_js_1.COMPANY, 'North other project');
            const southern = await order(south, 'South project');
            // No visits: a sum of totals over nothing is zero.
            strict_1.default.deepEqual(await orderTotals(north.recordId), ['0', '0']);
            const cut = await visit(agent_world_js_1.COMPANY, north.recordId, '8');
            const weld = await visit(agent_world_js_1.COMPANY, north.recordId, '4');
            const paint = await visit(agent_world_js_1.COMPANY, north.recordId, '2');
            await material(agent_world_js_1.COMPANY, cut.recordId, '100');
            const fifty = await material(agent_world_js_1.COMPANY, cut.recordId, '50');
            await material(agent_world_js_1.COMPANY, weld.recordId, '25');
            // An archived material line.
            const archivedLine = await material(agent_world_js_1.COMPANY, weld.recordId, '1000');
            await succeeded('custom_visit_lines_archive', {
                recordId: archivedLine.recordId,
                expectedRevision: archivedLine.revision,
            });
            // Another project's visit and South's own, each with materials.
            const other = await visit(agent_world_js_1.COMPANY, neighbour.recordId, '16');
            await material(agent_world_js_1.COMPANY, other.recordId, '3000');
            const southVisit = await visit(south, southern.recordId, '32');
            await material(south, southVisit.recordId, '7');
            // The visit's own total is its own live lines only.
            const cutPage = await get('visit', cut.recordId, agent_world_js_1.COMPANY);
            strict_1.default.equal((0, line_totals_suite_js_1.canonical)(cutPage.records[0].values[rollups_nested_fixture_js_1.VISIT_MATERIAL_COST]), '150');
            const [cost, hours] = await orderTotals(north.recordId);
            strict_1.default.equal(cost, '175', "the inner total was not correlated to its own visit, or counted an archived line, another project's or another company's materials");
            strict_1.default.equal(hours, '14');
            strict_1.default.deepEqual(await orderTotals(southern.recordId, south), [
                '7',
                '32',
            ]);
            // Edit a cost, then archive a whole visit: the next read follows.
            await succeeded('custom_visit_lines_update', {
                recordId: fifty.recordId,
                expectedRevision: fifty.revision,
                patch: { [(0, rollups_nested_fixture_js_1.m)('cost')]: '60' },
            });
            strict_1.default.deepEqual(await orderTotals(north.recordId), ['185', '14']);
            // A visit with live materials cannot be archived (dependent
            // records); an archived visit leaves both totals.
            await succeeded('custom_visit_archive', {
                recordId: paint.recordId,
                expectedRevision: paint.revision,
            });
            strict_1.default.deepEqual(await orderTotals(north.recordId), ['185', '12'], 'an archived visit was still counted');
            // Without the materials' list read, the total of totals is
            // withheld; the plain total over the visits is still shown.
            const { tenantId, environmentId } = world.runtime.identity;
            const permissionId = await world.runtime.entry.run(manager, (view) => Promise.resolve((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, MATERIALS_LIST)
                .permissionId));
            const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
              AND revoked_at IS NULL`, [tenantId, environmentId, permissionId]);
            strict_1.default.ok(revoked.rowCount);
            const page = await get('work_order', north.recordId, agent_world_js_1.COMPANY);
            const record = page.records[0];
            strict_1.default.ok(!Object.hasOwn(record.values, rollups_nested_fixture_js_1.ORDER_MATERIAL_COST) &&
                record.withheldFieldIds?.includes(rollups_nested_fixture_js_1.ORDER_MATERIAL_COST), `a total of totals over materials the reader cannot list was shown: ${JSON.stringify(record)}`);
            strict_1.default.equal((0, line_totals_suite_js_1.canonical)(record.values[rollups_nested_fixture_js_1.ORDER_PLANNED_HOURS]), '12');
        }
        finally {
            await runtime.close();
        }
    });
});
(0, node_test_1.default)('ROLLUPS-S1 fix 1: a total of totals over a self-link (a phase under a phase) returns the right sums and does not break other reads', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('rollups-nested-self', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'rollups-nested-self', {
            compiledApplication: (0, filtered_aggregates_fixture_js_1.workOrderApplication)((0, rollups_nested_fixture_js_1.projectAuthored)({ extra: (0, rollups_nested_fixture_js_1.selfLinkPatches)() })),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const succeeded = async (operation, input) => {
                const result = await world.invoke(operation, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const project = await succeeded('custom_work_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, filtered_aggregates_fixture_js_1.o)('name')]: 'Self project', [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10' },
            });
            const phase = (hours, parent) => succeeded('custom_visit_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, filtered_aggregates_fixture_js_1.v)('status')]: 'Open',
                    [(0, filtered_aggregates_fixture_js_1.v)('hours')]: hours,
                    [(0, filtered_aggregates_fixture_js_1.v)('visit_date')]: '2026-03-05',
                },
                relations: {
                    [filtered_aggregates_fixture_js_1.LINK]: project.recordId,
                    ...(parent ? { [rollups_nested_fixture_js_1.SELF_LINK]: parent } : {}),
                },
            });
            // Phase A (1h) has sub-phases B (2h) and C (4h); D (8h) stands alone.
            const a = await phase('1');
            await phase('2', a.recordId);
            await phase('4', a.recordId);
            await phase('8');
            const get = (entity, recordId) => world.runtime.entry.run(manager, (view) => world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${filtered_aggregates_fixture_js_1.NS}:query.custom_${entity}_get`,
                arguments: {
                    recordId,
                    [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_${entity}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            }));
            const page = await get('work_order', project.recordId);
            strict_1.default.equal(page.records.length, 1, JSON.stringify(page));
            strict_1.default.equal((0, line_totals_suite_js_1.canonical)(page.records[0].values[rollups_nested_fixture_js_1.ORDER_SUB_HOURS]), '6', "the project's sum of its phases' sub-phase hours (A: 2+4; B, C, D: none)");
            const phasePage = await get('visit', a.recordId);
            strict_1.default.equal((0, line_totals_suite_js_1.canonical)(phasePage.records[0].values[rollups_nested_fixture_js_1.VISIT_SUB_HOURS]), '6');
        }
        finally {
            await runtime.close();
        }
    });
});
