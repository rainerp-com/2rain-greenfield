import type { SingleCustomizationPatch } from '../patch.js';
import type { PermissionByNameOffer } from '../change-kinds/declare-permission-by-name.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/** The sentence the form, the drafter and the review card share. */
export const BY_NAME_SENTENCE =
  'People with full roles will not see it, add it, change it or archive it until it is given to them by name.';

/**
 * BATCH-250A fix (review N1-b): the mark covers the record type, its lines
 * and its stock slips; a record type that copies values from it (a linked or
 * generated document, a credit or refund document) is its own record type.
 */
export const BY_NAME_COPIES_SENTENCE =
  'Other record types that copy values from it, such as linked documents or credit and refund documents, are separate: people with full roles keep them unless you give them by name too.';

/**
 * BATCH-250A (LABOUR-COST-1 review M1): what a rollback does to access, said
 * truly on the result page. A rollback ends in a verified activation, so
 * people given a full role while the change was live are narrowed to the
 * older release and nothing gives it back when it is activated again; a
 * rollback that stops giving something by name only gives it to nobody who
 * already holds a full role, only to people given one from then on.
 */
export const ROLLBACK_ACCESS_SENTENCE =
  'People given a role with all permissions while it was live lose what it added and do not get it back when it is activated again; give them their role again then. If rolling back lets roles with all permissions have something given by name only again, nobody who already holds such a role receives it; people given such a role from now on do.';

const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId ?? '');

/** The header a parent-scoped child (a lines table) belongs to, if any. */
function parentOf(authored: Readonly<Json>, entityId: string): string | null {
  const relation = list(authored as Json, 'relations').find(
    (candidate) =>
      candidate.ownership === 'parentScopedChild' &&
      candidate.lifecycle !== 'retired' &&
      target(candidate.sourceEntity) === entityId,
  );
  return relation ? target(relation.targetEntity) : null;
}

/**
 * The stock slip and return record types a line-stock link made for a record
 * type in `family` (BATCH-250A, LABOUR-COST-1 review N1): they are linked by
 * reference, not as lines, yet each says which items left stock for which
 * record, so the mark takes them with their host.
 */
function stockTypesOf(
  authored: Readonly<Json>,
  family: ReadonlySet<string>,
): string[] {
  const operations = list(authored as Json, 'operations');
  const headerOf = (operationId: unknown) => {
    const operation = operations.find(
      (candidate) => candidate.operationId === operationId,
    );
    const block = operation?.documentPosting as Json | undefined;
    const entity = (block?.header as Json | undefined)?.entity;
    return typeof entity === 'string' ? entity : null;
  };
  const found: string[] = [];
  // BATCH-250A fix (review N1-a, ruling): a retired stock link keeps its
  // slip types in the family. The slips it wrote keep their marks and still
  // say which items left stock for a marked record, so their view may not be
  // unmarked on its own.
  for (const operation of operations) {
    const binding = operation.lineStock as Json | undefined;
    const host = binding?.host as Json | undefined;
    if (typeof host?.entity !== 'string' || !family.has(host.entity)) continue;
    for (const entity of [
      headerOf((binding?.slip as Json | undefined)?.issueOperation),
      headerOf((binding?.return as Json | undefined)?.returnOperation),
    ])
      if (entity !== null) found.push(entity);
  }
  return found;
}

/**
 * The record type, every lines table under it at any depth, and the stock
 * slip and return types its line-stock links made (with their lines).
 */
function familyEntities(
  authored: Readonly<Json>,
  header: string,
): ReadonlySet<string> {
  const family = new Set([header]);
  for (let grew = true; grew;) {
    grew = false;
    for (const relation of list(authored as Json, 'relations'))
      if (
        relation.ownership === 'parentScopedChild' &&
        relation.lifecycle !== 'retired' &&
        family.has(target(relation.targetEntity)) &&
        !family.has(target(relation.sourceEntity))
      ) {
        family.add(target(relation.sourceEntity));
        grew = true;
      }
    for (const entity of stockTypesOf(authored, family))
      if (!family.has(entity)) {
        family.add(entity);
        grew = true;
      }
  }
  return family;
}

const active = (permission: Json) => permission.lifecycle !== 'retired';

/**
 * The viewing permission that carries the mark for a record type: the read
 * permission of an owner-built record type that is not itself a lines table.
 */
