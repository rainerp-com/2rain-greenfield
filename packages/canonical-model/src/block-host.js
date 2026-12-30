const active = (row) => row.lifecycle !== 'retired';
const rows = (value) => (value ?? []);
const target = (value) => typeof value === 'object' && value !== null
    ? value.targetId
    : undefined;
/**
 * The record a type's rows are lines of, from the stored relation. Null for
 * a record of its own, and undefined when the design names no single one.
 */
export function lineParent(source, entityId) {
    const owners = rows(source.relations).filter((r) => active(r) &&
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === entityId);
    if (!owners.length)
        return null;
    const entity = rows(source.entities).find((e) => e.entityId === target(owners[0].targetEntity) && active(e));
    return owners.length === 1 && entity
        ? {
            entityId: String(entity.entityId),
            label: String(entity.label),
            relationId: String(owners[0].relationId),
        }
        : undefined;
}
/** The pieces a block needs on a record type or a line, or null: neither. */
export function blockHost(source, entityId) {
    const [namespace, local = ''] = entityId.split(':entity.');
    // Only a type an owner built has the members below under these IDs.
    if (!local.startsWith('custom_'))
        return null;
    const own = (kind, suffix) => `${String(namespace)}:${kind}.${local}${suffix}`;
    const entity = rows(source.entities).find((e) => e.entityId === entityId && active(e));
    const get = rows(source.queries).find((q) => q.queryId === own('query', '_get') &&
        active(q) &&
        q.queryType === 'get' &&
        q.tier === 'q0' &&
        !q.readModel);
    const permission = (suffix, action) => rows(source.permissions).find((p) => p.permissionId === own('permission', suffix) &&
        active(p) &&
        p.action === action &&
        target(p.resource) === entityId);
    const read = permission('_read', 'read');
    const update = permission('_update', 'update');
    const page = rows(source.surfaces).find((s) => s.surfaceId === own('surface', '_detail') &&
        s.surfaceRole === 'record' &&
        active(s));
    const parent = lineParent(source, entityId);
    if (!entity ||
        entity.companyOwnership !== 'entityOwned' ||
        parent === undefined ||
        !get ||
        target(get.permission) !== own('permission', '_read') ||
        !read ||
        !update ||
        !page)
        return null;
    return { entity, get, read, update, page, parent };
}
