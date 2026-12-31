import { idleRights } from '../../canonical-model/src/placed-things.js';
import {
  RoleChoicesSchema,
  VersionedNormalizedApplicationPackageSchema,
  type RoleChoice,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { compareCodeUnits } from '../../canonical-model/src/diagnostics.js';
import {
  sharedNamesOpens,
  sharedReadsWithoutNames,
} from './shared-name-words.js';
import { ROLE_CHOICE_ORDER, roleChoiceOpens } from './role-choice-words.js';
import { idleRoleRights } from './idle-role-rights.js';
import { clockPermissionWords } from './time-clock.js';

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

/**
 * ROLE-PUBLISH-SIGNED-1: the signed-in Builder's role composer. The author
 * names a role and selects permissions; the server rebuilds one generic
 * `saveStaffRole` change from the active definition. Only active application
 * permissions the definition declares AND the author holds now are offered or
 * accepted. A name that matches an existing role made of selected
 * permissions changes that role; it is reviewed again like any change.
 */
export interface StaffRoleRequest {
  readonly label: string;
  readonly permissionIds: readonly string[];
  /** SHARED-NAMES-1: sees the names every company shares; off unless true. */
  readonly sharedNames?: boolean;
  /** ROLE-CHOICES-1: the boxes ticked, in any order; none: absent or []. */
  readonly ticks?: readonly RoleChoice[];
}

export interface StaffRolePermissionChoice {
  readonly permissionId: string;
  readonly label: string;
}

export interface StaffRoleTerms {
  readonly roleKey: string;
  readonly label: string;
  readonly permissions: readonly StaffRolePermissionChoice[];
  /**
   * SHARED-NAMES-1: what the mark opens, in words; or, when the role is not
   * marked and names shared reads, that those have no effect.
   */
  readonly sharedNames?: { readonly on: boolean; readonly sentence: string };
  /** ROLE-CHOICES-1: each tick with the sentence the approver reads too. */
  readonly ticks?: readonly {
    readonly tick: RoleChoice;
    readonly sentence: string;
  }[];
  /** ROLE-SHARED-1: rights that do nothing for a role held in one company. */
  readonly idle?: readonly StaffRolePermissionChoice[];
  /** Present when the name selects an existing role: what changes. */
  readonly revises?: {
    /** The existing role's current name: this changes that role. */
    readonly priorLabel: string;
    readonly added: readonly StaffRolePermissionChoice[];
    readonly removed: readonly StaffRolePermissionChoice[];
    /** SHARED-NAMES-1: the mark, when this change gives or takes it. */
    readonly sharedNames?: 'added' | 'removed';
    readonly ticks?: {
      readonly added: readonly RoleChoice[];
      readonly removed: readonly RoleChoice[];
    };
  };
}

export type StaffRoleComposition =
  | {
      readonly status: 'proposed';
      readonly change: {
        readonly kind: 'saveStaffRole';
        readonly role: {
          readonly roleKey: string;
          readonly label: string;
          readonly applicationPermissions: readonly string[];
          readonly sharedNames?: true;
          readonly choices?: readonly RoleChoice[];
        };
      };
      readonly terms: StaffRoleTerms;
    }
  | ({ readonly status: 'refused' } & StaffRoleCompositionRefusal);

export type StaffRoleCompositionRefusal =
  | StaffRoleSelectionRefusal
  | { readonly reason: 'selection.notDelegable'; readonly permissionId: string }
  | { readonly reason: 'role.unchanged' }
  | { readonly reason: 'role.notSelectable'; readonly roleKey: string };

/** The role key a name selects: lower-case words joined by hyphens. */
export function staffRoleKey(label: string): string {
  const words = label
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  const joined = words.join('-').slice(0, 60).replace(/-+$/u, '');
  if (joined === '') return 'role';
  return /^[a-z]/u.test(joined) ? joined : `r-${joined}`;
}

/**
 * OWNER-REPAIR-1: the words that name each permission on the role screen.
 * Two record types may both have "Open" or "Entries create"; a label more
 * than one active permission carries also names its record type (a line
 * table's parent), so nobody ticks another record's permission. Display
 * only: the ID beside it is what the role stores.
 */
function permissionWords(
  definition: VersionedNormalizedApplicationPackage,
): ReadonlyMap<string, string> {
  const clocks = new Set<string>(
    definition.operations.flatMap((operation) =>
      'timeClock' in operation && operation.timeClock
        ? [operation.permission.targetId]
        : [],
    ),
  );
  const permissions = definition.permissions.map((permission) => ({
    ...permission,
    label: clocks.has(permission.permissionId)
      ? clockPermissionWords(permission.label)
      : permission.label,
  }));
  const uses = new Map<string, number>();
  for (const { label, lifecycle } of permissions)
    if (lifecycle === 'active') uses.set(label, (uses.get(label) ?? 0) + 1);
  const labels = new Map<string, string>(
    definition.entities.map((e) => [e.entityId, e.label] as const),
  );
  const parents = new Map<string, string>(
    definition.relations
      .filter((relation) => relation.ownership === 'parentScopedChild')
      .map((r) => [r.sourceEntity.targetId, r.targetEntity.targetId] as const),
  );
  const named = permissions.map(({ permissionId, label, resource }) => {
    const on = labels.get(parents.get(resource.targetId) ?? resource.targetId);
    return [
      permissionId,
      (uses.get(label) ?? 0) > 1 && on ? `${label} (${on})` : label,
    ] as const;
  });
  // Two permissions on one record can still read the same: a button that
  // creates it has its own. That one is named by its button.
  const same = new Map<string, number>();
  for (const [, words] of named) same.set(words, (same.get(words) ?? 0) + 1);
  const buttons = new Map<string, string>(
    definition.operations.flatMap((operation) =>
      'label' in operation && operation.label
        ? [[operation.permission.targetId, operation.label] as const]
        : [],
    ),
  );
  const buttoned = named.map(([permissionId, words]) => {
    const button = buttons.get(permissionId);
    return [
      permissionId,
      (same.get(words) ?? 0) > 1 && button ? `${words}: ${button}` : words,
    ] as const;
  });
  return distinctWords(definition, labels, buttoned);
}

/**
 * BOOKING-EDGES-1 (C1): no two boxes read the same. What is still shared
 * after the button's name is told apart by what the permission is for: the
 * price rule a charge read belongs to, or the record type a button is on; and
 * as a last resort by the permission's own ID, which is never shared.
 */
function distinctWords(
  definition: VersionedNormalizedApplicationPackage,
  labels: ReadonlyMap<string, string>,
  named: readonly (readonly [string, string])[],
): ReadonlyMap<string, string> {
  const about = new Map<string, string>();
  const plans = 'billingPlans' in definition ? definition.billingPlans : null;
  for (const query of definition.queries) {
    const plan = plans?.find((p) => p.bindings?.quoteQueryId === query.queryId);
    if (plan) about.set(query.permission.targetId, `charge of ${plan.id}`);
  }
  const generations =
    'documentGenerations' in definition ? definition.documentGenerations : null;
  for (const one of generations ?? []) {
    const button = definition.operations.find(
      (operation) => operation.operationId === one.operationId,
    );
    const source = labels.get(one.sourceEntityId);
    if (button && source) about.set(button.permission.targetId, `on ${source}`);
  }
  const active = new Set<string>(
    definition.permissions
      .filter((permission) => permission.lifecycle === 'active')
      .map((permission) => permission.permissionId),
  );
  const shared = (entries: readonly (readonly [string, string])[]) => {
    const count = new Map<string, number>();
    for (const [id, words] of entries)
      if (active.has(id)) count.set(words, (count.get(words) ?? 0) + 1);
    return (words: string) => (count.get(words) ?? 0) > 1;
  };
  const isShared = shared(named);
  const told = named.map(([id, words]) => {
    const more = about.get(id);
    return [id, isShared(words) && more ? `${words}, ${more}` : words] as const;
  });
  const still = shared(told);
  return new Map(
    told.map(([id, words]) => [id, still(words) ? `${words} [${id}]` : words]),
  );
}

/** Active declared application permissions the author holds, by label. */
export function staffRoleChoices(
  definition: VersionedNormalizedApplicationPackage,
  held: ReadonlySet<string>,
): readonly StaffRolePermissionChoice[] {
  const words = permissionWords(definition);
  // BOOKS-PARTS-1: a right that opens nothing now is not offered; a role that
  // has it keeps it, and shows it.
  const idle = new Set(idleRights(definition));
  if (idle.size && definition.languageVersion === 'v6')
    for (const { applicationPermissions } of definition.staffRoles ?? [])
      if (applicationPermissions !== 'all')
        for (const id of applicationPermissions) idle.delete(id);
  return Object.freeze(
    definition.permissions
      .filter(
        (permission) =>
          !idle.has(permission.permissionId) &&
          permission.lifecycle === 'active' &&
          !permission.permissionId.startsWith('northstar.runtime:') &&
          held.has(permission.permissionId),
      )
      .map((permission) =>
        Object.freeze({
          permissionId: permission.permissionId,
          label: words.get(permission.permissionId) ?? permission.label,
        }),
      )
      .sort(
        (a, b) =>
          compareCodeUnits(a.label, b.label) ||
          compareCodeUnits(a.permissionId, b.permissionId),
      ),
  );
}

export function composeStaffRole(
  definition: VersionedNormalizedApplicationPackage,
  held: ReadonlySet<string>,
  request: StaffRoleRequest,
): StaffRoleComposition {
  const no = (refusal: StaffRoleCompositionRefusal): StaffRoleComposition =>
    Object.freeze({ status: 'refused' as const, ...refusal });
  if (definition.languageVersion !== 'v6')
    return no({ reason: 'definition.notV6' });
  const existing = definition.staffRoles;
  if (!existing) return no({ reason: 'definition.noStaffRoles' });
  const label =
    typeof request.label === 'string'
      ? request.label.normalize('NFC').trim()
      : '';
  if (!label || label.length > 80)
    return no({
      reason: 'role.invalid',
      issues: ['staffRoles.label is required'],
    });
  if (!Array.isArray(request.permissionIds))
    return no({ reason: 'selection.notList' });
  if (request.permissionIds.length === 0)
    return no({ reason: 'selection.empty' });
  const byId = new Map<string, (typeof definition.permissions)[number]>(
    definition.permissions.map((p) => [p.permissionId, p] as const),
  );
  const seen = new Set<string>();
  for (const [index, id] of request.permissionIds.entries()) {
    if (typeof id !== 'string' || id.length === 0)
      return no({ reason: 'selection.notId', index });
    if (seen.has(id))
      return no({ reason: 'selection.repeated', permissionId: id });
    seen.add(id);
    const permission = byId.get(id);
    if (!permission || id.startsWith('northstar.runtime:'))
      return no({ reason: 'selection.unknown', permissionId: id });
    if (permission.lifecycle !== 'active')
      return no({ reason: 'selection.inactive', permissionId: id });
    if (!held.has(id))
      return no({ reason: 'selection.notDelegable', permissionId: id });
  }
  const roleKey = staffRoleKey(label);
  const prior = existing.find((role) => role.roleKey === roleKey);
  if (
    prior &&
    (prior.applicationPermissions === 'all' || prior.manageStaff !== false)
  )
    return no({ reason: 'role.notSelectable', roleKey });
  if (
    existing.some(
      (role) =>
        role.roleKey !== roleKey && labelKey(role.label) === labelKey(label),
    )
  )
    return no({ reason: 'role.labelTaken', label });
  const applicationPermissions = [...seen].sort(compareCodeUnits);
  const words = permissionWords(definition);
  const choice = (id: string) =>
    Object.freeze({ permissionId: id, label: words.get(id) ?? id });
  const sharedNames = request.sharedNames === true;
  const choices = [...(request.ticks ?? [])].sort(compareCodeUnits);
  if (choices.length > 0 && !RoleChoicesSchema.safeParse(choices).success)
    return no({ reason: 'role.invalid', issues: ['staffRoles.choices'] });
  const without = sharedNames
    ? null
    : sharedReadsWithoutNames(definition, applicationPermissions);
  const idle = idleRoleRights(definition, {
    permissionIds: applicationPermissions,
    sharedNames,
    choices,
  });
  let revises: StaffRoleTerms['revises'];
  if (prior && Array.isArray(prior.applicationPermissions)) {
    const before = prior.applicationPermissions as readonly string[];
    const saw = prior.sharedNames === true;
    if (
      prior.label === label &&
      saw === sharedNames &&
      JSON.stringify(prior.choices ?? []) === JSON.stringify(choices) &&
      JSON.stringify(before) === JSON.stringify(applicationPermissions)
    )
      return no({ reason: 'role.unchanged' });
    revises = Object.freeze({
      priorLabel: prior.label,
      added: applicationPermissions
        .filter((id) => !before.includes(id))
        .map(choice),
      removed: before.filter((id) => !seen.has(id)).map(choice),
      ...(saw !== sharedNames && {
        sharedNames: sharedNames ? ('added' as const) : ('removed' as const),
      }),
      ...(JSON.stringify(prior.choices ?? []) !== JSON.stringify(choices) && {
        ticks: {
          added: choices.filter(
            (tick) =>
              !(prior.choices as readonly RoleChoice[] | undefined)?.includes(
                tick,
              ),
          ),
          removed: (prior.choices ?? []).filter(
            (tick) => !choices.includes(tick),
          ),
        },
      }),
    });
  }
  return Object.freeze({
    status: 'proposed' as const,
    change: Object.freeze({
      kind: 'saveStaffRole' as const,
      role: Object.freeze({
        roleKey,
        label,
        applicationPermissions: Object.freeze(applicationPermissions),
        ...(sharedNames && { sharedNames: true as const }),
        ...(choices.length > 0 && { choices: Object.freeze(choices) }),
      }),
    }),
    terms: Object.freeze({
      roleKey,
      label,
      permissions: Object.freeze(applicationPermissions.map(choice)),
      ...(sharedNames
        ? {
            sharedNames: {
              on: true,
              sentence: sharedNamesOpens(definition, applicationPermissions),
            },
          }
        : without && { sharedNames: { on: false, sentence: without } }),
      ...(choices.length > 0 && {
        ticks: ROLE_CHOICE_ORDER.filter((tick) => choices.includes(tick)).map(
          (tick) => ({
            tick,
            sentence: roleChoiceOpens(
              definition,
              tick,
              applicationPermissions,
              choices,
            ),
          }),
        ),
      }),
      ...(idle.length > 0 && { idle: Object.freeze(idle.map(choice)) }),
      ...(revises && { revises }),
    }),
  });
}
