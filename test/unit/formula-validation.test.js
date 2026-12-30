"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const normalize_js_1 = require("../../packages/canonical-model/src/normalize.js");
const formula_validation_plan_js_1 = require("../../packages/compiler/src/formula-validation-plan.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const formula_validation_witness_js_1 = require("../../packages/compiler/src/formula-validation-witness.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const formula_validation_js_1 = require("../../packages/runtime/src/formula-validation.js");
const helpers_js_1 = require("../compiler/helpers.js");
const formula_validation_js_2 = require("../../packages/canonical-model/src/formula-validation.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const without_document_posting_js_1 = require("../helpers/without-document-posting.js");
(0, node_test_1.default)('calendar witnesses cross month and year boundaries without a clock', () => {
    strict_1.default.deepEqual((0, formula_validation_js_2.adjacentCalendarDates)('2024-02-29'), [
        '2024-02-28',
        '2024-02-29',
        '2024-03-01',
    ]);
    strict_1.default.deepEqual((0, formula_validation_js_2.adjacentCalendarDates)('2026-01-01'), [
        '2025-12-31',
        '2026-01-01',
        '2026-01-02',
    ]);
    strict_1.default.deepEqual((0, formula_validation_js_2.adjacentCalendarDates)('1900-02-29'), []);
    strict_1.default.deepEqual((0, formula_validation_js_2.adjacentCalendarDates)('9999-12-31'), [
        '9999-12-30',
        '9999-12-31',
    ]);
});
const field = {
    schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
    kind: 'field',
    fieldId: 'northstar.app:field.item_unit_cost',
    select: 'value',
};
function money(value, currency = 'CAD') {
    return {
        kind: 'decimal',
        value,
        precision: 38,
        scale: 4,
        currency,
        unit: null,
    };
}
const minimum = {
    schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
    kind: 'comparison',
    operator: 'greaterThanOrEqual',
    left: field,
    right: {
        schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
        kind: 'literal',
        scalar: money('9007199254740993.0001'),
    },
};
const required = {
    schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
    kind: 'required',
    operand: field,
};
(0, node_test_1.default)('Formula validation compares decimal thresholds exactly, including equality', () => {
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)(minimum, () => ({
        status: 'present',
        scalar: money('9007199254740993'),
    })), { status: 'evaluated', value: 'false' });
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)(minimum, () => ({
        status: 'present',
        scalar: money('9007199254740993.0001'),
    })), { status: 'evaluated', value: 'true' });
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)(minimum, () => ({
        status: 'present',
        scalar: money('9007199254740993.0001', 'USD'),
    })), { status: 'refused', code: 'VALIDATION_OPERAND_MALFORMED' });
});
(0, node_test_1.default)('Formula validation propagates absence through composition and preserves refusals', () => {
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)({ schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'not', term: minimum }, () => ({
        status: 'absent',
    })), { status: 'evaluated', value: 'unknown' });
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)({ schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'all', terms: [minimum, required] }, () => ({ status: 'absent' })), { status: 'evaluated', value: 'false' });
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)({ schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'any', terms: [minimum, required] }, () => ({
        status: 'refused',
        code: 'VALIDATION_OPERAND_UNREADABLE',
    })), { status: 'refused', code: 'VALIDATION_OPERAND_UNREADABLE' });
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)(required, () => ({
        status: 'present',
        scalar: { kind: 'boolean', value: false },
    })), { status: 'evaluated', value: 'true' });
});
(0, node_test_1.default)('a text-length operand counts Unicode code points', () => {
    const limit = {
        schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
        kind: 'comparison',
        operator: 'lessThanOrEqual',
        left: {
            schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
            kind: 'field',
            fieldId: 'northstar.app:field.item_name',
            select: 'textLength',
        },
        right: {
            schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
            kind: 'literal',
            scalar: { kind: 'integer', value: '2' },
        },
    };
    strict_1.default.deepEqual((0, formula_validation_js_2.inspectValidation)(limit, () => ({
        status: 'present',
        scalar: { kind: 'text', value: 'a😀' },
    })), { status: 'evaluated', value: 'true' });
});
(0, node_test_1.default)('a literal guard binds to the actual typed create and update operations', () => {
    const authored = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)((0, normalize_js_1.parseVersionedAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')))));
    strict_1.default.ok(authored.languageVersion === 'v6');
    const revision = (0, normalize_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal(Object.hasOwn(revision, 'formulaRules'), false);
    const price = 'northstar.app:field.item_price_cad';
    const rule = {
        kind: 'validationRule',
        schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
        ruleId: 'northstar.app:rule.custom_minimum_item_price',
        targetId: 'northstar.app:entity.item',
        boundOperationIds: [
            'northstar.app:operation.item_create',
            'northstar.app:operation.item_update',
        ],
        trigger: { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'afterDefaultsOrChangedFields' },
        absence: { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'validationThreeValued' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'Enter a price of at least $10.',
        fieldAnchors: [price],
        predicate: {
            schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
            kind: 'comparison',
            operator: 'greaterThanOrEqual',
            left: { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'field', fieldId: price, select: 'value' },
            right: {
                schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
                kind: 'literal',
                scalar: { ...money('10'), currency: null },
            },
        },
    };
    const patch = (0, patch_js_1.parseCustomizationPatch)({ kind: 'addValidation', rule });
    strict_1.default.ok(patch.status === 'parsed', JSON.stringify(patch));
    const applied = (0, apply_js_1.applyCustomizationPatches)(authored, [patch.patch]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const declaredSource = (0, normalize_js_1.parseVersionedAuthoredApplicationPackageJson)(JSON.stringify(applied.authored));
    strict_1.default.ok(declaredSource.languageVersion === 'v6');
    const declared = (0, normalize_js_1.normalizeApplicationPackage)(declaredSource);
    strict_1.default.deepEqual(declared.formulaRules, [rule]);
    const plan = (0, formula_validation_plan_js_1.compileLiteralFormulaRules)(declared);
    strict_1.default.ok(plan.status === 'compiled', JSON.stringify(plan));
    strict_1.default.equal(plan.payload.bindings[0]?.rule.ruleId, rule.ruleId);
    strict_1.default.equal(plan.payload.witnesses.length, 2);
    strict_1.default.deepEqual((0, formula_validation_plan_js_1.compileLiteralFormulaRules)(revision), { status: 'absent' });
    const authoredRuleFixture = (0, normalize_js_1.normalizeApplicationPackage)({
        ...authored,
        formulaRules: [rule],
    });
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(new TextEncoder().encode((0, canonicalize_js_1.canonicalize)(authoredRuleFixture))));
    const references = compiled.bundle.releaseManifest.projections;
    strict_1.default.equal(references.find(({ familyId }) => familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, 3);
    strict_1.default.equal(references.find(({ familyId }) => familyId === protocol_js_1.PROJECTION_FAMILY_IDS.formulaRule)?.payloadSchemaVersion, 'northstar.formula-rule-payload/v1');
    const bound = (0, formula_validation_bindings_js_1.bindLiteralValidation)(rule, revision);
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    strict_1.default.deepEqual(Object.keys(bound.binding.watchedFields), [price]);
    strict_1.default.equal((0, formula_validation_bindings_js_1.retypedFormulaRule)(declared, revision, revision), null);
    strict_1.default.equal((0, formula_validation_bindings_js_1.retypedFormulaRule)(declared, {
        ...revision,
        fields: revision.fields.map((field) => field.fieldId === price ? { ...field, lifecycle: 'retired' } : field),
    }, revision), rule.ruleId);
    const update = (prior, current) => (0, formula_validation_js_1.observeValidationRefusals)([bound.binding], {
        operationId: rule.boundOperationIds[1],
        businessDate: '2026-06-15',
        previousValues: { [price]: prior },
        values: { [price]: current },
    });
    strict_1.default.deepEqual(update('9.00', '9'), []);
    strict_1.default.deepEqual((0, formula_validation_js_1.observeValidationRefusals)([bound.binding], {
        operationId: rule.boundOperationIds[1],
        businessDate: null,
        previousValues: { [price]: 'malformed old value' },
        values: { [price]: 'malformed old value' },
        updatedFieldIds: ['northstar.app:field.item_name'],
    }), []);
    strict_1.default.deepEqual(update('11', '9'), [
        {
            code: 'MODULE_VALIDATION_REFUSED',
            fieldAnchors: [price],
            message: rule.message,
            ruleId: rule.ruleId,
        },
    ]);
    strict_1.default.equal(update('11', 'eleven')[0]?.code, 'MODULE_VALIDATION_OPERAND_MALFORMED');
    strict_1.default.ok(rule.predicate.kind === 'comparison');
    const wrongCurrencyRule = {
        ...rule,
        predicate: {
            ...rule.predicate,
            right: { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'literal', scalar: money('10', 'USD') },
        },
    };
    strict_1.default.deepEqual((0, formula_validation_bindings_js_1.bindLiteralValidation)(wrongCurrencyRule, revision), {
        status: 'refused',
        message: 'The field and its bound must have the same type, currency and unit.',
    });
    const unprovedRule = {
        ...rule,
        predicate: {
            schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION,
            kind: 'all',
            terms: [
                rule.predicate,
                { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'not', term: rule.predicate },
                { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'required', operand: rule.predicate.left },
            ],
        },
    };
    const refused = (0, index_js_1.compileApplication)((0, helpers_js_1.compilerInput)(new TextEncoder().encode((0, canonicalize_js_1.canonicalize)({
        ...authoredRuleFixture,
        formulaRules: [unprovedRule],
    }))));
    strict_1.default.ok(refused.status !== 'compiled');
    strict_1.default.ok(refused.diagnostics.some(({ code, subjectId }) => code === 'COMPILER_TYPE_INVALID' && subjectId === rule.ruleId), JSON.stringify(refused.diagnostics));
    const exactDecimal = (value) => ({
        ...money(value),
        currency: null,
    });
    const upper = (0, formula_validation_bindings_js_1.bindLiteralValidation)({
        ...rule,
        ruleId: 'northstar.app:rule.custom_maximum_item_price',
        message: 'Enter a price of at most $20.',
        predicate: {
            ...rule.predicate,
            operator: 'lessThanOrEqual',
            right: { schemaVersion: formula_validation_js_2.VALIDATION_NODE_VERSION, kind: 'literal', scalar: exactDecimal('20') },
        },
    }, revision);
    strict_1.default.ok(upper.status === 'bound');
    const witness = (prior, proposed) => ({
        previousValues: { [price]: exactDecimal(prior) },
        values: { [price]: exactDecimal(proposed) },
    });
    const proofs = (0, formula_validation_witness_js_1.proveJointValidationWitnesses)({
        operationId: 'northstar.app:operation.item_update',
        kind: 'update',
        businessDate: '2026-06-15',
    }, [bound.binding, upper.binding], [
        witness('10.00', '10'),
        witness('12', '10'),
        witness('12', '9'),
        witness('12', '21'),
    ]);
    strict_1.default.ok(proofs.status === 'proved', JSON.stringify(proofs));
    strict_1.default.equal(proofs.satisfying.previousValues?.[price]?.value, '12');
    strict_1.default.deepEqual(proofs.violating.map(({ ruleId, refusalCode, values }) => [
        ruleId,
        refusalCode,
        values[price]?.value,
    ]), [
        [rule.ruleId, 'MODULE_VALIDATION_REFUSED', '9'],
        [upper.binding.rule.ruleId, 'MODULE_VALIDATION_REFUSED', '21'],
    ]);
    strict_1.default.equal((0, formula_validation_bindings_js_1.bindLiteralValidation)({
        ...rule,
        boundOperationIds: ['northstar.app:operation.location_archive'],
    }, revision).status, 'refused');
});
