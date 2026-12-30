/**
 * BUTTON-ACTS-2: what a record type, its links and the columns of its lines are
 * called in this release, for whoever puts an act into words. A form's own name
 * comes first, then a list's; an ID is never shown.
 */
import { linkChangeTypeOf } from '../../canonical-model/src/change-history.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import { entityWords } from '../../runtime/src/time-words.js';
const surfacesOf = (view) => view.projections.surface.payload.surfaces ?? [];
/** What the record's own page calls the type, as the pages themselves say it. */
const pageWords = (view, entityId) => {
    const { queries } = view.projections.query.payload;
    const reads = new Set((queries ?? [])
        .filter(({ sourceEntityId }) => sourceEntityId === entityId)
        .map(({ queryId }) => queryId));
    const { label } = surfacesOf(view).find(({ surfaceRole, dataSourceQueryId }) => surfaceRole === 'record' && reads.has(String(dataSourceQueryId))) ?? {};
    return typeof label === 'string'
        ? label.replace(/ (?:detail|document|record)$/iu, '')
        : null;
};
const local = (id) => {
    const words = id.split('.').at(-1).replaceAll('_', ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
};
export function designWords(view, entityId) {
    const type = linkChangeTypeOf(view.projections.surface.payload, entityId);
    const surfaces = surfacesOf(view);
    return {
        /** A stored value as the pages write it: an amount with its cents, a
         * quantity without empty decimals, a choice by its name. */
        value: (fieldId, stored) => {
            if (typeof stored === 'boolean')
                return stored ? 'Yes' : 'No';
            const text = String(stored ?? '');
            const field = surfaces
                .flatMap(({ fields }) => fields ?? [])
                .find((one) => one.fieldId === fieldId);
            const type = field?.logical?.logicalType;
            return type === 'money'
                ? moneyText(text)
                : type === 'quantity'
                    ? text.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1')
                    : (field?.options?.find(({ optionId }) => optionId === text)?.label ??
                        text);
        },
        own: type?.label ?? pageWords(view, entityId) ?? entityWords(entityId),
        link: (relationId) => type?.fields.find(({ id }) => id === relationId)?.label ??
            surfaces
                .flatMap(({ list, documentEditor }) => [
                ...(documentEditor?.headerRelations ?? []),
                ...(list?.columns ?? []),
            ])
                .find((one) => (one.fieldId ?? one.field) === relationId)?.label ??
            local(relationId),
        /** A column of the lines that belong to their record by this relation. */
        column: (parentRelationId, id) => {
            const editor = surfaces.find(({ documentEditor }) => documentEditor?.parentRelationId === parentRelationId)?.documentEditor;
            return ([...(editor?.lineFields ?? []), ...(editor?.lineRelations ?? [])].find(({ fieldId }) => fieldId === id)?.label ?? (/_line_number$/u.test(id) ? 'Line' : local(id)));
        },
    };
}
