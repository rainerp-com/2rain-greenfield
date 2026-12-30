"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-178 (estimate 33 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/catalog/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const runtime_harness_js_1 = require("../fixtures/g2/catalog/runtime-harness.js");
(0, node_test_1.default)('Catalog executes tenant SKU, resolver, lifecycle, and DTO contracts on real PostgreSQL', async () => {
    await (0, runtime_harness_js_1.withRealCatalogRuntime)('catalog-walking-slice', async (runtime) => {
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'a'), 0, 'negative control requires a genuinely empty Catalog table');
        const initialList = await (0, runtime_harness_js_1.invokeCatalogQuery)(runtime, runtime.views.a, 'item_list', { limit: 100 });
        strict_1.default.deepEqual(initialList.records, []);
        const itemId = (0, node_crypto_1.randomUUID)();
        const created = await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
            recordId: itemId,
            values: itemValues('SKU-001', 'Galvanized bolt', 'M8 hex-head fastener', 'EA'),
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        strict_1.default.ok(created.trust);
        strict_1.default.deepEqual(created.readBack?.values, itemValues('SKU-001', 'Galvanized bolt', 'M8 hex-head fastener', 'EA'));
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'a'), 1);
        await assertPersistedItem(runtime.adminPool, runtime, itemId, {
            archived: false,
            baseUnit: 'EA',
            description: 'M8 hex-head fastener',
            name: 'Galvanized bolt',
            revision: 1,
            sku: 'SKU-001',
        });
        await assertLinkedTrust(runtime.adminPool, created.trust.invocationId);
        const tenantBItemId = (0, node_crypto_1.randomUUID)();
        await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.b, 'item_create', {
            recordId: tenantBItemId,
            values: itemValues('SKU-001', 'Tenant B item', 'isolated', 'EA'),
        });
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'b'), 1);
        strict_1.default.equal((await (0, runtime_harness_js_1.invokeCatalogQuery)(runtime, runtime.views.a, 'item_get', {
            recordId: tenantBItemId,
        })).outcome, 'not-found');
        await strict_1.default.rejects((0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: itemValues('sku-001', 'Duplicate SKU', 'must not persist', 'EA'),
        }), (error) => assertTypedError(error, 'MODULE_UNIQUE_VIOLATION', index_js_1.CATALOG_IDS.fieldIds.sku));
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'a'), 1);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [index_js_1.CATALOG_IDS.fieldIds.baseUnit]: 'EA',
                [index_js_1.CATALOG_IDS.fieldIds.description]: 'missing required name',
                [index_js_1.CATALOG_IDS.fieldIds.sku]: 'SKU-BAD',
            },
        }), (error) => assertTypedError(error, 'MODULE_REQUIRED_FIELD_MISSING', index_js_1.CATALOG_IDS.fieldIds.name));
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'a'), 1);
        for (const sku of ['SKU-002', 'SKU-003']) {
            await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: itemValues(sku, 'Workshop gloves', 'advisory duplicate', 'EA'),
            });
        }
        await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: itemValues('SKU-004', 'Safety glasses', 'eye protection', 'EA'),
        });
        await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: itemValues('SKU-005', 'SKU-004', 'authority collision', 'EA'),
        });
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'SKU-001')).outcome, 'exact');
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'Workshop gloves')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'Safety glasses')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'SKU-004')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'Saftey glases')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'Missing item')).outcome, 'not-found');
        strict_1.default.equal((await resolveItem(runtime, runtime.views.a, 'Tenant B item')).outcome, 'not-found');
        const updated = await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_update', {
            expectedRevision: 1,
            patch: {
                [index_js_1.CATALOG_IDS.fieldIds.description]: 'M8 galvanized hex-head bolt',
            },
            recordId: itemId,
        });
        strict_1.default.equal(updated.readBack?.revision, 2);
        const archived = await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_archive', { expectedRevision: 2, recordId: itemId });
        strict_1.default.equal(archived.readBack?.archived, true);
        strict_1.default.equal(archived.readBack?.revision, 3);
        strict_1.default.equal((await (0, runtime_harness_js_1.invokeCatalogQuery)(runtime, runtime.views.a, 'item_get', {
            recordId: itemId,
        })).outcome, 'not-found');
        strict_1.default.equal((await (0, runtime_harness_js_1.invokeCatalogQuery)(runtime, runtime.views.a, 'item_get', {
            includeArchived: true,
            recordId: itemId,
        })).records[0]?.archived, true);
        await assertPersistedItem(runtime.adminPool, runtime, itemId, {
            archived: true,
            baseUnit: 'EA',
            description: 'M8 galvanized hex-head bolt',
            name: 'Galvanized bolt',
            revision: 3,
            sku: 'SKU-001',
        });
        const restored = await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_restore', { expectedRevision: 3, recordId: itemId });
        strict_1.default.equal(restored.readBack?.archived, false);
        strict_1.default.equal(restored.readBack?.revision, 4);
        const queryDto = (await (0, runtime_harness_js_1.invokeCatalogQuery)(runtime, runtime.views.a, 'item_get', {
            recordId: itemId,
        })).records[0];
        strict_1.default.deepEqual(queryDto, restored.readBack);
        const agentQueryId = runtime.views.a.projections.agent.payload.queries.find((query) => query.queryId === `${index_js_1.CATALOG_IDS.namespace}:query.item_get`)?.queryId;
        strict_1.default.ok(agentQueryId);
        const agentDto = (await runtime.queryGateway.invoke(runtime.views.a, {
            arguments: { recordId: itemId },
            queryId: agentQueryId,
            schemaVersion: 'northstar.semantic-query-request/v1',
        })).records[0];
        strict_1.default.deepEqual(agentDto, queryDto);
        await assertPersistedItem(runtime.adminPool, runtime, itemId, {
            archived: false,
            baseUnit: 'EA',
            description: 'M8 galvanized hex-head bolt',
            name: 'Galvanized bolt',
            revision: 4,
            sku: 'SKU-001',
        });
    });
});
function resolveItem(runtime, view, text) {
    return (0, resolve_by_name_js_1.resolveByName)(runtime.queryGateway, view, {
        exactIdentifierFieldIds: [index_js_1.CATALOG_IDS.fieldIds.sku],
        listQueryId: `${index_js_1.CATALOG_IDS.namespace}:query.item_list`,
        nameFieldIds: [index_js_1.CATALOG_IDS.fieldIds.name],
        resolveQueryId: `${index_js_1.CATALOG_IDS.namespace}:query.item_resolve`,
    }, text);
}
(0, node_test_1.default)('UX-FORM-QUIET: the runtime create path refuses a blank required text field for every caller', async () => {
    await (0, runtime_harness_js_1.withRealCatalogRuntime)('catalog-blank-required-text', async (runtime) => {
        for (const [field, blank] of [
            [index_js_1.CATALOG_IDS.fieldIds.name, ''],
            [index_js_1.CATALOG_IDS.fieldIds.name, '   '],
            [index_js_1.CATALOG_IDS.fieldIds.sku, ''],
        ]) {
            await strict_1.default.rejects((0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    ...itemValues('SKU-BLANK', 'Named', 'optional text', 'EA'),
                    [field]: blank,
                },
            }), (error) => assertTypedError(error, 'MODULE_REQUIRED_FIELD_MISSING', field), `${field} ${JSON.stringify(blank)}`);
        }
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'a'), 0);
        // An optional text field may still be stated as blank.
        const created = await (0, runtime_harness_js_1.invokeCatalogOperation)(runtime, runtime.views.a, 'item_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: itemValues('SKU-OK', 'Named', '', 'EA'),
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        strict_1.default.equal(await persistedItemCount(runtime.adminPool, runtime, 'a'), 1);
    });
});
function itemValues(sku, name, description, baseUnit) {
    return {
        [index_js_1.CATALOG_IDS.fieldIds.baseUnit]: baseUnit,
        [index_js_1.CATALOG_IDS.fieldIds.description]: description,
        [index_js_1.CATALOG_IDS.fieldIds.name]: name,
        [index_js_1.CATALOG_IDS.fieldIds.sku]: sku,
    };
}
async function persistedItemCount(pool, runtime, scope) {
    const entity = itemStorage(runtime);
    const result = await pool.query(`SELECT count(*) AS count
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2`, [
        runtime_harness_js_1.CATALOG_TEST_SCOPE[scope].tenantId,
        runtime_harness_js_1.CATALOG_TEST_SCOPE[scope].environmentId,
    ]);
    return Number(result.rows[0]?.count ?? 0);
}
async function assertPersistedItem(pool, runtime, recordId, expected) {
    const entity = itemStorage(runtime);
    const fieldColumn = (fieldId) => {
        const column = entity.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
        strict_1.default.ok(column, `missing storage column for ${fieldId}`);
        return column.physicalName;
    };
    const result = await pool.query(`SELECT ${quoted(entity.archive.archivedAtColumn)} IS NOT NULL AS archived,
            ${quoted(fieldColumn(index_js_1.CATALOG_IDS.fieldIds.baseUnit))} AS "baseUnit",
            ${quoted(fieldColumn(index_js_1.CATALOG_IDS.fieldIds.description))} AS description,
            ${quoted(fieldColumn(index_js_1.CATALOG_IDS.fieldIds.name))} AS name,
            ${quoted(entity.optimisticRevision.column)} AS revision,
            ${quoted(fieldColumn(index_js_1.CATALOG_IDS.fieldIds.sku))} AS sku
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(entity.recordIdentity.column)} = $3`, [
        runtime_harness_js_1.CATALOG_TEST_SCOPE.a.tenantId,
        runtime_harness_js_1.CATALOG_TEST_SCOPE.a.environmentId,
        recordId,
    ]);
    strict_1.default.equal(result.rowCount, 1, 'persisted item subject is absent');
    strict_1.default.deepEqual({ ...result.rows[0], revision: Number(result.rows[0]?.revision) }, expected);
}
function itemStorage(runtime) {
    const entity = runtime.storage.entities.find((candidate) => candidate.entityId === index_js_1.CATALOG_IDS.entityIds.item);
    strict_1.default.ok(entity, 'compiled Catalog item storage is absent');
    return entity;
}
async function assertLinkedTrust(pool, invocationId) {
    const result = await pool.query(`SELECT count(*) AS count
       FROM platform.trust_action_invocations AS invocation
       JOIN platform.trust_business_change_documents AS change
         ON change.tenant_id = invocation.tenant_id
        AND change.environment_id = invocation.environment_id
        AND change.invocation_id = invocation.invocation_id
       JOIN platform.trust_domain_events AS event
         ON event.tenant_id = invocation.tenant_id
        AND event.environment_id = invocation.environment_id
        AND event.invocation_id = invocation.invocation_id
       JOIN platform.trust_outbox AS outbox
         ON outbox.tenant_id = invocation.tenant_id
        AND outbox.environment_id = invocation.environment_id
        AND outbox.invocation_id = invocation.invocation_id
      WHERE invocation.invocation_id = $1`, [invocationId]);
    strict_1.default.equal(result.rows[0]?.count, '1');
}
function assertTypedError(error, code, subjectId) {
    strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
    strict_1.default.equal(error.code, code);
    strict_1.default.equal(error.subjectId, subjectId);
    strict_1.default.doesNotMatch(JSON.stringify({ code: error.code, message: error.message, subjectId }), /north_star_module|nsm_[ctik]_|storageClass/);
    return true;
}
function quoted(value) {
    return `"${value.replaceAll('"', '""')}"`;
}
