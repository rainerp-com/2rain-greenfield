"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const calculated_display_bindings_js_1 = require("../../packages/canonical-model/src/calculated-display-bindings.js");
const calculated_display_js_1 = require("../../packages/canonical-model/src/calculated-display.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const cad = { precision: 38, scale: 18, currency: 'CAD', unit: null };
const quantity = {
    precision: 38,
    scale: 18,
    currency: null,
    unit: 'northstar.app:unit.each',
};
const usd = { ...cad, currency: 'USD' };
const price = 'northstar.app:field.item_price_cad';
const cost = 'northstar.app:field.item_standard_cost_cad';
const record = 'northstar.app:surface.item_detail';
const list = 'northstar.app:surface.item_list';
(0, node_test_1.default)('calculated display arithmetic keeps exact signed decimals at the propagated scale', () => {
    const left = (0, calculated_display_js_1.decimalDisplayCoefficient)('9007199254740993.000000000000000001', cad);
    const right = (0, calculated_display_js_1.decimalDisplayCoefficient)('9007199254740993', cad);
    strict_1.default.ok(left && right);
    strict_1.default.equal((0, calculated_display_js_1.decimalDisplayText)((0, calculated_display_js_1.evaluateDisplayArithmetic)('subtract', left, 18, right, 18), 18), '0.000000000000000001');
    strict_1.default.equal((0, calculated_display_js_1.decimalDisplayText)((0, calculated_display_js_1.evaluateDisplayArithmetic)('add', -left, 18, right, 18), 18), '-0.000000000000000001');
    const quantityCoefficient = (0, calculated_display_js_1.decimalDisplayCoefficient)('0.000000000000000001', quantity);
    strict_1.default.ok(quantityCoefficient);
    strict_1.default.equal((0, calculated_display_js_1.decimalDisplayText)((0, calculated_display_js_1.evaluateDisplayArithmetic)('multiply', quantityCoefficient, 18, quantityCoefficient, 18), 36), '0.000000000000000000000000000000000001', 'multiplication must preserve both factors and all 36 decimal places');
    strict_1.default.equal((0, calculated_display_js_1.decimalDisplayCoefficient)('100000000000000000000', cad), null);
    strict_1.default.deepEqual((0, calculated_display_js_1.displayArithmeticType)('subtract', cad, cad), {
        ...cad,
        precision: 39,
    });
    strict_1.default.deepEqual((0, calculated_display_js_1.displayArithmeticType)('multiply', cad, quantity), {
        ...cad,
        precision: 76,
        scale: 36,
    });
    strict_1.default.equal((0, calculated_display_js_1.displayArithmeticType)('subtract', cad, usd), null);
    strict_1.default.equal((0, calculated_display_js_1.displayArithmeticType)('multiply', cad, cad), null);
});
(0, node_test_1.default)('v6 compiles a calculated display to its governed read sinks and refuses mixed currencies', () => {
    const authored = (0, index_js_1.parseVersionedAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json'));
    strict_1.default.ok(authored.languageVersion === 'v6');
    const baseline = (0, index_js_1.normalizeApplicationPackage)(authored);
    const target = (0, index_js_3.customizationTargets)(baseline).calculatedDisplayTargets?.find(({ recordSurfaceId }) => recordSurfaceId === record);
    strict_1.default.ok(target);
    const patch = (0, index_js_3.calculatedDisplayDraft)(target, {
        label: 'Margin CAD',
        operator: 'subtract',
        leftFieldId: price,
        rightFieldId: cost,
        listSurfaceId: list,
    });
    const applied = (0, index_js_3.applyCustomizationPatches)(authored, [patch]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const parsed = (0, index_js_1.parseVersionedAuthoredApplicationPackageJson)((0, index_js_1.canonicalize)(applied.authored));
    strict_1.default.ok(parsed.languageVersion === 'v6');
    const normalized = (0, index_js_1.normalizeApplicationPackage)(parsed);
    const encoder = new TextEncoder();
    // Exclude the higher floors from Books and DOCS-1's optional dependencies.
    const flagFree = (0, application_before_stock_count_workflow_js_1.withoutBooks)(structuredClone(authored));
    for (const query of flagFree.queries)
        if ('readModel' in query && query.readModel)
            for (const dependency of Object.values(query.readModel.queries))
                delete dependency.required;
    const compilerFixture = (0, index_js_1.normalizeApplicationPackage)({
        ...flagFree,
        calculatedDisplayFields: [patch.field],
    });
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(encoder.encode((0, index_js_1.canonicalize)(compilerFixture))));
    const references = compiled.bundle.releaseManifest.projections;
    strict_1.default.equal(references.find(({ familyId }) => familyId === protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog)?.requiredRuntimeCapability.minimumVersion, 4);
    strict_1.default.equal(references.find(({ familyId }) => familyId === protocol_js_1.PROJECTION_FAMILY_IDS.formulaRule)?.payloadSchemaVersion, 'northstar.formula-rule-payload/v1');
    const fieldId = patch.field.fieldId;
    const recordSurface = (0, helpers_js_1.projectionPayload)(compiled, protocol_js_1.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces.find(({ surfaceId }) => surfaceId === record);
    strict_1.default.ok(recordSurface);
    strict_1.default.ok(recordSurface.composition?.fields.some(({ field }) => field === fieldId));
    const projection = (familyId) => ({
        ...references.find((reference) => reference.familyId === familyId),
        payload: (0, helpers_js_1.projectionPayload)(compiled, familyId),
    });
    const pinned = {
        projections: {
            query: projection(protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
            formulaRule: projection(protocol_js_1.PROJECTION_FAMILY_IDS.formulaRule),
        },
    };
    strict_1.default.ok(!(0, surface_composition_js_1.compositionRelationTargets)(pinned, recordSurface).includes(fieldId), 'the record requests its calculated display as a result, without a relation lookup');
    strict_1.default.doesNotMatch(JSON.stringify(normalized.fields), new RegExp(fieldId, 'u'));
    strict_1.default.doesNotMatch(JSON.stringify(normalized.operations), new RegExp(fieldId, 'u'));
    strict_1.default.equal((0, calculated_display_bindings_js_1.retypedCalculatedDisplayField)(normalized, baseline, baseline), null);
    strict_1.default.equal((0, calculated_display_bindings_js_1.retypedCalculatedDisplayField)(normalized, {
        ...baseline,
        fields: baseline.fields.map((field) => field.fieldId === price ? { ...field, lifecycle: 'retired' } : field),
    }, baseline), fieldId);
    const incompatible = {
        ...parsed,
        calculatedDisplayFields: [
            {
                ...patch.field,
                expression: {
                    ...patch.field.expression,
                    right: {
                        kind: 'field',
                        schemaVersion: 'v6',
                        fieldId: 'northstar.app:field.item_standard_cost_usd',
                    },
                },
            },
        ],
    };
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(incompatible), /CANON_CALCULATED_DISPLAY_BINDING_UNSUPPORTED/u);
    const refused = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)(encoder.encode((0, index_js_1.canonicalize)({
        ...compilerFixture,
        calculatedDisplayFields: incompatible.calculatedDisplayFields,
    }))));
    strict_1.default.equal(refused.status, 'failed');
});
