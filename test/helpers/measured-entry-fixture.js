"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fixedEntryFields = exports.visit = exports.cut = void 0;
exports.measuredFixture = measuredFixture;
exports.measuredTemplateFixture = measuredTemplateFixture;
exports.measuredLineFillFixture = measuredLineFillFixture;
exports.fixedEntry = fixedEntry;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const line_fill_fixture_js_1 = require("./line-fill-fixture.js");
const id = (kind, local) => 'northstar.app:' + kind + '.custom_' + local;
const record = (local) => id('entity', local);
const field = (local, label) => id('field', local + '_' + label.toLowerCase().replaceAll(' ', '_'));
const text = (label, required = false) => ({
    label,
    type: 'text',
    required,
});
const decimal = (label, scale, required = false) => ({
    label,
    type: 'decimal',
    scale,
    required,
});
const unit = 'measure', rule = 'ratio', owner = 'specification';
const catalogue = (local) => ({
    entityId: record(local),
    queryId: id('query', local + '_list'),
});
const relation = (local) => id('relation', local);
function group(local, labels) {
    const f = (label) => field(local, label);
    const [dest, entered, code, frozen] = labels;
    return {
        entityId: record(local),
        fieldId: f(dest),
        enteredFieldId: f(entered),
        enteredCodeId: f(code),
        baseCodeId: f(frozen),
        evidence: {
            numerator: f('Top'),
            denominator: f('Bottom'),
            direction: f('Orientation'),
            sourceId: f('Origin'),
            revision: f('Edition'),
            ownerId: f('Subject'),
            companyId: f('Company stamp'),
            enteredPlaces: f('Input places'),
            basePlaces: f('Stored places'),
        },
        unit: {
            ...catalogue(unit),
            codeId: field(unit, 'Symbol'),
            placesId: field(unit, 'Places'),
            labelId: field(unit, 'Caption'),
        },
        conversion: {
            ...catalogue(rule),
            fromRelationId: relation('ratio_left'),
            toRelationId: relation('ratio_right'),
            numeratorId: field(rule, 'Multiplier'),
            denominatorId: field(rule, 'Divisor'),
            ownerRelationId: relation('ratio_scope'),
        },
        owner: {
            ...catalogue(owner),
            relationId: relation(local + '_spec'),
            baseCodeId: field(owner, 'Basis'),
        },
    };
}
const cuts = ['Length', 'Cut count', 'Cut symbol', 'Length basis'];
const visits = ['Volume', 'Meter reading', 'Meter symbol', 'Fluid basis'];
const evidenceFields = [
    'Top',
    'Bottom',
    'Orientation',
    'Origin',
    'Edition',
    'Subject',
    'Company stamp',
    'Input places',
    'Stored places',
];
exports.cut = group('cut_ticket', cuts), exports.visit = group('pump_visit', visits);
function measuredFixture(baseOnlyHistory = false, base) {
    const patches = [];
    const type = (label, shared, fields) => patches.push({
        kind: 'addRecordType',
        label,
        companyOwnership: shared ? 'tenantShared' : 'entityOwned',
        fields,
    });
    type('Measure', true, [
        text('Symbol', true),
        text('Caption', true),
        { label: 'Places', type: 'number', required: true },
    ]);
    type('Ratio', false, [
        text('Name'),
        decimal('Multiplier', 0, true),
        decimal('Divisor', 0, true),
    ]);
    type('Specification', false, [text('Name'), text('Basis', true)]);
    for (const [label, cols] of [
        ['Cut ticket', cuts],
        ['Pump visit', visits],
    ]) {
        type(label, false, [
            text('Name'),
            decimal(cols[0], 9, true),
            ...(baseOnlyHistory
                ? []
                : [
                    decimal(cols[1], 9),
                    text(cols[2]),
                    text(cols[3]),
                    ...evidenceFields.map((s) => text(s)),
                ]),
        ]);
    }
    const result = (0, index_js_1.applyCustomizationPatches)(base ??
        (0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))), patches.map((p) => index_js_1.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    for (const f of authored.fields)
        if (f.fieldId === exports.cut.fieldId || f.fieldId === exports.cut.enteredFieldId) {
            f.fieldType.precision = 38;
            f.fieldType.scale = 18;
        }
    const code = authored.fields.find((f) => f.fieldId === exports.cut.unit.codeId);
    code.businessKey = 'tenantEnvironmentCaseInsensitiveUnique';
    authored.createOnlyFields = [
        {
            schemaVersion: 'v6',
            entityId: exports.cut.unit.entityId,
            fieldId: exports.cut.unit.codeId,
        },
    ];
    const ref = (targetId) => ({
        schemaVersion: 'v6',
        kind: 'entityReference',
        targetId,
    });
    const relate = (relationId, src, dst, required) => authored.relations.push({
        schemaVersion: 'v6',
        kind: 'relationDefinition',
        relationId,
        orderKey: authored.relations.length * 10 + 10,
        cardinality: 'manyToOne',
        ownership: 'reference',
        archiveBehavior: 'retainReference',
        joinEligibility: 'query',
        sourceEntity: ref(src),
        targetEntity: ref(dst),
        required,
    });
    const c = exports.cut.conversion;
    relate(c.fromRelationId, c.entityId, exports.cut.unit.entityId, true);
    relate(c.toRelationId, c.entityId, exports.cut.unit.entityId, true);
    relate(c.ownerRelationId, c.entityId, exports.cut.owner.entityId, false);
    for (const b of [exports.cut, exports.visit])
        relate(b.owner.relationId, b.entityId, b.owner.entityId, true);
    if (!baseOnlyHistory)
        authored.quantityEntries = [exports.cut, exports.visit];
    return { authored, bindings: result.permissionBindings };
}
// A document line takes its base from the header designated by its parent link.
function measuredTemplateFixture() {
    const { authored } = measuredFixture();
    const labels = ['Volume', 'Meter reading', 'Meter symbol', 'Fluid basis'];
    const entry = group('specification_lines', labels);
    entry.owner.relationId = relation('specification_lines_parent');
    const lines = (0, index_js_1.applyCustomizationPatches)(authored, [
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addLineTable',
            entity: entry.owner.entityId,
            label: 'Readings',
            fields: [
                text('Name'),
                decimal(labels[0], 9),
                decimal(labels[1], 9),
                text(labels[2]),
                text(labels[3]),
                ...evidenceFields.map((s) => text(s)),
            ],
        }),
    ]);
    strict_1.default.ok(lines.status === 'applied', JSON.stringify(lines));
    const result = lines.authored;
    result.quantityEntries = [entry];
    return {
        authored: result,
        bindings: lines.permissionBindings,
        entry,
    };
}
function measuredLineFillFixture(fields) {
    const entries = fields.map(({ entity, quantity }) => group(entity, [quantity, 'Entered amount', 'Entered unit', 'Base code']));
    const lineFill = (0, line_fill_fixture_js_1.fillFixture)(false, {}, entries.flatMap(({ entityId }) => [
        decimal('Entered amount', 2),
        text('Entered unit'),
        text('Base code'),
        ...evidenceFields.map((label) => text(label)),
    ].map((field) => ({ kind: 'addField', entity: entityId, field }))));
    const { authored, bindings } = measuredFixture(true, lineFill.authored);
    authored.quantityEntries = entries.map((entry, index) => {
        delete entry.owner;
        delete entry.conversion.ownerRelationId;
        entry.fixed = {
            unitId: authored.capabilityRequirements[0].capabilityId,
            code: fields[index].unit,
        };
        return entry;
    });
    return { authored, bindings };
}
/**
 * CALCULATIONS-JOINT-1: the fields of a quantity entry on an owner-built type
 * (its record or its line table, by `local` ID part), and the entry itself,
 * converted to one fixed base unit (no owner record names the base).
 */
const fixedEntryFields = () => [
    decimal(visits[0], 9),
    decimal(visits[1], 9),
    text(visits[2]),
    text(visits[3]),
    ...evidenceFields.map((label) => text(label)),
];
exports.fixedEntryFields = fixedEntryFields;
function fixedEntry(authored, local, code) {
    const entry = group(local, visits);
    delete entry.owner;
    delete entry.conversion.ownerRelationId;
    entry.fixed = {
        unitId: authored.capabilityRequirements[0].capabilityId,
        code,
    };
    return entry;
}
