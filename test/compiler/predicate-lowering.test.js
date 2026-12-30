"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/domain/src/party/index.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const partyListQueryId = `${definition_js_1.PARTY_IDS.namespace}:query.party_list`;
const partyFilteredListQueryId = `${definition_js_1.PARTY_IDS.namespace}:query.party_filtered_list`;
(0, node_test_1.default)('q1 query filters lower through the closed cost-class table', () => {
    strict_1.default.deepEqual(index_js_2.PREDICATE_LOWERING_TABLE, [
        {
            costClass: 'indexedFoldedEquality',
            loweringRowId: 'northstar.predicate-lowering/folded-equality-v1',
            match: 'foldedEqualityWithDeclaredIndex',
            providerProbeId: 'Q1-P1/indexed-folded-equality',
        },
        {
            costClass: 'tenantBoundedScan',
            loweringRowId: 'northstar.predicate-lowering/tenant-scan-comparison-v1',
            match: 'remainingComparison',
            providerProbeId: 'Q1-P1/tenant-bounded-scan',
        },
        {
            costClass: 'tenantBoundedScan',
            loweringRowId: 'northstar.predicate-lowering/parameterized-comparison-v1',
            match: 'parameterizedComparison',
            providerProbeId: 'Q1-P3b/parameterized-comparison-tenant-bounded-scan',
        },
        {
            costClass: 'tenantBoundedScan',
            loweringRowId: 'northstar.query-aggregate-lowering/required-sum-v1',
            match: 'requiredSum',
            providerProbeId: 'Q1-P3b/required-sum-tenant-bounded-scan',
        },
    ]);
    const indexed = compiledListQuery(q1PartyDefinition(comparison('equals', definition_js_1.PARTY_IDS.fieldIds.name, 'Alpha')));
    strict_1.default.equal(indexed.filterPlan?.costClass, 'indexedFoldedEquality');
    strict_1.default.deepEqual(indexed.filterPlan?.root, {
        comparisonMode: 'unicodeCaseFold',
        costClass: 'indexedFoldedEquality',
        fieldId: definition_js_1.PARTY_IDS.fieldIds.name,
        kind: 'fieldComparisonPredicate',
        loweringRowId: 'northstar.predicate-lowering/folded-equality-v1',
        operator: 'equals',
        value: { kind: 'textValue', schemaVersion: 'v2', value: 'Alpha' },
    });
    const bounded = compiledListQuery(q1PartyDefinition({
        kind: 'allPredicate',
        schemaVersion: 'v2',
        terms: [
            comparison('notEquals', definition_js_1.PARTY_IDS.fieldIds.name, 'Alpha'),
            {
                kind: 'notPredicate',
                schemaVersion: 'v2',
                term: comparison('lessThan', definition_js_1.PARTY_IDS.fieldIds.name, 'Zulu'),
            },
            {
                kind: 'anyPredicate',
                schemaVersion: 'v2',
                terms: [
                    comparison('greaterThan', definition_js_1.PARTY_IDS.fieldIds.name, 'Able'),
                    { kind: 'booleanPredicate', schemaVersion: 'v2', value: false },
                ],
            },
        ],
    }));
    strict_1.default.equal(bounded.filterPlan?.costClass, 'tenantBoundedScan');
    strict_1.default.equal(collectComparisonOperators(bounded.filterPlan.root).sort().join(','), 'greaterThan,lessThan,notEquals');
    const binaryDefinition = q1PartyDefinition(comparison('equals', definition_js_1.PARTY_IDS.fieldIds.contactSummary, 'case-sensitive'));
    const binaryField = binaryDefinition.fields.find((field) => field.fieldId === definition_js_1.PARTY_IDS.fieldIds.contactSummary);
    strict_1.default.ok(binaryField);
    binaryField.collation = 'binary';
    const binary = compiledListQuery(binaryDefinition);
    strict_1.default.equal(binary.filterPlan?.root.kind, 'fieldComparisonPredicate');
    if (binary.filterPlan?.root.kind === 'fieldComparisonPredicate') {
        strict_1.default.equal(binary.filterPlan.root.comparisonMode, 'binary');
        strict_1.default.equal(binary.filterPlan.root.costClass, 'tenantBoundedScan');
    }
    const unchangedQ0 = compiledListQuery(legacyV2PartyDefinition(), partyListQueryId);
    strict_1.default.equal(unchangedQ0.tier, 'q0');
    strict_1.default.equal(unchangedQ0.filterPlan, undefined);
});
(0, node_test_1.default)('operators and nodes outside the q1 lowering table fail before emission', () => {
    for (const operator of ['greaterThanOrEqual', 'lessThanOrEqual']) {
        strict_1.default.throws(() => (0, compiler_js_1.compilePartyFixture)(q1PartyDefinition({
            ...comparison('lessThan', definition_js_1.PARTY_IDS.fieldIds.name, 'Alpha'),
            operator,
        })), (error) => error instanceof index_js_1.CanonicalModelError);
    }
    strict_1.default.throws(() => (0, compiler_js_1.compilePartyFixture)(q1PartyDefinition({ kind: 'mysteryPredicate', schemaVersion: 'v2' })), (error) => error instanceof index_js_1.CanonicalModelError);
});
function compiledListQuery(definition, queryId = partyFilteredListQueryId) {
    const fixture = (0, compiler_js_1.compilePartyFixture)(definition);
    const payload = (0, compiler_js_1.projectionPayload)(fixture.compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const query = payload.queries.find((candidate) => candidate.queryId === queryId);
    strict_1.default.ok(query);
    return query;
}
function q1PartyDefinition(filter) {
    const definition = legacyV2PartyDefinition();
    const query = definition.queries.find((candidate) => candidate.queryId === partyListQueryId);
    strict_1.default.ok(query);
    const filtered = structuredClone(query);
    filtered.queryId = partyFilteredListQueryId;
    filtered.tier = 'q1';
    filtered.filter = filter;
    filtered.selections = filtered.selections.map((selection, index) => ({
        ...selection,
        selectionId: `${definition_js_1.PARTY_IDS.namespace}:selection.party_filtered_list_${String(index + 1)}`,
    }));
    definition.queries.push(filtered);
    return definition;
}
function legacyV2PartyDefinition() {
    // Downgrade from the module's OWN declared version rather than a literal.
    // Party moved to v4 with adoption; a pinned 'v3' source silently matched
    // nothing and left v2 nodes inside a v4 package.
    const party = (0, index_js_3.partyModuleDefinition)();
    const definition = replaceVersion(party, party.languageVersion, 'v2');
    if (!definition)
        throw new TypeError('party definition is missing');
    delete definition.impactAnalyses;
    definition.normalizationProfileVersion = 'northstar.normalization/v2';
    return definition;
}
function replaceVersion(value, from, to) {
    if (typeof value === 'string')
        return value === from ? to : value;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceVersion(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceVersion(entry, from, to),
        ]));
    }
    return value;
}
function comparison(operator, fieldId, value) {
    return {
        field: { kind: 'fieldReference', schemaVersion: 'v2', targetId: fieldId },
        kind: 'fieldComparisonPredicate',
        operator,
        schemaVersion: 'v2',
        value: { kind: 'textValue', schemaVersion: 'v2', value },
    };
}
function collectComparisonOperators(node) {
    switch (node.kind) {
        case 'booleanPredicate':
            return [];
        case 'fieldComparisonPredicate':
            return [node.operator];
        case 'notPredicate':
            return collectComparisonOperators(node.term);
        case 'allPredicate':
        case 'anyPredicate':
            return node.terms.flatMap(collectComparisonOperators);
    }
}
