"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const formula_validation_plan_js_1 = require("../../packages/compiler/src/formula-validation-plan.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const formula_validation_js_1 = require("../../packages/runtime/src/formula-validation.js");
const formula_validation_js_2 = require("../../packages/canonical-model/src/formula-validation.js");
const helpers_js_1 = require("../compiler/helpers.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const without_document_posting_js_1 = require("../helpers/without-document-posting.js");
const entityId = 'northstar.app:entity.location';
const name = 'northstar.app:field.location_name';
const code = 'northstar.app:field.location_code';
const parent = 'northstar.app:relation.location_parent';
(0, node_test_1.default)('v6 guards bind existing fields and one declared relation and raise the operation reader floor', () => {
    const authored = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)((0, index_js_1.parseVersionedAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')))));
    strict_1.default.ok(authored.languageVersion === 'v6');
    const revision = (0, index_js_1.normalizeApplicationPackage)(authored);
    const target = (0, targets_js_1.customizationTargets)(revision).validationTargets?.find((entry) => entry.entityId === entityId);
    strict_1.default.ok(target);
    const same = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
        fieldId: name,
        operator: 'notEqual',
        otherFieldId: code,
        message: 'Enter a name different from the location code.',
    }).rule;
    const related = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
        fieldId: name,
        operator: 'notEqual',
        otherFieldId: name,
        relationId: parent,
        message: 'Enter a name different from the parent location.',
    }).rule;
    const withRules = (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        formulaRules: [same, related],
    });
    const proof = (0, formula_validation_plan_js_1.compileLiteralFormulaRules)(withRules);
    strict_1.default.ok(proof.status === 'compiled', JSON.stringify(proof));
    for (const witness of proof.payload.witnesses) {
        strict_1.default.equal(witness.violating.length, 2);
        strict_1.default.ok(witness.satisfying.relatedValues?.[parent]?.[name]);
    }
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(new TextEncoder().encode((0, index_js_1.canonicalize)(withRules))));
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, 4);
    const result = (0, formula_validation_bindings_js_1.bindLiteralValidation)(related, withRules);
    strict_1.default.ok(result.status === 'bound');
    strict_1.default.deepEqual(result.binding.watchedRelationIds, [parent]);
    const incoming = {
        operationId: 'northstar.app:operation.location_create',
        businessDate: '2026-06-15',
        values: { [name]: 'North Warehouse' },
    };
    strict_1.default.equal((0, formula_validation_js_1.observeValidationRefusals)([result.binding], {
        ...incoming,
        pathValues: { [parent]: { [name]: 'North Warehouse' } },
    })[0]?.code, 'MODULE_VALIDATION_REFUSED');
    strict_1.default.deepEqual((0, formula_validation_js_1.observeValidationRefusals)([result.binding], {
        ...incoming,
        pathValues: { [parent]: null },
    }), []);
    strict_1.default.equal((0, formula_validation_js_1.observeValidationRefusals)([result.binding], incoming)[0]?.code, 'MODULE_VALIDATION_OPERAND_UNREADABLE');
    strict_1.default.equal((0, formula_validation_bindings_js_1.retypedFormulaRule)(withRules, {
        ...revision,
        relations: revision.relations.map((relation) => relation.relationId === parent
            ? { ...relation, lifecycle: 'retired' }
            : relation),
    }, revision), related.ruleId);
    const predicate = related.predicate;
    strict_1.default.ok(predicate.kind === 'comparison' && predicate.right.kind === 'path');
    const refused = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)(new TextEncoder().encode((0, index_js_1.canonicalize)({
        ...withRules,
        formulaRules: [
            same,
            {
                ...related,
                predicate: {
                    ...predicate,
                    right: { ...predicate.right, relationIds: [parent, parent] },
                },
            },
        ],
    }))));
    strict_1.default.ok(refused.status === 'failed');
    strict_1.default.ok(refused.diagnostics.some(({ code, subjectId }) => code === 'CANON_VALIDATION_BINDING_UNSUPPORTED' &&
        subjectId === related.ruleId));
});
(0, node_test_1.default)('a later-date guard compares both typed fields and distinguishes equality', () => {
    const schemaVersion = formula_validation_js_2.VALIDATION_NODE_VERSION;
    const start = 'northstar.app:field.start_date';
    const end = 'northstar.app:field.end_date';
    const check = (endDate) => (0, formula_validation_js_2.inspectValidation)({
        kind: 'comparison',
        schemaVersion,
        operator: 'greaterThan',
        left: { kind: 'field', schemaVersion, fieldId: end, select: 'value' },
        right: {
            kind: 'field',
            schemaVersion,
            fieldId: start,
            select: 'value',
        },
    }, (operand) => ({
        status: 'present',
        scalar: {
            kind: 'date',
            value: operand.kind !== 'link' && operand.fieldId === start
                ? '2026-12-31'
                : endDate,
        },
    }));
    strict_1.default.deepEqual(check('2026-12-31'), {
        status: 'evaluated',
        value: 'false',
    });
    strict_1.default.deepEqual(check('2027-01-01'), { status: 'evaluated', value: 'true' });
});
(0, node_test_1.default)('a validation path refuses company-owned storage even with an unscoped get', () => {
    const authored = (0, index_js_1.parseVersionedAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    strict_1.default.ok(authored.languageVersion === 'v6');
    const revision = (0, index_js_1.normalizeApplicationPackage)(authored);
    const target = (0, targets_js_1.customizationTargets)(revision).validationTargets.find((entry) => entry.entityId === entityId);
    const { rule } = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
        fieldId: name,
        otherFieldId: name,
        relationId: parent,
        operator: 'notEqual',
        message: 'Choose another name.',
    });
    const owned = 'northstar.app:entity.custom_depot';
    const variant = JSON.parse(JSON.stringify({ ...revision, formulaRules: [rule] }).replaceAll(entityId, owned));
    const result = (0, formula_validation_plan_js_1.compileLiteralFormulaRules)({
        ...variant,
        entities: variant.entities.map((entity) => entity.entityId === owned
            ? { ...entity, companyOwnership: 'entityOwned' }
            : entity),
    });
    strict_1.default.equal(result.status, 'refused');
});
