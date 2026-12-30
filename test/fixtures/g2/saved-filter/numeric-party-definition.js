"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NUMERIC_SORT_FIELD_ID = void 0;
exports.numericPartyModuleDefinition = numericPartyModuleDefinition;
const index_js_1 = require("../../../../packages/domain/src/party/index.js");
exports.NUMERIC_SORT_FIELD_ID = `${index_js_1.PARTY_IDS.namespace}:field.party_numeric_sort_probe`;
function numericPartyModuleDefinition() {
    const definition = structuredClone((0, index_js_1.partyModuleDefinition)());
    const schemaVersion = requiredString(definition, 'languageVersion');
    const fields = requiredArray(definition, 'fields');
    fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', index_js_1.PARTY_IDS.entityIds.party, schemaVersion),
        fieldId: exports.NUMERIC_SORT_FIELD_ID,
        fieldType: {
            kind: 'integerFieldType',
            representation: 'canonicalString',
            schemaVersion,
        },
        kind: 'fieldDefinition',
        label: 'Numeric sort probe',
        orderKey: 40,
        presence: 'optional',
        reportable: true,
        schemaVersion,
        searchable: false,
    });
    for (const query of requiredArray(definition, 'queries')) {
        if (query.sourceEntity &&
            typeof query.sourceEntity === 'object' &&
            query.sourceEntity.targetId ===
                index_js_1.PARTY_IDS.entityIds.party) {
            requiredArray(query, 'selections').push({
                field: reference('fieldReference', exports.NUMERIC_SORT_FIELD_ID, schemaVersion),
                kind: 'querySelection',
                orderKey: 40,
                schemaVersion,
                selectionId: `${index_js_1.PARTY_IDS.namespace}:selection.party_numeric_sort_probe_${String(query.queryType)}`,
            });
        }
    }
    return definition;
}
function reference(kind, targetId, schemaVersion) {
    return { kind, schemaVersion, targetId };
}
function requiredString(record, key) {
    const value = record[key];
    if (typeof value !== 'string')
        throw new Error(`fixture ${key} must be a string`);
    return value;
}
function requiredArray(record, key) {
    const value = record[key];
    if (!Array.isArray(value))
        throw new Error(`fixture ${key} must be an array`);
    return value;
}
