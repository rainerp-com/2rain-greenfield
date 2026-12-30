"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.contactDate = void 0;
exports.datedPartyDefinition = datedPartyDefinition;
const validation_draft_js_1 = require("../../../../packages/customization/src/validation-draft.js");
const definition_js_1 = require("./definition.js");
exports.contactDate = `${definition_js_1.PARTY_IDS.namespace}:field.party_contact_date`;
function datedPartyDefinition() {
    const definition = (0, definition_js_1.partyModuleDefinition)();
    const fields = definition.fields;
    const source = fields.find((field) => field.fieldId === definition_js_1.PARTY_IDS.fieldIds.contactSummary);
    fields.push({
        ...source,
        label: 'Contact date',
        fieldId: exports.contactDate,
        orderKey: 90,
        collation: 'binary',
        fieldType: {
            kind: 'dateFieldType',
            calendar: 'iso8601',
            timezoneSemantics: 'calendarDate',
            schemaVersion: 'v6',
        },
    });
    const { rule } = (0, validation_draft_js_1.literalValidationDraft)({
        entityId: definition_js_1.PARTY_IDS.entityIds.party,
        label: 'Party',
        operationIds: ['create', 'update'].map((action) => `${definition_js_1.PARTY_IDS.namespace}:operation.party_${action}`),
        fields: [
            {
                fieldId: exports.contactDate,
                label: 'Contact date',
                valueType: { kind: 'date' },
            },
        ],
    }, {
        fieldId: exports.contactDate,
        check: 'notBeforeToday',
        limit: '',
        message: 'Use today or an earlier contact date.',
    });
    if (rule.predicate.kind !== 'comparison')
        throw new Error('Expected a date comparison');
    return {
        ...definition,
        formulaRules: [
            {
                ...rule,
                predicate: { ...rule.predicate, operator: 'lessThanOrEqual' },
            },
        ],
    };
}
