/**
 * A runtime below this rung would let "all" give a marked permission, so a
 * release declaring one is refused below it.
 */
export const PERMISSION_BY_NAME_OPERATION_READER = 141;
const rows = (value, key) => {
    if (typeof value !== 'object' || value === null)
        return [];
    const list = value[key];
    return Array.isArray(list)
        ? list.filter((row) => typeof row === 'object' && row !== null)
        : [];
};
/** The IDs of every permission declared given by name only, whatever its lifecycle. */
export function byNameOnlyPermissions(definition) {
    return new Set(rows(definition, 'permissions')
        .filter((p) => p.byNameOnly === true && typeof p.permissionId === 'string')
        .map((p) => p.permissionId));
}
/** True when any permission of the package is given by name only. */
export function declaresPermissionByName(definition) {
    return byNameOnlyPermissions(definition).size > 0;
}
/**
 * Whether a role selection holds a permission: a listed selection holds what
 * it names; "all" holds every permission except those given by name only.
 */
export function selectionHolds(selection, permissionId, byName) {
    return selection === 'all'
        ? !byName.has(permissionId)
        : selection.includes(permissionId);
}
