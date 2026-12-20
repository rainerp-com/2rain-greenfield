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

/** The record type and every lines table under it, at any depth. */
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
  }
  return family;
}

const active = (permission: Json) => permission.lifecycle !== 'retired';

/**
 * The viewing permission that carries the mark for a record type: the read
 * permission of an owner-built record type that is not itself a lines table.
 */
function isAnchor(authored: Readonly<Json>, permission: Json): boolean {
  return (
    active(permission) &&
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
 * permissions and its bookings view (minted on the record type).
 */
export function byNameFamily(authored: Readonly<Json>, anchor: Json): Json[] {
  const entities = familyEntities(authored, target(anchor.resource));
  return list(authored as Json, 'permissions').filter(
    (permission) =>
      active(permission) &&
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
