import { deriveLogicalFieldBindings, isCustomizableRecordType, } from '@north-star/canonical-model';
function isTenantRecordType(entityId) {
    return (entityId.split(':')[1] ?? '').startsWith('entity.custom_');
}
export function compileLogicalFields(def) {
    if (def.languageVersion !== 'v6' || !def.logicalFields)
        return null;
    const refuse = (subjectId, message) => ({
        subjectId,
        path: '$.logicalFields',
        message,
    });
    for (const declaration of def.logicalFields) {
        const { entityId, fieldId, logicalType } = declaration;
        if (isTenantRecordType(entityId))
            continue;
        const field = def.fields.find((f) => f.fieldId === fieldId);
        if (!isCustomizableRecordType(entityId) ||
            !fieldId.startsWith(`${def.package.namespace}:field.custom_`) ||
            field?.presence !== 'optional')
            return refuse(fieldId, `logical field ${fieldId}: a built-in record type holds a ${logicalType} field only when Customize may extend it and the field is an optional one the owner added.`);
        if (logicalType !== 'money' || field.lifecycle !== 'active')
            continue;
        const currency = def.entities
            .find((e) => e.entityId === entityId)
            ?.reportSource?.amounts?.find((a) => a.fieldId === fieldId)?.currency;
        if (currency?.kind === 'stored' &&
            !def.logicalFields.some((d) => d.entityId === entityId &&
                d.logicalType === 'currencyCode' &&
                d.fieldId === currency.fieldId))
            return refuse(fieldId, `logical field ${fieldId}: stored money on a built-in record type reads a currency field the owner added to that record.`);
    }
    const outcome = deriveLogicalFieldBindings(def);
    if (outcome.status === 'refused')
        return refuse(outcome.fieldId, outcome.message);
    return { payload: outcome.bindings };
}