/**
 * LABOUR-COST-2: the pay-rate pair of a time block (the rate read and the
 * add permission of its Add a pay rate). Each is given by name only on its
 * own, always: it is never a record type's viewing permission (an anchor),
 * and no mark or unmark of the record type covers it.
 */
function payRatePermissions(authored: Readonly<Json>): ReadonlySet<string> {
  return new Set(
    list(authored as Json, 'operations').flatMap((op) => {
      const binding = op.timeClock as Json | undefined;
      return binding?.operation === 'setRate'
        ? [
            String(binding.rateReadPermission),
            String(target(op.permission) ?? ''),
          ]
        : [];
    }),
  );
}

function isAnchor(authored: Readonly<Json>, permission: Json): boolean {
  return (
    active(permission) &&
    !payRatePermissions(authored).has(String(permission.permissionId)) &&
    permission.action === 'read' &&
    isTenantId(String(permission.permissionId)) &&
    isTenantId(target(permission.resource)) &&
    parentOf(authored, target(permission.resource)) === null
  );
}

/**
 * LABOUR-COST-1 (owner ruling 4): everything a mark covers. Every active
 * owner-built permission on the record type or on any lines table under it:
 * read, create, update, archive, restore, its moves (transitions), its lines'
 * permissions, its bookings view (minted on the record type) and (review N1)
 * every permission of the stock slip and return types its stock links made.
 */
export function byNameFamily(authored: Readonly<Json>, anchor: Json): Json[] {
  const entities = familyEntities(authored, target(anchor.resource));
  const payRates = payRatePermissions(authored);
  return list(authored as Json, 'permissions').filter(
    (permission) =>
      active(permission) &&
      !payRates.has(String(permission.permissionId)) &&
      isTenantId(String(permission.permissionId)) &&
      entities.has(target(permission.resource)),
  );
}

/** The viewing permissions of record types the owner built, with their mark. */
export function byNameOffers(
  definition: Readonly<Record<string, unknown>>,
): PermissionByNameOffer[] {
  const authored = definition as Json;
  return list(authored, 'permissions')
    .filter((p) => isAnchor(authored, p))
    .map((p) => ({
      permissionId: String(p.permissionId),
      label: String(p.label),
      byName: p.byNameOnly === true,
      covers: byNameFamily(authored, p).map((member) => String(member.label)),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * Owner ruling 4: a permission minted later for a marked record type is born
 * marked. Run after every applied member: wherever a record type's viewing
 * permission is given by name only, every permission the mark covers is too.
 * It never removes a mark (only the unmark member does, for the whole set).
 */
export function keepByNameFamilies(authored: Json): void {
  for (const anchor of list(authored, 'permissions'))
    if (anchor.byNameOnly === true && isAnchor(authored, anchor))
      for (const member of byNameFamily(authored, anchor))
        if (member.byNameOnly !== true) member.byNameOnly = true;
}

/**
 * LABOUR-COST-1 part 1, owner ruling 4: write (or remove) `byNameOnly: true`
 * on every permission of one owner-built record type (see byNameFamily). No
 * role, no grant and no other attribute changes. Absent means unchanged, so
 * removing the mark deletes the key and the bytes are as before the mark.
 */
export function applyPermissionByName(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declarePermissionByName' }>,
): Outcome | null {
  const permission = list(authored, 'permissions').find(
    (candidate) => candidate.permissionId === patch.permission,
  );
  if (!permission || !isAnchor(authored, permission))
    return refusal(
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
      'Choose the viewing permission of a record type you built (not of its lines).',
    );
  const family = byNameFamily(authored, permission);
  const keeper =
    patch.mark === 'all'
      ? list(authored, 'permissions').find(
          (other) =>
            other !== permission &&
            other.byNameOnly === true &&
            isAnchor(authored, other) &&
            byNameFamily(authored, other).includes(permission),
        )
      : undefined;
  if (keeper)
    return refusal(
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
      `“${String(permission.label)}” is given by name only with “${String(keeper.label)}”; give that to every role with all permissions instead.`,
    );
  const marked = family.every((member) => member.byNameOnly === true);
  const unmarked = family.every((member) => member.byNameOnly !== true);
  if (patch.mark === 'byName' ? marked : unmarked)
    return refusal(
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
      patch.mark === 'byName'
        ? `“${String(permission.label)}” is already given by name only.`
        : `“${String(permission.label)}” is already held by every role with all permissions.`,
    );
  for (const member of family)
    if (patch.mark === 'byName') member.byNameOnly = true;
    else delete member.byNameOnly;
  return null;
}
