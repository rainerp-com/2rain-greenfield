import { APPLICATION_NAMESPACE, composedApplicationDefinition, } from './builder.js';
const NS = APPLICATION_NAMESPACE;
/** Plain fields of one record type, named by their local suffix. */
const plain = (entity, ...names) => names.map((name) => ({ fieldId: `${NS}:field.${entity}_${name}` }));
/** The fields each first-party module declares safe to change at once. */
const IMMEDIATE_FIELDS = {
    catalog: [
        ...plain('item', 'description', 'name'),
        ...plain('tax_code', 'name'),
    ],
    inventory: [
        ...plain('legal_entity', 'name'),
        {
            // A counted quantity can be put back only while its count is a draft:
            // review and posting read it.
            fieldId: `${NS}:field.stock_count_line_counted_quantity`,
            holdsWhile: {
                parents: [
                    {
                        relationId: `${NS}:relation.stock_count_line_session`,
                        queryId: `${NS}:query.stock_count_get`,
                        stateFieldId: `${NS}:field.stock_count_state`,
                        stateIds: [`${NS}:option.stock_count_state_draft`],
                        stateLabels: ['draft'],
                    },
                ],
            },
        },
    ],
    location: plain('location', 'name'),
    // Not the credit hold or limit: a company's credit rule reads them (AI-UNDO-1 slice 1).
    party: plain('party', 'contact_summary', 'name', 'payment_terms'),
};
let declarations;
/** One declaration per first-party module, owning every record type it defines. */
export function firstPartyImmediateEdits() {
    if (declarations)
        return declarations;
    const definition = composedApplicationDefinition();
    const byModule = new Map();
    for (const entity of definition.entities)
        byModule.set(entity.module.targetId, [
            ...(byModule.get(entity.module.targetId) ?? []),
            entity.entityId,
        ]);
    declarations = Object.freeze([...byModule.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([moduleId, ownedEntityIds]) => Object.freeze({
        owner: moduleId,
        ownedEntityIds: Object.freeze([...ownedEntityIds].sort()),
        immediateFields: Object.freeze([
            ...(IMMEDIATE_FIELDS[moduleId.slice(moduleId.lastIndexOf('.') + 1)] ?? []),
        ]),
    })));
    return declarations;
}
