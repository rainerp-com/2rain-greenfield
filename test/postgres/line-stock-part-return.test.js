"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-322 (estimate 126 s)
/**
 * RETURN-PART-1, slice 2: an owner-built order of 6 takes 6 from stock and puts
 * 2 back, then the rest. Every reader counts the quantity: planning demand, the
 * line's own shipped figure, the next Take, and the record's page, which keeps
 * saying that parts are still out. The design is the one Customize makes, with
 * its return given lines by a test helper; Customize does not write that yet.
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
const part_return_design_js_1 = require("../helpers/part-return-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
function design() {
    const drafted = index_js_2.CustomizationPatchSchema.parse((0, index_js_2.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, ns + 'entity.location', 'Outgoing requests', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTakeWithCost',
    }));
    const members = drafted.patches;
    const at = members.findIndex((m) => m.kind === 'declareLineStock');
    const change = index_js_2.CustomizationPatchSchema.parse({
        ...drafted,
        patches: [
            ...members.slice(0, at),
            {
                kind: 'declareJournalCostObject',
                entityId: entity,
                scope: 'line',
                relationId: ns + 'relation.custom_journal_outgoing_request',
                operationId: ns + 'operation.bookkeeping_draft_post',
            },
            { ...members[at], costObjectLink: 'record' },
            ...members.slice(at + 1),
        ],
    });
    const applied = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [(0, index_js_2.preparePatchForRecording)(change)], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const ids = (0, index_js_2.deriveLineStockIds)(entity + '_lines');
    const quantity = applied.authored.fields.find((f) => f.fieldId ===
        ids.slipLineEntityId.replace(':entity.', ':field.') + '_quantity');
    return (0, part_return_design_js_1.withPartReturns)(applied.authored, entity + '_lines', Number(quantity.fieldType.scale));
}
(0, node_test_1.default)('an order of 6 with 2 put back needs 2 again, everywhere it is counted', { timeout: 600_000 }, async (t) => {
    const authored = design();
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    const storage = (0, helpers_js_1.projectionPayload)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
    const stock = (0, index_js_2.deriveLineStockIds)(entity + '_lines');
    await (0, postgres_js_1.withEphemeralPostgres)('line-stock-part-return', async ({ pool, connection }) => {
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            tenantSlug: 'line-stock-part-return',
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
            const product = await made('item', {
                sku: 'UNIT-1',
                name: 'Sample',
                base_unit: 'EA',
            });
            await (0, builder_priced_receipt_js_1.receivePricedStock)(world, product, location);
            const { recordId } = await world.create(source, { name: 'Job 1', currency: 'CAD' }, { customer, location });
            const { recordId: line } = await world.create(source + '_lines', {
                line_number: '1',
                description: 'Part',
                requested: '6',
                charge: '33.06',
            }, { parent: recordId, product });
            const opened = await world.invoke(source + '_action_open', {
                recordId,
                expectedRevision: 1,
            });
            strict_1.default.equal(opened.outcome, 'succeeded');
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
            const take = async () => {
                const r = await world.invoke(stock.takeOperationId.slice((ns + 'operation.').length), { recordId });
                strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
                return r.readBack.recordId;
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
            const operation = (operationId) => authored.operations.find((o) => o.operationId === operationId).documentPosting;
            const issue = operation(stock.issueOperationId);
            const back = operation(stock.returnOperationId);
            const hostOfReturn = authored.operations.find((o) => o.operationId === stock.takeOperationId).lineStock.return.host;
            const local = (id) => id.split(/:[a-z]+\./u)[1];
            /** A return made by hand; readied as the draft step will ready it. */
            const putBack = async (slip, quantity) => {
                const id = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke(local(back.header.entity) + '_create', {
                    recordId: id,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [back.header.entity.replace(':entity.', ':field.') + '_name']: 'Return',
                        [back.roles.effectiveAt]: new Date().toISOString(),
                    },
                    relations: {
                        [back.roles.originalIssue]: slip,
                        [hostOfReturn]: recordId,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                if (quantity !== undefined) {
                    const slipLines = table(stock.slipLineEntityId);
                    const { rows: [slipLine], } = await pool.query(`SELECT record_id AS id FROM ${slipLines.name} WHERE ${slipLines.link(issue.lines.relation)}=$1`, [slip]);
                    const lineCreated = await world.invoke(local(back.lines.entity) + '_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [back.lines.entity.replace(':entity.', ':field.') +
                                '_line_number']: '1',
                            [back.lines.quantity]: quantity,
                        },
                        relations: {
                            [back.lines.relation]: id,
                            [back.lines.originalLine]: slipLine.id,
                        },
                    });
                    strict_1.default.equal(lineCreated.outcome, 'succeeded');
                }
                const headers = table(back.header.entity);
                await pool.query(`UPDATE ${headers.name} SET ${headers.column(back.state.field)}=$1 WHERE record_id=$2`, [back.state.from, id]);
                await post(stock.returnOperationId, id);
            };
            const flow = (0, item_flow_js_1.itemFlowsOf)(authored).find((f) => f.settledStockOperationId === stock.takeOperationId);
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
                            pageSize: 10,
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
                return Number(row.values[flow.figureId]);
            };
            const shipped = async () => {
                const result = await runtime.entry.run(manager, async (view) => {
                    const read = async (local_, id) => (await world.read(local_, id)).revision;
                    return (0, reservation_line_figures_js_1.readReservationLineFigures)({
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
                            orderRevision: await read(source, recordId),
                            lineId: line,
                            lineRevision: await read(source + '_lines', line),
                            itemId: product,
                            locationId: location,
                            unit: 'EA',
                            quantity: '6',
                            availability: 'notEvaluated',
                        },
                        queryPolicyNarrowing: 'none',
                    });
                });
                strict_1.default.equal(result.shipped.status, 'available', JSON.stringify(result));
                return result.shipped.status === 'available'
                    ? result.shipped.quantity
                    : '';
            };
            const missing = async () => {
                const page = (await world.read(source, recordId))
                    .costObjectProfitAndLoss;
                strict_1.default.ok(page?.status === 'available', JSON.stringify(page));
                return page.partsNotIncluded;
            };
            const counted = async () => [
                await demand(),
                await shipped(),
                await missing(),
            ];
            // BATCH-254: the figures on the record's own page (TAKE-QUANTITY-1).
            const shownFigures = async () => {
                const [figures] = await runtime.entry.run(manager, (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(runtime.queryGateway)(view, agent_world_js_1.COMPANY, {
                    entityId: entity,
                    recordId,
                }));
                strict_1.default.ok(figures?.status === 'ready', JSON.stringify(figures));
                strict_1.default.equal(figures.strays, false, 'a returned line is no stray');
                return figures.lines.map((l) => [
                    l.ordered,
                    l.taken,
                    l.putBack,
                    l.owed,
                ]);
            };
            strict_1.default.deepEqual(await counted(), [6, '0', 0], 'nothing taken');
            const slip = await take();
            await post(stock.issueOperationId, slip);
            strict_1.default.deepEqual(await counted(), [0, '6', 1], 'all taken');
            await t.test('2 of 6 back: 2 are needed again, 4 are out', async () => {
                await putBack(slip, '2');
                strict_1.default.deepEqual(await counted(), [2, '4', 1]);
                strict_1.default.deepEqual(await shownFigures(), [['6', '6', '2', '2']], 'the page counted a part put back as the whole slip');
            });
            await t.test('the next Take prepares exactly the 2', async () => {
                const next = await take();
                const lines = table(stock.slipLineEntityId);
                const { rows } = await pool.query(`SELECT trim_scale(${lines.column(issue.roles.quantity)})::text AS quantity FROM ${lines.name}
                WHERE ${lines.link(issue.lines.relation)}=$1`, [next]);
                strict_1.default.deepEqual(rows, [{ quantity: '2' }]);
                await post(stock.issueOperationId, next);
                strict_1.default.deepEqual(await counted(), [0, '6', 2]);
                strict_1.default.deepEqual(await shownFigures(), [['6', '8', '2', '0']]);
            });
            await t.test('a return without lines brings back all that is still out', async () => {
                await putBack(slip);
                strict_1.default.deepEqual(await counted(), [4, '2', 1]);
                strict_1.default.deepEqual(await shownFigures(), [['6', '8', '6', '4']]);
                const { rows } = await pool.query(`SELECT trim_scale(m.quantity_delta)::text AS quantity FROM platform.inventory_movement_facts m
                   JOIN platform.inventory_movement_facts i ON i.movement_id=m.reversal_of_movement_id
                  WHERE i.source_record_id=$1 ORDER BY m.recorded_at`, [slip]);
                strict_1.default.deepEqual(rows, [{ quantity: '2' }, { quantity: '4' }]);
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
