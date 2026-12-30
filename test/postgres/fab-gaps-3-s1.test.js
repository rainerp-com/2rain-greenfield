"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-358 (estimate 151 s)
/**
 * FAB-GAPS-3-S1 on PostgreSQL (docs/design-notes/FAB-GAPS-3.md §2-§3).
 * F2: a work order's "Done hours" counts only its visits in stage Done, by
 * state ID, live on the next read after a Finish; "Long finished hours"
 * counts visits in Done or Billed over five hours (review follow-up 3: two
 * stages and a condition). Amendment 3: a line fill
 * inserts through the line type's own create, so a fill that would pass a
 * total's line maximum is refused whole and writes no line (the reason the
 * F1 table classifies line fill `none`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const postgres_js_1 = require("../helpers/postgres.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DONE_HOURS = `${filtered_aggregates_fixture_js_1.NS}:field.custom_work_order_done_hours`;
const LONG_HOURS = `${filtered_aggregates_fixture_js_1.NS}:field.custom_work_order_long_finished_hours`;
const url = (connection) => `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
(0, node_test_1.default)('FAB-GAPS-3-S1 F2: a total of only the visits in stage Done counts by state ID and follows a Finish', { timeout: 900_000 }, async () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({
        aggregates: false,
        patches: [
            {
                kind: 'declareLifecycle',
                entity: filtered_aggregates_fixture_js_1.VISIT,
                initial: 'Planned',
                states: [
                    { label: 'Planned' },
                    { label: 'Done' },
                    { label: 'Billed' },
                ],
                transitions: [
                    { label: 'Finish', from: 'Planned', to: 'Done' },
                    { label: 'Bill', from: 'Done', to: 'Billed' },
                ],
            },
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: filtered_aggregates_fixture_js_1.ORDER,
                value: {
                    kind: 'total',
                    label: 'Done hours',
                    relationId: filtered_aggregates_fixture_js_1.LINK,
                    operator: 'sum',
                    aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
                    stages: ['Done'],
                },
            },
            // Review follow-up 3: two stages (one any group) and a condition.
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: filtered_aggregates_fixture_js_1.ORDER,
                value: {
                    kind: 'total',
                    label: 'Long finished hours',
                    relationId: filtered_aggregates_fixture_js_1.LINK,
                    operator: 'sum',
                    aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
                    where: [
                        { fieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'), operator: 'greaterThan', value: '5' },
                    ],
                    stages: ['Done', 'Billed'],
                },
            },
        ],
    });
    await (0, postgres_js_1.withEphemeralPostgres)('fab-gaps-3-stages', async ({ connection }) => {
        const runtime = await (0, customization_fixture_js_1.startRuntime)(url(connection), 'fab-gaps-3-stages', {
            compiledApplication: (0, filtered_aggregates_fixture_js_1.workOrderApplication)(authored),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const succeeded = async (operation, input) => {
                const result = await world.invoke(operation, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const order = await succeeded('custom_work_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, filtered_aggregates_fixture_js_1.o)('name')]: 'Bay 3 frame', [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10' },
            });
            const visit = (hours) => succeeded('custom_visit_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, filtered_aggregates_fixture_js_1.v)('status')]: 'Open',
                    [(0, filtered_aggregates_fixture_js_1.v)('hours')]: hours,
                    [(0, filtered_aggregates_fixture_js_1.v)('visit_date')]: '2026-03-05',
                },
                relations: { [filtered_aggregates_fixture_js_1.LINK]: order.recordId },
            });
            const totals = async () => {
                const page = await world.runtime.entry.run(manager, (view) => world.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${filtered_aggregates_fixture_js_1.NS}:query.custom_work_order_get`,
                    arguments: {
                        recordId: order.recordId,
                        [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_work_order_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    },
                }));
                strict_1.default.equal(page.records.length, 1, JSON.stringify(page));
                const values = page.records[0].values;
                return [(0, line_totals_suite_js_1.canonical)(values[DONE_HOURS]), (0, line_totals_suite_js_1.canonical)(values[LONG_HOURS])];
            };
            const cut = await visit('8');
            const trim = await visit('4');
            strict_1.default.deepEqual(await totals(), ['0', '0'], 'a Planned visit was counted');
            const finished = await succeeded('custom_visit_action_finish', {
                recordId: cut.recordId,
                expectedRevision: cut.revision,
            });
            strict_1.default.equal((await totals())[0], '8', 'the Done visit was not counted, or a Planned one was');
            await succeeded('custom_visit_action_finish', {
                recordId: trim.recordId,
                expectedRevision: trim.revision,
            });
            strict_1.default.deepEqual(await totals(), ['12', '8'], 'the condition did not hold the 4-hour Done visit out of the two-stage total');
            await succeeded('custom_visit_action_bill', {
                recordId: finished.recordId,
                expectedRevision: finished.revision,
            });
            strict_1.default.deepEqual(await totals(), ['4', '8'], 'a Billed visit left the Done-or-Billed total, or stayed in Done');
        }
        finally {
            await runtime.close();
        }
    });
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F1 (amendment 3): a line fill past a total’s line maximum is refused whole', { timeout: 900_000 }, async () => {
    const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)(false, {}, [
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: line_fill_fixture_js_1.fill.targetEntity,
            value: {
                kind: 'total',
                label: 'Line count',
                relationId: line_fill_fixture_js_1.fill.targetLines,
                operator: 'count',
                maximumLines: 2,
            },
        },
    ]);
    await (0, postgres_js_1.withEphemeralPostgres)('fab-gaps-3-fill', async ({ connection, pool }) => {
        const runtime = await (0, customization_fixture_js_1.startRuntime)(url(connection), 'fab-gaps-3-fill', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const created = async (operation, input) => {
                const result = await world.invoke(operation, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            const source = await created('custom_pattern_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Pattern',
                    [(0, line_fill_fixture_js_1.field)('pattern_batch')]: '4',
                },
            });
            const target = await created('custom_sheet_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('sheet_name')]: 'Sheet',
                    [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: '4',
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLink]: source },
            });
            for (const number of [1, 2, 3])
                await created('custom_pattern_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: 'Strip',
                        [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: '2.5',
                        [(0, line_fill_fixture_js_1.field)('pattern_lines_line_number')]: String(number),
                    },
                    relations: { [line_fill_fixture_js_1.fill.sourceLines]: source },
                });
            const preview = await world.runtime.entry.run(manager, (view) => world.runtime.operationGateway.previewLineFill(view, line_fill_fixture_js_1.fill.id, target));
            strict_1.default.equal(preview.rows.length, 3);
            const outcome = await world
                .invoke('custom_sheet_fill', preview.input)
                .then((result) => `${result.outcome} ${JSON.stringify(result)}`, (error) => `${String(error.code)} ${String(error)}`);
            strict_1.default.match(outcome, /MODULE_LINE_MAXIMUM_EXCEEDED/u, 'a fill past the line maximum was accepted');
            const lines = await pool.query(`SELECT count(*)::int AS n FROM platform.line_fill_claims WHERE target_id=$1`, [target]);
            strict_1.default.equal(lines.rows[0].n, 0, 'a refused fill left lines');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
