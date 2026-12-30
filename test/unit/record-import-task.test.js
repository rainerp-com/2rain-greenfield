"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const record_import_js_1 = require("../../packages/canonical-model/src/record-import.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const helpers_js_1 = require("../compiler/helpers.js");
const v4_definition_js_1 = require("../compiler/v4-definition.js");
const ns = 'northstar.modulefixture:';
function example() {
    const model = (0, v4_definition_js_1.adoptedScopedModule)();
    const surfaces = model.surfaces;
    const list = surfaces.find((s) => s.surfaceId === ns + 'surface.master_list');
    const recordImport = {
        component: schemas_js_1.RECORD_IMPORT_COMPONENT,
        mode: 'create',
        entityId: ns + 'entity.master',
        operationId: ns + 'operation.master_create',
        fields: [
            { fieldId: ns + 'field.master_number' },
            { fieldId: ns + 'field.master_name' },
        ],
    };
    const task = {
        kind: 'surfaceDefinition',
        schemaVersion: 'v6',
        archetype: 'task',
        label: 'Import records',
        surfaceId: ns + 'surface.master_import',
        module: list.module,
        dataSource: list.dataSource,
        statusRoles: [],
        slots: ['decision', 'scanInput', 'primaryAction'].map((slot, index) => ({
            kind: 'surfaceSlot',
            schemaVersion: 'v6',
            orderKey: index + 1,
            slot,
            slotId: ns + 'slot.master_import_' + index,
            content: list.slots[0].content,
        })),
        recordImport,
    };
    return { model: { ...model, surfaces: [...surfaces, task] }, task };
}
(0, node_test_1.default)('a released import Task binds the scalar Create and renders file, explicit mapping, findings and six-term confirmation', () => {
    const { model, task } = example();
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(model)));
    const manifest = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest);
    const target = schemas_js_1.ReleasedRecordImportSchema.parse(manifest.surfaces.find((s) => s.surfaceId === task.surfaceId)?.recordImport);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest)?.requiredRuntimeCapability.minimumVersion, record_import_js_1.RECORD_IMPORT_SURFACE_READER);
    strict_1.default.deepEqual(target.fields.map((f) => f.fieldId), task.recordImport.fields.map((f) => f.fieldId));
    strict_1.default.match((0, component_registry_js_1.renderRecordImportSlot)(target, 'North', { stage: 'file' }, 'scanInput'), /type="file"/);
    strict_1.default.match((0, component_registry_js_1.renderRecordImportSlot)(target, 'North', {
        stage: 'map',
        jobId: 'j',
        revision: 1,
        columns: [{ header: '<Code>', sample: '0.00' }],
    }, 'scanInput'), /&lt;Code&gt;.*0\.00.*Choose field.*Ignore column/s);
    const state = {
        stage: 'review',
        jobId: 'j',
        revision: 1,
        rows: [{ row: 2, outcome: 'refused', code: 'MODULE_UNIQUE_VIOLATION' }],
        terms: null,
    };
    strict_1.default.match((0, component_registry_js_1.renderRecordImportSlot)(target, 'North', state, 'scanInput'), />2<.*MODULE_UNIQUE_VIOLATION/s);
    strict_1.default.equal((0, component_registry_js_1.renderRecordImportSlot)(target, 'North', state, 'primaryAction'), '');
    const terms = {
        jobId: 'j',
        revision: 1,
        artifactSha256: 'a',
        mappingHash: 'b',
        rowCount: 3,
        rehearsalResultDigest: 'c',
    };
    const confirm = (0, component_registry_js_1.renderRecordImportSlot)(target, 'North', { ...state, rows: [], terms }, 'scanInput');
    for (const name of Object.keys(terms))
        strict_1.default.ok(confirm.includes('name="' + name + '"'));
    strict_1.default.match((0, component_registry_js_1.renderRecordImportSlot)(target, 'North', { ...state, rows: [], terms }, 'primaryAction'), /Confirm import/);
});
(0, node_test_1.default)('a declaration cannot bind a scalar from a different entity', () => {
    const { model, task } = example();
    task.recordImport.fields[0].fieldId = ns + 'field.master_role_kind';
    strict_1.default.throws(() => (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(model))), /distinct writable scalar/);
});
(0, node_test_1.default)('the installable release binds company-owned and tenant-shared imports', async () => {
    const { importApplication, customer, keyless, shared, taskId } = await import('../helpers/record-import-fixture.js');
    const { parseCompiledApplication } = await import('../../packages/postgres-provider/src/composed-application-runtime.js');
    const release = parseCompiledApplication(importApplication({ isolateReader: true }));
    const { recordImportCapabilities, RECORD_IMPORT_OPERATION_READER, RECORD_IMPORT_QUERY_READER, } = await import('../../packages/canonical-model/src/record-import.js');
    for (const [id, family, floor] of [
        [
            index_js_1.PROJECTION_FAMILY_IDS.operationCatalog,
            'operation',
            RECORD_IMPORT_OPERATION_READER,
        ],
        [index_js_1.PROJECTION_FAMILY_IDS.queryCatalog, 'query', RECORD_IMPORT_QUERY_READER],
    ]) {
        strict_1.default.equal(release.application.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === id)?.requiredRuntimeCapability.minimumVersion, floor);
        const catalog = (0, helpers_js_1.projectionPayload)(release.application.compiled, id);
        strict_1.default.deepEqual(catalog.recordImportCapabilities, recordImportCapabilities([taskId(customer), taskId(keyless), taskId(shared)].sort(), family));
    }
    const manifest = (0, helpers_js_1.projectionPayload)(release.application.compiled, index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest);
    const { operations } = (0, helpers_js_1.projectionPayload)(release.application.compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    for (const local of [customer, keyless, shared]) {
        const target = schemas_js_1.ReleasedRecordImportSchema.parse(manifest.surfaces.find((s) => s.surfaceId === taskId(local))
            ?.recordImport);
        strict_1.default.equal(target.ownership, local === shared ? 'tenantShared' : 'entityOwned');
        strict_1.default.ok(target.fields.length);
        const create = operations.find((o) => o.operationId === target.operationId);
        strict_1.default.ok(create?.importProvisional?.length);
        strict_1.default.doesNotThrow(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(create));
        strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
            ...create,
            importProvisional: [
                ...create.importProvisional,
                ['readBack', 'values', target.fields[0].fieldId],
            ],
        }), /Provisional import fields disagree/);
    }
});
(0, node_test_1.default)('a human confirmation binds all six typed terms, including every row result', async () => {
    const { submittedImportTerms, requireImportReview } = await import('../../packages/postgres-provider/src/record-import-decision.js');
    const form = {
        importAction: 'confirm',
        jobId: 'a1000000-0000-4000-8000-000000000001',
        revision: '2',
        rowCount: '3',
        artifactSha256: 'a'.repeat(64),
        mappingHash: 'b'.repeat(64),
        rehearsalResultDigest: 'c'.repeat(64),
    };
    const accepted = submittedImportTerms(form);
    requireImportReview(accepted, accepted);
    for (const [key, value] of Object.entries({
        jobId: 'a1000000-0000-4000-8000-000000000002',
        revision: '3',
        rowCount: '4',
        artifactSha256: '0'.repeat(64),
        mappingHash: '0'.repeat(64),
        rehearsalResultDigest: '0'.repeat(64),
    })) {
        strict_1.default.throws(() => requireImportReview(submittedImportTerms({ ...form, [key]: value }), accepted), /import.reviewChanged/);
    }
    strict_1.default.throws(() => submittedImportTerms({ ...form, revision: '02' }), /import.reviewChanged/);
    strict_1.default.throws(() => requireImportReview(accepted, null), /import.reviewChanged/);
});
(0, node_test_1.default)('import controls each identify one live production target', () => {
    const result = (0, node_child_process_1.spawnSync)(process.execPath, [
        'test/helpers/expected-red.mjs',
        'validate',
        '--manifest',
        'test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json',
    ], { encoding: 'utf8' });
    strict_1.default.equal(result.status, 0, result.stderr + result.stdout);
});
(0, node_test_1.default)('a column the program numbers itself is said to be left out, not ignored', () => {
    const state = {
        stage: 'map',
        jobId: 'job',
        revision: 1,
        columns: [
            { header: 'job NUMBER', sample: 'J-0007', choice: null },
            { header: 'Title', sample: 'Gate', choice: null },
        ],
    };
    const target = {
        label: 'Import jobs',
        ownership: 'entityOwned',
        fields: [],
    };
    const page = (0, component_registry_js_1.renderRecordImportSlot)(target, 'North', state, 'scanInput', [
        'Job number',
    ]);
    strict_1.default.match(page, /“job NUMBER” is given by the program when a record is saved\. What the file says there is not taken/u);
    strict_1.default.equal(page.match(/data-import-numbered/gu)?.length, 1);
    strict_1.default.doesNotMatch((0, component_registry_js_1.renderRecordImportSlot)(target, 'North', state, 'scanInput'), /data-import-numbered/u);
});
