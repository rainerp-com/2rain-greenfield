"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POST_EXTENSION_DIMENSION_REPLAY_EVENT = exports.PRIOR_DIMENSION_REPLAY_HISTORY = exports.DIMENSION_REPLAY_STOCK = exports.FIXTURE_DIMENSION_SET_V2 = exports.FIXTURE_DIMENSION_SET_V1 = exports.DIMENSION_REPLAY_IDS = exports.DIMENSION_REPLAY_NAMESPACE = void 0;
exports.dimensionReplayModuleDefinition = dimensionReplayModuleDefinition;
const definitions_js_1 = require("../g2/module-conformance/definitions.js");
exports.DIMENSION_REPLAY_NAMESPACE = 'northstar.g3r2fixture';
const version = definitions_js_1.FIXTURE_LANGUAGE_VERSION;
exports.DIMENSION_REPLAY_IDS = Object.freeze({
    entity: `${exports.DIMENSION_REPLAY_NAMESPACE}:entity.master`,
    fields: {
        addedDimension: `${exports.DIMENSION_REPLAY_NAMESPACE}:field.master_batch`,
        effectiveAt: `${exports.DIMENSION_REPLAY_NAMESPACE}:field.master_utc_instant`,
        quantity: `${exports.DIMENSION_REPLAY_NAMESPACE}:field.master_amount`,
        recordedAt: `${exports.DIMENSION_REPLAY_NAMESPACE}:field.master_recorded_at`,
        stockIdentity: `${exports.DIMENSION_REPLAY_NAMESPACE}:field.master_number`,
    },
    members: {
        batchRed: `${exports.DIMENSION_REPLAY_NAMESPACE}:member.batch_red`,
        unspecified: `${exports.DIMENSION_REPLAY_NAMESPACE}:member.batch_unspecified`,
    },
    module: `${exports.DIMENSION_REPLAY_NAMESPACE}:module.master`,
    parameters: {
        addedDimension: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.batch`,
        atTime: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.at_time`,
        byAddedDimensionAtTime: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.batch_at_time`,
        byAddedDimensionRecordedAt: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.batch_recorded_at`,
        byAddedDimensionStockIdentity: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.batch_stock_identity`,
        recordedAt: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.recorded_at`,
        stockIdentity: `${exports.DIMENSION_REPLAY_NAMESPACE}:parameter.stock_identity`,
    },
    permission: `${exports.DIMENSION_REPLAY_NAMESPACE}:permission.master_read`,
    queries: {
        byAddedDimension: `${exports.DIMENSION_REPLAY_NAMESPACE}:query.balance_by_batch`,
        renderAddedDimension: `${exports.DIMENSION_REPLAY_NAMESPACE}:query.render_batch`,
        total: `${exports.DIMENSION_REPLAY_NAMESPACE}:query.balance_total`,
    },
    selections: {
        byAddedDimension: `${exports.DIMENSION_REPLAY_NAMESPACE}:selection.balance_by_batch`,
        renderedAddedDimension: `${exports.DIMENSION_REPLAY_NAMESPACE}:selection.rendered_batch`,
        total: `${exports.DIMENSION_REPLAY_NAMESPACE}:selection.balance_total`,
    },
});
exports.FIXTURE_DIMENSION_SET_V1 = Object.freeze({
    dimensions: Object.freeze(['legalEntityId', 'itemId', 'locationId']),
    setId: 'northstar.g3r2fixture:stock-dimension-set.replay',
    unspecifiedMember: null,
    version: 1,
});
exports.FIXTURE_DIMENSION_SET_V2 = Object.freeze({
    dimensions: Object.freeze([
        'legalEntityId',
        'itemId',
        'locationId',
        'batchId',
    ]),
    setId: 'northstar.g3r2fixture:stock-dimension-set.replay',
    unspecifiedMember: exports.DIMENSION_REPLAY_IDS.members.unspecified,
    version: 2,
});
const legalEntityId = '31a00000-0000-4000-8000-000000000001';
const itemA = '41a00000-0000-4000-8000-000000000001';
const itemB = '41a00000-0000-4000-8000-000000000002';
const locationA = '51a00000-0000-4000-8000-000000000001';
const locationB = '51a00000-0000-4000-8000-000000000002';
exports.DIMENSION_REPLAY_STOCK = Object.freeze({
    itemA,
    itemB,
    legalEntityId,
    locationA,
    locationB,
});
exports.PRIOR_DIMENSION_REPLAY_HISTORY = Object.freeze([
    Object.freeze({
        effectiveAt: '2026-01-02T00:00:00.000Z',
        eventId: '61a00000-0000-4000-8000-000000000001',
        itemId: itemA,
        legalEntityId,
        locationId: locationA,
        quantity: '10.500000000000000000',
        recordedAt: '2026-01-03T00:00:00.000Z',
        stockDimensionSetVersion: 'v1',
    }),
    Object.freeze({
        effectiveAt: '2026-01-10T00:00:00.000Z',
        eventId: '61a00000-0000-4000-8000-000000000002',
        itemId: itemA,
        legalEntityId,
        locationId: locationA,
        quantity: '-3.250000000000000000',
        recordedAt: '2026-02-01T00:00:00.000Z',
        stockDimensionSetVersion: 'v1',
    }),
    Object.freeze({
        effectiveAt: '2026-02-05T00:00:00.000Z',
        eventId: '61a00000-0000-4000-8000-000000000003',
        itemId: itemA,
        legalEntityId,
        locationId: locationA,
        quantity: '1.125000000000000000',
        recordedAt: '2026-02-06T00:00:00.000Z',
        stockDimensionSetVersion: 'v1',
    }),
    Object.freeze({
        effectiveAt: '2026-01-20T00:00:00.000Z',
        eventId: '61a00000-0000-4000-8000-000000000004',
        itemId: itemA,
        legalEntityId,
        locationId: locationB,
        quantity: '4.000000000000000000',
        recordedAt: '2026-01-21T00:00:00.000Z',
        stockDimensionSetVersion: 'v1',
    }),
    Object.freeze({
        effectiveAt: '2026-01-25T00:00:00.000Z',
        eventId: '61a00000-0000-4000-8000-000000000005',
        itemId: itemB,
        legalEntityId,
        locationId: locationA,
        quantity: '2.500000000000000000',
        recordedAt: '2026-01-26T00:00:00.000Z',
        stockDimensionSetVersion: 'v1',
    }),
]);
exports.POST_EXTENSION_DIMENSION_REPLAY_EVENT = Object.freeze({
    addedDimensionMember: exports.DIMENSION_REPLAY_IDS.members.batchRed,
    effectiveAt: '2026-04-01T00:00:00.000Z',
    eventId: '61a00000-0000-4000-8000-000000000006',
    itemId: itemA,
    legalEntityId,
    locationId: locationA,
    quantity: '2.125000000000000000',
    recordedAt: '2026-04-02T00:00:00.000Z',
    stockDimensionSetVersion: 'v2',
});
function dimensionReplayModuleDefinition(dimensionSet) {
    const definition = (0, definitions_js_1.ordinaryModuleV2ForNamespace)(exports.DIMENSION_REPLAY_NAMESPACE);
    definition.package.version = dimensionSet.version === 1 ? '1.0.0' : '2.0.0';
    definition.modules[0].label = `G3-R2 fixture dimension set v${String(dimensionSet.version)}`;
    const quantity = requiredField(definition.fields, exports.DIMENSION_REPLAY_IDS.fields.quantity);
    quantity.label = 'Movement quantity';
    quantity.presence = 'required';
    quantity.fieldType = {
        kind: 'exactDecimalFieldType',
        precision: 38,
        representation: 'canonicalString',
        scale: 18,
        schemaVersion: version,
    };
    const effectiveAt = requiredField(definition.fields, exports.DIMENSION_REPLAY_IDS.fields.effectiveAt);
    effectiveAt.label = 'Movement effective at';
    effectiveAt.presence = 'required';
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'none',
        entity: reference('entityReference', exports.DIMENSION_REPLAY_IDS.entity),
        fieldId: exports.DIMENSION_REPLAY_IDS.fields.recordedAt,
        fieldType: {
            kind: 'dateTimeFieldType',
            precision: 'millisecond',
            schemaVersion: version,
            timezoneSemantics: 'utcInstant',
        },
        kind: 'fieldDefinition',
        label: 'Movement recorded at',
        orderKey: 80,
        presence: 'required',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    const stockIdentity = requiredField(definition.fields, exports.DIMENSION_REPLAY_IDS.fields.stockIdentity);
    stockIdentity.label = 'V1 stock identity';
    stockIdentity.fieldType = {
        kind: 'textFieldType',
        maximumLength: 240,
        schemaVersion: version,
    };
    definition.queries.push(balanceQuery(exports.DIMENSION_REPLAY_IDS.queries.total));
    if (dimensionSet.version === 2) {
        definition.fields.push({
            classification: 'internal',
            collation: 'binary',
            defaultSemantics: 'none',
            entity: reference('entityReference', exports.DIMENSION_REPLAY_IDS.entity),
            fieldId: exports.DIMENSION_REPLAY_IDS.fields.addedDimension,
            fieldType: {
                kind: 'enumFieldType',
                options: [
                    {
                        kind: 'enumOption',
                        label: 'Unspecified',
                        optionId: exports.DIMENSION_REPLAY_IDS.members.unspecified,
                        orderKey: 10,
                        schemaVersion: version,
                    },
                    {
                        kind: 'enumOption',
                        label: 'Batch red',
                        optionId: exports.DIMENSION_REPLAY_IDS.members.batchRed,
                        orderKey: 20,
                        schemaVersion: version,
                    },
                ],
                schemaVersion: version,
            },
            kind: 'fieldDefinition',
            label: 'Batch',
            orderKey: 90,
            presence: 'required',
            reportable: true,
            schemaVersion: version,
            searchable: true,
        });
        definition.queries.push(balanceQuery(exports.DIMENSION_REPLAY_IDS.queries.byAddedDimension, true), renderedAddedDimensionQuery());
    }
    return definition;
}
function renderedAddedDimensionQuery() {
    return {
        filter: {
            field: reference('fieldReference', exports.DIMENSION_REPLAY_IDS.fields.addedDimension),
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: version,
            value: {
                kind: 'textValue',
                schemaVersion: version,
                value: exports.DIMENSION_REPLAY_IDS.members.unspecified,
            },
        },
        kind: 'queryDefinition',
        maximumResultCount: 1,
        module: reference('moduleReference', exports.DIMENSION_REPLAY_IDS.module),
        permission: reference('permissionReference', exports.DIMENSION_REPLAY_IDS.permission),
        queryId: exports.DIMENSION_REPLAY_IDS.queries.renderAddedDimension,
        queryType: 'get',
        schemaVersion: version,
        selections: [
            {
                field: reference('fieldReference', exports.DIMENSION_REPLAY_IDS.fields.addedDimension),
                kind: 'querySelection',
                orderKey: 10,
                schemaVersion: version,
                selectionId: exports.DIMENSION_REPLAY_IDS.selections.renderedAddedDimension,
            },
        ],
        sourceEntity: reference('entityReference', exports.DIMENSION_REPLAY_IDS.entity),
        tier: 'q1',
    };
}
function balanceQuery(queryId, byAddedDimension = false) {
    const stockIdentityParameter = byAddedDimension
        ? exports.DIMENSION_REPLAY_IDS.parameters.byAddedDimensionStockIdentity
        : exports.DIMENSION_REPLAY_IDS.parameters.stockIdentity;
    const atTimeParameter = byAddedDimension
        ? exports.DIMENSION_REPLAY_IDS.parameters.byAddedDimensionAtTime
        : exports.DIMENSION_REPLAY_IDS.parameters.atTime;
    const recordedAtParameter = byAddedDimension
        ? exports.DIMENSION_REPLAY_IDS.parameters.byAddedDimensionRecordedAt
        : exports.DIMENSION_REPLAY_IDS.parameters.recordedAt;
    const terms = [
        comparison(exports.DIMENSION_REPLAY_IDS.fields.stockIdentity, 'equals', stockIdentityParameter),
        comparison(exports.DIMENSION_REPLAY_IDS.fields.effectiveAt, 'lessThanOrEqual', atTimeParameter),
        comparison(exports.DIMENSION_REPLAY_IDS.fields.recordedAt, 'lessThanOrEqual', recordedAtParameter),
    ];
    const parameters = [
        queryParameter(stockIdentityParameter, 10),
        queryParameter(atTimeParameter, 20),
        queryParameter(recordedAtParameter, 30),
    ];
    if (byAddedDimension) {
        terms.push(comparison(exports.DIMENSION_REPLAY_IDS.fields.addedDimension, 'equals', exports.DIMENSION_REPLAY_IDS.parameters.addedDimension));
        parameters.push(queryParameter(exports.DIMENSION_REPLAY_IDS.parameters.addedDimension, 40));
    }
    return {
        aggregate: {
            field: reference('fieldReference', exports.DIMENSION_REPLAY_IDS.fields.quantity),
            kind: 'queryAggregateSelection',
            operator: 'sum',
            schemaVersion: version,
            selectionId: byAddedDimension
                ? exports.DIMENSION_REPLAY_IDS.selections.byAddedDimension
                : exports.DIMENSION_REPLAY_IDS.selections.total,
        },
        filter: {
            kind: 'allPredicate',
            schemaVersion: version,
            terms,
        },
        kind: 'queryDefinition',
        maximumResultCount: 1,
        module: reference('moduleReference', exports.DIMENSION_REPLAY_IDS.module),
        parameters,
        permission: reference('permissionReference', exports.DIMENSION_REPLAY_IDS.permission),
        queryId,
        queryType: 'aggregate',
        schemaVersion: version,
        sourceEntity: reference('entityReference', exports.DIMENSION_REPLAY_IDS.entity),
        tier: 'q1',
    };
}
function comparison(fieldId, operator, parameterId) {
    return {
        field: reference('fieldReference', fieldId),
        kind: 'fieldComparisonPredicate',
        operator,
        schemaVersion: version,
        value: {
            kind: 'queryParameterReference',
            parameterId,
            schemaVersion: version,
        },
    };
}
function queryParameter(parameterId, orderKey) {
    return {
        kind: 'queryParameterDefinition',
        orderKey,
        parameterId,
        schemaVersion: version,
    };
}
function reference(kind, targetId) {
    return { kind, schemaVersion: version, targetId };
}
function requiredField(fields, fieldId) {
    const field = fields.find((candidate) => candidate.fieldId === fieldId);
    if (!field)
        throw new Error(`fixture field is missing: ${fieldId}`);
    return field;
}
