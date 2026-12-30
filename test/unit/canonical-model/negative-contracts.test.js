"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../../packages/compiler/src/index.js");
const builder_js_1 = require("../../../packages/domain/src/app/builder.js");
const v3_definition_js_1 = require("../../compiler/v3-definition.js");
const package_byte_boundary_js_1 = require("../../helpers/package-byte-boundary.js");
const q1_predicate_corpus_js_1 = require("../../helpers/q1-predicate-corpus.js");
const demonstrateUnsupportedAggregate = process.env.Q1P3A_DEMONSTRATE_UNSUPPORTED_AGGREGATE === '1';
function fixture() {
    return (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)('test/fixtures/canonical-model/representative.authored.json'));
}
// A real composed-application relation, not the representative canonical
// fixture: the fixture's relation has no validated dedicated storage, so
// lowering it fails for an unrelated reason and cannot witness anything.
const relationWitnessId = 'northstar.app:relation.inventory_movement_transaction_line';
function relationWitness() {
    return structuredClone((0, builder_js_1.composedApplicationDefinition)());
}
function relationWitnessIndex(authored) {
    const index = authored.relations.findIndex((relation) => relation.relationId === relationWitnessId);
    strict_1.default.notEqual(index, -1, `missing relation witness ${relationWitnessId}`);
    return index;
}
function expectDiagnostic(action, code, expected = {}) {
    strict_1.default.throws(action, (error) => {
        strict_1.default.ok(error instanceof index_js_1.CanonicalModelError);
        const found = error.diagnostics.find((entry) => entry.code === code);
        strict_1.default.ok(found, `expected ${code}: ${JSON.stringify(error.diagnostics)}`);
        for (const [key, value] of Object.entries(expected)) {
            strict_1.default.equal(found[key], value);
        }
        strict_1.default.equal(typeof found.path, 'string');
        strict_1.default.equal(typeof found.rule, 'string');
        strict_1.default.equal(typeof found.acceptedAlternative, 'string');
        return true;
    });
}
/**
 * One past the newest readable version. `CANON_VERSION_UNSUPPORTED` can only be
 * observed with a version the language does NOT have, so this probe has to
 * move on every cut. Deriving it means the next cut cannot silently downgrade
 * this control into a mixed-node probe.
 */
function oneVersionPastNewestReadable() {
    const newest = Number(index_js_1.LATEST_LANGUAGE_VERSION.replace(/^v/, ''));
    if (!Number.isInteger(newest)) {
        throw new Error(`newest readable language version is not numeric: ${index_js_1.LATEST_LANGUAGE_VERSION}`);
    }
    return `v${newest + 1}`;
}
/**
 * The pair, because either half alone proves less than it appears to.
 *
 * An UNSUPPORTED ENVELOPE is refused by the discriminated union before any
 * nested node is read, so on its own it says nothing about nested refusal. A
 * SUPPORTED ENVELOPE AT THE NEWLY CUT VERSION carrying an unsupported nested
 * node is the half that matters after a cut: it proves the new version did not
 * arrive with a hole where nested admission used to be. The existing probe in
 * the test below is the second shape at an OLD version; this is the same shape
 * at the new one, which is the version a cut can break.
 *
 * Both sides are derived from the constants, so the next cut inherits them.
 */
