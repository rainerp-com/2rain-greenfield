"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.field = exports.taskId = exports.shared = exports.keyless = exports.customer = void 0;
exports.importApplication = importApplication;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const reports_preceding_release_js_1 = require("./reports-preceding-release.js");
const without_stated_total_js_1 = require("./without-stated-total.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const ns = 'northstar.app:';
exports.customer = 'custom_customer_import';
exports.keyless = 'custom_delivery_note';
exports.shared = 'custom_shared_note';
const taskId = (local) => ns + 'surface.' + local + '_import';
exports.taskId = taskId;
const field = (local, key) => ns + 'field.' + local + '_' + key;
exports.field = field;
function importApplication({ isolateReader = false, 
/** More changes of the design, and more columns for the customers. */
also = [], columns = [], } = {}) {
    const composed = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_document_posting_js_1.withoutDocumentPosting)(isolateReader ? (0, without_stated_total_js_1.withoutCommerceReaders)(composed) : composed));
    const applied = (0, index_js_3.applyCustomizationPatches)(base, [
        {
            kind: 'addRecordType',
            label: 'Customer import',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Customer Code', type: 'text', unique: 'company' },
                { label: 'Trading Name', type: 'text', required: true },
            ],
        },
        {
            kind: 'addRecordType',
            label: 'Delivery note',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Description', type: 'text', required: true },
                { label: 'Destination', type: 'text', required: true },
            ],
        },
        {
            kind: 'addRecordType',
            label: 'Shared note',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Description', type: 'text', required: true }],
        },
        {
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: {
                kind: 'tenantRecordType',
                recordTypeId: ns + 'entity.' + exports.keyless,
            },
            fieldId: (0, exports.field)(exports.keyless, 'arrival'),
            label: 'Arrival',
            required: false,
            zoneSource: { kind: 'perRecordIana', version: 'v1' },
        },
        ...also,
    ].map((p) => index_js_3.CustomizationPatchSchema.parse(p)));
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    if (applied.status !== 'applied')
        throw new Error('invalid import fixture');
    const authored = applied.authored;
    const code = (0, exports.field)(exports.keyless, 'description');
    const name = (0, exports.field)(exports.keyless, 'destination');
    const operand = (fieldId) => ({
        kind: 'field',
        schemaVersion: 'v6',
        fieldId,
        select: 'value',
    });
    authored.formulaRules = [
        ...(authored.formulaRules ?? []),
        {
            kind: 'validationRule',
            schemaVersion: 'v6',
            ruleId: ns + 'validation.destination_differs_from_description',
            targetId: ns + 'entity.' + exports.keyless,
            boundOperationIds: [ns + 'operation.' + exports.keyless + '_create'],
            trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
            absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: 'Enter a destination different from the description.',
            fieldAnchors: [name],
            predicate: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'notEqual',
                left: operand(name),
                right: operand(code),
            },
        },
    ];
    const surfaces = authored.surfaces;
    for (const [local, fields] of [
        [exports.customer, ['customer_code', 'trading_name', ...columns]],
        [exports.shared, ['description']],
        [exports.keyless, ['description', 'destination', 'arrival']],
    ]) {
        const list = surfaces.find((s) => s.surfaceId === ns + 'surface.' + local + '_list');
        surfaces.push({
            ...list,
            archetype: 'task',
            list: undefined,
            surfaceRole: undefined,
            workspace: { membership: 'contextual' },
            label: 'Import ' + local,
            surfaceId: (0, exports.taskId)(local),
            slots: ['decision', 'scanInput', 'primaryAction'].map((slot, i) => ({
                kind: 'surfaceSlot',
                schemaVersion: 'v6',
                orderKey: i + 1,
                slot,
                slotId: ns + 'slot.' + local + '_import_' + i,
                content: list.slots[0].content,
            })),
            recordImport: {
                component: schemas_js_1.RECORD_IMPORT_COMPONENT,
                mode: 'create',
                entityId: ns + 'entity.' + local,
                operationId: ns + 'operation.' + local + '_create',
                fields: fields.map((f) => ({ fieldId: (0, exports.field)(local, f) })),
            },
        });
    }
    const definition = (0, index_js_1.normalizeApplicationPackage)(JSON.parse(JSON.stringify({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    })));
    const normalizedDefinitionBytes = Buffer.from((0, index_js_1.canonicalize)(definition));
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const approval = (0, reports_preceding_release_js_1.acknowledgementForBase)(base);
    const compiled = (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(bootstrap.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: definition.languageVersion,
            normalizationProfileVersion: definition.normalizationProfileVersion,
        },
    }, {
        ...approval,
        evaluatorBindings: [
            ...(approval.evaluatorBindings ?? []),
            ...applied.permissionBindings,
        ],
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v1',
        application: (0, index_js_3.serializeRelease)({ compiled, normalizedDefinitionBytes }),
        bootstrap: (0, index_js_3.serializeRelease)(bootstrap),
    };
}
