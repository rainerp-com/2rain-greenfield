"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const custody_fixture_js_1 = require("../helpers/custody-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('two declared record types expose the outstanding unit beside its dated events', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('custody-binding', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'custody-binding';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: (0, custody_fixture_js_1.custodyApplication)(),
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        });
        try {
            t.diagnostic('installed the custody release');
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const party = (await world.create('custom_partner', { name: 'Workshop' })).recordId;
            const kind = (await world.create('custom_rack_kind', { measure: 'each' })).recordId;
            const field = (local) => 'northstar.app:field.custom_' + local;
            for (const source of custody_fixture_js_1.custodySources) {
                const { name, header, holder, count, date, direction } = source;
                const local = 'custom_' + name;
                const parent = header !== name
                    ? await world.create('custom_' + header, { name: 'Arrival' }, { [holder]: party })
                    : undefined;
                const make = (quantity, day, lot) => world.create(local, {
                    name: 'Movement ' + day,
                    [count]: String(quantity),
                    [date]: {
                        schemaVersion: 'northstar.date-time-value/v1',
                        civil: day + 'T10:00:00',
                        zone: 'UTC',
                    },
                }, {
                    ...(parent
                        ? { waybill: parent.recordId }
                        : { [holder]: party }),
                    [source.kind]: kind,
                    ...(lot && { lot }),
                });
                const input = (recordId) => ({
                    recordId,
                    expectedRevision: 1,
                    arguments: {
                        companyId: agent_world_js_1.COMPANY,
                        kindRevision: 1,
                        ...(parent && { parentRevision: 1 }),
                    },
                });
                const document = await make(3, '2026-11-01');
                const key = (0, node_crypto_1.randomUUID)(), request = input(document.recordId);
                const issued = await world.invoke(local + '_issue', request, {
                    idempotencyKey: key,
                });
                strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
                t.diagnostic('issued ' + source.name);
                const replay = await world.invoke(local + '_issue', request, {
                    idempotencyKey: key,
                });
                strict_1.default.equal(replay.trust?.invocationId, issued.trust?.invocationId);
                const positions = await world.list('northstar.app:query.custom_holding_list');
                const position = positions.find((p) => p.values[field('holding_direction')] === direction);
                strict_1.default.ok(position);
                const history = () => world.list('northstar.app:query.custom_handback_list', {
                    parentScope: {
                        recordId: position.recordId,
                        relationId: 'northstar.app:relation.custom_handback_holding',
                    },
                });
                const [lot] = await history();
                strict_1.default.ok(lot);
                const returned = await make(2, '2026-11-02', lot.recordId);
                const result = await world.invoke(local + '_return', input(returned.recordId));
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                const shown = await world.read('custom_holding', position.recordId);
                strict_1.default.equal(String(shown.values[field('holding_balance')]), '1');
                await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId ===
                        'northstar.app:surface.custom_holding_detail');
                    strict_1.default.ok(surface);
                    const record = await runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: surface.dataSourceQueryId,
                        arguments: {
                            recordId: position.recordId,
                            includeArchived: false,
                            'northstar.app:parameter.custom_holding_get_legal_entity_scope': agent_world_js_1.COMPANY,
                            relationTargets: [
                                ...(0, surface_composition_js_1.compositionRelationTargets)(view, surface),
                            ],
                        },
                    });
                    strict_1.default.ok(record.records[0]);
                    const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, record.records[0], '/record', agent_world_js_1.COMPANY, runtime);
                    strict_1.default.equal(data.fieldsFailed, false);
                    strict_1.default.match((0, surface_composition_js_1.renderCompositionFields)(surface, data), /<dt>Outstanding<\/dt><dd>1<\/dd>/u);
                    strict_1.default.deepEqual(data.children[0]?.rows.map((r) => r.record.values[field('handback_action')]), ['issue', 'return']);
                    strict_1.default.match((0, surface_composition_js_1.renderCompositionChildren)(data, surface, view), /Dated history/u);
                });
                if (source.name === 'dispatch') {
                    const operationId = 'northstar.app:operation.custom_dispatch_issue';
                    const keys = [];
                    const refused = {
                        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
                        message: 'custody.unavailable',
                    };
                    await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                        for (const channel of [
                            'UI',
                            'AGENT',
                            'WORKFLOW',
                            'IMPORT',
                        ]) {
                            const idempotencyKey = (0, node_crypto_1.randomUUID)();
                            keys.push(idempotencyKey);
                            const forged = {
                                ...request,
                                arguments: {
                                    ...request.arguments,
                                    actorId: (0, node_crypto_1.randomUUID)(),
                                },
                            };
                            const confirmationGrant = runtime.operationMediation.issueConfirmationGrant(view, operationId, forged);
                            await strict_1.default.rejects(runtime.operationGateway.invoke(view, {
                                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                                operationId,
                                input: forged,
                                confirmationGrant,
                                idempotencyKey,
                            }, runtime.operationMediation.issueInvocation(view, channel)), refused);
                        }
                    });
                    const secondCompany = (0, node_crypto_1.randomUUID)();
                    const createdCompany = await world.invoke('legal_entity_create', {
                        recordId: secondCompany,
                        relations: {},
                        values: {
                            'northstar.app:field.legal_entity_name': 'Other workshop',
                            'northstar.app:field.legal_entity_code': 'CUSTB',
                            'northstar.app:field.legal_entity_is_default': false,
                            'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                        },
                    });
                    strict_1.default.equal(createdCompany.outcome, 'succeeded');
                    const pairs = [
                        [secondCompany, request.recordId],
                        [secondCompany, (0, node_crypto_1.randomUUID)()],
                        [(0, node_crypto_1.randomUUID)(), request.recordId],
                    ];
                    for (const [other, recordId] of pairs) {
                        const key = (0, node_crypto_1.randomUUID)();
                        keys.push(key);
                        await strict_1.default.rejects(world.invoke(local + '_issue', {
                            ...request,
                            recordId,
                            arguments: { ...request.arguments, companyId: other },
                        }, { idempotencyKey: key }), refused);
                    }
                    const receipts = await pool.query('SELECT 1 FROM platform.semantic_operation_receipts WHERE idempotency_key=ANY($1::uuid[])', [keys]);
                    strict_1.default.equal(receipts.rowCount, 0);
                }
                const events = (await history()).map((row) => ({
                    action: row.values[field('handback_action')],
                    date: row.values[field('handback_occurred')],
                    actor: row.values[field('handback_recorder')],
                }));
                strict_1.default.equal(events.length, 2);
                for (const [action, day] of [
                    ['issue', '01'],
                    ['return', '02'],
                ]) {
                    const event = events.find((e) => e.action === action);
                    strict_1.default.ok(event?.actor);
                    strict_1.default.equal(event.date.instant, '2026-11-' + day + 'T10:00:00.000Z');
                }
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
