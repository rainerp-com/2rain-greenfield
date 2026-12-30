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
/**
 * CUSTOMIZE-6 slice 2: decimal, money, quantity, long-text and currency fields
 * on tenant LINE TABLES, with line money whose currency is fixed, stored on
 * the line, or stored on the line's header (read through the parent link).
 * Each refusal names the one check whose removal reds it (rule 8; the
 * record and test/evidence/CUSTOMIZE-6-s2.expected-red.json list them).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const calculated_display_bindings_js_1 = require("../../packages/canonical-model/src/calculated-display-bindings.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const formula_validation_plan_js_1 = require("../../packages/compiler/src/formula-validation-plan.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logical_field_admission_js_1 = require("../../packages/postgres-provider/src/logical-field-admission.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const editor_controls_js_1 = require("../../apps/web/src/editor-controls.js");
const document_editor_js_1 = require("../../apps/web/src/document-editor.js");
const { authored: base, release } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
const acknowledgement = (0, reports_preceding_release_js_1.acknowledgementForBase)(base);
const NS = 'northstar.app';
const order = `${NS}:entity.custom_work_order`;
const lines = `${NS}:entity.custom_work_order_lines`;
const parentLink = `${NS}:relation.custom_work_order_lines_parent`;
const h = (local) => `${NS}:field.custom_work_order_${local}`;
const l = (local) => `${NS}:field.custom_work_order_lines_${local}`;
const orderType = {
    kind: 'addRecordType',
    label: 'Work order',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency' },
    ],
};
const lineTable = {
    kind: 'addLineTable',
    entity: order,
    label: 'Lines',
    fields: [
        { label: 'Task', type: 'text' },
        { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
        {
            label: 'Rate',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
        { label: 'Discount', type: 'decimal', scale: 2 },
        { label: 'Notes', type: 'longText' },
        { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
        { label: 'Line currency', type: 'currency' },
        {
            label: 'Duty',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Line currency' },
        },
    ],
};
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
function applied(chain) {
    const result = customization.applyCustomizationPatches(base, chain.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
async function compileFrom(authored, chain) {
    return customization.compileInSandbox({
        acknowledgement,
        base: authored,
        chain: chain.map(patch),
        tip: customization.serializeRelease(tip),
    });
}
function released(result) {
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 900));
    const bundle = customization.parseSerializedRelease(result.steps.at(-1).release).compiled.bundle;
    const read = (familyId) => {
        const projection = bundle.releaseManifest.projections.find((p) => p.familyId === familyId);
        const manifest = bundle.artifacts.find((a) => a.contentHash === projection.artifactRoot);
        const chunk = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes));
        const artifact = bundle.artifacts.find((a) => a.contentHash === chunk.chunks[0].contentHash);
        return {
            floor: projection.requiredRuntimeCapability.minimumVersion,
            payload: JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)),
        };
    };
    return {
        surface: read(protocol_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
        operation: read(protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
    };
}
/** The diagnostics a normalization throws, or "admitted". */
const refusalOf = (run) => {
    try {
        run();
    }
    catch (error) {
        return JSON.stringify(error.diagnostics ?? String(error));
    }
    return 'admitted';
};
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value));
(0, node_test_1.default)('the currency path is REPORTS-1 slice 2 link-path encoding: one or two relation IDs, absent for the record itself', () => {
    strict_1.default.equal(schemas_js_1.CurrencyViaSchema.safeParse([parentLink]).success, true);
    strict_1.default.equal(schemas_js_1.CurrencyViaSchema.safeParse([parentLink, `${NS}:relation.other`]).success, true);
    for (const wrong of [[], [parentLink, parentLink, parentLink], parentLink])
        strict_1.default.equal(schemas_js_1.CurrencyViaSchema.safeParse(wrong).success, false);
    const stored = {
        kind: 'stored',
        fieldId: h('currency'),
        codes: ['CAD', 'USD', 'EUR'],
    };
    // The key is `via`, optional, and only on a stored binding.
    strict_1.default.equal(schemas_js_1.ReportCurrencyBindingSchema.safeParse(stored).success, true);
    strict_1.default.equal(schemas_js_1.ReportCurrencyBindingSchema.safeParse({ ...stored, via: [parentLink] })
        .success, true);
    strict_1.default.equal(schemas_js_1.ReportCurrencyBindingSchema.safeParse({ ...stored, path: [parentLink] })
        .success, false);
    strict_1.default.equal(schemas_js_1.ReportCurrencyBindingSchema.safeParse({
        kind: 'fixed',
        currencyCode: 'CAD',
        via: [parentLink],
    }).success, false);
});
(0, node_test_1.default)('Customize writes a line amount in the header currency with the parent-link path', () => {
    const result = customization.applyCustomizationPatches(base, [orderType, lineTable].map(patch));
    const amounts = result.status === 'applied'
        ? result.authored.entities.find((e) => e.entityId === lines).reportSource.amounts
        : result.status;
    strict_1.default.deepEqual(amounts, [
        {
            fieldId: l('rate'),
            currency: {
                kind: 'stored',
                fieldId: h('currency'),
                via: [parentLink],
                codes: ['CAD', 'USD', 'EUR'],
            },
        },
        { fieldId: l('fee'), currency: { kind: 'fixed', currencyCode: 'CAD' } },
        {
            fieldId: l('duty'),
            currency: {
                kind: 'stored',
                fieldId: l('line_currency'),
                codes: ['CAD', 'USD', 'EUR'],
            },
        },
    ], 'a line amount lost its header currency path');
});
(0, node_test_1.default)('a line long-text field is edited in a text area', () => {
    const editor = applied([orderType, lineTable]).surfaces.find((s) => s.surfaceId === `${NS}:surface.custom_work_order_form`).documentEditor;
    strict_1.default.deepEqual(editor.lineFields.find((x) => x.fieldId === l('notes'))
        .presentation, { kind: 'multiline' }, 'a line long-text field is not a text area');
});
(0, node_test_1.default)('a line currency field is searchable, like a record currency field', () => {
    // Release verification cannot hold a 3-character value out of search, so
    // a non-searchable line currency fails approval.
    const field = applied([orderType, lineTable]).fields.find((x) => x.fieldId === l('line_currency'));
    strict_1.default.equal(field.searchable, true, 'a line currency field is held out of search');
});
(0, node_test_1.default)('a line table holds every logical kind; line money reads a fixed, a line or a header currency', async () => {
    const { surface, operation } = released(await compileFrom(base, [orderType, lineTable]));
    strict_1.default.equal(surface.floor, index_js_1.LINE_LOGICAL_FIELD_READER);
    const bindings = new Map(surface.payload.logicalFieldBindings.map((b) => [
        b.fieldId,
        b,
    ]));
    strict_1.default.deepEqual(bindings.get(l('rate')).currency.via, [parentLink]);
    strict_1.default.equal(bindings.get(l('hours')).unit.label, 'h');
    strict_1.default.equal(bindings.get(l('discount')).scale, 2);
    strict_1.default.equal(bindings.get(l('notes')).logicalType, 'longText');
    // The line currency's write contract carries its codes.
    const contracts = operation.payload.operations.flatMap((o) => (o.inputContract?.fields ?? []));
    const lineCurrency = contracts.filter((x) => x.fieldId === l('line_currency'));
    strict_1.default.ok(lineCurrency.length > 0);
    for (const contract of lineCurrency)
        strict_1.default.deepEqual(contract.allowedTexts, ['CAD', 'USD', 'EUR']);
});
(0, node_test_1.default)('a currency label on both the line and its header is refused as ambiguous', () => {
    const result = customization.applyCustomizationPatches(base, [
        orderType,
        {
            ...lineTable,
            fields: [
                { label: 'Task', type: 'text' },
                { label: 'Currency', type: 'currency' },
                {
                    label: 'Rate',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                },
            ],
        },
    ].map(patch));
    strict_1.default.notEqual(result.status, 'applied', 'an ambiguous currency label was resolved');
    strict_1.default.match(JSON.stringify(result), /name the one to read by its field ID/u);
});
(0, node_test_1.default)('the report source refuses a currency path that is not the line parent link', () => {
    const authored = applied([orderType, lineTable]);
    const rate = authored.entities
        .find((e) => e.entityId === lines)
        .reportSource.amounts.find((a) => a.fieldId === l('rate'));
    rate.currency.via = [
        `${NS}:relation.custom_work_order_lines_parent`,
        parentLink,
    ];
    strict_1.default.match(refusalOf(() => (0, index_js_1.normalizeApplicationPackage)(authored)), /A stored currency path must be the line's own parent link/u, 'a two-hop currency path was admitted');
});
/** The bindings of a normalized line definition after `forge` edits it. */
function derivedAfter(forge) {
    const forged = structuredClone((0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable])));
    forge(forged);
    return (0, index_js_1.deriveLogicalFieldBindings)(forged);
}
const relation = (definition) => definition.relations.find((r) => r.relationId === parentLink);
const pathRefusal = /reads a declared currency field of the line's header/u;
(0, node_test_1.default)('a reference link from the line is not a currency path', () => {
    const outcome = derivedAfter((definition) => {
        const link = structuredClone(relation(definition));
        link.relationId = `${NS}:relation.custom_work_order_lines_site`;
        link.ownership = 'reference';
        definition.relations.push(link);
        definition.entities
            .find((e) => e.entityId === lines)
            .reportSource.amounts.find((a) => a.fieldId === l('rate')).currency.via = [link.relationId];
    });
    strict_1.default.equal(outcome.status, 'refused', 'a reference link was admitted');
    strict_1.default.match(outcome.message, pathRefusal);
});
(0, node_test_1.default)("a parent link from another record type is not the line's currency path", () => {
    const outcome = derivedAfter((definition) => {
        relation(definition).sourceEntity.targetId = order;
    });
    strict_1.default.equal(outcome.status, 'refused', 'a path from another record type was admitted');
    strict_1.default.match(outcome.message, pathRefusal);
});
(0, node_test_1.default)('a retired parent link is not a currency path', () => {
    const outcome = derivedAfter((definition) => {
        relation(definition).lifecycle = 'retired';
    });
    strict_1.default.equal(outcome.status, 'refused', 'a retired parent link was admitted');
    strict_1.default.match(outcome.message, pathRefusal);
});
(0, node_test_1.default)('only a declared money field reads its currency through a path', () => {
    const authored = applied([orderType, lineTable]);
    authored.logicalFields = authored.logicalFields.filter((d) => d.fieldId !== l('rate'));
    strict_1.default.match(refusalOf(() => (0, index_js_1.normalizeApplicationPackage)(authored)), /A currency read through a path belongs to a declared money field/u, 'an undeclared amount read its currency through a path');
});
(0, node_test_1.default)('a header currency read through the path must be a declared currency field of the header', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable]));
    const forged = structuredClone(normalized);
    forged.logicalFields = forged.logicalFields.filter((d) => d.fieldId !== h('currency'));
    const outcome = (0, index_js_1.deriveLogicalFieldBindings)(forged);
    strict_1.default.equal(outcome.status, 'refused', 'an undeclared header currency was bound');
    strict_1.default.match(outcome.message, /reads a declared currency field of the line's header/u);
});
(0, node_test_1.default)('a retired currency field of another record type is not skipped as bound', () => {
    // Slice-1 follow-up (rule 14): only the holding record type's own retired
    // currency stays bound; naming another type's retired field refuses.
    const authored = applied([
        orderType,
        lineTable,
        {
            kind: 'addRecordType',
            label: 'Supplier',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency' },
            ],
        },
    ]);
    authored.fields.find((x) => x.fieldId === `${NS}:field.custom_supplier_currency`).lifecycle = 'retired';
    const duty = authored.entities
        .find((e) => e.entityId === lines)
        .reportSource.amounts.find((a) => a.fieldId === l('duty'));
    duty.currency.fieldId = `${NS}:field.custom_supplier_currency`;
    strict_1.default.match(refusalOf(() => (0, index_js_1.normalizeApplicationPackage)(authored)), /three-character currency field on the amount record or its header/u, "another record type's retired currency was skipped");
});
const floorOf = (def) => (0, index_js_1.logicalFieldReaderFloor)(def);
(0, node_test_1.default)('the line rung: line declarations raise the floor, nothing else does', () => {
    // A line table with a quantity alone: a line declaration, no path.
    const plainLines = (0, index_js_1.normalizeApplicationPackage)(applied([
        orderType,
        {
            ...lineTable,
            fields: [
                { label: 'Task', type: 'text' },
                { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
            ],
        },
    ]));
    strict_1.default.equal(floorOf(plainLines), index_js_1.LINE_LOGICAL_FIELD_READER, 'a line declaration did not raise the floor');
    strict_1.default.equal(floorOf((0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable]))), index_js_1.LINE_LOGICAL_FIELD_READER);
    strict_1.default.equal(floorOf((0, index_js_1.normalizeApplicationPackage)(applied([orderType]))), index_js_1.LOGICAL_FIELD_READER);
    strict_1.default.equal(floorOf((0, index_js_1.normalizeApplicationPackage)(base)), null);
});
(0, node_test_1.default)('a forged path-read currency raises the floor without a line declaration', () => {
    // A forged revision whose header amount reads through a path, with no line
    // declaration, still asks for the line rung.
    const forged = structuredClone((0, index_js_1.normalizeApplicationPackage)(applied([orderType])));
    forged.entities.find((e) => e.entityId === order).reportSource = {
        amounts: [
            {
                fieldId: h('deposit'),
                currency: {
                    kind: 'stored',
                    fieldId: h('currency'),
                    via: [parentLink],
                    codes: ['CAD'],
                },
            },
        ],
    };
    strict_1.default.equal(floorOf(forged), index_js_1.LINE_LOGICAL_FIELD_READER, 'a path-read currency did not raise the floor');
});
(0, node_test_1.default)('serving refuses line logical fields below the line rung, and the line rung without them', () => {
    const lined = (0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable]));
    const headerOnly = (0, index_js_1.normalizeApplicationPackage)(applied([orderType]));
    const derived = (0, index_js_1.deriveLogicalFieldBindings)(lined);
    strict_1.default.ok(derived.status === 'bound');
    const payload = { logicalFieldBindings: derived.bindings };
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)(payload, index_js_1.LINE_LOGICAL_FIELD_READER, bytes(lined)), null);
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)(payload, index_js_1.LOGICAL_FIELD_READER, bytes(lined)), 'line logical fields need the line logical field surface reader floor.', 'a line declaration was served below the line rung');
    const plain = (0, index_js_1.deriveLogicalFieldBindings)(headerOnly);
    strict_1.default.ok(plain.status === 'bound');
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)({ logicalFieldBindings: plain.bindings }, index_js_1.LINE_LOGICAL_FIELD_READER, bytes(headerOnly)), 'line logical field floor without line logical fields.', 'an unexplained line rung was served');
});
(0, node_test_1.default)('the write contracts must carry exactly the declared allowed values', async () => {
    const { operation } = released(await compileFrom(base, [orderType, lineTable]));
    const definition = (0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable]));
    strict_1.default.equal((0, logical_field_admission_js_1.allowedTextsContractProblem)(operation.payload, bytes(definition)), null);
    const stripped = structuredClone(operation.payload);
    for (const o of stripped.operations)
        for (const x of (o.inputContract?.fields ?? []))
            if (x.fieldId === l('line_currency'))
                delete x.allowedTexts;
    strict_1.default.match((0, logical_field_admission_js_1.allowedTextsContractProblem)(stripped, bytes(definition)) ?? '', /disagrees with the allowed values declared/u, 'a contract without its declared codes was admitted');
    const widened = structuredClone(operation.payload);
    for (const o of widened.operations)
        for (const x of (o.inputContract?.fields ?? []))
            if (x.fieldId === h('currency'))
                x.allowedTexts = ['CAD', 'USD', 'GBP'];
    strict_1.default.match((0, logical_field_admission_js_1.allowedTextsContractProblem)(widened, bytes(definition)) ?? '', /disagrees with the allowed values declared/u);
});
(0, node_test_1.default)('header-read line money has no single currency: formulas and calculated displays refuse it', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable]));
    const field = (id) => normalized.fields.find((x) => x.fieldId === id);
    const typed = (id) => (0, formula_validation_bindings_js_1.formulaFieldType)(field(id), normalized);
    strict_1.default.equal(typed(l('rate')), null, 'header-read money was typed');
    strict_1.default.equal(typed(l('duty')), null);
    strict_1.default.equal(typed(l('fee')).currency, 'CAD');
    const display = (id) => (0, calculated_display_bindings_js_1.displayTypeForField)(field(id), normalized);
    strict_1.default.equal(display(l('rate')), null);
    strict_1.default.equal(display(l('fee'))?.currency, 'CAD');
});
(0, node_test_1.default)('a v1 report never reads a currency through a path', () => {
    const amount = {
        fieldId: l('rate'),
        type: 'decimal',
        precision: 18,
        scale: 2,
        presence: 'optional',
        classification: 'internal',
        currency: {
            kind: 'stored',
            fieldId: h('currency'),
            via: [parentLink],
            codes: ['CAD', 'USD', 'EUR'],
        },
    };
    const offer = {
        source: {
            kind: 'generatedCollection',
            grain: 'record',
            listSurfaceId: `${NS}:surface.custom_work_order_lines_list`,
            queryId: `${NS}:query.custom_work_order_lines_list`,
            entityId: lines,
            readPermissionId: `${NS}:permission.custom_work_order_lines_read`,
            scope: 'company',
        },
        label: 'Lines',
        fields: [
            { operand: amount, label: 'Rate' },
            // Present on the offer, so only the path refuses.
            {
                operand: {
                    fieldId: h('currency'),
                    type: 'text',
                    maximumLength: 3,
                    collation: 'binary',
                    presence: 'optional',
                    classification: 'internal',
                },
                label: 'Currency',
            },
            {
                operand: {
                    fieldId: l('task'),
                    type: 'text',
                    maximumLength: 240,
                    collation: 'unicodeCaseInsensitive',
                    presence: 'optional',
                    classification: 'internal',
                },
                label: 'Task',
            },
        ],
    };
    const result = (0, declared_report_js_1.resolveReportChoices)(offer, {
        dimensions: [{ kind: 'direct', fieldId: l('task') }],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: `${NS}:measure.custom_rate`,
                label: 'Rate',
                operator: { kind: 'sum', fieldId: l('rate') },
            },
        ],
        outputs: [{ kind: 'table' }],
    });
    strict_1.default.equal(result, h('currency'), 'a v1 body read a header currency');
});
(0, node_test_1.default)('the witness synthesizer draws a line currency field only from its codes', () => {
    const authored = applied([orderType, lineTable]);
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    const create = normalized.operations.find((o) => o.operationId === `${NS}:operation.custom_work_order_lines_create`);
    const update = normalized.operations.find((o) => o.operationId === `${NS}:operation.custom_work_order_lines_update`);
    // The literal rule Customize writes for a record field, drawn for the line
    // type's own create and update.
    const rule = (0, validation_draft_js_1.literalValidationDraft)({
        entityId: lines,
        label: 'Lines',
        operationIds: [String(create.operationId), String(update.operationId)],
        fields: [
            {
                fieldId: l('line_currency'),
                label: 'Line currency',
                valueType: { kind: 'text' },
            },
        ],
    }, {
        fieldId: l('line_currency'),
        check: 'required',
        limit: '',
        message: 'Choose the line currency.',
    });
    const plan = (0, formula_validation_plan_js_1.compileLiteralFormulaRules)((0, index_js_1.normalizeApplicationPackage)(applied([orderType, lineTable, rule])));
    strict_1.default.ok(plan.status === 'compiled', JSON.stringify(plan).slice(0, 900));
    const seen = [];
    const walk = (value) => {
        if (Array.isArray(value))
            value.forEach(walk);
        else if (value && typeof value === 'object')
            for (const [key, inner] of Object.entries(value)) {
                if (key === l('line_currency'))
                    seen.push(inner);
                walk(inner);
            }
    };
    walk(plan.payload.witnesses);
    strict_1.default.ok(seen.length > 0, 'no witness names the line currency');
    for (const value of seen)
        strict_1.default.ok(value === null ||
            ['CAD', 'USD', 'EUR'].includes(String(value?.value ?? value)), `a line witness writes a value the field does not allow: ${JSON.stringify(value)}`);
});
const binding = (currency) => ({
    fieldId: l('rate'),
    entityId: lines,
    logicalType: 'money',
    scale: 2,
    currency,
});
const viaHeader = binding({
    kind: 'stored',
    fieldId: h('currency'),
    via: [parentLink],
    codes: ['CAD', 'USD', 'EUR'],
});
(0, node_test_1.default)("a line amount shows its header's currency, and says so without the header", () => {
    const line = { values: { [h('currency')]: 'CAD' } };
    const header = { values: { [h('currency')]: 'USD' } };
    strict_1.default.equal((0, surface_composition_js_1.logicalSuffix)(viaHeader, line, header), 'USD', "a line amount ignored its header's currency");
    strict_1.default.equal((0, surface_composition_js_1.logicalSuffix)(viaHeader, line), '(header currency)');
    strict_1.default.equal((0, surface_composition_js_1.logicalSuffix)(viaHeader, line, { values: { [h('currency')]: 'GBP' } }), '(no listed currency)');
});
(0, node_test_1.default)("the editor's line cell reads its header's currency", () => {
    const html = (0, editor_controls_js_1.renderValueControl)({
        row: { id: 'line-1', values: { [l('rate')]: '95.5' } },
        field: { fieldId: l('rate'), label: 'Rate' },
        compiled: {
            fieldId: l('rate'),
            kind: 'exactDecimalFieldType',
            required: false,
            logical: viaHeader,
        },
        input: {
            fieldId: l('rate'),
            kind: 'exactDecimalFieldType',
            required: false,
            bounds: { maximumLength: null, precision: 18, scale: 2 },
        },
        frozen: false,
        index: 0,
        accessibleName: null,
        focus: null,
        error: null,
        header: { id: 'header', values: { [h('currency')]: 'USD' } },
    });
    strict_1.default.match(html, /step="0\.01"/u);
    strict_1.default.match(html, /data-field-unit>USD<\/span>/u, 'the editor line cell lost its header currency');
});
(0, node_test_1.default)('the editor refreshes lines when the header currency they read changes', () => {
    strict_1.default.deepEqual((0, document_editor_js_1.headerCurrencyFieldIds)([
        { logical: viaHeader },
        {
            logical: binding({
                kind: 'stored',
                fieldId: l('line_currency'),
                codes: ['CAD'],
            }),
        },
        { logical: binding({ kind: 'fixed', currencyCode: 'CAD' }) },
        {},
    ]), [h('currency')], 'the header currency is not a line source');
});
(0, node_test_1.default)("the approval text names the header's currency for a line amount", async () => {
    const result = await compileFrom(base, [orderType, lineTable]);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 400));
    const text = JSON.stringify(result.steps.at(-1));
    for (const line of [
        "Rate (money in the Work order's Currency (CAD, USD, EUR))",
        "Duty (money in the record's Line currency (CAD, USD, EUR))",
        'Fee (money in CAD)',
        'Hours (quantity in h, 2 decimals)',
        'Notes (long text)',
    ])
        strict_1.default.ok(text.includes(line), `the approval text lacks "${line}"`);
});
(0, node_test_1.default)('the drafter is told a line money field may read its header currency', () => {
    const schema = JSON.stringify(customization.drafterToolSchema());
    strict_1.default.match(schema, /looked up on the line first, then on its record/u);
    const kinds = customization.drafterKindLines().join('\n');
    strict_1.default.match(kinds, /line money field in the header currency/u);
});
const later = [
    {
        kind: 'addField',
        entity: order,
        field: { label: 'Site', type: 'text' },
    },
    {
        kind: 'arrangeLayout',
        surface: `${NS}:surface.custom_work_order_list`,
        relabel: [{ field: h('name'), label: 'Order' }],
    },
    {
        kind: 'arrangeLayout',
        surface: `${NS}:surface.custom_work_order_lines_list`,
        relabel: [{ field: l('task'), label: 'Job' }],
    },
];
/** The authored line definition with these fields retired in the base. */
function retiring(...ids) {
    const retired = structuredClone(applied([orderType, lineTable]));
    for (const id of ids)
        retired.fields.find((x) => x.fieldId === id).lifecycle =
            'retired';
    return retired;
}
/** The compile's surface, or a red naming what refused a later compile. */
function compiledLater(result, what) {
    strict_1.default.equal(result.status, 'compiled', `${what} refused a later compile: ${JSON.stringify(result).slice(0, 600)}`);
    return released(result).surface;
}
(0, node_test_1.default)('rule 10: with line money active, adding a field and arranging both lists compile', async () => {
    const surface = compiledLater(await compileFrom(applied([orderType, lineTable]), later), 'an active line amount');
    strict_1.default.equal(surface.floor, index_js_1.LINE_LOGICAL_FIELD_READER);
});
(0, node_test_1.default)('rule 10: a retired header currency leaves its line amounts bound, and later compiles still pass', async () => {
    // The header currency retires while the line rate reading it stays live.
    const surface = compiledLater(await compileFrom(retiring(h('currency')), later), 'a retired header currency');
    const ids = surface.payload.logicalFieldBindings.map((b) => b.fieldId);
    strict_1.default.equal(ids.includes(h('currency')), false);
    strict_1.default.ok(ids.includes(l('rate')), 'the line rate lost its binding');
});
(0, node_test_1.default)('rule 10: a retired line currency leaves its line amounts bound, and later compiles still pass', async () => {
    const surface = compiledLater(await compileFrom(retiring(l('line_currency')), later), 'a retired line currency');
    const ids = surface.payload.logicalFieldBindings.map((b) => b.fieldId);
    strict_1.default.ok(ids.includes(l('duty')), 'the line duty lost its binding');
});
(0, node_test_1.default)('rule 10: after line money, its header currency and a line quantity retire, adding a field and arranging both lists still compile', async () => {
    const retiredBase = retiring(l('rate'), h('currency'), l('hours'), l('duty'), l('line_currency'));
    const surface = compiledLater(await compileFrom(retiredBase, later), 'retired line fields');
    const ids = surface.payload.logicalFieldBindings.map((b) => b.fieldId);
    for (const id of [l('rate'), h('currency'), l('hours')])
        strict_1.default.equal(ids.includes(id), false, id);
    // Retired declarations still hold the line rung.
    strict_1.default.equal(surface.floor, index_js_1.LINE_LOGICAL_FIELD_READER);
    const source = (0, index_js_1.normalizeApplicationPackage)(retiredBase).entities.find((e) => e.entityId === lines).reportSource;
    strict_1.default.equal(source.amounts.length, 3);
});
(0, node_test_1.default)('rule 10: a label-only base change replays the later changes clean, active and retired', async () => {
    for (const ids of [[], [l('rate'), h('currency')]]) {
        const relabelled = retiring(...ids);
        // Labels only: the bindings name fields by ID.
        relabelled.fields.find((x) => x.fieldId === h('currency')).label = 'Billing currency';
        relabelled.fields.find((x) => x.fieldId === l('rate')).label = 'Hourly rate';
        const changes = later.map(patch);
        const result = await customization.compileInSandbox({
            acknowledgement,
            base: relabelled,
            chain: changes,
            tip: customization.serializeRelease(tip),
            upgradeBaseRoot: customization.serializeRelease(tip).releaseRoot,
            origins: changes.map((_, i) => ({
                patchId: (0, node_crypto_1.randomUUID)(),
                differentBase: true,
                ...(i === 0 && { parent: applied([orderType, lineTable]) }),
            })),
        });
        compiledLater(result, `a label-only base change (${ids.length} retired)`);
    }
});
