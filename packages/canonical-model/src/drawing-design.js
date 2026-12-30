const rows = (value) => Array.isArray(value) ? value : [];
const NUMBERS = new Set([
    'integerFieldType',
    'exactDecimalFieldType',
    'moneyFieldType',
    'quantityFieldType',
]);
const WANTS = {
    text: 'text',
    integer: 'a number',
    date: 'a day',
    boolean: 'yes or no',
    rows: 'a list',
};
const kindOf = (type) => NUMBERS.has(type)
    ? 'integer'
    : type === 'dateFieldType'
        ? 'date'
        : type === 'booleanFieldType'
            ? 'boolean'
            : null;
/** The list a drawing draws, by its names, or why it cannot, in words. */
export function drawnListOf(design, block) {
    const { surfaces, fields } = design;
    const draws = block.draws;
    const surface = rows(surfaces).find((one) => one.surfaceId === draws.surfaceId && one.lifecycle !== 'retired');
    const list = surface?.list;
    if (!surface || !list)
        return 'Choose a list to draw.';
    const label = String(surface.label);
    const views = rows(list.views);
    const view = views.find((one) => one.viewId === draws.viewId);
    if (draws.viewId === undefined ? views.length > 0 : !view)
        return `Choose one of the views of “${label}”: ${views.map((one) => `“${String(one.label)}”`).join(', ') || 'it has none'}.`;
    const names = new Map();
    const input = block.inputs.find(({ key }) => key === draws.rows);
    const ports = input?.type === 'rows' ? input.columns : [];
    for (const { port, columnId, decimals = 0 } of draws.columns) {
        const column = rows(list.columns).find((one) => one.columnId === columnId);
        if (!column)
            return `“${label}” has no column ${columnId}.`;
        const name = String(column.label);
        names.set(columnId, name);
        if (column.charge || column.total)
            return `“${name}” is worked out for one page of “${label}” at a time, so a drawing cannot have it.`;
        const wants = ports.find(({ key }) => key === port).type;
        // Any column reads as the text the list shows.
        if (wants === 'text')
            continue;
        const type = rows(fields).find((one) => one.fieldId === column.field)
            ?.fieldType;
        if (column.relation ||
            column.reference ||
            kindOf(type?.kind ?? '') !== wants)
            return `“${name}” is not ${WANTS[wants]}; take it as text.`;
        if (wants === 'integer' && decimals < (type?.scale ?? 0))
            return `“${name}” has ${String(type?.scale)} decimal places; the drawing asks for ${String(decimals)}.`;
    }
    return {
        label,
        view: view ? String(view.label) : null,
        columns: names,
    };
}
