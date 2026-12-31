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

/** The mark as the live grant the role's version carries (migration 0240). */
export const SHARED_NAMES_PERMISSION_ID =
  'northstar.runtime:permission.shared_names_read' as const;
export const SHARED_NAMES_RESOURCE_ID =
  'northstar.runtime:scope.shared-names' as const;

/**
 * A runtime below this rung would drop the mark from the role it shows and
 * reviews, so a release declaring one is refused below it.
 */
export const SHARED_NAMES_OPERATION_READER = 151;

/**
 * The shared types that have a name, each with its name, its code and, where a
 * quantity is chosen with it, its unit. Not here, and so never opened: the
 * companies themselves (their list has its own rule), addresses, contact
 * roles, prices, price list assignments, and every record type the owner
 * built: what names one can be an address, a phone or an email.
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

/** The list above, and nothing the type itself declares. */
const nameFields = (entityId: string): readonly string[] => {
  const entity = family(entityId, 'entity');
  if (!entity) return [];
  const fields = Object.hasOwn(SHARED_NAME_FIELDS, entity.local)
    ? SHARED_NAME_FIELDS[entity.local]!
    : [];
  return fields.map((field) => `${entity.namespace}:field.${field}`);
};

/**
 * Whether the type can have names opened at all: only one on the list above.
 * A record type the owner built, and any line table, never can.
 */
export function hasSharedName(entityId: string): boolean {
  return nameFields(entityId).length > 0;
}

/**
 * The fields the mark opens on a shared type. The caller has already
 * established that the type belongs to no company.
 */
export function sharedNameFieldIds(entityId: string): ReadonlySet<string> {
  return new Set(nameFields(entityId));
}

/**
 * ROLE-LINE-1: the unit an item is counted in, the one field of the list above
 * that says how much a typed quantity is. The check of a line reads it for
 * whoever may write that line, whatever they see of items.
 */
export const isUnitOfItem = (entityId: string, fieldId: string): boolean =>
  family(entityId, 'entity')?.local === 'item' &&
  fieldId === `${family(entityId, 'entity')!.namespace}:field.item_base_unit`;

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
 * The shared types among `permissionIds` whose names the mark opens: an active
 * read permission of a type that has a name, whose lists name no company.
 */
export function sharedNameTypes(
  definition: Json,
  permissionIds: readonly string[],
): readonly SharedNameType[] {
  return sharedReads(definition, permissionIds).filter((type) =>
    hasSharedName(type.entityId),
  );
}

/** The shared types the owner built among `permissionIds`: none is opened. */
export function hiddenOwnerBuiltTypes(
  definition: Json,
  permissionIds: readonly string[],
): readonly SharedNameType[] {
  return sharedReads(definition, permissionIds).filter((type) =>
    family(type.entityId, 'entity')?.local.startsWith('custom_'),
  );
}

/**
 * The pages that read one of those types whole under the same permission,
 * because they name the role's company (stock by item, for one). They do not
 * ask for the mark, so what "stays hidden" is not hidden there. The policy
 * takes a parameter for a company by its name (`extractLegalEntityScope`); a
 * page that names its company another way is refused to such a role.
 */
export function companyPagesOfSharedNames(
  definition: Json,
  permissionIds: readonly string[],
): readonly string[] {
  const opened = new Set(
    sharedNameTypes(definition, permissionIds).map((type) => type.entityId),
  );
  const chosen = new Set(permissionIds);
  const scoped = new Set(
    rows(definition, 'queries')
      .filter(
        (query) =>
          query.lifecycle !== 'retired' &&
          namesCompany(query.legalEntityScope) &&
          chosen.has(target(query.permission)) &&
          opened.has(target(query.sourceEntity)),
      )
      .map((query) => String(query.queryId)),
  );
  return [
    ...new Set(
      rows(definition, 'surfaces')
        .filter(
          (surface) =>
            surface.lifecycle !== 'retired' &&
            scoped.has(target(surface.dataSource)),
        )
        .map((surface) => String(surface.label)),
    ),
  ].sort();
}

const namesCompany = (scope: Json) => {
  const operand = (scope as { operand?: { parameterId?: Json } } | undefined)
    ?.operand;
  return /_legal_entity_(?:id|scope)$/u.test(String(operand?.parameterId));
};

/** The types among these reads that belong to no company. */
export function sharedReads(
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
      !chosen.has(String(permission.permissionId))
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
