import { hasSharedName, isListChoice, pressOfOperation, pressTickOf, sharedRecordPermissionId, choiceOfRecordMark, } from '@north-star/canonical-model';
const rows = (definition, key) => {
    const list = definition?.[key];
    return Array.isArray(list)
        ? list.filter((row) => row.lifecycle !== 'retired')
        : [];
};
const target = (value) => String(value?.targetId ?? '');
export function idleRoleRights(definition, role) {
    const queries = rows(definition, 'queries');
    const byId = new Map(queries.map((query) => [String(query.queryId), query]));
    const choices = role.choices ?? [];
    const uses = new Map();
    const use = (permissionId, works) => uses.set(permissionId, [...(uses.get(permissionId) ?? []), works]);
    for (const query of queries) {
        const entityId = target(query.sourceEntity);
        const tick = choiceOfRecordMark(sharedRecordPermissionId(entityId) ?? '');
        use(target(query.permission), Boolean(query.legalEntityScope) ||
            // The list of companies shows a role its own.
            String(query.queryId).endsWith(':query.legal_entity_list') ||
            (role.sharedNames === true && hasSharedName(entityId)) ||
            (tick !== null && isListChoice(tick) && choices.includes(tick)));
    }
    for (const operation of rows(definition, 'operations')) {
        // What a press changed is read back in its company, or in none.
        const readBack = byId.get(target(operation.readBack));
        const tick = pressTickOf(pressOfOperation(operation));
        use(target(operation.permission), readBack === undefined ||
            Boolean(readBack.legalEntityScope) ||
            // The press works by the tick; the right beside it adds nothing, but
            // to say that it does nothing would mislead.
            (tick !== null && choices.includes(tick)));
    }
    return role.permissionIds.filter((id) => {
        const found = uses.get(id);
        return found !== undefined && !found.includes(true);
    });
}
