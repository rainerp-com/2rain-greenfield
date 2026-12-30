const rows = (model, key) => {
    const value = model?.[key];
    return Array.isArray(value)
        ? value.filter((row) => row.lifecycle !== 'retired')
        : [];
};
const target = (value) => value?.targetId;
/** The lines with the lowest order; `<type>_lines` when the type has none. */
export function mainLinesOf(model, headerEntityId) {
    const own = new Set(rows(model, 'relations')
        .filter((relation) => relation.ownership === 'parentScopedChild' &&
        target(relation.targetEntity) === headerEntityId)
        .map((relation) => target(relation.sourceEntity)));
    // A line table is put after what its module has: the first has the least.
    const [first] = rows(model, 'entities')
        .filter((entity) => own.has(entity.entityId))
        .toSorted((a, b) => Number(a.orderKey) - Number(b.orderKey));
    return first ? String(first.entityId) : `${headerEntityId}_lines`;
}
