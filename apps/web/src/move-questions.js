/** Posted by this form: a blank field is then an answer, not a missing one. */
export const MOVE_ASKED = 'moveAsked';
const KINDS = new Set([
    'dateFieldType',
    'textFieldType',
    'booleanFieldType',
    'enumFieldType',
]);
/** What this button asks; null when a page of its own asks it, or nothing. */
export function askedFields(view, fields, labelOf) {
    if (!fields?.length || fields.some(({ kind }) => !KINDS.has(kind)))
        return null;
    const { surfaces = [] } = view.projections.surface.payload;
    const shown = surfaces.flatMap((surface) => surface.fields ?? []);
    return fields.map(({ fieldId, kind }) => {
        const field = shown.find((one) => one.fieldId === fieldId);
        return {
            fieldId,
            kind,
            label: labelOf(fieldId),
            options: (field?.options ?? []).map(({ optionId, label }) => ({
                id: optionId,
                label,
            })),
        };
    });
}
export const askedName = ({ fieldId }) => `value:${fieldId}`;
/** Whether the press came with them, from this form or any other. */
export const wasAsked = (fields, submission) => submission[MOVE_ASKED] === 'yes' ||
    fields.some((field) => submission[askedName(field)] !== undefined);
/** What was typed, as the action takes it; a blank one is left out. */
export function askedArguments(fields, submission) {
    return Object.fromEntries(fields.flatMap((field) => {
        const typed = (submission[askedName(field)] ?? '').trim();
        return typed === ''
            ? []
            : [
                [
                    field.fieldId,
                    field.kind === 'booleanFieldType' ? typed === 'true' : typed,
                ],
            ];
    }));
}
