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
  'People with full roles will not see it until it is given to them by name.';

/**
 * Permissions that are always given by name (LABOUR-COST-1 part 2 marks the
 * cost-rate permissions this way); the mark cannot be removed from them.
 */
export function alwaysByName(authored: Readonly<Json>): ReadonlySet<string> {
  const labour = (authored as Record<string, unknown>).labourCost as
    { readonly permissions?: Readonly<Record<string, string>> } | undefined;
  return new Set(Object.values(labour?.permissions ?? {}));
}

const viewing = (permission: Json) =>
  permission.lifecycle !== 'retired' &&
  permission.action === 'read' &&
  isTenantId(String(permission.permissionId));

/** The viewing permissions of things the owner built, with their mark. */
export function byNameOffers(
  definition: Readonly<Record<string, unknown>>,
): PermissionByNameOffer[] {
  const fixed = alwaysByName(definition as Json);
  return list(definition as Json, 'permissions')
    .filter((p) => viewing(p) && !fixed.has(String(p.permissionId)))
    .map((p) => ({
      permissionId: String(p.permissionId),
      label: String(p.label),
      byName: p.byNameOnly === true,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * LABOUR-COST-1 part 1: write (or remove) `byNameOnly: true` on one viewing
 * permission of something the owner built. Nothing else changes: no role, no
 * grant, no other attribute. Absent means unchanged, so removing the mark
 * deletes the key and the permission's bytes are as before it was marked.
 */
export function applyPermissionByName(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declarePermissionByName' }>,
): Outcome | null {
  const permission = list(authored, 'permissions').find(
    (candidate) => candidate.permissionId === patch.permission,
  );
  if (!permission || !viewing(permission))
    return refusal(
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
      'Choose a viewing permission of something you built.',
    );
  const marked = permission.byNameOnly === true;
  if (patch.mark === 'byName' ? marked : !marked)
    return refusal(
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
      patch.mark === 'byName'
        ? `“${String(permission.label)}” is already given by name only.`
        : `“${String(permission.label)}” is already held by every role with all permissions.`,
    );
  if (patch.mark === 'all' && alwaysByName(authored).has(patch.permission))
    return refusal(
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
      `“${String(permission.label)}” is always given by name.`,
    );
  if (patch.mark === 'byName') permission.byNameOnly = true;
  else delete permission.byNameOnly;
  return null;
}
