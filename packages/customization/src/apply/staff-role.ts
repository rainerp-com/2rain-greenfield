/**
 * ROLE-PUBLISH-SIGNED-1: Customize patch application for a company staff role
 * composed from the permissions the definition declares.
 *
 * The role names exact application permission IDs, never `all`, never staff
 * management and never a platform runtime permission. A new role key adds a
 * role; an existing key replaces the selection only of a role that is itself
 * an explicit selection without staff management. The staff role catalog
 * versions a role by its key, label and grants, so a replaced selection is a
 * new version. Nobody gains what it adds until an owner assigns that version;
 * when it goes live, the holders of an older version lose what it removes
 * (narrowing ruling, migration 0184).
 */
import { compareCodeUnits } from '../../../canonical-model/src/diagnostics.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

type SaveStaffRole = Extract<
  SingleCustomizationPatch,
  { kind: 'saveStaffRole' }
>;

function labelKey(label: string): string {
  return label.normalize('NFC').trim().toLocaleLowerCase('en');
}

/** The first selected ID that is not an active declared application permission. */
export function undeclaredStaffRolePermission(
  permissions: readonly Json[],
  selected: readonly string[],
): string | null {
  const active = new Set(
    permissions
      .filter(
        (permission) =>
          permission.lifecycle === undefined ||
          permission.lifecycle === 'active',
      )
      .map((permission) => String(permission.permissionId)),
  );
  for (const id of selected)
    if (id.startsWith('northstar.runtime:') || !active.has(id)) return id;
  return null;
}

export function saveStaffRole(
  authored: Json,
  patch: SaveStaffRole,
): Outcome | null {
  const { role } = patch;
  if (authored.staffRoles === undefined)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'This application has no staff role list to add a role to.',
    );
  const roles = list(authored, 'staffRoles');
  const undeclared = undeclaredStaffRolePermission(
    list(authored, 'permissions'),
    role.applicationPermissions,
  );
  if (undeclared !== null)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `Choose permissions this application declares; ${undeclared} is not one of them.`,
    );
  const existing = roles.find((entry) => entry.roleKey === role.roleKey);
  if (
    existing &&
    (!Array.isArray(existing.applicationPermissions) ||
      existing.manageStaff !== false)
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Only a role made of selected permissions can be changed here.',
    );
  const label = role.label.trim();
  if (
    roles.some(
      (entry) =>
        entry.roleKey !== role.roleKey &&
        labelKey(String(entry.label)) === labelKey(label),
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Another role is already called “${label}”.`,
    );
  const next = {
    roleKey: role.roleKey,
    label,
    applicationPermissions: [...role.applicationPermissions].sort(
      compareCodeUnits,
    ),
    manageStaff: false,
  };
  if (
    existing &&
    existing.label === next.label &&
    JSON.stringify(existing.applicationPermissions) ===
      JSON.stringify(next.applicationPermissions)
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This role already has exactly these permissions.',
    );
  authored.staffRoles = [
    ...roles.filter((entry) => entry.roleKey !== role.roleKey),
    next,
  ].sort((a, b) => compareCodeUnits(String(a.roleKey), String(b.roleKey)));
  return null;
}
