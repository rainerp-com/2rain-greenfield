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
 * (narrowing ruling, migration 0195).
 */
import { askableActs } from '../../../canonical-model/src/app-alone.js';
import { compareCodeUnits } from '../../../canonical-model/src/diagnostics.js';
import type { CustomizationPatch, SingleCustomizationPatch } from '../patch.js';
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

const targetOf = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId ?? '');
const ownerBuilt = (id: string) =>
  (id.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') === true;

/**
 * BATCH-250A (LABOUR-COST-1 review M4): an operation on an owner-built
 * record type returns the record, so whoever runs it needs its read too (the
 * operation gateway's read-back check). A role naming such an operation's
 * permission and not that read would be refused every use, so the composer
 * asks for the read when the role is made. The first missing pair, or null.
 */
export function missingReadBack(
  authored: Readonly<Json>,
  selected: readonly string[],
): { readonly write: Json; readonly read: Json } | null {
  const chosen = new Set(selected);
  const permissions = list(authored as Json, 'permissions');
  const queries = list(authored as Json, 'queries');
  for (const operation of list(authored as Json, 'operations')) {
    if (operation.lifecycle === 'retired') continue;
    const write = targetOf(operation.permission);
    const effect = operation.effect as Json | undefined;
    if (
      !chosen.has(write) ||
      effect?.kind === 'registeredCapabilityEffect' ||
      !ownerBuilt(targetOf(effect?.entity))
    )
      continue;
    const query = queries.find(
      (candidate) => candidate.queryId === targetOf(operation.readBack),
    );
    const read = targetOf(query?.permission);
    if (!read || read === write || chosen.has(read)) continue;
    const label = (id: string) =>
      permissions.find((candidate) => candidate.permissionId === id) ?? {
        permissionId: id,
        label: id,
      };
    return { write: label(write), read: label(read) };
  }
  return null;
}

/**
 * BATCH-250A fix (review F1, ruling): the composer asks for the view only of
 * a role written by the change being drafted now. A role recorded before this
 * rule was legal and worked, so replaying the recorded chain, the worker's
 * reproduction, an upgrade and an undo never meet it (they apply members
 * through `saveStaffRole`, which no longer asks). The draft step calls this
 * on the candidate package with the change it is recording; the first
 * refusal, or null.
 */
export function draftedRoleMissingRead(
  change: CustomizationPatch,
  candidate: Readonly<Json>,
): Outcome | null {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  for (const member of members) {
    if (member.kind !== 'saveStaffRole') continue;
    const unread = missingReadBack(
      candidate,
      member.role.applicationPermissions,
    );
    if (unread !== null)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `A role that may “${String(unread.write.label)}” must also view the record it changes: add “${String(unread.read.label)}” (${String(unread.read.permissionId)}).`,
      );
  }
  return null;
}

/**
 * BATCH-250A fix (ruling): the owner is told about existing roles that may
 * add or change an owner-built record but not view it (each such use is
 * refused by the operation gateway's read-back check). Nothing is widened:
 * one line per role on the roles page names the role and the missing view.
 */
export function rolesMissingRead(definition: Readonly<Json>): {
  readonly roleLabel: string;
  readonly writeLabel: string;
  readonly readLabel: string;
  readonly readId: string;
}[] {
  const found = [];
  for (const role of list(definition as Json, 'staffRoles')) {
    if (!Array.isArray(role.applicationPermissions)) continue;
    const unread = missingReadBack(
      definition,
      role.applicationPermissions as string[],
    );
    if (unread)
      found.push({
        roleLabel: String(role.label),
        writeLabel: String(unread.write.label),
        readLabel: String(unread.read.label),
        readId: String(unread.read.permissionId),
      });
  }
  return found;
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
  // DOOR-2: a role for an app reads, and names acts that one yes of a person
  // does whole on a record of one company.
  if (role.choices?.includes('app')) {
    if (role.sharedNames)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        '“Names only” is for people, not for an app.',
      );
    const permissions = list(authored, 'permissions');
    const reads = new Set(
      permissions.flatMap((permission) =>
        permission.action === 'read' ? [String(permission.permissionId)] : [],
      ),
    );
    const acts = role.applicationPermissions.filter((id) => !reads.has(id));
    const askable = acts.length ? askableActs(authored) : new Set<string>();
    const other = acts.find((id) => !askable.has(id));
    if (other !== undefined) {
      const { label = other } =
        permissions.find(({ permissionId }) => permissionId === other) ?? {};
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `An app cannot be given “${String(label)}”. It can make a record, change its fields or move it to another stage, of a list that belongs to one company; everything else a person does in 2rain.`,
      );
    }
  }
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
    ...(role.sharedNames ? { sharedNames: true } : {}),
    ...(role.choices ? { choices: [...role.choices] } : {}),
  };
  if (
    existing &&
    existing.label === next.label &&
    (existing.sharedNames === true) === (role.sharedNames === true) &&
    JSON.stringify(existing.choices ?? []) ===
      JSON.stringify(role.choices ?? []) &&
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
