import { hasSource } from '../../canonical-model/src/source-list.js';
import { registeredSemanticQueryFromPinnedView } from './semantic-query-gateway.js';
/**
 * LOST-SAYS-1: every step of a list has a name of its own. One that presses a
 * button has the button's; one that has none, because the list itself sets a
 * field or adds a line, is called by what it does.
 */
export function stepName(view, step) {
    const { operations } = view.projections.operation.payload;
    const label = operations?.find(({ operationId }) => operationId === step.operationId)?.label;
    if (typeof label === 'string' && label)
        return label;
    const type = typeName(view, step.targetEntityId);
    if (step.addLine)
        return `Add a line${type ? ` to ${type}` : ''}`;
    if (step.setField)
        return `Set ${fieldName(view, step.setField.fieldId) ?? 'a field'}${type ? ` on ${type}` : ''}`;
    return type ? `Change ${type}` : 'Change a record';
}
const surfacesOf = (view) => view.projections.surface.payload.surfaces ?? [];
/** What the pages of a record type are called: "Losses". */
function typeName(view, entityId) {
    const page = surfacesOf(view).find(({ dataSourceQueryId, list }) => 
    // “Issued papers” is no name of the papers' record type.
    !hasSource(list) &&
        typeof dataSourceQueryId === 'string' &&
        registeredSemanticQueryFromPinnedView(view, dataSourceQueryId)
            ?.sourceEntityId === entityId);
    return typeof page?.label === 'string'
        ? page.label.replace(/\s+(?:detail|form|list)$/iu, '')
        : null;
}
function fieldName(view, fieldId) {
    const find = (value) => {
        if (!value || typeof value !== 'object')
            return null;
        const { fieldId: id, field, label } = value;
        if ((id === fieldId || field === fieldId) && typeof label === 'string')
            return label;
        for (const one of Object.values(value)) {
            const found = find(one);
            if (found)
                return found;
        }
        return null;
    };
    return find(surfacesOf(view));
}
