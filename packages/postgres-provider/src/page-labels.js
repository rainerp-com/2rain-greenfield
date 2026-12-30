export const surfacesOf = (view) => view.projections.surface.payload
    .surfaces ?? [];
/** A field's own words, from any list or record page that shows it. */
export function fieldLabel(view, fieldId) {
    for (const surface of surfacesOf(view)) {
        const { columns } = (surface.list ?? {});
        const { fields } = (surface.composition ?? {});
        for (const shown of [...(columns ?? []), ...(fields ?? [])])
            if (shown.field === fieldId && typeof shown.label === 'string')
                return shown.label;
    }
    return null;
}
/** What the pages call a stage or a choice. */
export function optionLabel(view, optionId) {
    for (const surface of surfacesOf(view))
        for (const { options } of (surface.fields ?? []))
            for (const option of (options ?? []))
                if (option.optionId === optionId && typeof option.label === 'string')
                    return option.label;
    return null;
}
/** What the pages call a link of a record type. */
export function linkLabel(view, entityId, relationId) {
    const shown = fieldLabel(view, relationId);
    if (shown)
        return shown;
    const local = relationId
        .replace(/^.*:relation\./u, '')
        .replace(`${entityId.replace(/^.*:entity\./u, '')}_`, '')
        .replaceAll('_', ' ');
    return local.charAt(0).toUpperCase() + local.slice(1);
}
