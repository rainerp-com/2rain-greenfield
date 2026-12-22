import { sharedNameTypes } from '@north-star/canonical-model';

/**
 * SHARED-NAMES-1: one wording of what the mark on a role opens and what stays
 * hidden, for the role form's preview, the change a reviewer reads and the
 * Decisions page.
 */
export const SHARED_NAMES_LABEL =
  'Sees the names of items, contacts and locations shared by every company';

export const SHARED_NAMES_HIDDEN =
  'Every other field stays hidden: credit limits and holds, costs, prices, addresses, phone numbers and notes.';

const contacts = (entityId: string) => entityId.endsWith(':entity.party');
const items = (entityId: string) => entityId.endsWith(':entity.item');

const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

/** What the mark opens for a role that names `permissionIds`. */
export function sharedNamesOpens(
  definition: unknown,
  permissionIds: readonly string[],
): string {
  const types = sharedNameTypes(definition, permissionIds);
  if (types.length === 0)
    return 'Sees shared names, but names no permission to read a record every company shares, so it opens nothing.';
  const also = [
    ...(types.some((type) => items(type.entityId))
      ? ['the unit of each item']
      : []),
    ...(types.some((type) => contacts(type.entityId))
      ? ["also the names of your other companies' customers and suppliers"]
      : []),
  ];
  return `Sees the name and the code or number of every record of these types, the same in every company: ${listed(
    types.map((type) => `“${type.label}”`),
  )}${also.length ? ` (${also.join('; ')})` : ''}. ${SHARED_NAMES_HIDDEN}`;
}

/** Beside a form whose role names shared reads and is not marked; or null. */
export function sharedReadsWithoutNames(
  definition: unknown,
  permissionIds: readonly string[],
): string | null {
  const types = sharedNameTypes(definition, permissionIds);
  return types.length === 0
    ? null
    : `A role is held in one company, so reading ${listed(
        types.map((type) => `“${type.label}”`),
      )} has no effect until you tick “${SHARED_NAMES_LABEL}”.`;
}