(0, node_test_1.default)('an unsupported version is refused in the envelope and in a nested node at the newest version', () => {
    const unsupported = oneVersionPastNewestReadable();
    const unsupportedEnvelope = structuredClone(fixture());
    unsupportedEnvelope.languageVersion = unsupported;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unsupportedEnvelope), 'CANON_VERSION_UNSUPPORTED');
    const newestEnvelope = replaceEveryVersion(structuredClone(fixture()), index_js_1.LATEST_LANGUAGE_VERSION);
    newestEnvelope.normalizationProfileVersion = `northstar.normalization/${index_js_1.LATEST_LANGUAGE_VERSION}`;
    // It normalizes before the node is spoiled, so the refusal below is
    // attributable to the node and not to the re-authoring.
    (0, index_js_1.normalizeApplicationPackage)(structuredClone(newestEnvelope));
    newestEnvelope.modules[0].schemaVersion = unsupported;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(newestEnvelope), 'CANON_VERSION_UNSUPPORTED');
});
function replaceEveryVersion(value, to) {
    if (typeof value === 'string') {
        return /^v[0-9]+$/u.test(value) ? to : value;
    }
    if (Array.isArray(value)) {
        return value.map((entry) => replaceEveryVersion(entry, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceEveryVersion(entry, to),
        ]));
    }
    return value;
}
(0, node_test_1.default)('unknown kinds, versions, properties, slots, and status roles fail closed', () => {
    const unknownKind = structuredClone(fixture());
    unknownKind.modules[0].kind = 'moduleAlias';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unknownKind), 'CANON_KIND_UNSUPPORTED');
    const unknownVersion = structuredClone(fixture());
    // Was 'v4' until Q1-P5 cut v4, then 'v5' until `5g3-sm-impl` cut v5. A
    // control that probes with a version the language later GAINS stops
    // observing the fact it asserts -- it silently becomes a mixed-node probe,
    // which is a different test that already exists. The comment always said
    // this tracks one past the newest readable version; it is now derived from
    // the constant instead of being a literal that says so, so the next cut
    // moves it without anyone remembering to.
    unknownVersion.modules[0].schemaVersion = oneVersionPastNewestReadable();
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unknownVersion), 'CANON_VERSION_UNSUPPORTED');
    const hiddenHook = structuredClone(fixture());
    hiddenHook.operations[0].handler = 'src/run.ts';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(hiddenHook), 'CANON_SCHEMA_INVALID', { objectId: 'northstar.inventory:operation.item_archive' });
    const unknownSlot = structuredClone(fixture());
    unknownSlot.surfaces[0].slots[0].slot = 'sidebar';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unknownSlot), 'CANON_SURFACE_SLOT_UNSUPPORTED', { objectId: 'northstar.inventory:surface.item_record' });
    const unknownStatus = structuredClone(fixture());
    unknownStatus.surfaces[0].statusRoles.push('neutral');
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unknownStatus), 'CANON_SURFACE_STATUS_ROLE_UNSUPPORTED');
});
(0, node_test_1.default)('the runtime predicate fence is strict, version-dispatched, and admits only literal true', () => {
    for (const schemaVersion of ['v0-experimental', 'v1', 'v2', 'v3']) {
        const receipt = (0, index_js_1.inspectPredicateForExecution)({
            kind: 'booleanPredicate',
            schemaVersion,
            value: true,
        });
        strict_1.default.equal(receipt.outcome, 'accepted');
        strict_1.default.deepEqual(receipt.outcome === 'accepted' && receipt.predicate, {
            kind: 'booleanPredicate',
            schemaVersion,
            value: true,
        });
        strict_1.default.equal(Object.isFrozen(receipt), true);
        strict_1.default.equal(receipt.outcome === 'accepted' && Object.isFrozen(receipt.predicate), true);
    }
    strict_1.default.deepEqual((0, index_js_1.inspectPredicateForExecution)({
        kind: 'booleanPredicate',
        schemaVersion: 'unknown',
        value: true,
    }), {
        kind: 'predicateKernelReceipt',
        nodeSchemaVersion: 'unknown',
        outcome: 'rejected',
        reason: 'unsupported-node-version',
        schemaVersion: 'northstar.predicate-kernel-receipt/v1',
    });
    strict_1.default.equal((0, index_js_1.inspectPredicateForExecution)({
        kind: 'booleanPredicate',
        schemaVersion: 'v2',
        unexpectedAuthority: 'x',
        value: true,
    }).reason, 'invalid-node-shape');
    strict_1.default.equal((0, index_js_1.inspectPredicateForExecution)({
        kind: 'booleanPredicate',
        schemaVersion: 'v2',
        value: false,
    }).reason, 'unsupported-literal');
});
(0, node_test_1.default)('absent comparisons are total at every predicate binding position', () => {
    const comparison = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v2',
            targetId: 'northstar.inventory:field.item_quantity',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'lessThan',
        schemaVersion: 'v2',
        value: {
            kind: 'integerValue',
            schemaVersion: 'v2',
            value: '5',
        },
    };
    const expectedDispositions = {
        derivation: 'derive-false',
        guard: 'disable-guarded-path',
        operationPrecondition: 'reject-operation',
        queryFilter: 'exclude-row',
        validation: 'reject-value',
        visibilityCondition: 'hide-content',
    };
    for (const [bindingPosition, falseDisposition] of Object.entries(expectedDispositions)) {
        const receipt = (0, index_js_1.inspectPredicateForExecution)(comparison, {
            bindingPosition: bindingPosition,
            resolveComparison: () => ({ presence: 'absent' }),
        });
        strict_1.default.equal(receipt.outcome, 'evaluated');
        strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.result, false);
        strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.falseDisposition, falseDisposition);
    }
    const negated = (0, index_js_1.inspectPredicateForExecution)({ kind: 'notPredicate', schemaVersion: 'v2', term: comparison }, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => ({ presence: 'absent' }),
    });
    strict_1.default.equal(negated.outcome, 'evaluated');
    strict_1.default.equal(negated.outcome === 'evaluated' && negated.result, true);
    const undefinedResolution = (0, index_js_1.inspectPredicateForExecution)(comparison, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => undefined,
    });
    strict_1.default.equal(undefinedResolution.outcome, 'rejected');
    strict_1.default.equal(undefinedResolution.outcome === 'rejected' && undefinedResolution.reason, 'invalid-comparison-resolution');
    for (const schemaVersion of ['v0-experimental', 'v1', 'v2', 'v3']) {
        const versioned = structuredClone(comparison);
        versioned.schemaVersion = schemaVersion;
        versioned.field.schemaVersion = schemaVersion;
        versioned.value.schemaVersion = schemaVersion;
        const receipt = (0, index_js_1.inspectPredicateForExecution)(versioned, {
            bindingPosition: 'queryFilter',
            resolveComparison: () => ({ presence: 'absent' }),
        });
        strict_1.default.equal(receipt.outcome, 'evaluated');
        strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.result, false);
    }
    const unknownNestedVersion = (0, index_js_1.inspectPredicateForExecution)({
        kind: 'notPredicate',
        schemaVersion: 'v2',
        term: { ...comparison, schemaVersion: 'unknown' },
    }, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => ({ presence: 'absent' }),
    });
    strict_1.default.equal(unknownNestedVersion.outcome, 'rejected');
    strict_1.default.equal(unknownNestedVersion.outcome === 'rejected' && unknownNestedVersion.reason, 'unsupported-node-version');
    const emptyAll = (0, index_js_1.inspectPredicateForExecution)({ kind: 'allPredicate', schemaVersion: 'v2', terms: [] }, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => ({ presence: 'absent' }),
    });
    const emptyAny = (0, index_js_1.inspectPredicateForExecution)({ kind: 'anyPredicate', schemaVersion: 'v2', terms: [] }, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => ({ presence: 'absent' }),
    });
    strict_1.default.equal(emptyAll.outcome === 'evaluated' && emptyAll.result, true);
    strict_1.default.equal(emptyAny.outcome === 'evaluated' && emptyAny.result, false);
});
(0, node_test_1.default)('predicate evaluation starts at normalization root depth', () => {
    let maximumDepthPredicate = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v2',
            targetId: 'northstar.inventory:field.item_quantity',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'lessThan',
        schemaVersion: 'v2',
        value: {
            kind: 'integerValue',
            schemaVersion: 'v2',
            value: '5',
        },
    };
    for (let depth = 0; depth < 24; depth += 1) {
        maximumDepthPredicate = {
            kind: 'notPredicate',
            schemaVersion: 'v2',
            term: maximumDepthPredicate,
        };
    }
    const depthReceipt = (0, index_js_1.inspectPredicateForExecution)(maximumDepthPredicate, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => ({ presence: 'absent' }),
    });
    strict_1.default.equal(depthReceipt.outcome, 'rejected');
    strict_1.default.equal(depthReceipt.outcome === 'rejected' && depthReceipt.reason, 'expression-depth-exceeded');
});
(0, node_test_1.default)('predicate evaluation rejects inherited binding-position names', () => {
    let comparisons = 0;
    const inheritedPosition = (0, index_js_1.inspectPredicateForExecution)({
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v2',
            targetId: 'northstar.inventory:field.item_quantity',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'lessThan',
        schemaVersion: 'v2',
        value: {
            kind: 'integerValue',
            schemaVersion: 'v2',
            value: '5',
        },
    }, {
        bindingPosition: 'toString',
        resolveComparison: () => {
            comparisons += 1;
            return { presence: 'absent' };
        },
    });
    strict_1.default.equal(inheritedPosition.outcome, 'rejected');
    strict_1.default.equal(inheritedPosition.outcome === 'rejected' && inheritedPosition.reason, 'invalid-binding-position');
    strict_1.default.equal(comparisons, 0);
});
(0, node_test_1.default)('F3 operators and the complete v2 aggregate spelling stay compile-time rejected', () => {
    for (const operator of ['greaterThanOrEqual', 'lessThanOrEqual']) {
        const authored = structuredClone(fixture());
        authored.queries[0].filter = {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v0-experimental',
                targetId: 'northstar.inventory:field.item_name',
            },
            kind: 'fieldComparisonPredicate',
            operator,
            schemaVersion: 'v0-experimental',
            value: {
                kind: 'textValue',
                schemaVersion: 'v0-experimental',
                value: 'M',
            },
        };
        expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(authored), 'CANON_SCHEMA_INVALID');
    }
    for (const presence of ['optional', 'required']) {
        for (const operator of ['sum', 'count', 'min', 'max']) {
            const aggregate = structuredClone(fixture());
            const quantity = aggregate.fields.find((field) => field.fieldId === 'northstar.inventory:field.item_quantity');
            strict_1.default.ok(quantity);
            quantity.presence = presence;
            aggregate.queries[0].aggregates = [
                {
                    field: {
                        kind: 'fieldReference',
                        schemaVersion: 'v0-experimental',
                        targetId: quantity.fieldId,
                    },
                    function: operator,
                    kind: 'aggregateSelection',
                    schemaVersion: 'v0-experimental',
                },
            ];
            if (process.env.Q1P3A_DEMONSTRATE_V2_AGGREGATE_ADMISSION === '1' &&
                presence === 'required' &&
                operator === 'sum') {
                (0, index_js_1.normalizeApplicationPackage)(aggregate);
            }
            else {
                expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(aggregate), 'CANON_SCHEMA_INVALID');
            }
        }
    }
    const ruledSingularShape = structuredClone(fixture());
    ruledSingularShape.queries[0].aggregate = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v0-experimental',
            targetId: 'northstar.inventory:field.item_quantity',
        },
        kind: 'queryAggregateSelection',
        operator: 'sum',
        schemaVersion: 'v0-experimental',
        selectionId: 'northstar.inventory:selection.item_quantity_sum',
    };
    ruledSingularShape.queries[0].queryType = 'aggregate';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(ruledSingularShape), 'CANON_SCHEMA_INVALID');
});
(0, node_test_1.default)('query aggregate semantics are total, exact, strict, and sum-only', () => {
    strict_1.default.equal(index_js_1.CanonicalScalarSchema.safeParse({
        kind: 'exactDecimalValue',
        schemaVersion: 'v2',
        value: '-0.25',
    }).success, false, 'v2 cannot represent the negative sub-unit value that v3 must admit');
    for (const candidate of q1_predicate_corpus_js_1.Q1_AGGREGATE_PARITY_CASES) {
        const receipt = (0, index_js_1.evaluateQueryAggregateSemantics)({
            elements: candidate.elements.map((value) => ({
                presence: 'present',
                value,
            })),
            field: candidate.field.kind === 'quantityFieldType'
                ? {
                    ...candidate.field,
                    baseUnitId: 'northstar.inventory:unit.each',
                    presence: 'required',
                }
                : { ...candidate.field, presence: 'required' },
            operator: 'sum',
            profileVersion: index_js_1.QUERY_AGGREGATE_PROFILE_VERSION,
        });
        strict_1.default.equal(receipt.outcome, 'evaluated', candidate.caseId);
        strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.result.value, candidate.expected);
        strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.result.precision, 38);
        strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.costClass, 'tenantBoundedScan');
        if (candidate.field.kind === 'quantityFieldType') {
            strict_1.default.equal(receipt.outcome === 'evaluated' && receipt.result.kind, 'quantityResult');
            strict_1.default.equal(receipt.outcome === 'evaluated' &&
                receipt.result.kind === 'quantityResult' &&
                receipt.result.baseUnitId, 'northstar.inventory:unit.each');
        }
    }
    const field = {
        fieldId: 'northstar.q1:field.aggregate_exact_decimal',
        kind: 'exactDecimalFieldType',
        precision: 38,
        presence: 'required',
        scale: 0,
    };
    const rejectedCases = [
        {
            expected: 'optional-aggregand',
            value: { field: { ...field, presence: 'optional' } },
        },
        {
            expected: 'required-element-absent',
            value: { elements: [{ presence: 'absent' }] },
        },
        {
            expected: 'numeric-overflow',
            value: {
                elements: [
                    {
                        presence: 'present',
                        value: '99999999999999999999999999999999999999',
                    },
                    { presence: 'present', value: '1' },
                ],
            },
        },
        {
            expected: 'unsupported-profile-version',
            value: { profileVersion: 'northstar.query-aggregate-profile/v2' },
        },
        {
            expected: 'invalid-request-shape',
            value: { repairBeforeMeasurement: true },
        },
        {
            expected: 'invalid-element-shape',
            value: { elements: [{ presence: 'present', value: '-0' }] },
        },
        {
            expected: 'unsupported-field-type',
            value: { field: { ...field, kind: 'integerFieldType' } },
        },
    ];
    const request = {
        elements: [{ presence: 'present', value: '1' }],
        field,
        operator: 'sum',
        profileVersion: index_js_1.QUERY_AGGREGATE_PROFILE_VERSION,
    };
    strict_1.default.equal(Object.isFrozen(request.field), false);
    (0, index_js_1.evaluateQueryAggregateSemantics)(request);
    strict_1.default.equal(Object.isFrozen(request.field), false, 'the pure evaluator must not freeze or mutate caller-owned input');
    for (const candidate of rejectedCases) {
        const receipt = (0, index_js_1.evaluateQueryAggregateSemantics)({
            ...request,
            ...candidate.value,
        });
        strict_1.default.deepEqual(receipt, {
            kind: 'queryAggregateKernelReceipt',
            outcome: 'rejected',
            reason: candidate.expected,
            schemaVersion: 'northstar.query-aggregate-kernel-receipt/v1',
        });
    }
    for (const operator of ['count', 'min', 'max']) {
        const receipt = (0, index_js_1.evaluateQueryAggregateSemantics)({
            ...request,
            operator,
        });
        if (demonstrateUnsupportedAggregate && operator === 'count') {
            strict_1.default.equal(receipt.outcome, 'evaluated');
            continue;
        }
        strict_1.default.equal(receipt.outcome, 'rejected');
        strict_1.default.equal(receipt.outcome === 'rejected' && receipt.reason, 'unsupported-operator');
    }
});
(0, node_test_1.default)('v3 aggregate admission rejects optional, unused, and unsupported shapes', () => {
    const missingReservation = (0, v3_definition_js_1.v3AggregateModule)();
    delete missingReservation.impactAnalyses;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(missingReservation), 'CANON_SCHEMA_INVALID');
    const populatedReservation = (0, v3_definition_js_1.v3AggregateModule)();
    populatedReservation.impactAnalyses = [{}];
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(populatedReservation), 'CANON_SCHEMA_INVALID');
    const optional = (0, v3_definition_js_1.v3AggregateModule)();
    optional.fields.find((field) => field.fieldId === 'northstar.modulefixture:field.master_amount').presence = 'optional';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(optional), 'CANON_QUERY_AGGREGATE_OPTIONAL_UNSUPPORTED', { objectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery });
    const unused = (0, v3_definition_js_1.v3AggregateModule)();
    const unusedQuery = unused.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    unusedQuery.parameters = [
        ...unusedQuery.parameters,
        {
            kind: 'queryParameterDefinition',
            orderKey: 30,
            parameterId: 'northstar.modulefixture:parameter.unused',
            schemaVersion: 'v3',
        },
    ];
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unused), 'CANON_QUERY_PARAMETER_UNUSED', { objectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery });
    const unsupportedOperator = (0, v3_definition_js_1.v3AggregateModule)();
    unsupportedOperator.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery).aggregate.operator = 'count';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unsupportedOperator), 'CANON_SCHEMA_INVALID');
    const tooManyRows = (0, v3_definition_js_1.v3AggregateModule)();
    tooManyRows.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery).maximumResultCount = 2;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(tooManyRows), 'CANON_SCHEMA_INVALID');
    const tooManyParameters = (0, v3_definition_js_1.v3AggregateModule)();
    tooManyParameters.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery).parameters = Array.from({ length: 65 }, (_, index) => ({
        kind: 'queryParameterDefinition',
        orderKey: index,
        parameterId: `northstar.modulefixture:parameter.bound_${index}`,
        schemaVersion: 'v3',
    }));
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(tooManyParameters), 'CANON_SCHEMA_INVALID');
    const crossEntity = (0, v3_definition_js_1.v3AggregateModule)();
    const crossEntityQuery = crossEntity.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    crossEntityQuery.aggregate.field.targetId = 'northstar.modulefixture:field.master_role_kind';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(crossEntity), 'CANON_QUERY_AGGREGATE_FIELD_LOCALITY', { objectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery });
    const wrongSourceType = (0, v3_definition_js_1.v3AggregateModule)();
    const wrongSourceQuery = wrongSourceType.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    wrongSourceQuery.aggregate.field.targetId = 'northstar.modulefixture:field.master_number';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(wrongSourceType), 'CANON_QUERY_AGGREGATE_TYPE_UNSUPPORTED', { objectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery });
    const unresolvedParameter = (0, v3_definition_js_1.v3AggregateModule)();
    const unresolvedQuery = unresolvedParameter.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    const unresolvedTerms = unresolvedQuery.filter.terms;
    unresolvedTerms[0].value.parameterId =
        'northstar.modulefixture:parameter.missing';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unresolvedParameter), 'CANON_QUERY_PARAMETER_UNRESOLVED', { objectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery });
    const incompatibleParameter = (0, v3_definition_js_1.v3AggregateModule)();
    const incompatibleQuery = incompatibleParameter.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    const terms = incompatibleQuery.filter.terms;
    terms[1].value.parameterId =
        v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(incompatibleParameter), 'CANON_QUERY_PARAMETER_TYPE_MISMATCH', { objectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery });
    for (const authoredAuthority of [
        { path: 'query', property: 'groupBy', value: [] },
        { path: 'query', property: 'selections', value: [] },
        {
            path: 'aggregate',
            property: 'resultType',
            value: { kind: 'exactDecimalAggregateResultType' },
        },
        {
            path: 'parameter',
            property: 'parameterType',
            value: { kind: 'textFieldType' },
        },
        { path: 'parameter', property: 'presence', value: 'optional' },
    ]) {
        const candidate = (0, v3_definition_js_1.v3AggregateModule)();
        const query = candidate.queries.find((entry) => entry.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
        const target = authoredAuthority.path === 'aggregate'
            ? query.aggregate
            : authoredAuthority.path === 'parameter'
                ? (query.parameters[0] ?? {})
                : query;
        target[authoredAuthority.property] = authoredAuthority.value;
        expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(candidate), 'CANON_SCHEMA_INVALID');
    }
});
(0, node_test_1.default)('unresolved and wrong-kind references fail with structured diagnostics', () => {
    const unresolved = structuredClone(fixture());
    unresolved.queries[0].sourceEntity.targetId =
        'northstar.inventory:entity.missing';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(unresolved), 'CANON_REFERENCE_UNRESOLVED', { objectId: 'northstar.inventory:query.item_get' });
    const wrongKind = structuredClone(fixture());
    wrongKind.queries[0].sourceEntity.kind = 'fieldReference';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(wrongKind), 'CANON_REFERENCE_KIND_MISMATCH', { objectId: 'northstar.inventory:query.item_get' });
});
(0, node_test_1.default)('cross-package references parse and then reject as unsupported in v0', () => {
    const crossPackage = structuredClone(fixture());
    crossPackage.relations[0].targetEntity.targetId =
        'vendor.catalog:entity.item';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(crossPackage), 'CANON_REFERENCE_CROSS_PACKAGE_UNSUPPORTED', { objectId: 'northstar.inventory:relation.item_alias_parent' });
});
(0, node_test_1.default)('external capability requirements resolve by exact ID without widening ordinary references', () => {
    const definition = (0, v3_definition_js_1.v3AggregateModule)();
    const capabilityId = 'vendor.inventory:capability.posting';
    definition.capabilityRequirements.push({
        capabilityId,
        capabilityVersion: 1,
        declaredEffects: ['appendFact'],
        kind: 'capabilityRequirement',
        requiredProjections: ['operation', 'verification'],
        schemaVersion: 'v3',
        supportStatus: 'supported',
    });
    const operation = definition.operations[0];
    operation.effect = {
        capability: {
            kind: 'capabilityReference',
            schemaVersion: 'v3',
            targetId: capabilityId,
        },
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v3',
    };
    operation.tier = 'o1';
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    strict_1.default.equal(normalized.capabilityRequirements.some((requirement) => requirement.capabilityId === capabilityId), true);
    operation.effect.capability.targetId = 'vendor.inventory:capability.unregistered';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(definition), 'CANON_REFERENCE_UNRESOLVED', { objectId: String(operation.operationId) });
});
(0, node_test_1.default)('duplicate JSON keys and lone surrogates reject before normalization', () => {
    expectDiagnostic(() => (0, index_js_1.parseAuthoredApplicationPackageJson)('{"kind":"a","kind":"b"}'), 'CANON_JSON_DUPLICATE_KEY', { path: '$.kind' });
    expectDiagnostic(() => (0, index_js_1.parseAuthoredApplicationPackageJson)('{"value":"\\ud800"}'), 'CANON_UNICODE_LONE_SURROGATE', { path: '$.value' });
});
(0, node_test_1.default)('branded IDs and exact business scalar shapes are runtime validated', () => {
    strict_1.default.equal(index_js_1.CanonicalIdSchema.safeParse('northstar.inventory:field.sku').success, true);
    strict_1.default.equal(index_js_1.CanonicalIdSchema.safeParse('Field SKU').success, false);
    strict_1.default.equal(index_js_1.FieldTypeSchema.safeParse({
        kind: 'exactDecimalFieldType',
        schemaVersion: 'v0-experimental',
        precision: 20,
        scale: 6,
        representation: 'canonicalString',
    }).success, true);
    strict_1.default.equal(index_js_1.FieldTypeSchema.safeParse({
        kind: 'moneyFieldType',
        schemaVersion: 'v0-experimental',
        precision: 20,
        scale: 2,
        representation: 'canonicalString',
        currencyCode: 'USD',
        minorUnit: 2,
        defaultValue: 1.1,
    }).success, false);
});
(0, node_test_1.default)('duplicate order keys and expression depth exceedance fail deterministically', () => {
    const duplicateOrder = structuredClone(fixture());
    duplicateOrder.fields[1].orderKey = duplicateOrder.fields[0].orderKey;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(duplicateOrder), 'CANON_ORDER_KEY_DUPLICATE');
    const duplicateEntityOrder = structuredClone(fixture());
    duplicateEntityOrder.entities[1].orderKey =
        duplicateEntityOrder.entities[0].orderKey;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(duplicateEntityOrder), 'CANON_ORDER_KEY_DUPLICATE', { objectId: 'northstar.inventory:module.inventory' });
    const independentFieldScopes = structuredClone(fixture());
    independentFieldScopes.fields[5].orderKey =
        independentFieldScopes.fields[0].orderKey;
    strict_1.default.doesNotThrow(() => (0, index_js_1.normalizeApplicationPackage)(independentFieldScopes));
    const tooDeep = structuredClone(fixture());
    let predicate = {
        kind: 'booleanPredicate',
        schemaVersion: 'v3',
        value: true,
    };
    for (let index = 0; index < 25; index += 1) {
        predicate = {
            kind: 'notPredicate',
            schemaVersion: 'v3',
            term: predicate,
        };
    }
    tooDeep.operations[0].precondition = predicate;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(tooDeep), 'CANON_LIMIT_EXPRESSION_DEPTH');
});
(0, node_test_1.default)('parent scope, assertion diagnostics, and reference locality are closed', () => {
    const parentScope = structuredClone(fixture());
    parentScope.relations[0].required = false;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(parentScope), 'CANON_RELATION_PARENT_SCOPE_INVALID', { objectId: 'northstar.inventory:relation.item_alias_parent' });
    const duplicateParent = structuredClone(fixture());
    const secondParent = structuredClone(duplicateParent.relations[0]);
    secondParent.relationId =
        'northstar.inventory:relation.item_alias_second_parent';
    secondParent.orderKey = 20;
    duplicateParent.relations.push(secondParent);
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(duplicateParent), 'CANON_RELATION_PARENT_OWNER_DUPLICATE', { objectId: 'northstar.inventory:entity.item_alias' });
    const selfParent = structuredClone(fixture());
    selfParent.relations[0].targetEntity.targetId =
        'northstar.inventory:entity.item_alias';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(selfParent), 'CANON_RELATION_PARENT_TOPOLOGY_INVALID', { objectId: 'northstar.inventory:relation.item_alias_parent' });
    const nestedParent = structuredClone(fixture());
    const nestedRelation = structuredClone(nestedParent.relations[0]);
    nestedRelation.relationId =
        'northstar.inventory:relation.item_nested_parent';
    nestedRelation.sourceEntity.targetId =
        'northstar.inventory:entity.item';
    nestedRelation.targetEntity.targetId =
        'northstar.inventory:entity.item_alias';
    nestedParent.relations.push(nestedRelation);
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(nestedParent), 'CANON_RELATION_PARENT_TOPOLOGY_INVALID');
    const crossModuleParent = structuredClone(fixture());
    crossModuleParent.modules.push({
        composition: {
            kind: 'compositionSeam',
            schemaVersion: 'v3',
            status: 'unsupported',
        },
        kind: 'moduleDefinition',
        label: 'Aliases',
        moduleId: 'northstar.inventory:module.aliases',
        orderKey: 20,
        ownerPackageId: 'northstar.inventory:package.launch',
        schemaVersion: 'v3',
    });
    crossModuleParent.entities[1].module.targetId =
        'northstar.inventory:module.aliases';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(crossModuleParent), 'CANON_RELATION_PARENT_TOPOLOGY_INVALID', { objectId: 'northstar.inventory:relation.item_alias_parent' });
    const assertion = structuredClone(fixture());
    assertion.assertions[0].expectedOutcome = 'fails';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(assertion), 'CANON_ASSERTION_DIAGNOSTIC_MISMATCH', { objectId: 'northstar.inventory:assertion.item_archive_readback' });
    const absentNullable = structuredClone(fixture());
    delete absentNullable.assertions[0].expectedDiagnosticCode;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(absentNullable), 'CANON_SCHEMA_INVALID');
    const selection = structuredClone(fixture());
    selection.queries[0].selections[0].field.targetId =
        'northstar.inventory:field.item_alias_value';
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(selection), 'CANON_QUERY_FIELD_LOCALITY', { objectId: 'northstar.inventory:query.item_get' });
    const filter = structuredClone(fixture());
    filter.queries[0].filter = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v3',
            targetId: 'northstar.inventory:field.item_alias_value',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: 'v3',
        value: {
            kind: 'textValue',
            schemaVersion: 'v3',
            value: 'alias',
        },
    };
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(filter), 'CANON_QUERY_FILTER_FIELD_LOCALITY', { objectId: 'northstar.inventory:query.item_get' });
});
for (const cardinality of ['oneToOne', 'oneToMany']) {
    (0, node_test_1.default)(`relation cardinality ${cardinality} is declined before lowering`, () => {
        const declined = relationWitness();
        const relationIndex = relationWitnessIndex(declined);
        declined.relations[relationIndex].cardinality = cardinality;
        expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(declined), 'CANON_RELATION_CARDINALITY_UNSUPPORTED', {
            acceptedAlternative: 'use cardinality manyToOne until another cardinality has executing semantics',
            objectId: relationWitnessId,
            path: `$.relations[${String(relationIndex)}].cardinality`,
        });
    });
}
(0, node_test_1.default)('the surviving relation cardinality normalizes and lowers', () => {
    const supported = relationWitness();
    const relationIndex = relationWitnessIndex(supported);
    // The witness is already a `reference` relation, so the parent-scope guard
    // cannot stand in for the authoring refusal above.
    strict_1.default.equal(supported.relations[relationIndex].ownership, 'reference');
    const normalized = (0, index_js_1.normalizeApplicationPackage)(supported);
    const normalizedRelation = normalized.relations.find((relation) => relation.relationId === relationWitnessId);
    strict_1.default.ok(normalizedRelation);
    strict_1.default.equal(normalizedRelation.cardinality, 'manyToOne');
    const lowered = (0, index_js_2.lowerStorageTargetV1)(normalized);
    const loweredRelation = lowered.relations.find((relation) => relation.relationId === relationWitnessId);
    strict_1.default.ok(loweredRelation);
    strict_1.default.equal(loweredRelation.ownership, 'reference');
    strict_1.default.equal(loweredRelation.relationColumn.postgresqlType, 'uuid');
});
(0, node_test_1.default)('state storage is derived and authored state-field authority rejects', () => {
    const authored = fixture();
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.deepEqual(normalized.stateMachines[0].stateField, {
        fieldId: 'northstar.inventory:derived_state_field.machine.item_lifecycle',
        kind: 'derivedStateField',
        schemaVersion: 'v3',
        valueKind: 'stateId',
    });
    strict_1.default.equal((0, index_js_1.canonicalAuthoredProjection)(normalized).stateMachines[0].stateField, undefined);
    const selected = structuredClone(authored);
    selected.stateMachines[0].stateField = {
        fieldId: 'northstar.inventory:derived_state_field.author_selected',
        kind: 'derivedStateField',
        schemaVersion: 'v3',
        valueKind: 'stateId',
    };
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(selected), 'CANON_DERIVED_STATE_FIELD_INVALID', { objectId: 'northstar.inventory:machine.item_lifecycle' });
});
(0, node_test_1.default)('decimal predicate bounds reserve the declared fractional scale', () => {
    const authored = structuredClone(fixture());
    authored.queries[0].filter = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v3',
            targetId: 'northstar.inventory:field.item_quantity',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: 'v3',
        value: {
            baseUnit: {
                kind: 'unitReference',
                schemaVersion: 'v3',
                targetId: 'northstar.inventory:capability.unit_each',
            },
            kind: 'quantityValue',
            schemaVersion: 'v3',
            value: '123456789012345',
        },
    };
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(authored), 'CANON_PREDICATE_VALUE_INVALID', { objectId: 'northstar.inventory:query.item_get' });
});
(0, node_test_1.default)('schema diagnostic ownership ignores object property insertion order', () => {
    const first = structuredClone(fixture());
    first.modules[0].hiddenHook = true;
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(first), 'CANON_SCHEMA_INVALID', { objectId: 'northstar.inventory:module.inventory' });
    const second = structuredClone(fixture());
    const module = second.modules[0];
    second.modules[0] = {
        ownerPackageId: module.ownerPackageId,
        moduleId: module.moduleId,
        kind: module.kind,
        schemaVersion: module.schemaVersion,
        label: module.label,
        orderKey: module.orderKey,
        composition: module.composition,
        hiddenHook: true,
    };
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(second), 'CANON_SCHEMA_INVALID', { objectId: 'northstar.inventory:module.inventory' });
});
(0, node_test_1.default)('date, time, decimal, money, and quantity shapes reject ambiguous values', () => {
    strict_1.default.equal(index_js_1.CanonicalScalarSchema.safeParse({
        kind: 'dateValue',
        schemaVersion: 'v0-experimental',
        value: '2026-02-29',
    }).success, false);
    strict_1.default.equal(index_js_1.CanonicalScalarSchema.safeParse({
        kind: 'timeValue',
        schemaVersion: 'v0-experimental',
        value: '24:00:00',
    }).success, false);
    strict_1.default.equal(index_js_1.CanonicalScalarSchema.safeParse({
        kind: 'dateTimeValue',
        schemaVersion: 'v0-experimental',
        value: '2026-07-21T12:00:00-00:00',
    }).success, false);
    strict_1.default.equal(index_js_1.CanonicalScalarSchema.safeParse({
        kind: 'exactDecimalValue',
        schemaVersion: 'v0-experimental',
        value: 1.25,
    }).success, false);
    strict_1.default.equal(index_js_1.FieldTypeSchema.safeParse({
        kind: 'moneyFieldType',
        schemaVersion: 'v0-experimental',
        precision: 10,
        scale: 2,
        representation: 'canonicalString',
        currencyCode: 'USD',
        minorUnit: 3,
    }).success, false);
    strict_1.default.equal(index_js_1.FieldTypeSchema.safeParse({
        kind: 'moneyFieldType',
        schemaVersion: 'v0-experimental',
        precision: 10,
        scale: 2,
        representation: 'canonicalString',
        currencyCode: 'ZZZ',
        minorUnit: 2,
    }).success, false);
    strict_1.default.equal(index_js_1.CanonicalScalarSchema.safeParse({
        kind: 'moneyValue',
        schemaVersion: 'v0-experimental',
        currencyCode: 'USD',
        minorUnit: 0,
        value: '1',
    }).success, false);
    strict_1.default.equal(index_js_1.FieldTypeSchema.safeParse({
        kind: 'quantityFieldType',
        schemaVersion: 'v0-experimental',
        precision: 4,
        scale: 6,
        representation: 'canonicalString',
        baseUnit: {
            kind: 'unitReference',
            schemaVersion: 'v0-experimental',
            targetId: 'northstar.inventory:capability.unit_each',
        },
    }).success, false);
});
(0, node_test_1.default)('family, collection, and authored-byte bounds fail with stable codes', () => {
    const tooManySurfaces = structuredClone(fixture());
    // One more than the limit allows, at any limit (it was a literal 513); the
    // values themselves are pinned by app-size-counts.test.ts.
    tooManySurfaces.surfaces = Array.from({ length: index_js_1.STRUCTURAL_LIMITS_V0.families.surfaces + 1 }, () => structuredClone(tooManySurfaces.surfaces[0]));
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(tooManySurfaces), 'CANON_LIMIT_FAMILY_COUNT');
    const tooManyTerms = structuredClone(fixture());
    tooManyTerms.operations[0].precondition = {
        kind: 'allPredicate',
        schemaVersion: 'v3',
        terms: Array.from({ length: 4_097 }, () => ({
            kind: 'booleanPredicate',
            schemaVersion: 'v3',
            value: true,
        })),
    };
    expectDiagnostic(() => (0, index_js_1.normalizeApplicationPackage)(tooManyTerms), 'CANON_LIMIT_COLLECTION_COUNT');
    const authoredText = (0, node_fs_1.readFileSync)('test/fixtures/canonical-model/representative.authored.json', 'utf8');
    // Was a literal 2_097_153 (the 2 MiB maximum + 1); derived from the limit
    // since STRUCTURAL-LIMITS-RAISE so this stays a refusal at any maximum. The
    // exact boundary is pinned by the test below.
    const padded = `${' '.repeat(index_js_1.STRUCTURAL_LIMITS_V0.maximumAuthoredBytes + 1)}${authoredText}`;
    expectDiagnostic(() => (0, index_js_1.parseAuthoredApplicationPackageJson)(padded), 'CANON_LIMIT_PACKAGE_BYTES');
});
/**
 * STRUCTURAL-LIMITS-RAISE (ADR-0070, owner rulings 2026-10-05 and 2026-12-25): the maximum
 * admits exactly its value and refuses one byte more, with one deterministic
 * diagnostic, at each of the four places the package bytes are measured. The
 * maximum is the pinned literal, not the constant, so a silent move reds here.
 */
