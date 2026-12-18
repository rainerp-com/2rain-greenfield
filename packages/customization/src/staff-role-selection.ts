import {
  VersionedNormalizedApplicationPackageSchema,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { compareCodeUnits } from '../../canonical-model/src/diagnostics.js';

/**
 * Build a proposed role from the active permissions of a published definition.
 * Publication and membership assignment remain separate decisions. In
 * particular, this does not change any sealed version of an existing role.
 */
export type StaffRole = NonNullable<
  Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >['staffRoles']
>[number];

export interface StaffRoleSelection {
  readonly roleKey: string;
  readonly label: string;
  /** Explicit permission IDs; anything that is not a list of IDs refuses. */
  readonly permissionIds: unknown;
}

export type StaffRoleSelectionRefusal =
  | { readonly reason: 'definition.notV6' }
  | { readonly reason: 'definition.noStaffRoles' }
  | { readonly reason: 'selection.notList' }
  | { readonly reason: 'selection.empty' }
  | { readonly reason: 'selection.notId'; readonly index: number }
  | { readonly reason: 'selection.repeated'; readonly permissionId: string }
  | { readonly reason: 'selection.unknown'; readonly permissionId: string }
  | { readonly reason: 'selection.inactive'; readonly permissionId: string }
  | { readonly reason: 'role.keyTaken'; readonly roleKey: string }
  | { readonly reason: 'role.labelTaken'; readonly label: string }
  | { readonly reason: 'role.invalid'; readonly issues: readonly string[] };

export type StaffRoleProposal =
  | {
      readonly status: 'proposed';
      /** The new role, `manageStaff: false`, permissions sorted. */
      readonly role: StaffRole;
      /** Existing roles unchanged plus the new role, in normalized order. */
      readonly staffRoles: readonly StaffRole[];
    }
  | ({ readonly status: 'refused' } & StaffRoleSelectionRefusal);

function refused(refusal: StaffRoleSelectionRefusal): StaffRoleProposal {
  return Object.freeze({ status: 'refused' as const, ...refusal });
}

function labelKey(label: string): string {
  return label.normalize('NFC').trim().toLocaleLowerCase('en');
}

export function proposeStaffRole(
  definition: VersionedNormalizedApplicationPackage,
  selection: StaffRoleSelection,
): StaffRoleProposal {
  if (definition.languageVersion !== 'v6')
    return refused({ reason: 'definition.notV6' });
  const existing = definition.staffRoles;
  // Without a released role list the catalog offers no roles at all; adding
  // the first list is a different decision from adding one role to it.
  if (!existing) return refused({ reason: 'definition.noStaffRoles' });

  const selected = selection.permissionIds;
  if (!Array.isArray(selected)) return refused({ reason: 'selection.notList' });
  if (selected.length === 0) return refused({ reason: 'selection.empty' });
  const byId = new Map<string, (typeof definition.permissions)[number]>(
    definition.permissions.map(
      (permission) => [permission.permissionId, permission] as const,
    ),
  );
  const seen = new Set<string>();
  for (const [index, id] of (selected as unknown[]).entries()) {
    if (typeof id !== 'string' || id.length === 0)
      return refused({ reason: 'selection.notId', index });
    if (seen.has(id))
      return refused({ reason: 'selection.repeated', permissionId: id });
    seen.add(id);
    // Exact IDs only: a wildcard or pattern is simply not a permission ID.
    const permission = byId.get(id);
    // Runtime and membership grants are derived by the platform, never
    // selected as application permissions, even on a malformed input.
    if (!permission || id.startsWith('northstar.runtime:'))
      return refused({ reason: 'selection.unknown', permissionId: id });
    if (permission.lifecycle !== 'active')
      return refused({ reason: 'selection.inactive', permissionId: id });
  }

  if (existing.some((role) => role.roleKey === selection.roleKey))
    return refused({ reason: 'role.keyTaken', roleKey: selection.roleKey });
  if (
    typeof selection.label === 'string' &&
    existing.some((role) => labelKey(role.label) === labelKey(selection.label))
  )
    return refused({ reason: 'role.labelTaken', label: selection.label });

  if (typeof selection.label !== 'string' || !selection.label.trim())
    return refused({
      reason: 'role.invalid',
      issues: ['staffRoles.label is required'],
    });
  const role = {
    roleKey: selection.roleKey,
    label: selection.label.trim(),
    applicationPermissions: [...seen].sort(compareCodeUnits),
    manageStaff: false,
  };
  const staffRoles = [...existing, role].sort((a, b) =>
    compareCodeUnits(a.roleKey, b.roleKey),
  );
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse({
    ...definition,
    staffRoles,
  });
  if (!parsed.success)
    return refused({
      reason: 'role.invalid',
      issues: parsed.error.issues
        .map((issue) => [issue.path.join('.'), issue.message].join(': '))
        .sort(compareCodeUnits),
    });

  if (parsed.data.languageVersion !== 'v6' || !parsed.data.staffRoles)
    return refused({ reason: 'definition.noStaffRoles' });
  // Use the schema's private copy for both views of the same proposal.
  // Neither a later edit of the draft nor a caller mutating the input
  // definition can change the permission set being reviewed.
  const checked = parsed.data.staffRoles;
  for (const entry of checked) {
    if (entry.applicationPermissions !== 'all')
      Object.freeze(entry.applicationPermissions);
    Object.freeze(entry);
  }
  return Object.freeze({
    status: 'proposed' as const,
    role: checked.find((entry) => entry.roleKey === role.roleKey)!,
    staffRoles: Object.freeze(checked),
  });
}
