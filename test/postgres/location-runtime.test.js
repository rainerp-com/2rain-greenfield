"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-183 (estimate 17 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/location/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const runtime_harness_js_1 = require("../fixtures/g2/location/runtime-harness.js");
const warehouseType = `${index_js_1.LOCATION_IDS.namespace}:option.warehouse`;
const storeType = `${index_js_1.LOCATION_IDS.namespace}:option.store`;
(0, node_test_1.default)('Location executes tenant code, resolver, lifecycle, and DTO contracts on real PostgreSQL', async () => {
    await (0, runtime_harness_js_1.withRealLocationRuntime)('location-walking-slice', async (runtime) => {
        strict_1.default.equal(await persistedLocationCount(runtime.adminPool, runtime, 'a'), 0, 'negative control requires a genuinely empty Location table');
        const initialList = await (0, runtime_harness_js_1.invokeLocationQuery)(runtime, runtime.views.a, 'location_list', { limit: 100 });
        strict_1.default.deepEqual(initialList.records, []);
        const locationId = (0, node_crypto_1.randomUUID)();
        const created = await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: locationId,
            values: locationValues('LOC-001', 'North Warehouse', warehouseType),
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        strict_1.default.ok(created.trust);
        strict_1.default.deepEqual(created.readBack?.values, locationValues('LOC-001', 'North Warehouse', warehouseType));
        strict_1.default.equal(await persistedLocationCount(runtime.adminPool, runtime, 'a'), 1);
        await assertPersistedLocation(runtime.adminPool, runtime, locationId, {
            archived: false,
            locationType: warehouseType,
            name: 'North Warehouse',
            revision: 1,
            code: 'LOC-001',
        });
        await assertLinkedTrust(runtime.adminPool, created.trust.invocationId);
        const tenantBLocationId = (0, node_crypto_1.randomUUID)();
        await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.b, 'location_create', {
            recordId: tenantBLocationId,
            values: locationValues('LOC-001', 'Tenant B location', storeType),
        });
        strict_1.default.equal(await persistedLocationCount(runtime.adminPool, runtime, 'b'), 1);
        strict_1.default.equal((await (0, runtime_harness_js_1.invokeLocationQuery)(runtime, runtime.views.a, 'location_get', {
            recordId: tenantBLocationId,
        })).outcome, 'not-found');
        await strict_1.default.rejects((0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: locationValues('loc-001', 'Duplicate code', warehouseType),
        }), (error) => assertTypedError(error, 'MODULE_UNIQUE_VIOLATION', index_js_1.LOCATION_IDS.fieldIds.code));
        strict_1.default.equal(await persistedLocationCount(runtime.adminPool, runtime, 'a'), 1);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [index_js_1.LOCATION_IDS.fieldIds.locationType]: warehouseType,
                [index_js_1.LOCATION_IDS.fieldIds.code]: 'LOC-BAD',
            },
        }), (error) => assertTypedError(error, 'MODULE_REQUIRED_FIELD_MISSING', index_js_1.LOCATION_IDS.fieldIds.name));
        strict_1.default.equal(await persistedLocationCount(runtime.adminPool, runtime, 'a'), 1);
        for (const code of ['LOC-002', 'LOC-003']) {
            await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: locationValues(code, 'North Annex', warehouseType),
            });
        }
        await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: locationValues('LOC-004', 'South Store', storeType),
        });
        await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: locationValues('LOC-005', 'LOC-004', warehouseType),
        });
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'LOC-001')).outcome, 'exact');
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'North Annex')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'South Store')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'LOC-004')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'Noth Anex')).outcome, 'ambiguous');
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'Missing location'))
            .outcome, 'not-found');
        strict_1.default.equal((await resolveLocation(runtime, runtime.views.a, 'Tenant B location'))
            .outcome, 'not-found');
        const updated = await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_update', {
            expectedRevision: 1,
            patch: {
                [index_js_1.LOCATION_IDS.fieldIds.locationType]: storeType,
            },
            recordId: locationId,
        });
        strict_1.default.equal(updated.readBack?.revision, 2);
        const archived = await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_archive', { expectedRevision: 2, recordId: locationId });
        strict_1.default.equal(archived.readBack?.archived, true);
        strict_1.default.equal(archived.readBack?.revision, 3);
        strict_1.default.equal((await (0, runtime_harness_js_1.invokeLocationQuery)(runtime, runtime.views.a, 'location_get', {
            recordId: locationId,
        })).outcome, 'not-found');
        strict_1.default.equal((await (0, runtime_harness_js_1.invokeLocationQuery)(runtime, runtime.views.a, 'location_get', {
            includeArchived: true,
            recordId: locationId,
        })).records[0]?.archived, true);
        await assertPersistedLocation(runtime.adminPool, runtime, locationId, {
            archived: true,
            locationType: storeType,
            name: 'North Warehouse',
            revision: 3,
            code: 'LOC-001',
        });
        const restored = await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_restore', { expectedRevision: 3, recordId: locationId });
        strict_1.default.equal(restored.readBack?.archived, false);
        strict_1.default.equal(restored.readBack?.revision, 4);
        const queryDto = (await (0, runtime_harness_js_1.invokeLocationQuery)(runtime, runtime.views.a, 'location_get', {
            recordId: locationId,
        })).records[0];
        strict_1.default.deepEqual(queryDto, restored.readBack);
        const agentQueryId = runtime.views.a.projections.agent.payload.queries.find((query) => query.queryId === `${index_js_1.LOCATION_IDS.namespace}:query.location_get`)?.queryId;
        strict_1.default.ok(agentQueryId);
        const agentDto = (await runtime.queryGateway.invoke(runtime.views.a, {
            arguments: { recordId: locationId },
            queryId: agentQueryId,
            schemaVersion: 'northstar.semantic-query-request/v1',
        })).records[0];
        strict_1.default.deepEqual(agentDto, queryDto);
        await assertPersistedLocation(runtime.adminPool, runtime, locationId, {
            archived: false,
            locationType: storeType,
            name: 'North Warehouse',
            revision: 4,
            code: 'LOC-001',
        });
    });
});
(0, node_test_1.default)('Location reuses an archived code while active uniqueness and restore conflicts stay closed', async () => {
    await (0, runtime_harness_js_1.withRealLocationRuntime)('location-archive-key-reuse', async (runtime) => {
        const archivedLocationId = (0, node_crypto_1.randomUUID)();
        await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: archivedLocationId,
            values: locationValues('WH-A', 'Original warehouse', warehouseType),
        });
        await strict_1.default.rejects((0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: locationValues('wh-a', 'Active duplicate', warehouseType),
        }), (error) => assertTypedError(error, 'MODULE_UNIQUE_VIOLATION', index_js_1.LOCATION_IDS.fieldIds.code));
        await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_archive', {
            expectedRevision: 1,
            recordId: archivedLocationId,
        });
        const replacementLocationId = (0, node_crypto_1.randomUUID)();
        const replacement = await (0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_create', {
            recordId: replacementLocationId,
            values: locationValues('wh-a', 'Replacement warehouse', warehouseType),
        });
        strict_1.default.equal(replacement.outcome, 'succeeded');
        strict_1.default.equal(await persistedLocationCount(runtime.adminPool, runtime, 'a'), 2);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokeLocationOperation)(runtime, runtime.views.a, 'location_restore', {
            expectedRevision: 2,
            recordId: archivedLocationId,
        }), (error) => assertTypedError(error, 'MODULE_UNIQUE_VIOLATION', index_js_1.LOCATION_IDS.fieldIds.code));
        await assertPersistedLocation(runtime.adminPool, runtime, archivedLocationId, {
            archived: true,
            locationType: warehouseType,
            name: 'Original warehouse',
            revision: 2,
            code: 'WH-A',
        });
        await assertPersistedLocation(runtime.adminPool, runtime, replacementLocationId, {
            archived: false,
            locationType: warehouseType,
            name: 'Replacement warehouse',
            revision: 1,
            code: 'wh-a',
        });
    });
});
function resolveLocation(runtime, view, text) {
    return (0, resolve_by_name_js_1.resolveByName)(runtime.queryGateway, view, {
        exactIdentifierFieldIds: [index_js_1.LOCATION_IDS.fieldIds.code],
        listQueryId: `${index_js_1.LOCATION_IDS.namespace}:query.location_list`,
        nameFieldIds: [index_js_1.LOCATION_IDS.fieldIds.name],
        resolveQueryId: `${index_js_1.LOCATION_IDS.namespace}:query.location_resolve`,
    }, text);
}
function locationValues(code, name, locationType) {
    return {
        [index_js_1.LOCATION_IDS.fieldIds.locationType]: locationType,
        [index_js_1.LOCATION_IDS.fieldIds.name]: name,
        [index_js_1.LOCATION_IDS.fieldIds.code]: code,
    };
}
async function persistedLocationCount(pool, runtime, scope) {
    const entity = locationStorage(runtime);
    const result = await pool.query(`SELECT count(*) AS count
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2`, [
        runtime_harness_js_1.LOCATION_TEST_SCOPE[scope].tenantId,
        runtime_harness_js_1.LOCATION_TEST_SCOPE[scope].environmentId,
    ]);
    return Number(result.rows[0]?.count ?? 0);
}
async function assertPersistedLocation(pool, runtime, recordId, expected) {
    const entity = locationStorage(runtime);
    const fieldColumn = (fieldId) => {
        const column = entity.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
        strict_1.default.ok(column, `missing storage column for ${fieldId}`);
        return column.physicalName;
    };
    const result = await pool.query(`SELECT ${quoted(entity.archive.archivedAtColumn)} IS NOT NULL AS archived,
            ${quoted(fieldColumn(index_js_1.LOCATION_IDS.fieldIds.locationType))} AS "locationType",
            ${quoted(fieldColumn(index_js_1.LOCATION_IDS.fieldIds.name))} AS name,
            ${quoted(entity.optimisticRevision.column)} AS revision,
            ${quoted(fieldColumn(index_js_1.LOCATION_IDS.fieldIds.code))} AS code
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(entity.recordIdentity.column)} = $3`, [
        runtime_harness_js_1.LOCATION_TEST_SCOPE.a.tenantId,
        runtime_harness_js_1.LOCATION_TEST_SCOPE.a.environmentId,
        recordId,
    ]);
    strict_1.default.equal(result.rowCount, 1, 'persisted location subject is absent');
    strict_1.default.deepEqual({ ...result.rows[0], revision: Number(result.rows[0]?.revision) }, expected);
}
function locationStorage(runtime) {
    const entity = runtime.storage.entities.find((candidate) => candidate.entityId === index_js_1.LOCATION_IDS.entityIds.location);
    strict_1.default.ok(entity, 'compiled Location location storage is absent');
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
