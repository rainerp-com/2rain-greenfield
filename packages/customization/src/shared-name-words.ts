import {
  companyPagesOfSharedNames,
  hiddenOwnerBuiltTypes,
  sharedNameTypes,
} from '@north-star/canonical-model';

/**
 * SHARED-NAMES-1: one wording of what the mark on a role opens and what stays
 * hidden, for the role form's preview, the change a reviewer reads and the
 * Decisions page.
 */
export const SHARED_NAMES_LABEL =
  'Sees the names of items, contacts and locations shared by every company';

const HIDDEN =
  'Every other field stays hidden: credit limits and holds, costs, prices, addresses, phone numbers and notes of these records';

/** Before the types it names: a type the owner built is never opened by it. */
const OWNER_BUILT_HIDDEN = 'Record types you built stay hidden';

/**
 * Beside the box, where no type is named: a type of one company that the owner
 * built is shown whole to a role that may read it, with the box or without it.
 */
export const OWNER_BUILT_BESIDE_BOX = `${OWNER_BUILT_HIDDEN}, unless this role may read them.`;

const contacts = (entityId: string) => entityId.endsWith(':entity.party');
const items = (entityId: string) => entityId.endsWith(':entity.item');

const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

const quoted = (labels: readonly string[]) =>
  listed(labels.map((label) => `“${label}”`));

const ownerBuilt = (definition: unknown, permissionIds: readonly string[]) =>
  hiddenOwnerBuiltTypes(definition, permissionIds).map((type) => type.label);

/** What the mark opens for a role that names `permissionIds`. */
export function sharedNamesOpens(
  definition: unknown,
  permissionIds: readonly string[],
): string {
  const types = sharedNameTypes(definition, permissionIds);
  const built = ownerBuilt(definition, permissionIds);
  const own = built.length ? ` ${OWNER_BUILT_HIDDEN}: ${quoted(built)}.` : '';
  if (types.length === 0)
    return `Sees shared names, but names no permission to read a record whose name this box shows, so it opens nothing.${own}`;
  // True for this role: its read may already open a page of its own company
  // that names no mark and hides nothing.
  const pages = companyPagesOfSharedNames(definition, permissionIds);
  const except = pages.length
    ? `, except on ${quoted(pages)}: the role’s own read permission opens ${pages.length === 1 ? 'that page' : 'those pages'} in its company with every field, prices included, with this box or without it; an item’s standard cost is shown there only to a person who may read everything “Inventory value” is worked out from`
    : '';
  const also = [
    ...(types.some((type) => items(type.entityId))
      ? ['the unit of each item']
      : []),
    ...(types.some((type) => contacts(type.entityId))
      ? ["also the names of your other companies' customers and suppliers"]
      : []),
  ];
  return `Sees the name and the code or number of every record of these types, the same in every company: ${listed(
    types.map(
      (type) =>
        `“${type.label}”${contacts(type.entityId) ? ' (contacts)' : ''}`,
    ),
  )}${also.length ? ` (${also.join('; ')})` : ''}. ${HIDDEN}${except}.${own}`;
}

/** Beside a form whose role names shared reads and is not marked; or null. */
export function sharedReadsWithoutNames(
  definition: unknown,
  permissionIds: readonly string[],
): string | null {
  const types = sharedNameTypes(definition, permissionIds);
  const built = ownerBuilt(definition, permissionIds);
  const sentences = [
    ...(types.length
      ? [
          `A role is held in one company, so reading ${quoted(
            types.map((type) => type.label),
          )} has no effect on the records every company shares until you tick “${SHARED_NAMES_LABEL}”.`,
        ]
      : []),
    ...(built.length
      ? [
          `Reading ${quoted(built)} has no effect in a role held in one company, with that box or without it. ${OWNER_BUILT_HIDDEN}.`,
        ]
      : []),
  ];
  return sentences.length ? sentences.join(' ') : null;
}