(0, node_test_1.default)('the package-byte maximum admits exactly its value and refuses one byte more on every path', () => {
    strict_1.default.equal(index_js_1.STRUCTURAL_LIMITS_V0.maximumAuthoredBytes, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0);
    strict_1.default.equal(index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0);
    const encoder = new TextEncoder();
    const packageId = fixture().package.packageId;
    const authoredRefusal = {
        acceptedAlternative: 'split non-language evidence from the package or reduce authored content',
        code: 'CANON_LIMIT_PACKAGE_BYTES',
        occurrenceIndex: 0,
        path: '$',
        phase: 'canonicalModel',
        rule: 'authored package bytes must not exceed 7667712',
    };
    const normalizedRefusal = {
        acceptedAlternative: 'split the package or reduce canonical definitions',
        code: 'CANON_LIMIT_NORMALIZED_BYTES',
        occurrenceIndex: 0,
        path: '$',
        phase: 'canonicalModel',
        rule: 'normalized package bytes must not exceed 7667712',
    };
    const refusedTwiceAlike = (action, expected) => {
        const first = refusal(action);
        strict_1.default.deepEqual(first, [expected]);
        strict_1.default.deepEqual(refusal(action), first, 'refusal must be deterministic');
    };
    // 1. Authored canonical bytes: the first measurement inside normalization.
    const authored = (0, package_byte_boundary_js_1.packageAtByteBoundary)(fixture(), package_byte_boundary_js_1.authoredCanonicalBytes);
    const authoredText = (0, index_js_1.canonicalize)(authored.atTarget);
    const overText = (0, index_js_1.canonicalize)(authored.oneByteOver);
    strict_1.default.equal(encoder.encode(authoredText).byteLength, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0);
    strict_1.default.equal(encoder.encode(overText).byteLength, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0 + 1);
    // At exactly the maximum the authored check passes; normalization then adds
    // defaults, so the package is refused by the NEXT check, never by this one.
    strict_1.default.deepEqual(refusal(() => (0, index_js_1.normalizeApplicationPackage)(authored.atTarget)).map((entry) => entry.code), ['CANON_LIMIT_NORMALIZED_BYTES']);
    refusedTwiceAlike(() => (0, index_js_1.normalizeApplicationPackage)(authored.oneByteOver), {
        ...authoredRefusal,
        objectId: packageId,
    });
    // 2. Authored file bytes: the check `compile-app-release.ts` runs on the
    // checked-in `app.authored.json` before anything else.
    strict_1.default.deepEqual((0, index_js_1.parseAuthoredApplicationPackageJson)(authoredText), (0, index_js_1.parseAuthoredApplicationPackageJson)(JSON.stringify(authored.atTarget)));
    refusedTwiceAlike(() => (0, index_js_1.parseAuthoredApplicationPackageJson)(overText), {
        ...authoredRefusal,
        objectId: null,
    });
    // 3. Normalized canonical bytes: the last measurement inside normalization.
    const normalized = (0, package_byte_boundary_js_1.packageAtByteBoundary)(fixture(), package_byte_boundary_js_1.normalizedCanonicalBytes);
    const atMaximum = (0, index_js_1.normalizeApplicationPackage)(normalized.atTarget);
    const atMaximumBytes = encoder.encode((0, index_js_1.canonicalize)(atMaximum));
    strict_1.default.equal(atMaximumBytes.byteLength, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0);
    refusedTwiceAlike(() => (0, index_js_1.normalizeApplicationPackage)(normalized.oneByteOver), {
        ...normalizedRefusal,
        objectId: packageId,
    });
    // 4. Decode: stored and recorded normalized bytes are read back through
    // here (compiler decode, release repository, historical reproduction).
    strict_1.default.deepEqual((0, index_js_1.parseNormalizedApplicationPackageJson)(atMaximumBytes), atMaximum);
    const overNormalized = structuredClone(atMaximum);
    const shortDefault = overNormalized.fields.find((field) => typeof field.defaultValue?.value === 'string' &&
        field.defaultValue.value.length < 4_000).defaultValue;
    shortDefault.value = `${String(shortDefault.value)}x`;
    const overBytes = encoder.encode((0, index_js_1.canonicalize)(overNormalized));
    strict_1.default.equal(overBytes.byteLength, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0 + 1);
    refusedTwiceAlike(() => (0, index_js_1.parseNormalizedApplicationPackageJson)(overBytes), {
        ...normalizedRefusal,
        objectId: null,
    });
});
function refusal(action) {
    try {
        action();
    }
    catch (error) {
        strict_1.default.ok(error instanceof index_js_1.CanonicalModelError, String(error));
        return error.diagnostics;
    }
    strict_1.default.fail('expected a CanonicalModelError refusal');
}
(0, node_test_1.default)('model-authored predicate scenarios are judged by the deterministic kernel', () => {
    const corpus = (0, q1_predicate_corpus_js_1.loadPredicateParityCorpus)();
    const artifact = (0, q1_predicate_corpus_js_1.loadPredicateScenarios)();
    const cases = new Map(corpus.cases.map((candidate) => [candidate.caseId, candidate]));
    const rows = new Map(corpus.rows.map((candidate) => [candidate.recordId, candidate]));
    for (const scenario of artifact.scenarios) {
        const candidate = cases.get(scenario.caseId);
        const row = rows.get(scenario.rowId);
        strict_1.default.ok(candidate, `unknown scenario case ${scenario.caseId}`);
        strict_1.default.ok(row, `unknown scenario row ${scenario.rowId}`);
        strict_1.default.equal((0, q1_predicate_corpus_js_1.evaluatePredicateCase)(candidate, row), scenario.expected, `${scenario.scenarioId}: GIVEN ${scenario.given}; WHEN ${scenario.when}; THEN ${scenario.then}`);
    }
    console.log(`Q1-P2 scenarios=${String(artifact.scenarios.length)} approval=behavior-not-implementation deterministic=kernel`);
});
(0, node_test_1.default)('the committed parity corpus has a deterministic offline IR receipt', () => {
    const corpus = (0, q1_predicate_corpus_js_1.loadPredicateParityCorpus)();
    const verdicts = corpus.cases.map((candidate) => [
        candidate.caseId,
        corpus.rows.map((row) => [
            row.recordId,
            (0, q1_predicate_corpus_js_1.evaluatePredicateCase)(candidate, row),
        ]),
    ]);
    const digest = (0, node_crypto_1.createHash)('sha256')
        .update(JSON.stringify(verdicts))
        .digest('hex');
    strict_1.default.equal(digest, 'fb68943504912eead0e68bb486fba0a6cd86e3fef43d3093825be05f18dca3a8');
    console.log(`Q1-P2 offline corpus receipt cases=${String(corpus.cases.length)} rows=${String(corpus.rows.length)} sha256=${digest}`);
});
