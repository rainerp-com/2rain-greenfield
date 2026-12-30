"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.V3_AGGREGATE_IDS = void 0;
exports.v3AggregateModule = v3AggregateModule;
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
exports.V3_AGGREGATE_IDS = Object.freeze({
    aggregateQuery: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_amount_sum`,
    aggregateSelection: `${definitions_js_1.FIXTURE_IDS.namespace}:selection.master_amount_sum`,
    atTimeParameter: `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.at_time`,
    stockParameter: `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.stock_identity`,
});
function v3AggregateModule() {
    const definition = replaceVersion((0, definitions_js_1.ordinaryModuleV2)(), index_js_1.LANGUAGE_VERSION, index_js_1.LANGUAGE_VERSIONS.v3);
    definition.normalizationProfileVersion = index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3;
    const amount = definition.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount);
    if (!amount)
        throw new Error('v3 fixture amount field is missing');
    amount.presence = 'required';
    definition.impactAnalyses = [];
    definition.queries.push({
        aggregate: {
            field: reference('fieldReference', definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount),
            kind: 'queryAggregateSelection',
            operator: 'sum',
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            selectionId: exports.V3_AGGREGATE_IDS.aggregateSelection,
        },
        filter: {
            kind: 'allPredicate',
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            terms: [
                {
                    field: reference('fieldReference', definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber),
                    kind: 'fieldComparisonPredicate',
                    operator: 'equals',
                    schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                    value: {
                        kind: 'queryParameterReference',
                        parameterId: exports.V3_AGGREGATE_IDS.stockParameter,
                        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                    },
                },
                {
                    field: reference('fieldReference', definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant),
                    kind: 'fieldComparisonPredicate',
                    operator: 'lessThanOrEqual',
                    schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                    value: {
                        kind: 'queryParameterReference',
                        parameterId: exports.V3_AGGREGATE_IDS.atTimeParameter,
                        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                    },
                },
            ],
        },
        kind: 'queryDefinition',
        maximumResultCount: 1,
        module: reference('moduleReference', definitions_js_1.FIXTURE_IDS.moduleId),
        parameters: [
            {
                kind: 'queryParameterDefinition',
                orderKey: 10,
                parameterId: exports.V3_AGGREGATE_IDS.stockParameter,
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            },
            {
                kind: 'queryParameterDefinition',
                orderKey: 20,
                parameterId: exports.V3_AGGREGATE_IDS.atTimeParameter,
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            },
        ],
        permission: reference('permissionReference', `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_read`),
        queryId: exports.V3_AGGREGATE_IDS.aggregateQuery,
        queryType: 'aggregate',
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        sourceEntity: reference('entityReference', definitions_js_1.FIXTURE_IDS.entityIds.parent),
        tier: 'q1',
    });
    return definition;
}
function reference(kind, targetId) {
    return { kind, schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3, targetId };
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
