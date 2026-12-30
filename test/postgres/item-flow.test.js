"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-316 (estimate 356 s)
/**
 * BOM-5 ITEM-FLOW on PostgreSQL (`docs/design-notes/BOM-PLANNING.md` §5,
 * design read amendments 13 and 14), through the Customize service a person
 * uses: the repair order of PARTS-FROM-STOCK counts its parts as demand,
 * with a "Used" number of its own; a transfer in, built the same way, counts
 * its lines as supply. Read on the served Buying worklist and Stock by item.
 *
 * - Committed and On order add exactly the open remainder of the lines of
 *   records in the declared states; a line used beyond its quantity counts
 *   zero, never less, a negative "used" never adds, and a negative line
 *   never cancels another line (C2, C3, C5; silent harm: under-buying).
 * - A record in its first state (a draft) or a cancelled one is never
 *   counted, so an old forgotten draft transfer never hides a shortage (C3).
 * - Without read access to the lines, the List is refused by their query's
 *   name -- never shown without that demand (C4); a settled number the
 *   lines' query does not select is refused, and the lines' link to Item is
 *   in the policy input (C6).
 * - With four flows the List statement stays inside its budget (C5).
 * - A record of another company never counts on this company's List (C7).
 *
 * A repair order and a transfer in are test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const visible_text_js_1 = require("../helpers/visible-text.js");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_query_gateway_js_2 = require("../../packages/runtime/src/semantic-query-gateway.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const item_flow_fixture_js_1 = require("../helpers/item-flow-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const BUYING = `${NS}:surface.item_buying_list`;
const STOCK = `${NS}:surface.item_stock_list`;
/** The served List, read the way a person reads it: rows and cells. */
async function listPage(baseUrl, surfaceId, company = agent_world_js_1.COMPANY) {
    const url = new URL(baseUrl);
    url.searchParams.set('surface', surfaceId);
    url.searchParams.set(`${NS}:parameter.${surfaceId.split(':surface.')[1]}_legal_entity_scope`, company);
    const response = await fetch(url, {
        redirect: 'manual',
        headers: line_stock_world_js_1.MANAGER.headers,
    });
    const html = await response.text();
    const rows = [
        ...html.matchAll(/<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu),
    ].map((match) => ({
        recordId: match[1],
        cells: Object.fromEntries([
            ...match[2].matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
        ].map((cell) => [cell[1], (0, visible_text_js_1.visibleText)(cell[2]).trim()])),
    }));
    return { status: response.status, html, rows };
}
const number = (cell) => {
    strict_1.default.ok(cell !== undefined && /^-?[\d,]+(?:\.\d+)?$/u.test(cell), cell);
    return Number(cell.replaceAll(',', ''));
};
const transferIn = {
    kind: 'changeSet',
    patches: [
        item_flow_fixture_js_1.usedField,
        ...(0, line_stock_fixture_js_1.hostChange)({ label: 'Transfer in' }).patches,
        // Demand: parts of repair orders in work, less what each line used.
        (0, item_flow_fixture_js_1.itemFlowMember)({
            settled: { kind: 'field', field: (0, line_stock_fixture_js_1.fld)('repair_order_lines_used') },
        }),
        // Supply: lines of transfers on their way (not Open, the draft).
        (0, item_flow_fixture_js_1.itemFlowMember)({
            label: 'Transfers in',
            direction: 'supply',
            recordType: (0, line_stock_fixture_js_1.ent)('transfer_in'),
            lines: (0, line_stock_fixture_js_1.rel)('transfer_in_lines_parent'),
            item: (0, line_stock_fixture_js_1.rel)('transfer_in_lines_item'),
            quantity: (0, line_stock_fixture_js_1.fld)('transfer_in_lines_qty'),
            states: [(0, item_flow_fixture_js_1.state)('transfer_in', 'parts_used')],
        }),
    ],
};
(0, node_test_1.default)('BOM-5: lines of records built in Customize count as Committed and On order', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('item-flow', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'item-flow', {
            lineStock: false,
        });
        try {
            const row = async (surfaceId, company = agent_world_js_1.COMPANY) => {
                const page = await listPage(w.app.baseUrl, surfaceId, company);
                strict_1.default.equal(page.status, 200, page.html.slice(0, 2000));
                const found = page.rows.find((r) => r.recordId === w.item);
                strict_1.default.ok(found, 'the item is listed');
                return found.cells;
            };
            // The item is always to buy (a manual reorder point far above any
            // stock), so the Buying worklist's one view keeps it.
            const item = await w.world.read('item', w.item);
            w.succeeded(await w.world.invoke('item_update', {
                recordId: w.item,
                expectedRevision: item
                    .revision,
                patch: {
                    [`${NS}:field.item_reorder_rule`]: `${NS}:option.item_reorder_rule_manual`,
                    [`${NS}:field.item_reorder_point`]: '100000',
                },
            }));
            // Before any flow: nothing here orders or promises anything.
            const before = await row(BUYING);
            for (const none of [
                'Incoming',
                'Open demand',
                'Committed',
                'On order',
            ])
                strict_1.default.ok(!(none in before), none);
            await w.ship(transferIn);
            const baseline = await row(BUYING);
            strict_1.default.equal(number(baseline.Committed), 0);
            strict_1.default.equal(number(baseline['On order']), 0);
            const record = async (type, name, lines, moves, company = agent_world_js_1.COMPANY) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke(`custom_${type}_create`, {
                    recordId,
                    legalEntityId: company,
                    values: { [(0, line_stock_fixture_js_1.fld)(`${type}_name`)]: name },
                    relations: { [(0, line_stock_fixture_js_1.rel)(`${type}_take_from`)]: w.van },
                }));
                for (const [index, line] of lines.entries())
                    w.succeeded(await w.world.invoke(`custom_${type}_lines_create`, {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: company,
                        values: {
                            [(0, line_stock_fixture_js_1.fld)(`${type}_lines_line_number`)]: String(index + 1),
                            [(0, line_stock_fixture_js_1.fld)(`${type}_lines_description`)]: `${name}/${String(index + 1)}`,
                            [(0, line_stock_fixture_js_1.fld)(`${type}_lines_qty`)]: line.qty,
                            ...(line.used
                                ? { [(0, line_stock_fixture_js_1.fld)(`${type}_lines_used`)]: line.used }
                                : {}),
                        },
                        relations: {
                            [(0, line_stock_fixture_js_1.rel)(`${type}_lines_parent`)]: recordId,
                            [(0, line_stock_fixture_js_1.rel)(`${type}_lines_item`)]: w.item,
                        },
                    }));
                for (const [index, move] of moves.entries())
                    w.succeeded(await w.world.invoke(`custom_${type}_action_${move}`, {
                        recordId,
                        expectedRevision: index + 1,
                    }));
                return recordId;
            };
            await t.test('C2: Committed adds each counted line less what it used, never below zero', async () => {
                await record('repair_order', 'RO-1', [{ qty: '3' }], ['parts_used']);
                await record('repair_order', 'RO-2', [{ qty: '5', used: '2' }], ['parts_used', 'done']);
                // Used beyond its quantity: this line counts 0, never -2.
                await record('repair_order', 'RO-3', [{ qty: '4', used: '6' }], ['parts_used']);
                // A negative "used" never adds to what remains: 4, never 10.
                await record('repair_order', 'RO-3B', [{ qty: '4', used: '-6' }], ['parts_used']);
                const now = await row(BUYING);
                strict_1.default.equal(number(now.Committed), number(baseline.Committed) + 3 + 3 + 0 + 4, 'Committed adds each line less what it used, never below zero and never above its quantity');
                strict_1.default.equal(number(now.Projected), number(baseline.Projected) - 10, 'Projected nets what the repair orders still need');
            });
            await t.test('C3: a draft or cancelled record never counts; supply in work adds into On order', async () => {
                const committed = number((await row(BUYING)).Committed);
                // Open is each record type's first state: a draft.
                await record('repair_order', 'RO-4', [{ qty: '7' }], []);
                await record('repair_order', 'RO-5', [{ qty: '11' }], ['cancel']);
                // An old, forgotten draft transfer must not hide a shortage.
                await record('transfer_in', 'TI-OLD', [{ qty: '20' }], []);
                await record('transfer_in', 'TI-1', [{ qty: '9' }], ['parts_used']);
                // A negative correction line (settled: none) never cancels the
                // other line: TI-2 adds 5, never 0.
                await record('transfer_in', 'TI-2', [{ qty: '5' }, { qty: '-5' }], ['parts_used']);
                const buying = await row(BUYING);
                strict_1.default.equal(number(buying.Committed), committed, 'a draft or cancelled record never counts toward Committed');
                strict_1.default.equal(number(buying['On order']), number(baseline['On order']) + 9 + 5, 'On order adds each counted line never below zero');
                strict_1.default.equal(number(buying.Projected), number(baseline.Projected) - 10 + 14, 'Projected nets what is counted on the Buying worklist');
                // Stock by item reads the same figures.
                const stock = await row(STOCK);
                strict_1.default.equal(number(stock.Committed), number(buying.Committed));
                strict_1.default.equal(number(stock['On order']), number(buying['On order']));
                strict_1.default.equal(number(stock.Projected), number(buying.Projected));
            });
            await t.test("C4: without read access to the lines, the List is refused by the lines' query", async () => {
                const permission = (await pool.query(`SELECT DISTINCT permission_id FROM platform.current_policy_permission_grants
                  WHERE tenant_id = $1 AND environment_id = $2
                    AND permission_id = $3`, [
                    w.app.runtime.identity.tenantId,
                    w.app.runtime.identity.environmentId,
                    `${NS}:permission.custom_repair_order_lines_read`,
                ])).rows[0]?.permission_id;
                strict_1.default.ok(permission, 'the lines have a read permission');
                const grants = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants
                    SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
                  WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`, [
                    w.app.runtime.identity.tenantId,
                    w.app.runtime.identity.environmentId,
                    permission,
                ]);
                await grants(true);
                try {
                    const flow = `${NS}:list_figure.item_buying_list_flow_repair_orders`;
                    const refused = await w.app.runtime.entry
                        .run(line_stock_world_js_1.MANAGER, (view) => w.app.runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: `${NS}:query.item_buying_list`,
                        arguments: {
                            includeArchived: false,
                            [`${NS}:parameter.item_buying_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                            list: {
                                cursor: null,
                                figures: {
                                    sums: [
                                        {
                                            figureId: flow,
                                            rows: {
                                                matchFieldId: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
                                                matchThrough: 'relation',
                                                queryId: `${NS}:query.custom_repair_order_lines_list`,
                                                quantityFieldId: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
                                            },
                                            sum: 'rows',
                                        },
                                    ],
                                },
                                matchMode: 'substring',
                                pageSize: 10,
                                relationLabels: [],
                                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                                search: '',
                                sort: [],
                            },
                        },
                    }))
                        .then(() => null, (error) => error);
                    strict_1.default.ok(refused instanceof semantic_query_gateway_js_2.SemanticQueryPolicyDeniedError, String(refused));
                    strict_1.default.equal(refused.queryId, `${NS}:query.custom_repair_order_lines_list`);
                    const page = await listPage(w.app.baseUrl, BUYING);
                    strict_1.default.equal(page.rows.length, 0);
                    strict_1.default.match(page.html, /data-diagnostic-code="/u);
                }
                finally {
                    await grants(false);
                }
                strict_1.default.ok((await row(BUYING)).Committed !== undefined);
            });
            await t.test("C6: a flow's settled number and its link are read with the lines' query", async () => {
                const lines = `${NS}:query.custom_repair_order_lines_list`;
                // The policy input of the lines' query names its link to Item
                // and the settled number it subtracts.
                const seen = [];
                const authorize = current_policy_js_1.PostgresCurrentPolicyGateway.prototype.authorize;
                current_policy_js_1.PostgresCurrentPolicyGateway.prototype.authorize = function (request) {
                    seen.push(request);
                    return authorize.call(this, request);
                };
                try {
                    strict_1.default.equal((await listPage(w.app.baseUrl, BUYING)).status, 200);
                }
                finally {
                    current_policy_js_1.PostgresCurrentPolicyGateway.prototype.authorize = authorize;
                }
                const inputs = seen
                    .map((request) => request.decisionInput)
                    .filter((input) => input.kind === 'registeredSemanticListFiguresPolicyInput' &&
                    input.queryId === lines);
                strict_1.default.ok(inputs.length > 0, 'the lines query is authorized');
                strict_1.default.ok(inputs.every((input) => input.arguments?.relationIds?.includes((0, line_stock_fixture_js_1.rel)('repair_order_lines_item'))), "the policy input of the lines' query carries their link to Item");
                strict_1.default.ok(inputs.every((input) => input.arguments?.fieldIds?.includes((0, line_stock_fixture_js_1.fld)('repair_order_lines_used'))), "the policy input of the lines' query carries the settled number");
                // A settled number the lines' query does not select is refused
                // by that query's name, before anything is read.
                const refused = await w.app.runtime.entry
                    .run(line_stock_world_js_1.MANAGER, (view) => w.app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}:query.item_buying_list`,
                    arguments: {
                        includeArchived: false,
                        [`${NS}:parameter.item_buying_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        list: {
                            cursor: null,
                            figures: {
                                sums: [
                                    {
                                        figureId: `${NS}:list_figure.item_buying_list_flow_repair_orders`,
                                        rows: {
                                            matchFieldId: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
                                            matchThrough: 'relation',
                                            queryId: lines,
                                            quantityFieldId: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
                                        },
                                        settledFieldId: (0, line_stock_fixture_js_1.fld)('transfer_in_lines_qty'),
                                        sum: 'remaining',
                                    },
                                ],
                            },
                            matchMode: 'substring',
                            pageSize: 10,
                            relationLabels: [],
                            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                            search: '',
                            sort: [],
                        },
                    },
                }))
                    .then(() => null, (error) => error);
                strict_1.default.deepEqual([
                    refused?.code,
                    refused?.subjectId,
                ], ['LIST_FIELD_NOT_AUTHORIZED', lines], `a settled number the lines' query does not select is refused: ${String(refused)}`);
            });
            await t.test('C5: four flows on the stock Lists read inside the budget', async () => {
                const before = await row(BUYING);
                await w.ship({
                    kind: 'changeSet',
                    patches: [
                        (0, item_flow_fixture_js_1.itemFlowMember)({
                            label: 'Repair returns',
                            direction: 'supply',
                        }),
                        (0, item_flow_fixture_js_1.itemFlowMember)({
                            label: 'Transfers out',
                            recordType: (0, line_stock_fixture_js_1.ent)('transfer_in'),
                            lines: (0, line_stock_fixture_js_1.rel)('transfer_in_lines_parent'),
                            item: (0, line_stock_fixture_js_1.rel)('transfer_in_lines_item'),
                            quantity: (0, line_stock_fixture_js_1.fld)('transfer_in_lines_qty'),
                            states: [(0, item_flow_fixture_js_1.state)('transfer_in', 'parts_used')],
                        }),
                    ],
                });
                await row(BUYING);
                // A warm read, then the measured one: the statement with four
                // flows answers well inside the 2 s a List page is given.
                const started = performance.now();
                const page = await listPage(w.app.baseUrl, BUYING);
                const elapsed = performance.now() - started;
                strict_1.default.equal(page.status, 200);
                strict_1.default.ok(elapsed < 2_000, `${String(Math.round(elapsed))} ms`);
                // TI-1's 9 and TI-2's 5 (its -5 line counts 0, settled: none)
                // now also count as demand; RO-1..3B's 3 + 5 + 4 + 4 as supply.
                const cells = page.rows.find((r) => r.recordId === w.item).cells;
                strict_1.default.equal(number(cells.Committed), number(before.Committed) + 9 + 5, 'the fourth flow adds the open lines of transfers in as demand, a negative line never below zero');
                strict_1.default.equal(number(cells['On order']), number(before['On order']) + 3 + 5 + 4 + 4);
                strict_1.default.equal(number(cells['On order']), number(baseline['On order']) + 9 + 5 + 3 + 5 + 4 + 4);
            });
            await t.test("C7: a record of another company never counts on this company's List", async () => {
                const other = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('legal_entity_create', {
                    recordId: other,
                    values: {
                        [`${NS}:field.legal_entity_code`]: 'BOM5-B',
                        [`${NS}:field.legal_entity_name`]: 'Second company',
                        [`${NS}:field.legal_entity_is_default`]: false,
                        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                    },
                }));
                const home = await row(BUYING);
                await record('repair_order', 'RO-B', [{ qty: '13' }], ['parts_used'], other);
                strict_1.default.equal(number((await row(BUYING)).Committed), number(home.Committed), "a record of another company never counts on this company's Committed");
                // It counts in its own company.
                const there = await row(BUYING, other);
                strict_1.default.equal(number(there.Committed), 13);
            });
        }
        finally {
            await w.close();
        }
        // TRAIN-9: the five-entry lineage filled the 256 MB default (53100).
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
