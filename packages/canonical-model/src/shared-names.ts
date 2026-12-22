/**
 * SHARED-NAMES-1: a company staff role may carry one mark, `sharedNames: true`:
 * "Sees the names of items, contacts and locations shared by every company".
 *
 * A role is held in one company, and a record type every company shares names
 * no company, so its read permission has no effect in such a role. The mark
 * opens, for the shared types the SAME role already names a read of, the name
 * and what identifies the record in a pick list, and nothing else. It is not
 * the read: every place that needs the whole record stays refused.
 *
 * This file is the one list of what "the name" is. A field that is not listed
 * is never opened, so a new field on a shared type starts hidden.
 */
type Json = unknown;

/** The mark as the live grant the role's version carries (migration 0233). */
export const SHARED_NAMES_PERMISSION_ID =
  'northstar.runtime:permission.shared_names_read' as const;
export const SHARED_NAMES_RESOURCE_ID =
  'northstar.runtime:scope.shared-names' as const;

/**
 * A runtime below this rung would drop the mark from the role it shows and
 * reviews, so a release declaring one is refused below it.
 */
export const SHARED_NAMES_OPERATION_READER = 144;

/**
 * The shared types that have a name, each with its name, its code and, where a
 * quantity is chosen with it, its unit. Not here, and so never opened: the
 * companies themselves (their list has its own rule), addresses, contact
 * roles, prices, and price list assignments.
 */
const SHARED_NAME_FIELDS: Readonly<Record<string, readonly string[]>> =
  Object.freeze({
    item: ['item_sku', 'item_name', 'item_base_unit'],
    item_alias: ['item_alias_value'],
    location: ['location_code', 'location_name'],
    party: ['party_number', 'party_name'],
    price_list: ['price_list_code', 'price_list_name'],
    tax_code: ['tax_code_code', 'tax_code_name'],
  });

const family = (id: string, kind: 'entity' | 'field') => {
  const at = id.indexOf(`:${kind}.`);
  return at < 1
    ? null
    : { namespace: id.slice(0, at), local: id.slice(at + kind.length + 2) };
};

/** Whether the type can have names opened at all; an owner-built type can. */
export function hasSharedName(entityId: string): boolean {
  const entity = family(entityId, 'entity');
  return (
    entity !== null &&
    (Object.hasOwn(SHARED_NAME_FIELDS, entity.local) ||
      entity.local.startsWith('custom_'))
  );
}

/**
 * The fields the mark opens on a shared type. `titleFieldId` is the title an
 * owner-built type declares (its first field, the one a person finds it by);
 * a built-in type's names are the list above, whatever it declares. The
 * caller has already established that the type belongs to no company.
 */
export function sharedNameFieldIds(
  entityId: string,
  titleFieldId?: string,
): ReadonlySet<string> {
  const entity = family(entityId, 'entity');
  if (!entity) return new Set();
  if (Object.hasOwn(SHARED_NAME_FIELDS, entity.local))
    return new Set(
      SHARED_NAME_FIELDS[entity.local]!.map(
        (field) => `${entity.namespace}:field.${field}`,
      ),
    );
  return entity.local.startsWith('custom_') && titleFieldId
    ? new Set([titleFieldId])
    : new Set();
}

const rows = (value: Json, key: string): readonly Record<string, Json>[] => {
  const list =
    typeof value === 'object' && value !== null
      ? (value as Record<string, Json>)[key]
      : undefined;
  return Array.isArray(list)
    ? (list.filter((row) => typeof row === 'object' && row !== null) as Record<
        string,
        Json
      >[])
    : [];
};
const target = (value: Json) =>
  String((value as { targetId?: Json } | null | undefined)?.targetId ?? '');

/** True when any staff role of the package carries the mark. */
export function declaresSharedNames(definition: Json): boolean {
  return rows(definition, 'staffRoles').some(
    (role) => role.sharedNames === true,
  );
}

/** A record type whose names a role's own reads would open with the mark. */
export interface SharedNameType {
  readonly entityId: string;
  readonly label: string;
}

/**
 * The shared types among `permissionIds`: an active read permission of a type
 * that has a name, whose lists name no company.
 */
export function sharedNameTypes(
  definition: Json,
  permissionIds: readonly string[],
): readonly SharedNameType[] {
  const chosen = new Set(permissionIds);
  const queries = rows(definition, 'queries').filter(
    (query) => query.lifecycle !== 'retired',
  );
  const labels = new Map(
    rows(definition, 'entities').map(
      (entity) => [String(entity.entityId), String(entity.label)] as const,
    ),
  );
  const found = new Map<string, SharedNameType>();
  for (const permission of rows(definition, 'permissions')) {
    const entityId = target(permission.resource);
    if (
      permission.action !== 'read' ||
      permission.lifecycle === 'retired' ||
      !chosen.has(String(permission.permissionId)) ||
      !hasSharedName(entityId)
    )
      continue;
    // A type one company owns has no list without a company; a shared one may
    // also have some that count one company's figures.
    if (
      !queries.some(
        (query) =>
          target(query.permission) === permission.permissionId &&
          target(query.sourceEntity) === entityId &&
          !query.legalEntityScope,
      )
    )
      continue;
    found.set(entityId, {
      entityId,
      label: labels.get(entityId) ?? entityId,
    });
  }
  return [...found.values()].sort((a, b) =>
    a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
  );
}
