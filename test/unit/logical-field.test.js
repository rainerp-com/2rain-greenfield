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
 * CUSTOMIZE-6 slice 1: tenant decimal, money, quantity, long text and currency
 * fields, from the patch through the compiler, the serving check, formula
 * and display typing, the drafter and the web controls. Each refusal below
 * names the one check whose removal reds it (rule 8; the record lists them).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const calculated_display_bindings_js_1 = require("../../packages/canonical-model/src/calculated-display-bindings.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logical_field_admission_js_1 = require("../../packages/postgres-provider/src/logical-field-admission.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const formula_validation_plan_js_1 = require("../../packages/compiler/src/formula-validation-plan.js");
const editor_controls_js_1 = require("../../apps/web/src/editor-controls.js");
const document_editor_js_1 = require("../../apps/web/src/document-editor.js");
const { authored: base, release } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
const acknowledgement = (0, reports_preceding_release_js_1.acknowledgementForBase)(base);
const NS = 'northstar.app';
const shipment = `${NS}:entity.custom_shipment`;
const f = (local) => `${NS}:field.custom_shipment_${local}`;
const shipmentType = {
    kind: 'addRecordType',
    label: 'Shipment',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Weight', type: 'quantity', scale: 3, unit: 'kg' },
        { label: 'Rate', type: 'decimal', scale: 4 },
        { label: 'Currency', type: 'currency' },
        {
            label: 'Freight',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
        {
            label: 'Deposit',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Notes', type: 'longText' },
    ],
};
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
const note = {
    kind: 'addField',
    entity: shipment,
    field: { label: 'Carrier', type: 'text' },
};
function applied(chain) {
    const result = customization.applyCustomizationPatches(base, chain.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
async function compile(chain, mutate) {
    if (!mutate)
        return customization.compileInSandbox({
            acknowledgement,
            base,
            chain: chain.map(patch),
            tip: customization.serializeRelease(tip),
        });
    const authored = structuredClone(applied(chain));
    mutate(authored);
    return customization.compileInSandbox({
        acknowledgement,
        base: authored,
        chain: [patch(note)],
        tip: customization.serializeRelease(tip),
    });
}
function surfaceOf(result) {
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 800));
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
const expectedBindings = [
    {
        fieldId: f('currency'),
        entityId: shipment,
        logicalType: 'currencyCode',
        allowedValues: ['CAD', 'USD', 'EUR'],
    },
    {
        fieldId: f('deposit'),
        entityId: shipment,
        logicalType: 'money',
        scale: 2,
        currency: { kind: 'fixed', currencyCode: 'CAD' },
    },
    {
        fieldId: f('freight'),
        entityId: shipment,
        logicalType: 'money',
        scale: 2,
        currency: {
            kind: 'stored',
            fieldId: f('currency'),
            codes: ['CAD', 'USD', 'EUR'],
        },
    },
    { fieldId: f('notes'), entityId: shipment, logicalType: 'longText' },
    { fieldId: f('rate'), entityId: shipment, logicalType: 'decimal', scale: 4 },
    {
        fieldId: f('weight'),
        entityId: shipment,
        logicalType: 'quantity',
        scale: 3,
        unit: { unitId: `${NS}:capability.unit_kg`, label: 'kg' },
    },
];
(0, node_test_1.default)('the five kinds store existing scalars and bind in the surface manifest at the logical rung', async () => {
    const authored = applied([shipmentType]);
    const field = (local) => authored.fields.find((x) => x.fieldId === f(local));
    strict_1.default.equal(field('weight').fieldType.kind, 'quantityFieldType');
    strict_1.default.equal(field('weight').fieldType.baseUnit.targetId, `${NS}:capability.unit_kg`);
    strict_1.default.equal(field('rate').fieldType.kind, 'exactDecimalFieldType');
    strict_1.default.equal(field('rate').fieldType.scale, 4);
    strict_1.default.equal(field('deposit').fieldType.scale, 2);
    strict_1.default.equal(field('freight').fieldType.scale, 2);
    strict_1.default.equal(field('notes').fieldType.maximumLength, 4000);
    strict_1.default.equal(field('currency').fieldType.maximumLength, 3);
    strict_1.default.equal(field('currency').collation, 'binary');
    const entity = authored.entities.find((e) => e.entityId === shipment);
    // Money appends to the record type's REPORTS-1 amount binding.
    strict_1.default.deepEqual(entity.reportSource.amounts, [
        {
            fieldId: f('freight'),
            currency: {
                kind: 'stored',
                fieldId: f('currency'),
                codes: ['CAD', 'USD', 'EUR'],
            },
        },
        { fieldId: f('deposit'), currency: { kind: 'fixed', currencyCode: 'CAD' } },
    ]);
    const { surface, operation } = surfaceOf(await compile([shipmentType]));
    strict_1.default.deepEqual(surface.payload.logicalFieldBindings, expectedBindings);
    strict_1.default.equal(surface.floor, index_js_1.LOGICAL_FIELD_READER);
    strict_1.default.equal('logicalFieldBindings' in operation.payload, false);
});
(0, node_test_1.default)('a release without logical fields emits no key, binding or floor', async () => {
    const plain = {
        kind: 'addRecordType',
        label: 'Shipment',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    };
    strict_1.default.equal('logicalFields' in (0, index_js_1.normalizeApplicationPackage)(applied([plain])), false);
    const { surface } = surfaceOf(await compile([plain]));
    strict_1.default.equal('logicalFieldBindings' in surface.payload, false);
    strict_1.default.ok(surface.floor < index_js_1.LOGICAL_FIELD_READER);
});
(0, node_test_1.default)('added fields reuse one unit spelling and name a stored currency by ID', async () => {
    const volume = {
        kind: 'addField',
        entity: shipment,
        field: { label: 'Volume', type: 'quantity', scale: 2, unit: 'm3' },
    };
    const fee = {
        kind: 'addField',
        entity: shipment,
        field: {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'stored', fieldId: f('currency') },
        },
    };
    const billing = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addField',
                entity: shipment,
                field: { label: 'Billing currency', type: 'currency' },
            },
            {
                kind: 'addField',
                entity: shipment,
                field: {
                    label: 'Duty',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Billing currency' },
                },
            },
        ],
    };
    const { surface } = surfaceOf(await compile([shipmentType, volume, fee, billing]));
    const bindings = surface.payload.logicalFieldBindings;
    strict_1.default.deepEqual(bindings.find((b) => b.fieldId === f('volume')).unit, {
        unitId: `${NS}:capability.unit_m3`,
        label: 'm3',
    });
    strict_1.default.equal(bindings.find((b) => b.fieldId === f('fee')).currency.fieldId, f('currency'));
    strict_1.default.equal(bindings.find((b) => b.fieldId === f('duty')).currency.fieldId, f('billing_currency'));
    // Removing the one-spelling check in declareLogicalFields reds this.
    const tare = customization.applyCustomizationPatches(base, [
        patch(shipmentType),
        patch({
            kind: 'addField',
            entity: shipment,
            field: { label: 'Tare', type: 'quantity', scale: 3, unit: 'KG' },
        }),
    ]);
    strict_1.default.match(JSON.stringify(tare), /already written .{0,2}kg/u);
});
(0, node_test_1.default)('a built-in line table and a missing currency field are named gaps; an owner line table takes them later', () => {
    const refused = (chain) => {
        const result = customization.applyCustomizationPatches(base, chain.map(patch));
        strict_1.default.notEqual(result.status, 'applied');
        return JSON.stringify(result);
    };
    strict_1.default.match(refused([
        {
            kind: 'addField',
            entity: `${NS}:entity.sales_order_line`,
            field: { label: 'Weight', type: 'decimal', scale: 2 },
        },
    ]), /CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET/u);
    // LINE-ROWS-1: a field added to an existing line table, of any kind, is
    // entered in its header's editor like a field declared with the table.
    const added = customization.applyCustomizationPatches(base, [
        shipmentType,
        {
            kind: 'addLineTable',
            entity: shipment,
            label: 'Packages',
            fields: [{ label: 'Label', type: 'text' }],
        },
        {
            kind: 'addField',
            entity: `${NS}:entity.custom_shipment_lines`,
            field: { label: 'Mass', type: 'quantity', scale: 1, unit: 'kg' },
        },
    ].map(patch));
    strict_1.default.equal(added.status, 'applied', JSON.stringify(added));
    strict_1.default.ok(added.authored.surfaces
        .find((surface) => surface.surfaceId === `${NS}:surface.custom_shipment_form`)
        .documentEditor.lineFields.some((field) => field.fieldId === `${NS}:field.custom_shipment_lines_mass`));
    strict_1.default.match(refused([
        shipmentType,
        {
            kind: 'addField',
            entity: shipment,
            field: {
                label: 'Duty',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Duty currency' },
            },
        },
    ]), /no currency field .{0,2}Duty currency/u);
    for (const field of [
        { label: 'Rate', type: 'decimal' },
        { label: 'Rate', type: 'text', scale: 2 },
        { label: 'Fee', type: 'money' },
        { label: 'Mass', type: 'quantity', scale: 1 },
        {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'stored', fieldId: f('currency'), fieldLabel: 'X' },
        },
    ])
        strict_1.default.equal(customization.CustomFieldSchema.safeParse(field).success, false, JSON.stringify(field));
});
const declarations = (def) => def.logicalFields;
function refusedWith(result, message) {
    strict_1.default.notEqual(result.status, 'compiled', message);
    return JSON.stringify(result);
}
(0, node_test_1.default)('the compiler refuses money whose currency the record type does not bind', async () => {
    strict_1.default.match(refusedWith(await compile([shipmentType], (def) => {
        const entity = def.entities.find((e) => e.entityId === shipment);
        entity.reportSource.amounts = entity.reportSource.amounts.filter((a) => a.fieldId !== f('deposit'));
    }), 'money without a bound currency compiled'), /logical field northstar\.app:field\.custom_shipment_deposit: money stores an exact decimal bound to a currency/u);
});
(0, node_test_1.default)('the compiler refuses a currency code compared case-insensitively', async () => {
    strict_1.default.match(refusedWith(await compile([shipmentType], (def) => {
        def.fields.find((x) => x.fieldId === f('currency')).collation = 'unicodeCaseInsensitive';
    }), 'a case-insensitive currency code compiled'), /currency code stores three characters compared exactly/u);
});
(0, node_test_1.default)('the compiler refuses a quantity whose base unit is not its declared unit', async () => {
    strict_1.default.match(refusedWith(await compile([shipmentType], (def) => {
        declarations(def).find((d) => d.fieldId === f('weight')).unitLabel =
            'lb';
    }), 'a quantity with another unit compiled'), /quantity stores its declared unit/u);
});
(0, node_test_1.default)('the compiler refuses a logical field on a first-party record type', async () => {
    strict_1.default.match(refusedWith(await compile([shipmentType], (def) => {
        declarations(def).push({
            schemaVersion: 'v6',
            fieldId: `${NS}:field.item_name`,
            entityId: `${NS}:entity.item`,
            logicalType: 'longText',
        });
    }), 'a first-party logical field compiled'), /holds a longText field only when Customize may extend it and the field is an optional one the owner added/u);
});
(0, node_test_1.default)('with logical fields active and after they retire, adding a field and arranging the list still compile', async () => {
    const later = [
        {
            kind: 'addField',
            entity: shipment,
            field: { label: 'Bay', type: 'text' },
        },
        {
            kind: 'arrangeLayout',
            surface: `${NS}:surface.custom_shipment_list`,
            relabel: [{ field: f('name'), label: 'Shipment' }],
        },
    ];
    surfaceOf(await compile([shipmentType, ...later]));
    // Retire money (still bound in the report source), the currency it reads
    // and the quantity in the BASE, then add and arrange after the retirement.
    const retiredBase = structuredClone(applied([shipmentType]));
    for (const local of ['deposit', 'freight', 'currency', 'weight'])
        retiredBase.fields.find((x) => x.fieldId === f(local)).lifecycle = 'retired';
    const retired = await customization.compileInSandbox({
        acknowledgement,
        base: retiredBase,
        chain: later.map(patch),
        tip: customization.serializeRelease(tip),
    });
    const { surface } = surfaceOf(retired);
    const ids = surface.payload.logicalFieldBindings.map((b) => b.fieldId);
    for (const local of ['deposit', 'freight', 'weight'])
        strict_1.default.equal(ids.includes(f(local)), false, local);
    strict_1.default.equal(surface.floor, index_js_1.LOGICAL_FIELD_READER);
    // The retired amounts stay in the report source, unvalidated.
    const entity = (0, index_js_1.normalizeApplicationPackage)(retiredBase).entities.find((e) => e.entityId === shipment);
    strict_1.default.equal(entity.reportSource.amounts.length, 2);
});
function servingFixture() {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied([shipmentType]));
    const revision = new TextEncoder().encode(JSON.stringify(normalized));
    const derived = (0, index_js_1.deriveLogicalFieldBindings)(normalized);
    strict_1.default.ok(derived.status === 'bound');
    strict_1.default.equal((0, index_js_1.canonicalize)(derived.bindings), (0, index_js_1.canonicalize)(expectedBindings));
    return { revision, payload: { logicalFieldBindings: derived.bindings } };
}
(0, node_test_1.default)('serving refuses surface bindings that disagree with the recomputed ones', () => {
    const { revision, payload } = servingFixture();
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)(payload, index_js_1.LOGICAL_FIELD_READER, revision), null);
    const widened = structuredClone(expectedBindings);
    widened.find((b) => b.fieldId === f('rate')).scale = 2;
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)({ logicalFieldBindings: widened }, index_js_1.LOGICAL_FIELD_READER, revision), 'logical field bindings disagree with the field declarations.', 'a widened scale was served');
    strict_1.default.match((0, logical_field_admission_js_1.logicalFieldBindingsProblem)({}, index_js_1.LOGICAL_FIELD_READER, revision) ?? '', /disagree/u);
});
(0, node_test_1.default)('serving refuses a declaration below its reader rung and a rung without one', () => {
    const { revision, payload } = servingFixture();
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)(payload, index_js_1.LOGICAL_FIELD_READER - 1, revision), 'logical field bindings need the logical field surface reader floor.', 'a declaration was served below its rung');
    const plain = new TextEncoder().encode(JSON.stringify((0, index_js_1.normalizeApplicationPackage)(base)));
    strict_1.default.equal((0, logical_field_admission_js_1.logicalFieldBindingsProblem)({}, 40, plain), null);
    strict_1.default.match((0, logical_field_admission_js_1.logicalFieldBindingsProblem)({}, index_js_1.LOGICAL_FIELD_READER, plain) ?? '', /floor without logical field declarations/u);
    strict_1.default.match((0, logical_field_admission_js_1.logicalFieldBindingsProblem)(payload, index_js_1.LOGICAL_FIELD_READER, plain) ?? '', /bindings without declarations/u);
});
(0, node_test_1.default)('a currency field reads its allowed codes from its own declaration', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied([shipmentType]));
    const declaration = normalized.logicalFields.find((d) => d.fieldId === f('currency'));
    strict_1.default.deepEqual(declaration.allowedValues, ['CAD', 'USD', 'EUR']);
    const derive = (def) => (0, index_js_1.deriveLogicalFieldBindings)(def);
    const codes = (def) => {
        const outcome = derive(def);
        strict_1.default.ok(outcome.status === 'bound', JSON.stringify(outcome));
        return outcome.bindings.find((b) => b.fieldId === f('currency'))
            .allowedValues;
    };
    strict_1.default.deepEqual(codes(normalized), ['CAD', 'USD', 'EUR']);
    // The binding follows the declaration, not a platform constant.
    const narrowed = structuredClone(normalized);
    narrowed.logicalFields.find((d) => d.fieldId === f('currency')).allowedValues = ['USD'];
    strict_1.default.deepEqual(codes(narrowed), ['USD'], 'the binding ignored the declaration');
    const widened = structuredClone(normalized);
    widened.logicalFields.find((d) => d.fieldId === f('currency')).allowedValues = ['CAD', 'GBP'];
    strict_1.default.match(JSON.stringify(derive(widened)), /a currency field allows only CAD, USD, EUR/u);
});
(0, node_test_1.default)('a currency field refuses unlisted codes on write through its own contract and is searchable', async () => {
    const authored = applied([shipmentType]);
    const currency = authored.fields.find((x) => x.fieldId === f('currency'));
    strict_1.default.equal(currency.searchable, true, 'the currency field is searchable');
    strict_1.default.equal((authored.formulaRules ?? []).length, 0, 'the allowed codes are not a formula rule');
    const { operation } = surfaceOf(await compile([shipmentType]));
    const contract = (local) => operation.payload.operations.find((o) => o.operationId === `${NS}:operation.custom_shipment_${local}`).inputContract.fields.find((x) => x.fieldId === f('currency'));
    for (const local of ['create', 'update'])
        strict_1.default.deepEqual(contract(local).allowedTexts, ['CAD', 'USD', 'EUR'], 'the write contract lacks the allowed values');
});
(0, node_test_1.default)('a currency field and two validated optional numbers compile together', async () => {
    const type = {
        kind: 'addRecordType',
        label: 'Shipment',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency' },
            { label: 'Pieces', type: 'number' },
            { label: 'Pallets', type: 'number' },
        ],
    };
    const target = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied([type])))
        .validationTargets.find((t) => t.entityId === shipment);
    const rule = (local) => (0, validation_draft_js_1.literalValidationDraft)(target, {
        fieldId: f(local),
        check: 'minimum',
        limit: '1',
        message: `At least one ${local}.`,
    });
    const result = await compile([type, rule('pieces'), rule('pallets')]);
    strict_1.default.equal(result.status, 'compiled', `two rules beside a currency field refused: ${JSON.stringify(result).slice(0, 600)}`);
});
(0, node_test_1.default)('formula validation types tenant money in its fixed currency', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied([shipmentType]));
    const field = (local) => normalized.fields.find((x) => x.fieldId === f(local));
    const typed = (local) => (0, formula_validation_bindings_js_1.formulaFieldType)(field(local), normalized);
    strict_1.default.equal(typed('deposit')?.currency, 'CAD', 'tenant money lost its currency');
    // A stored currency varies by record: no single currency to compare in.
    strict_1.default.equal(typed('freight'), null);
    strict_1.default.equal(typed('rate').currency, null);
    // Without the revision the field reads as it did before (no currency).
    strict_1.default.equal((0, formula_validation_bindings_js_1.formulaFieldType)(field('deposit')).currency, null);
    const display = (local) => (0, calculated_display_bindings_js_1.displayTypeForField)(field(local), normalized);
    strict_1.default.deepEqual(display('rate'), {
        precision: 18,
        scale: 4,
        currency: null,
        unit: null,
    });
    strict_1.default.equal(display('deposit')?.currency, 'CAD');
    strict_1.default.equal(display('freight'), null);
});
(0, node_test_1.default)("the approval text names each field's currency, unit and scale", async () => {
    const result = await compile([shipmentType]);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 400));
    const text = JSON.stringify(result.steps.at(-1));
    for (const line of [
        'Deposit (money in CAD)',
        "Freight (money in the record's Currency (CAD, USD, EUR))",
        'Weight (quantity in kg, 3 decimals)',
        'Rate (decimal, 4 decimals)',
        'Notes (long text)',
        'Currency (currency: one of CAD, USD, EUR)',
    ])
        strict_1.default.ok(text.includes(line), `the approval text lacks "${line}"`);
});
(0, node_test_1.default)('the drafter describes the new kinds from their schemas', () => {
    const schema = JSON.stringify(customization.drafterToolSchema());
    for (const word of [
        'longText',
        'quantity',
        'fieldLabel',
        'Required for type money',
    ])
        strict_1.default.ok(schema.includes(word), word);
    const lines = customization.drafterKindLines().join('\n');
    strict_1.default.match(lines, /quantity is an exact amount in a unit/u);
});
const logical = (binding) => ({ fieldId: 'x', entityId: shipment, ...binding });
const textField = (binding) => ({
    fieldId: f('notes'),
    kind: 'textFieldType',
    required: false,
    logical: logical(binding),
});
(0, node_test_1.default)('a long-text control keeps paragraphs and a leading blank line', () => {
    const notes = (0, component_registry_js_1.renderFormControl)(textField({ logicalType: 'longText' }), undefined, f('notes'), 0, '\nFirst line\nSecond line');
    strict_1.default.equal(notes.storedValueUnavailable, false, 'a paragraph value was flagged unavailable');
    strict_1.default.match(notes.html, /<textarea[^>]*maxlength="4000"[^>]*>\n\nFirst line\nSecond line<\/textarea>/u);
});
(0, node_test_1.default)('a currency control offers only its codes and flags any other', () => {
    const code = (value) => (0, component_registry_js_1.renderFormControl)(textField({
        logicalType: 'currencyCode',
        currencyCodes: ['CAD', 'USD', 'EUR'],
    }), undefined, f('currency'), 0, value);
    strict_1.default.match(code('USD').html, /<option value="USD" selected>USD<\/option>/u);
    // A code outside the list is announced, never posted as another value.
    strict_1.default.equal(code('cad').storedValueUnavailable, true);
});
(0, node_test_1.default)('a scaled number steps by its scale and shows its unit; money shows only a listed code', () => {
    const weight = (0, component_registry_js_1.renderFormControl)({
        fieldId: f('weight'),
        kind: 'quantityFieldType',
        required: false,
        logical: logical({
            logicalType: 'quantity',
            scale: 3,
            unit: { unitId: `${NS}:capability.unit_kg`, label: 'kg' },
        }),
    }, undefined, f('weight'), 0, '12.5');
    strict_1.default.match(weight.html, /step="0\.001"/u);
    strict_1.default.match(weight.html, /data-field-unit>kg<\/span>/u);
    const stored = logical({
        logicalType: 'money',
        scale: 2,
        currency: {
            kind: 'stored',
            fieldId: f('currency'),
            codes: ['CAD', 'USD'],
        },
    });
    const suffix = (code) => (0, surface_composition_js_1.logicalSuffix)(stored, {
        recordId: 'r',
        values: { [f('currency')]: code },
    });
    strict_1.default.equal(suffix('USD'), 'USD');
    strict_1.default.equal(suffix('GBP'), '(no listed currency)');
    strict_1.default.equal(suffix('cad'), '(no listed currency)');
    strict_1.default.equal((0, surface_composition_js_1.logicalSuffix)(stored), null);
});
(0, node_test_1.default)('the document editor text area keeps a leading blank line, bounds its length and posts CRLF as one break', () => {
    const input = {
        fieldId: f('notes'),
        kind: 'textFieldType',
        required: false,
        bounds: { maximumLength: 4000, precision: null, scale: null },
    };
    const field = {
        fieldId: f('notes'),
        label: 'Notes',
        presentation: { kind: 'multiline' },
    };
    const html = (0, editor_controls_js_1.renderValueControl)({
        row: { id: 'r1', values: { [f('notes')]: '\nFirst\nSecond' } },
        field,
        compiled: undefined,
        input,
        frozen: false,
        index: 0,
        accessibleName: null,
        focus: null,
        error: null,
    });
    strict_1.default.match(html, /<textarea[^>]*maxlength="4000"[^>]*>\n\nFirst\nSecond<\/textarea>/u, 'the editor text area lost its leading blank line or bound');
    const row = { id: 'r1', values: {} };
    const refused = (0, document_editor_js_1.captureDraftFields)(row, [field], new Map([[f('notes'), input]]), { [`draft:r1:${f('notes')}`]: '\r\nFirst\r\nSecond' });
    strict_1.default.deepEqual(refused, []);
    strict_1.default.equal(row.values[f('notes')], '\nFirst\nSecond');
});
(0, node_test_1.default)('verification witnesses for a rule on a currency field hold only its declared codes', () => {
    const base1 = (0, index_js_1.normalizeApplicationPackage)(applied([shipmentType]));
    const target = customization
        .customizationTargets(base1)
        .validationTargets.find((t) => t.entityId === shipment);
    const rule = (0, validation_draft_js_1.literalValidationDraft)(target, {
        fieldId: f('currency'),
        check: 'required',
        limit: '',
        message: 'Choose the currency.',
    });
    const plan = (0, formula_validation_plan_js_1.compileLiteralFormulaRules)((0, index_js_1.normalizeApplicationPackage)(applied([shipmentType, rule])));
    strict_1.default.ok(plan.status === 'compiled', JSON.stringify(plan));
    const seen = [];
    const walk = (value) => {
        if (Array.isArray(value))
            value.forEach(walk);
        else if (value && typeof value === 'object')
            for (const [key, inner] of Object.entries(value)) {
                if (key === f('currency'))
                    seen.push(inner);
                walk(inner);
            }
    };
    walk(plan.payload.witnesses);
    strict_1.default.ok(seen.length > 0, 'no witness names the currency field');
    for (const value of seen)
        strict_1.default.ok(value === null ||
            (typeof value === 'object' &&
                ['CAD', 'USD', 'EUR'].includes(String(value.value ?? value))) ||
            ['CAD', 'USD', 'EUR'].includes(String(value)), `a witness writes a value the field does not allow: ${JSON.stringify(value)}`);
});
