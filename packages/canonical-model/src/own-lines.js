const record = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value, key) => record(value) && Array.isArray(value[key])
    ? value[key].filter(record)
    : [];
const target = (value) => record(value) ? String(value.targetId) : undefined;
const effectOf = (operation) => record(operation.effect) ? operation.effect : {};
/** The table of lines an action edits, or null for any other action. */
export function linesEditedBy(definition, operationId) {
    const operation = rows(definition, 'operations').find((o) => o.operationId === operationId);
    const effect = operation && effectOf(operation);
    const entityId = effect && target(effect.entity);
    return effect?.kind === 'updateRecordEffect' &&
        entityId !== undefined &&
        rows(definition, 'relations').some((r) => r.lifecycle !== 'retired' &&
            r.ownership === 'parentScopedChild' &&
            target(r.sourceEntity) === entityId)
        ? entityId
        : null;
}
export const hasOwnLines = (definition) => rows(definition, 'operationRoleNarrowings').some((one) => one.own === true);
/** By action: the roles held to the lines they made. Worked out from the one
 * declaration, so no action of a table can be left out. */
export function ownLineRoles(definition) {
    const byTable = new Map();
    for (const one of rows(definition, 'operationRoleNarrowings')) {
        const table = one.own === true && linesEditedBy(definition, String(one.operationId));
        if (table)
            byTable.set(table, [...(byTable.get(table) ?? []), String(one.roleKey)]);
    }
    return new Map(byTable.size === 0
        ? []
        : rows(definition, 'operations').flatMap((operation) => {
            const effect = effectOf(operation);
            const roles = byTable.get(target(effect.entity) ?? '');
            return roles && effect.kind !== 'createRecordEffect'
                ? [[String(operation.operationId), roles]]
                : [];
        }));
}
