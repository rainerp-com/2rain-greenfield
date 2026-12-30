"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-449 (estimate 182 s)
/**
 * RETURN-PART-2, review round 1 (defect 1): "No, they are no longer owed"
 * closes only what that return really left owed, never goods the order did not
 * owe. The page, planning demand, the line's own shipped figure and the next
 * Take must all give the figures of the table below, which was worked out by
 * hand: out = taken - back; "No" closes what is owed after it, at most what
 * came back; a lowered line gives up what it closed beyond ordered - out.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const item_flow_js_1 = require("../../packages/canonical-model/src/item-flow.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const reservation_line_figures_js_1 = require("../../packages/postgres-provider/src/reservation-line-figures.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const helpers_js_1 = require("../compiler/helpers.js");
const builder_priced_receipt_js_1 = require("../helpers/builder-priced-receipt.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const PATHS = {
    'the order is lowered first, then the goods come back': [
        [{ take: '7' }, ['7', '7', '0', '0', '0']],
        [{ wasLowered: '5' }, ['5', '7', '0', '0', '-2']],
        // The order owed nothing: 5 ordered, 5 out. "No" closes nothing.
        [{ back: '2', again: false }, ['5', '7', '2', '0', '0']],
        [{ ordered: '6' }, ['6', '7', '2', '0', '1']],
        [{ ordered: '7' }, ['7', '7', '2', '0', '2']],
        [{ take: '2' }, ['7', '9', '2', '0', '0']],
    ],
    'the goods come back first, then the order is lowered': [
        [{ take: '7' }, ['7', '7', '0', '0', '0']],
        [{ back: '2', again: false }, ['7', '7', '2', '2', '0']],
        [{ ordered: '5' }, ['5', '7', '2', '0', '0']],
        [{ ordered: '6' }, ['6', '7', '2', '0', '1']],
        [{ ordered: '7' }, ['7', '7', '2', '0', '2']],
    ],
    'different answers, and a raise between two returns': [
        [{ take: '7' }, ['7', '7', '0', '0', '0']],
        [{ back: '2', again: false }, ['7', '7', '2', '2', '0']],
        [{ ordered: '8' }, ['8', '7', '2', '2', '1']],
        [{ back: '1', again: true }, ['8', '7', '3', '2', '2']],
        [{ back: '1', again: false }, ['8', '7', '4', '3', '2']],
        [{ ordered: '6' }, ['6', '7', '4', '3', '0']],
        // 3 are out: of 5 ordered only 2 can still be closed.
        [{ ordered: '5' }, ['5', '7', '4', '2', '0']],
        [{ ordered: '7' }, ['7', '7', '4', '2', '2']],
    ],
    'only a part of what comes back was still owed': [
        [{ take: '7' }, ['7', '7', '0', '0', '0']],
        [{ wasLowered: '6' }, ['6', '7', '0', '0', '-1']],
        [{ back: '2', again: false }, ['6', '7', '2', '1', '0']],
        [{ ordered: '7' }, ['7', '7', '2', '1', '1']],
    ],
};
const applied = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [
    (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse((0, index_js_2.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, ns + 'entity.location', 'Outgoing requests', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTakeWithCost',
        partReturns: true,
    }))),
    // This design's lines change only in Draft; its owner lets it go back.
    (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse({
        kind: 'extendLifecycle',
        entity,
        states: [],
        transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
    })),
], undefined, true);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const { authored } = applied;
(0, node_test_1.default)('RETURN-PART-2: "No" closes only what the return left owed, everywhere it is counted', { timeout: 600_000 }, async (t) => {
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    const storage = (0, helpers_js_1.projectionPayload)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
    const stock = (0, index_js_2.deriveLineStockIds)(entity + '_lines');
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-owed', async ({ pool, connection }) => {
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            tenantSlug: 'put-back-owed',
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const scope = await runtime.entry.run(manager, async (v) => [
                v.tenantId,
                v.environmentId,
                agent_world_js_1.COMPANY,
            ]);
            for (const sql of [
                "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
                'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            ])
                await pool.query(sql, scope);
            const made = async (local, values) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const r = await world.invoke(local + '_create', {
                    recordId,
                    relations: {},
                    values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                        `${ns}field.${local}_${k}`,
                        v,
                    ])),
                });
                strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
                return recordId;
            };
            const succeeded = (r) => {
                strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
                return r.readBack;
            };
            const press = (operationId, input) => world.invoke(operationId.slice((ns + 'operation.').length), input);
            const post = async (operationId, id) => {
                const reviewed = await runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY));
                const result = await runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: reviewed.review.input,
                    confirmationGrant: reviewed.grant,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                }, runtime.operationMediation.issueInvocation(view, 'UI')));
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const table = (entityId) => {
                const found = storage.entities.find((e) => e.entityId === entityId);
                return {
                    name: `north_star_module.${found.physicalTableName}`,
                    column: (fieldId) => found.columns.find((c) => c.canonicalFieldId === fieldId)
                        .physicalName,
                    link: (relationId) => storage.relations.find((r) => r.relationId === relationId)
                        .relationColumn.physicalName,
                };
            };
            const location = await made('location', {
                code: 'MAIN',
                name: 'Main',
                type: ns + 'option.warehouse',
            });
            const customer = await made('party', {
                number: 'C-01',
                name: 'Account A',
                contact_summary: 'Agreed terms',
            });
            const issue = authored.operations.find((o) => o.operationId === stock.issueOperationId).documentPosting;
            const flow = (0, item_flow_js_1.itemFlowsOf)(authored).find((f) => f.settledStockOperationId === stock.takeOperationId);
            const product = await made('item', {
                sku: 'UNIT-1',
                name: 'Sample',
                base_unit: 'EA',
            });
            await (0, builder_priced_receipt_js_1.receivePricedStock)(world, product, location, '60');
            /** What the orders before this one still ask of the same item. */
            let others = 0;
            const begin = async (name) => {
                const { recordId } = await world.create(source, { name }, { customer, location });
                const { recordId: line } = await world.create(source + '_lines', { line_number: '1', description: 'Part', requested: '7' }, { parent: recordId, product });
                succeeded(await world.invoke(source + '_action_open', {
                    recordId,
                    expectedRevision: 1,
                }));
                const slips = [];
                const page = async () => {
                    const [figures] = await runtime.entry.run(manager, (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(runtime.queryGateway)(view, agent_world_js_1.COMPANY, {
                        entityId: entity,
                        recordId,
                    }));
                    strict_1.default.ok(figures?.status === 'ready', JSON.stringify(figures));
                    const [l] = figures.lines;
                    return [
                        l.ordered,
                        l.taken,
                        l.putBack,
                        l.notAgain ?? '0',
                        l.owed,
                    ];
                };
                const demand = async () => {
                    const result = await runtime.entry.run(manager, (view) => runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: ns + 'query.item_stock_list',
                        arguments: {
                            includeArchived: false,
                            [ns + 'parameter.item_stock_list_legal_entity_scope']: agent_world_js_1.COMPANY,
                            list: {
                                cursor: null,
                                matchMode: 'substring',
                                pageSize: 50,
                                relationLabels: [],
                                schemaVersion: 'northstar.shared-list-query/v1',
                                search: '',
                                sort: [],
                                figures: {
                                    sums: [
                                        {
                                            figureId: flow.figureId,
                                            rows: {
                                                matchThrough: 'relation',
                                                matchFieldId: flow.itemRelationId,
                                                quantityFieldId: flow.quantityFieldId,
                                                queryId: flow.lineQueryId,
                                            },
                                            within: {
                                                fieldId: flow.stateFieldId,
                                                queryId: flow.recordQueryId,
                                                relationId: flow.parentRelationId,
                                                values: [...flow.states],
                                            },
                                            sum: 'remaining',
                                            settledStockOperationId: stock.takeOperationId,
                                        },
                                    ],
                                },
                            },
                        },
                    }));
                    const row = result.records.find((r) => r.recordId === product);
                    strict_1.default.ok(row, JSON.stringify(result));
                    return Number(row.values[flow.figureId]) - others;
                };
                const shipped = async (quantity) => {
                    const result = await runtime.entry.run(manager, async (view) => (0, reservation_line_figures_js_1.readReservationLineFigures)({
                        gateway: runtime.queryGateway,
                        view,
                        release: {
                            releaseId: view.release.releaseId,
                            contentHash: view.release.contentHash,
                            storage,
                        },
                        lines: flow.parentRelationId,
                        line: {
                            releaseId: view.release.releaseId,
                            legalEntityId: agent_world_js_1.COMPANY,
                            orderId: recordId,
                            orderRevision: (await world.read(source, recordId))
                                .revision,
                            lineId: line,
                            lineRevision: (await world.read(source + '_lines', line))
                                .revision,
                            itemId: product,
                            locationId: location,
                            unit: 'EA',
                            quantity,
                            availability: 'notEvaluated',
                        },
                        queryPolicyNarrowing: 'none',
                    }));
                    strict_1.default.ok(result.shipped.status === 'available', JSON.stringify(result.shipped));
                    return Number(result.shipped.quantity);
                };
                const move = async (local) => succeeded(await world.invoke(`${source}_action_${local}`, {
                    recordId,
                    expectedRevision: (await world.read(source, recordId))
                        .revision,
                }));
                const order = async (ordered) => {
                    await move('reopen');
                    succeeded(await world.invoke(source + '_lines_update', {
                        recordId: line,
                        expectedRevision: (await world.read(source + '_lines', line))
                            .revision,
                        patch: { [`${ns}field.${source}_lines_requested`]: ordered },
                    }));
                    await move('open');
                };
                const draftBack = async (quantity, sendAgain) => {
                    const lines = table(stock.slipLineEntityId);
                    const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${lines.name} WHERE ${lines.link(issue.lines.relation)}=$1`, [slips[0]]);
                    return succeeded(await press(stock.putBackOperationId, {
                        recordId: slips[0],
                        quantities: [{ lineId: rows[0].id, quantity }],
                        sendAgain,
                    })).recordId;
                };
                const run = async (step) => {
                    if ('ordered' in step)
                        await order(step.ordered);
                    else if ('wasLowered' in step) {
                        // No door lowers it any more; the table's owner still can.
                        await strict_1.default.rejects(order(step.wasLowered), {
                            code: 'LINE_STOCK_PARTS_OUT',
                        });
                        await move('open');
                        const lines = table(entity + '_lines');
                        await pool.query(`UPDATE ${lines.name} SET ${lines.column(`${ns}field.${source}_lines_requested`)}=$2::numeric, revision=revision+1 WHERE record_id=$1`, [line, step.wasLowered]);
                    }
                    else if ('take' in step) {
                        // Take offers all that is owed: the slip says how much.
                        const slip = succeeded(await press(stock.takeOperationId, { recordId })).recordId;
                        slips.push(slip);
                        const lines = table(stock.slipLineEntityId);
                        const { rows } = await pool.query(`SELECT trim_scale(${lines.column(`${stock.slipLineEntityId.replace(':entity.', ':field.')}_quantity`)})::text AS quantity
                     FROM ${lines.name} WHERE ${lines.link(issue.lines.relation)}=$1`, [slip]);
                        strict_1.default.deepEqual(rows.map((r) => r.quantity), [step.take], 'Take offers another quantity than is owed');
                        await post(stock.issueOperationId, slip);
                    }
                    else
                        await post(stock.returnOperationId, await draftBack(step.back, step.again));
                };
                others += (await demand()) - 7;
                return {
                    recordId,
                    line,
                    page,
                    demand,
                    shipped,
                    order,
                    draftBack,
                    run,
                };
            };
            for (const [name, path] of Object.entries(PATHS))
                await t.test(name, async () => {
                    const o = await begin(name.slice(0, 40));
                    const said = [];
                    const right = [];
                    for (const [step, row] of path) {
                        await o.run(step);
                        const [ordered, , , , owed] = row;
                        const page = await o.page();
                        said.push([
                            JSON.stringify(step),
                            page.join(' '),
                            await o.demand(),
                            await o.shipped(ordered),
                        ]);
                        right.push([
                            JSON.stringify(step),
                            row.join(' '),
                            Math.max(Number(owed), 0),
                            // What the line needs no more of: ordered less what is owed.
                            Number(ordered) - Number(owed),
                        ]);
                    }
                    strict_1.default.deepEqual(said, right, 'a return closed goods the order did not owe');
                });
            await t.test('drafted before the order changes and confirmed after: what is owed then decides', async () => {
                const o = await begin('DRAFTED');
                await o.run({ take: '7' });
                const back = await o.draftBack('2', false);
                // By every door the lines wait for the return.
                await strict_1.default.rejects(o.order('5'), /is waiting\. Take or discard it before/u);
                // Changed all the same (here by the table's owner): the return
                // counts what the order says when it is confirmed.
                const lines = table(entity + '_lines');
                await pool.query(`UPDATE ${lines.name} SET ${lines.column(`${ns}field.${source}_lines_requested`)}=5, revision=revision+1 WHERE record_id=$1`, [o.line]);
                await post(stock.returnOperationId, back);
                strict_1.default.deepEqual(await o.page(), ['5', '7', '2', '0', '0'], 'a return closed goods the order did not owe');
                await o.run({ ordered: '7' });
                strict_1.default.deepEqual(await o.page(), ['7', '7', '2', '0', '2']);
                strict_1.default.equal(await o.demand(), 2);
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
