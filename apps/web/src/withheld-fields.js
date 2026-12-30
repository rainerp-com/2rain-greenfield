import { namesField } from '../../../packages/canonical-model/src/item-costs.js';
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** What a list entry stands for: the field or column it is about. */
const subjectOf = (value) => [
    value.field,
    value.fieldId,
    value.binding,
    value.id,
    value.columnId,
];
function without(value, dropped) {
    if (Array.isArray(value))
        return value
            .filter((entry) => typeof entry === 'string'
            ? !dropped.has(entry)
            : !isObject(entry) ||
                !subjectOf(entry).some((id) => typeof id === 'string' && dropped.has(id)))
            .map((entry) => without(entry, dropped));
    return isObject(value)
        ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            without(entry, dropped),
        ]))
        : value;
}
/** Every column of the page that shows one of the fields. */
function columnsOf(value, fields, found = new Set()) {
    if (Array.isArray(value))
        value.forEach((entry) => columnsOf(entry, fields, found));
    else if (isObject(value)) {
        if (typeof value.columnId === 'string' &&
            typeof value.field === 'string' &&
            fields.has(value.field))
            found.add(value.columnId);
        Object.values(value).forEach((entry) => columnsOf(entry, fields, found));
    }
    return found;
}
/** The page without the fields, and which of them it had; or the same page. */
export function surfaceWithoutFields(surface, hidden) {
    if (!namesField(surface, hidden))
        return surface;
    const { list, composition, popupActions } = surface;
    const dropped = new Set([...hidden, ...columnsOf(surface, hidden)]);
    // Never left with a part missing: a saved list that is narrowed by a
    // hidden field, and an action that changes one, go whole.
    const whole = (value) => !namesField(value, hidden);
    const views = list?.views.filter(({ filters, before, layout, linked, conditions }) => whole([filters, before ?? null, linked ?? null]) &&
        whole(conditions ?? null) &&
        (!layout || layout.columns.some((column) => !dropped.has(column))));
    return Object.freeze({
        ...without({
            ...surface,
            ...(list ? { list: { ...list, views } } : {}),
            ...(composition
                ? {
                    composition: {
                        ...composition,
                        actions: composition.actions.filter(whole),
                    },
                }
                : {}),
            ...(popupActions ? { popupActions: popupActions.filter(whole) } : {}),
        }, dropped),
        withheldFieldIds: Object.freeze([...hidden].filter((fieldId) => namesField(surface, new Set([fieldId])))),
    });
}
