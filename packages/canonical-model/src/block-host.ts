/**
 * LINE-HOST-1: what a block that people use on one record (clocked time, a
 * work log) needs from its host, asked in one place. A host is a record type
 * an owner built, owned by a company, with its own page, its own one-record
 * read and its own read and edit rights. One line of a record has all of
 * these too, so a line is a host as its record is; `parent` then says whose
 * line it is.
 *
 * Who the parent is comes from the stored parent relation, never from a name
 * (as `EngineRoleSource.parent`). The type's own members are the ones
 * Customize made for it, under the IDs it always gives them.
 */
type Row = Record<string, unknown>;

/** The parts of a design, authored or normalized, the question reads. */
export interface BlockHostSource {
  readonly entities: readonly object[];
  readonly queries: readonly object[];
  readonly permissions?: readonly object[] | undefined;
  readonly surfaces?: readonly object[] | undefined;
  readonly relations?: readonly object[] | undefined;
}

export interface BlockHostParent {
  readonly entityId: string;
  readonly label: string;
  /** The line's own stored relation to its record. */
  readonly relationId: string;
}

export interface BlockHost {
  readonly entity: Row;
  readonly get: Row;
  readonly read: Row;
  readonly update: Row;
  readonly page: Row;
  /** The record this type is a line of, or null: it is a record itself. */
  readonly parent: BlockHostParent | null;
}

const active = (row: Row) => row.lifecycle !== 'retired';
const rows = (value: readonly object[] | undefined) =>
  (value ?? []) as readonly Row[];
const target = (value: unknown) =>
  typeof value === 'object' && value !== null
    ? (value as Row).targetId
    : undefined;

/**
 * The record a type's rows are lines of, from the stored relation. Null for
 * a record of its own, and undefined when the design names no single one.
 */
export function lineParent(
  source: Pick<BlockHostSource, 'entities' | 'relations'>,
  entityId: string,
): BlockHostParent | null | undefined {
  const owners = rows(source.relations).filter(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
  if (!owners.length) return null;
  const entity = rows(source.entities).find(
    (e) => e.entityId === target(owners[0]!.targetEntity) && active(e),
  );
  return owners.length === 1 && entity
    ? {
        entityId: String(entity.entityId),
        label: String(entity.label),
        relationId: String(owners[0]!.relationId),
      }
    : undefined;
}

/** The pieces a block needs on a record type or a line, or null: neither. */
export function blockHost(
  source: BlockHostSource,
  entityId: string,
): BlockHost | null {
  const [namespace, local = ''] = entityId.split(':entity.');
  // Only a type an owner built has the members below under these IDs.
  if (!local.startsWith('custom_')) return null;
  const own = (kind: string, suffix: string) =>
    `${String(namespace)}:${kind}.${local}${suffix}`;
  const entity = rows(source.entities).find(
    (e) => e.entityId === entityId && active(e),
  );
  const get = rows(source.queries).find(
    (q) =>
      q.queryId === own('query', '_get') &&
      active(q) &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel,
  );
  const permission = (suffix: string, action: string) =>
    rows(source.permissions).find(
      (p) =>
        p.permissionId === own('permission', suffix) &&
        active(p) &&
        p.action === action &&
        target(p.resource) === entityId,
    );
  const read = permission('_read', 'read');
  const update = permission('_update', 'update');
  const page = rows(source.surfaces).find(
    (s) =>
      s.surfaceId === own('surface', '_detail') &&
      s.surfaceRole === 'record' &&
      active(s),
  );
  const parent = lineParent(source, entityId);
  if (
    !entity ||
    entity.companyOwnership !== 'entityOwned' ||
    parent === undefined ||
    !get ||
    target(get.permission) !== own('permission', '_read') ||
    !read ||
    !update ||
    !page
  )
    return null;
  return { entity, get, read, update, page, parent };
}
