"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.custodySources = void 0;
exports.custodyFixture = custodyFixture;
exports.custodyApplication = custodyApplication;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const custody_js_1 = require("../../packages/canonical-model/src/custody.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const ns = 'northstar.app:';
const id = (prefix, local) => ns + prefix + '.custom_' + local;
const entity = (name) => id('entity', name);
const field = (name, label) => id('field', name + '_' + label);
const relation = (name, label) => id('relation', name + '_' + label);
const query = (name) => id('query', name + '_get');
exports.custodySources = [
    {
        name: 'dispatch',
        header: 'dispatch',
        count: 'units',
        date: 'handover',
        holder: 'recipient',
        kind: 'article',
        direction: 'out',
    },
    {
        name: 'intake_detail',
        header: 'waybill',
        count: 'pieces',
        date: 'arrival',
        holder: 'carrier',
        kind: 'fixture',
        direction: 'in',
    },
];
function custodyFixture() {
    const type = (label, fields) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields,
    });
    const text = (label) => ({ label, type: 'text' });
    const link = (name, label, target) => ({
        kind: 'addLink',
        entity: entity(name),
        label,
        target: entity(target),
    });
    const point = (name, label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(name) },
        fieldId: field(name, label),
        label,
        required: false,
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    });
    const lifecycle = (name) => ({
        kind: 'declareLifecycle',
        entity: entity(name),
        initial: 'Ready',
        states: [{ label: 'Ready' }, { label: 'Closed' }],
        transitions: [{ label: 'Close', from: 'Ready', to: 'Closed' }],
    });
    const patches = [
        type('Partner', [text('Name')]),
        type('Rack kind', [text('Measure')]),
        type('Holding', [text('Direction')]),
        type('Handback', [
            text('Action'),
            { label: 'Delta', type: 'decimal', scale: 0, required: true },
            text('Recorder'),
            text('Source'),
            text('Detail'),
            text('Issue'),
        ]),
        link('holding', 'Holder', 'partner'),
        link('holding', 'Kind', 'rack_kind'),
        link('handback', 'Holding', 'holding'),
        point('handback', 'occurred'),
        type('Waybill', [text('Name')]),
        lifecycle('waybill'),
    ];
    for (const x of exports.custodySources) {
        patches.push(type(x.name.replaceAll('_', ' '), [
            text('Name'),
            { label: x.count, type: 'number' },
            text('Explanation'),
        ]), link(x.header, x.holder, 'partner'), link(x.name, x.kind, 'rack_kind'), link(x.name, 'Lot', 'handback'), point(x.name, x.date));
        if (x.header === x.name)
            patches.push(lifecycle(x.name));
        else
            patches.push(link(x.name, 'Waybill', 'waybill'));
    }
    const base = (0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const result = customization.applyCustomizationPatches(base, patches.map((p) => customization.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    const a = result.authored;
    const child = (id) => {
        const r = a.relations.find((v) => v.relationId === id);
        r.ownership = 'parentScopedChild';
        r.required = true;
        const source = a.entities.find((e) => e.entityId === r.sourceEntity.targetId);
        const parent = a.entities.find((e) => e.entityId === r.targetEntity.targetId);
        for (const item of [...a.queries, ...a.surfaces, ...a.operations]) {
            if (item.module?.targetId === source.module.targetId)
                item.module = parent.module;
        }
        source.module = parent.module;
        source.orderKey = parent.orderKey + 1;
        for (const surface of a.surfaces) {
            if (surface.list)
                surface.list.columns = surface.list.columns.filter((col) => col.field !== id);
            if (surface.composition)
                surface.composition.fields = surface.composition.fields.filter((col) => col.field !== id);
        }
    };
    child(relation('handback', 'holding'));
    child(relation('intake_detail', 'waybill'));
    const detail = a.surfaces.find((surface) => surface.surfaceId === id('surface', 'holding_detail'));
    detail.composition.fields.push({
        columnId: id('column', 'holding_outstanding'),
        label: 'Outstanding',
        field: field('holding', 'balance'),
        orderKey: Math.max(0, ...detail.composition.fields.map((c) => c.orderKey)) + 10,
    });
    detail.composition.children.push({
        columns: ['occurred', 'action', 'delta', 'recorder'].map((label, index) => ({
            columnId: id('column', 'handback_history_' + label),
            field: field('handback', label),
            label,
            orderKey: (index + 1) * 10,
        })),
        datasetId: id('dataset', 'handback_history'),
        label: 'Dated history',
        orderKey: 10,
        parent: {
            relationId: relation('handback', 'holding'),
            value: { source: 'record', field: 'recordId' },
            ownership: 'parentScopedChild',
        },
        presentation: { selection: 'none', compact: 'scrollTable' },
        query: {
            kind: 'queryReference',
            schemaVersion: 'v6',
            targetId: id('query', 'handback_list'),
        },
        sort: [{ fieldId: field('handback', 'occurred'), direction: 'ascending' }],
    });
    a.rollups = [
        ...(a.rollups ?? []),
        {
            schemaVersion: 'v6',
            fieldId: field('holding', 'balance'),
            entityId: entity('holding'),
            label: 'Outstanding',
            relationId: relation('handback', 'holding'),
            operator: 'sum',
            aggregandFieldId: field('handback', 'delta'),
            maximumLines: 100,
            materialize: 'onRead',
        },
    ];
    a.operations = a.operations.filter((o) => ![entity('handback'), entity('holding')].includes(o.effect.entity?.targetId));
    for (const name of ['holding', 'handback']) {
        const assertion = a.assertions.find((item) => item.invocation.query?.targetId === query(name));
        assertion.invocation.query.targetId = id('query', name + '_list');
        assertion.evidenceKinds = ['provider'];
    }
    const protectedOps = new Set(['holding', 'handback'].flatMap((n) => ['create', 'update', 'archive', 'restore'].map((v) => id('operation', n + '_' + v))));
    for (const surface of a.surfaces) {
        if (Array.isArray(surface.operationBindings))
            surface.operationBindings = surface.operationBindings.filter((o) => !protectedOps.has(o.operation?.targetId));
    }
    for (const x of exports.custodySources) {
        const operand = (source, n, target) => ({
            relationId: relation(source, n),
            queryId: query(target),
        });
        for (const action of ['issue', 'return', 'forfeit']) {
            const binding = {
                bindingVersion: 'custody/v1',
                parentLock: 'forNoKeyUpdate',
                action,
                direction: x.direction,
                recordQueryId: query(x.name),
                ...(x.header !== x.name && {
                    parent: operand(x.name, 'waybill', x.header),
                }),
                eligibleState: {
                    fieldId: ns + 'derived_state_field.machine.custom_' + x.header,
                    value: id('state', x.header + '_ready'),
                },
                holder: operand(x.header, x.holder, 'partner'),
                obligor: operand(x.header, x.holder, 'partner'),
                kind: operand(x.name, x.kind, 'rack_kind'),
                ...(action !== 'issue' && { lot: operand(x.name, 'lot', 'handback') }),
                quantityFieldId: field(x.name, x.count),
                effectiveFieldId: field(x.name, x.date),
                ...(action === 'forfeit' && {
                    reasonFieldId: field(x.name, 'explanation'),
                }),
                countUnitFieldId: field('rack_kind', 'measure'),
                position: {
                    entityId: entity('holding'),
                    queryId: query('holding'),
                    listQueryId: id('query', 'holding_list'),
                    holderRelationId: relation('holding', 'holder'),
                    kindRelationId: relation('holding', 'kind'),
                    directionFieldId: field('holding', 'direction'),
                },
                event: {
                    entityId: entity('handback'),
                    positionRelationId: relation('handback', 'holding'),
                    deltaFieldId: field('handback', 'delta'),
                    actionFieldId: field('handback', 'action'),
                    dateFieldId: field('handback', 'occurred'),
                    actorFieldId: field('handback', 'recorder'),
                    sourceFieldId: field('handback', 'source'),
                    lineFieldId: field('handback', 'detail'),
                    lotFieldId: field('handback', 'issue'),
                },
                aggregateFieldId: field('holding', 'balance'),
                maximumLines: 100,
            };
            const base = a.operations.find((o) => o.operationId === id('operation', x.name + '_update'));
            a.operations.push({
                ...base,
                operationId: id('operation', x.name + '_' + action),
                effect: {
                    kind: 'registeredCapabilityEffect',
                    schemaVersion: 'v6',
                    capability: {
                        kind: 'capabilityReference',
                        schemaVersion: 'v6',
                        targetId: custody_js_1.CUSTODY_CAPABILITY,
                    },
                },
                confirmation: 'humanRequired',
                tier: 'o1',
                custody: binding,
            });
        }
    }
    a.capabilityRequirements.push({
        capabilityId: custody_js_1.CUSTODY_CAPABILITY,
        capabilityVersion: 1,
        declaredEffects: ['recordMutation'],
        kind: 'capabilityRequirement',
        requiredProjections: [
            'storage',
            'policy',
            'query',
            'operation',
            'surface',
            'agent',
            'reporting',
            'verification',
        ],
        schemaVersion: 'v6',
        supportStatus: 'supported',
    });
    return { authored: a, bindings: result.permissionBindings };
}
function custodyApplication() {
    const { authored, bindings } = custodyFixture();
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v1',
        bootstrap: customization.serializeRelease(bootstrap),
        application: customization.serializeRelease({
            compiled,
            normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
                ...authored,
                package: { ...authored.package, provenance: 'firstParty' },
            }))),
        }),
    };
}
