/**
 * The end of the name key a number got (`resolve-key.<type>_called_by_number`;
 * a second field that is numbered later gets `_2` behind it, and so on). No key of the application itself may end so: a built-in type that is found
 * by a number of its own (a customer) goes on being called by its name.
 */
export const NUMBER_NAME_KEY = 'called_by_number';
export function calledByNumber(source, entityId) {
    const queries = source?.queries;
    if (!Array.isArray(queries) || !/:entity\.custom_/u.test(entityId))
        return undefined;
    const start = `:resolve-key.${entityId.split(':entity.').at(-1)}_${NUMBER_NAME_KEY}`;
    const target = (value) => String(value?.targetId);
    const resolve = queries.find((q) => q.lifecycle !== 'retired' &&
        q.queryType === 'resolve' &&
        (q.sourceEntityId ?? target(q.sourceEntity)) === entityId);
    const keys = [...(resolve?.resolveMatchKeys ?? [])].sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
    const first = keys[0];
    const number = (key) => {
        const [, end] = String(key.matchKeyId).split(start);
        return end !== undefined && /^(?:_\d+)?$/u.test(end);
    };
    if (!first || !number(first))
        return undefined;
    // Not a number the type was called by before this one.
    const name = keys.find((key) => !number(key));
    const fieldOf = (key) => String(key.fieldId ?? target(key.field));
    return {
        numberFieldId: fieldOf(first),
        nameFieldId: name && fieldOf(name),
    };
}
const said = (value) => typeof value === 'string' && value.trim() !== '';
/**
 * What a label field of a record says. Only where that field is the number its
 * type is called by, and the record has none, the name it had says it instead.
 */
export function labelOrName(source, record, fieldId, value) {
    if (said(value))
        return value;
    const called = calledByNumber(source, record.entityId);
    const name = called?.numberFieldId === fieldId && called.nameFieldId
        ? record.values[called.nameFieldId]
        : undefined;
    return said(name) ? name : value;
}
