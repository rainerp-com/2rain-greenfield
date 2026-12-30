import { selectedFieldIds } from './board.js';
import { PAGE_BUTTONS } from './surface-presentation-schema.js';
const target = (ref) => ref?.targetId;
const live = (row) => row.lifecycle !== 'retired';
const PAGE_BUTTON_LABELS = { edit: 'Edit', create: 'New', archive: 'Archive' };
const NONE = { fields: [], sections: [], tables: [], buttons: [] };
export function pageParts(def, surface) {
    if (surface.surfaceRole !== 'record' || !live(surface))
        return NONE;
    const query = def.queries.find((q) => q.queryId === target(surface.dataSource));
    const entity = target(query?.sourceEntity);
    if (!query || !entity)
        return NONE;
    const composition = surface.composition;
    const detail = surface.layouts?.find((layout) => layout.body.mode === 'detail')?.body;
    const labels = new Map();
    const name = (id, label) => {
        if (label && !labels.has(id))
            labels.set(id, label);
    };
    for (const section of detail?.sections ?? [])
        for (const field of section.fields)
            name(field.id, field.label.text);
    for (const column of composition?.fields ?? [])
        name(column.field, column.label);
    for (const id of selectedFieldIds(query)) {
        const field = def.fields?.find((one) => one.fieldId === id);
        if (field && live(field))
            name(id, String(field.label ?? id));
    }
    const actions = (composition?.actions ?? []).filter((action) => !action.datasetId);
    // A move a task of this page makes is offered as that task.
    const owned = new Set(actions.flatMap((action) => (action.steps ?? []).map((step) => target(step.operation))));
    const moves = (def.operations ?? []).filter((operation) => live(operation) &&
        ['transitionStateEffect', 'registeredCapabilityEffect'].includes(String(operation.effect?.kind)) &&
        !owned.has(String(operation.operationId)) &&
        target(def.queries.find((q) => q.queryId === target(operation.readBack))
            ?.sourceEntity) === entity);
    const popups = (surface.popupActions ?? []).filter((popup) => popup.status === 'active');
    return {
        fields: [...labels].map(([id, label]) => ({ id, label })),
        sections: (detail?.sections ?? []).map((section) => ({
            id: section.id,
            label: section.label.text,
        })),
        tables: (composition?.children ?? []).map((child) => {
            const columns = [...child.columns].sort((a, b) => a.orderKey - b.orderKey);
            const naming = columns.find((column) => column.presentation?.role === 'primary');
            return {
                id: child.datasetId,
                label: child.label,
                columns: columns.map((column) => ({
                    id: column.field,
                    label: column.label,
                    names: column === naming,
                })),
            };
        }),
        buttons: [
            ...popups.map((popup) => ({
                id: popup.actionId,
                label: popup.label.text,
                // An engine's act has its own place beside lines, rows and lists.
                opens: popup.target?.kind !== 'engineAction',
            })),
            ...actions.map((action) => ({
                id: action.actionId,
                label: action.label,
                // A link to another record is followed on the page that names it.
                opens: !action.navigate,
            })),
            ...moves.map((operation) => ({
                id: String(operation.operationId),
                label: String(operation.label ?? moveName(operation.operationId)),
                opens: false,
            })),
            ...PAGE_BUTTONS.map((id) => ({
                id,
                label: PAGE_BUTTON_LABELS[id],
                opens: false,
            })),
        ],
    };
}
const moveName = (operationId) => {
    const word = String(operationId).split(/[._]/u).at(-1) ?? '';
    return word.slice(0, 1).toUpperCase() + word.slice(1);
};
/** The query whose rows fill a line table, as the source of its values. */
export function lineSource(surface, tableId) {
    const child = surface.composition?.children?.find((one) => one.datasetId === tableId);
    return child ? { dataSource: child.query } : null;
}
/** A line table's columns as its look orders and hides them. */
export function arrangedColumns(columns, fieldOf, look) {
    const place = (column) => {
        const at = look.order.indexOf(fieldOf(column));
        return at < 0 ? look.order.length : at;
    };
    const shown = columns
        .map((column, at) => ({ column, at }))
        .filter(({ column }) => !look.hidden.includes(fieldOf(column)))
        .sort((a, b) => place(a.column) - place(b.column) || a.at - b.at)
        .map(({ column }) => column);
    // Everything a look named may be gone on another base: never no table.
    return shown.length ? shown : [...columns];
}
