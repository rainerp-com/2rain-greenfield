"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EQUIPMENT = exports.equipment = exports.migrationsDirectory = exports.compiledApplication = exports.firstPartyAuthored = exports.authoredPath = void 0;
exports.activeReleaseId = activeReleaseId;
exports.startRuntime = startRuntime;
exports.listEquipment = listEquipment;
exports.createEquipment = createEquipment;
exports.pointerFence = pointerFence;
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
exports.firstPartyAuthored = JSON.parse((0, node_fs_1.readFileSync)(exports.authoredPath, 'utf8'));
exports.compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
exports.migrationsDirectory = (0, node_path_1.resolve)('db/migrations');
exports.equipment = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/api/scripts/examples/equipment.json'), 'utf8'));
async function activeReleaseId(pool, tenantId) {
    const result = await pool.query('SELECT release_id FROM platform.active_release_pointers WHERE tenant_id = $1', [tenantId]);
    return result.rows[0]?.release_id ?? null;
}
exports.EQUIPMENT = Object.freeze({
    create: 'northstar.app:operation.custom_equipment_create',
    list: 'northstar.app:query.custom_equipment_list',
    name: 'northstar.app:field.custom_equipment_name',
    purchaseDate: 'northstar.app:field.custom_equipment_purchase_date',
    serial: 'northstar.app:field.custom_equipment_serial_number',
    status: 'northstar.app:field.custom_equipment_status',
    inService: 'northstar.app:option.custom_equipment_status_in_service',
});
function startRuntime(databaseUrl, slug, inputs = { compiledApplication: exports.compiledApplication }) {
    return (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        // G13 fix round 4: this fixture deployment configures no query policy
        // narrowing, and says so; a composition left unconfigured fails closed.
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
        ],
        ...inputs,
        databaseUrl,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        migrationsDirectory: exports.migrationsDirectory,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        tenantSlug: slug,
    });
}
function listEquipment(runtime) {
    return runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.queryGateway.invoke(view, {
        arguments: {
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                relationLabels: [],
                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
            },
        },
        queryId: exports.EQUIPMENT.list,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }));
}
function createEquipment(runtime, recordId) {
    return runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId,
            values: {
                [exports.EQUIPMENT.name]: 'Forklift 3',
                [exports.EQUIPMENT.serial]: 'FL-0003',
                [exports.EQUIPMENT.purchaseDate]: '2026-11-01',
                [exports.EQUIPMENT.status]: exports.EQUIPMENT.inService,
            },
        },
        operationId: exports.EQUIPMENT.create,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
}
async function pointerFence(pool, tenantId) {
    const result = await pool.query('SELECT fence::text AS fence, release_id FROM platform.active_release_pointers WHERE tenant_id = $1', [tenantId]);
    return `${result.rows[0].release_id}@${result.rows[0].fence}`;
}
