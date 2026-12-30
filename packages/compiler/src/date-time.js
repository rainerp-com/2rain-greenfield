import { DateTimeBindingSchema, dateTimeConsumerRefusal, } from '@north-star/canonical-model';
function isTenantRecordType(entityId) {
    return (entityId.split(':')[1] ?? '').startsWith('entity.custom_');
}
export function compileDateTimeFields(def) {
    if (def.languageVersion !== 'v6')
        return null;
    const declarations = def.dateTimeFields ?? [];
    if (declarations.length === 0)
        return null;
    const declared = new Set();
    const active = [];
    for (const declaration of declarations) {
        const refuse = (detail) => ({
            subjectId: declaration.fieldId,
            path: '$.dateTimeFields',
            message: `dateTime field ${declaration.fieldId}: ${detail}`,
        });
        if (declared.has(declaration.fieldId))
            return refuse('the field is declared twice.');
        declared.add(declaration.fieldId);
        const field = def.fields.find((f) => f.fieldId === declaration.fieldId);
        const entity = def.entities.find((e) => e.entityId === declaration.entityId);
        if (!field || !entity || field.entity.targetId !== declaration.entityId)
            return refuse('the declaration must name one field on its record type.');
        if (!isTenantRecordType(declaration.entityId))
            return refuse('only a tenant record type can hold a dateTime field in v1 (first-party records, document headers and lines are named gaps).');
        // LINE-ROWS-1 (G7): a line row of a tenant record type holds its own
        // date-time (surface rung LINE_DATE_TIME_FIELD_READER); its company
        // calendar is the line's own company, which is its header's.
        const type = field.fieldType;
        if (type.kind !== 'dateTimeFieldType' ||
            type.timezoneSemantics !== 'utcInstant' ||
            type.precision !== 'millisecond')
            return refuse('the logical field must store a millisecond UTC instant as its scalar.');
        if (field.searchable)
            return refuse('search is a capability gap for the dateTime type.');
        if (field.classification !== 'internal')
            return refuse('the field must be internal; its components inherit it.');
        if (field.lifecycle === 'active')
            active.push(DateTimeBindingSchema.parse(declaration));
    }
    const activeIds = new Set(active.map((binding) => binding.fieldId));
    const refusal = dateTimeConsumerRefusal(def, activeIds);
    if (refusal)
        return refusal;
    return {
        payload: active.sort((left, right) => left.fieldId < right.fieldId ? -1 : left.fieldId > right.fieldId ? 1 : 0),
    };
}
