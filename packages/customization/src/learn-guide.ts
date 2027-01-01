/**
 * LEARN-1 S1: the per-role guide, generated from one compiled release.
 *
 * `buildRoleGuide` is a pure function of (release, predecessor, roleKey,
 * locale) and `GUIDE_RENDERER_VERSION`: no clock, no database, no model, and
 * ordering by code unit only, so the same inputs give the same canonical bytes
 * and digest (design note `docs/design-notes/LEARN.md` §2, control C11).
 *
 * The role filter has two halves (§2, amendment 1):
 * - `staffRoleGrants` mirrors `north_star_internal.staff_role_catalog`
 *   (db/migrations/0118_staff_company_memberships.sql:14-52), grants and role
 *   version, before narrowing (C1a, a PostgreSQL parity test);
 * - `operationNarrowedFor` applies the release's operation role narrowings with
 *   the rule `operationRoleNarrowing` (current-policy.ts) decides (C1b).
 *
 * Fields follow the record type's read grant: there is no per-field grant
 * (amendment 2). Step ids never carry the role (amendment 3).
 */
import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import { createHash } from 'node:crypto';

import { arrangedMenu, ownMenuOf } from '../../canonical-model/src/own-menu.js';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
  roleChoiceGrants,
  type RoleChoice,
  canonicalize,
  payRatePermissionIds,
} from '@north-star/canonical-model';
import {
  diffCompiledReleases,
  type CompileSuccess,
} from '@north-star/compiler';

import {
  placedThingsOf,
  unplacedIn,
  withoutClosed,
} from '../../canonical-model/src/placed-things.js';
import { hashBytes } from '../../compiler/src/hash.js';
import {
  engineGrantsForDefinition,
  explicitOnlyPermissions,
} from '../../canonical-model/src/capability-engine-grants.js';

import type { CompiledCustomization } from './candidate.js';

export const GUIDE_SCHEMA_VERSION = 'northstar.learn:guide/v1';
/** Part of every digest: a wording or shape change is a new version. */
export const GUIDE_RENDERER_VERSION = 'northstar.learn:guide-renderer/1';
export const GUIDE_DOMAIN_TAG = 'northstar.learn:guide';
/** Frozen in S1 (amendment 3): S4 stores step ids, S5 cites them. */
export const GUIDE_STEP_ID_MAXIMUM = 240;
export const GUIDE_STEP_KINDS = Object.freeze([
  'open',
  'input',
  'press',
  'approve',
  'result',
] as const);
export type GuideStepKind = (typeof GUIDE_STEP_KINDS)[number];

/** The three runtime boundaries every staff role version holds (0118:39-41). */
const RUNTIME_BOUNDARY_GRANTS: readonly (readonly [string, string])[] = [
  [
    'northstar.runtime:permission.semantic-query-boundary',
    'northstar.runtime:gateway.semantic-query',
  ],
  [
    'northstar.runtime:permission.semantic-operation-boundary',
    'northstar.runtime:gateway.semantic-operation',
  ],
  [
    'northstar.runtime:permission.legal-entity-read-scope',
    'northstar.runtime:scope.legal-entity',
  ],
];
const STAFF_MANAGE_GRANT = [
  'northstar.runtime:permission.staff_company_manage',
  'northstar.runtime:gateway.staff-membership',
] as const;

type Json = Record<string, unknown>;

interface StaffRole {
  readonly roleKey: string;
  readonly label: string;
  readonly applicationPermissions: 'all' | readonly string[];
  readonly manageStaff: boolean;
  readonly sharedNames?: true;
  readonly choices?: readonly RoleChoice[];
}

/** The parts of a normalized definition the guide reads. */
interface GuideDefinition {
  readonly entities: readonly Json[];
  readonly fields: readonly Json[];
  readonly modules?: readonly Json[];
  readonly operations?: readonly Json[];
  readonly operationRoleNarrowings?: readonly {
    readonly operationId: string;
    readonly roleKey: string;
    readonly own?: true | undefined;
  }[];
  readonly permissions: readonly Json[];
  readonly queries?: readonly Json[];
  readonly stateMachines?: readonly Json[];
  readonly staffRoles?: readonly StaffRole[];
  readonly surfaces: readonly Json[];
}

export interface StaffRoleGrants {
  readonly roleKey: string;
  readonly label: string;
  /** `[permissionId, resourceId]`, ordered as the SQL catalog orders them. */
  readonly grants: readonly (readonly [string, string])[];
  /** The role version uuid `staff_role_catalog` computes for these grants. */
  readonly version: string;
}

export interface GuideStep {
  readonly stepId: string;
  readonly kind: GuideStepKind;
  readonly text: string;
  /** What S2's tour highlights; never a made-up selector. */
  readonly anchor: {
    readonly surfaceId?: string;
    readonly operationId?: string;
    readonly fieldId?: string;
  };
}

export interface GuideTask {
  readonly taskId: string;
  readonly operationId: string;
  readonly entityId: string;
  readonly title: string;
  readonly steps: readonly GuideStep[];
}

export interface GuideField {
  readonly fieldId: string;
  readonly label: string;
  readonly required: boolean;
  /** `confidential`/`restricted`: values may be withheld from the viewer. */
  readonly classified: boolean;
}

export interface GuideRecordType {
  readonly entityId: string;
  readonly label: string;
  readonly lifecycle: string | null;
  readonly fields: readonly GuideField[];
  readonly taskIds: readonly string[];
}

export interface GuidePlace {
  readonly moduleLabel: string;
  readonly surfaceId: string;
  readonly label: string;
}

export interface GuideDocument {
  readonly schemaVersion: typeof GUIDE_SCHEMA_VERSION;
  readonly rendererVersion: typeof GUIDE_RENDERER_VERSION;
  readonly releaseRoot: string;
  readonly locale: string;
  readonly role: {
    readonly roleKey: string;
    readonly label: string;
    readonly version: string;
    readonly managesStaff: boolean;
  };
  /** Always first on the page (§2 content item 1). */
  readonly changes: {
    readonly firstRelease: boolean;
    readonly lines: readonly string[];
  };
  readonly places: readonly GuidePlace[];
  readonly recordTypes: readonly GuideRecordType[];
  readonly tasks: readonly GuideTask[];
}

export interface BuiltGuide {
  readonly document: GuideDocument;
  readonly bytes: Uint8Array;
  readonly digest: string;
}

export class GuideGenerationError extends Error {
  override readonly name = 'GuideGenerationError';
}

const definitions = new WeakMap<Uint8Array, GuideDefinition>();

export function guideDefinitionOf(
  release: CompiledCustomization,
): GuideDefinition {
  const cached = definitions.get(release.normalizedDefinitionBytes);
  if (cached) return cached;
  const parsed = JSON.parse(
    new TextDecoder().decode(release.normalizedDefinitionBytes),
  ) as GuideDefinition;
  definitions.set(release.normalizedDefinitionBytes, parsed);
  return parsed;
}

/** BOOKS-PARTS-1: the same without what the release does not have, because no
 * page of the company has it: nobody is taught a thing that is not there. */
const shown = new WeakMap<Uint8Array, GuideDefinition>();
function shownDefinitionOf(release: CompiledCustomization): GuideDefinition {
  const cached = shown.get(release.normalizedDefinitionBytes);
  if (cached) return cached;
  const design = guideDefinitionOf(release);
  const catalogues = placedThingsOf(design)
    ? (release.compiled as CompileSuccess).bundle.artifacts.flatMap(
        ({ artifactKind, domainTag, canonicalBytes }) =>
          artifactKind === 'projectionChunk' &&
          /\.(?:operation-catalog|query-catalog|surface-manifest)$/u.test(
            domainTag,
          )
            ? [JSON.parse(new TextDecoder().decode(canonicalBytes)) as unknown]
            : [],
      )
    : [];
  const found = withoutClosed(design, unplacedIn(design, catalogues));
  shown.set(release.normalizedDefinitionBytes, found);
  return found;
}

/** The role keys a release declares, in code-unit order. */
export function guideRoleKeys(release: CompiledCustomization): string[] {
  return (guideDefinitionOf(release).staffRoles ?? [])
    .map((role) => role.roleKey)
    .sort(byCodeUnit);
}

/**
 * C1a: the mirror of `staff_role_catalog` for one role of one release --
 * runtime boundaries, the staff-manage grant, every ACTIVE permission the
 * role lists and their engine grants (OWNER-SEAT-1) -- and its role version, byte for byte as SQL hashes
 * `jsonb_build_array('staff-role/v1', role_key, label, grants)::text`.
 */
export function staffRoleGrants(
  release: CompiledCustomization,
  roleKey: string,
): StaffRoleGrants | null {
  const definition = guideDefinitionOf(release);
  const role = (definition.staffRoles ?? []).find(
    (candidate) => candidate.roleKey === roleKey,
  );
  if (!role) return null;
  const listed =
    role.applicationPermissions === 'all'
      ? null
      : new Set(role.applicationPermissions);
  const pairs = new Map<string, readonly [string, string]>();
  const add = (pair: readonly [string, string]) =>
    pairs.set(`${pair[0]}\u0000${pair[1]}`, pair);
  RUNTIME_BOUNDARY_GRANTS.forEach(add);
  if (role.manageStaff) add(STAFF_MANAGE_GRANT);
  // "all" never includes an explicit-only permission (owner ruling), nor
  // (LABOUR-COST-1) one declared given by name only: explicitOnlyPermissions
  // takes both.
  const explicit = listed
    ? new Set<string>()
    : explicitOnlyPermissions(definition);
  // RESOURCE-ALLOCATION-1 (ruling 3): "all" never includes an Overbook
  // permission either (`booking_explicit_permissions`, taken into
  // `staff_selected_grants`' explicit set at batch 245).
  const explicitOnly = new Set(
    (definition.operations ?? []).flatMap((operation) => {
      const booking = operation.booking as Json | undefined;
      const permission = operation.permission as Json | undefined;
      return booking?.overbook === true &&
        typeof permission?.targetId === 'string'
        ? [permission.targetId]
        : [];
    }),
  );
  for (const permission of definition.permissions) {
    if (permission.lifecycle !== 'active') continue;
    const permissionId = String(permission.permissionId);
    if (listed && !listed.has(permissionId)) continue;
    if (explicit.has(permissionId)) continue;
    if (!listed && explicitOnly.has(permissionId)) continue;
    add([permissionId, targetId(permission.resource)]);
  }
  // OWNER-SEAT-1: the engine grants those permissions' capabilities need.
  engineGrantsForDefinition(
    definition,
    new Set([...pairs.values()].map(([permissionId]) => permissionId)),
  ).forEach(add);
  // SHARED-NAMES-1: the mark's own pair (staff_role_catalog, 0240).
  if (listed && role.sharedNames === true)
    add([SHARED_NAMES_PERMISSION_ID, SHARED_NAMES_RESOURCE_ID]);
  // ROLE-CHOICES-1: and what its ticks bring (0301).
  roleChoiceGrants(definition, role).forEach(add);
  const grants = [...pairs.values()].sort(
    (left, right) =>
      byCodeUnit(left[0], right[0]) || byCodeUnit(left[1], right[1]),
  );
  return Object.freeze({
    roleKey: role.roleKey,
    label: role.label,
    grants,
    version: staffRoleVersion(role.roleKey, role.label, grants),
  });
}

/** PostgreSQL's `jsonb::text` of `['staff-role/v1', key, label, grants]`. */
export function staffRoleVersion(
  roleKey: string,
  label: string,
  grants: readonly (readonly [string, string])[],
): string {
  const text = jsonbText(['staff-role/v1', roleKey, label, grants]);
  const hex = createHash('sha256')
    .update(text, 'utf8')
    .digest('hex')
    .slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function jsonbText(value: unknown): string {
  if (typeof value === 'string') return jsonbString(value);
  if (Array.isArray(value))
    return value.length === 0 ? '[]' : `[${value.map(jsonbText).join(', ')}]`;
  throw new GuideGenerationError('role version input must be strings');
}

/** jsonb's string escape: `"`, `\`, \b \f \n \r \t, other controls \u00XX. */
function jsonbString(value: string): string {
  let out = '"';
  for (const char of value) {
    const code = char.codePointAt(0)!;
    if (char === '"') out += '\\"';
    else if (char === '\\') out += '\\\\';
    else if (char === '\b') out += '\\b';
    else if (char === '\f') out += '\\f';
    else if (char === '\n') out += '\\n';
    else if (char === '\r') out += '\\r';
    else if (char === '\t') out += '\\t';
    else if (code < 0x20) out += `\\u${code.toString(16).padStart(4, '0')}`;
    else out += char;
  }
  return `${out}"`;
}

/**
 * C1b: whether the release's narrowings keep `roleKey` from running
 * `operationId` -- the rule of `operationRoleNarrowing`: a permission some
 * operation narrows is usable only through an active operation that carries
 * it, and that operation excludes its role keys.
 */
export function operationNarrowedFor(
  release: CompiledCustomization,
  roleKey: string,
  operationId: string,
): boolean {
  const definition = shownDefinitionOf(release);
  const operation = (definition.operations ?? []).find(
    (candidate) => candidate.operationId === operationId,
  );
  if (!operation || operation.lifecycle !== 'active') return true;
  return (definition.operationRoleNarrowings ?? []).some(
    (narrowing) =>
      narrowing.own !== true &&
      narrowing.operationId === operationId &&
      narrowing.roleKey === roleKey,
  );
}

interface Capabilities {
  readonly granted: ReadonlySet<string>;
  readonly readableEntities: ReadonlySet<string>;
  readonly operations: readonly Json[];
}

function capabilitiesOf(
  release: CompiledCustomization,
  roleKey: string,
): Capabilities | null {
  const role = staffRoleGrants(release, roleKey);
  if (!role) return null;
  const definition = shownDefinitionOf(release);
  const granted = new Set(role.grants.map(([permission]) => permission));
  // LABOUR-COST-2: seeing pay rates is not reading the record type.
  const payRates = payRatePermissionIds(definition);
  const readableEntities = new Set(
    definition.permissions
      .filter(
        (permission) =>
          permission.action === 'read' &&
          !payRates.has(String(permission.permissionId)) &&
          granted.has(String(permission.permissionId)),
      )
      .map((permission) => targetId(permission.resource)),
  );
  const operations = (definition.operations ?? []).filter((operation) => {
    if (operation.lifecycle !== 'active') return false;
    const entityId = operationEntity(definition, operation);
    return (
      granted.has(targetId(operation.permission)) &&
      entityId !== null &&
      readableEntities.has(entityId) &&
      !operationNarrowedFor(release, roleKey, String(operation.operationId))
    );
  });
  return { granted, readableEntities, operations };
}

/** The operation ids the guide lists as tasks for `roleKey` (code-unit order). */
export function guideOperationIds(
  release: CompiledCustomization,
  roleKey: string,
): string[] {
  return (capabilitiesOf(release, roleKey)?.operations ?? [])
    .map((operation) => String(operation.operationId))
    .sort(byCodeUnit);
}

/**
 * `step:<subject id>/<kind>[/<qualifier>]`, frozen: the qualifier is the input
 * id of an `input` step and the record screen id of a task's second `open`
 * step (review item 3); the first `open` step, `press`, `approve` and
 * `result` carry none.
 */
export function guideStepId(
  subjectId: string,
  kind: GuideStepKind,
  qualifier?: string,
): string {
  if (!subjectId) throw new GuideGenerationError('a step has no subject id');
  const id = `step:${subjectId}/${kind}${qualifier ? `/${qualifier}` : ''}`;
  if (id.length > GUIDE_STEP_ID_MAXIMUM)
    throw new GuideGenerationError(`step id over the limit: ${id}`);
  return id;
}

/** The guide of `roleKey` in `release`; null when the release has no such role. */
export function buildRoleGuide(input: {
  readonly release: CompiledCustomization;
  readonly predecessor: CompiledCustomization | null;
  readonly roleKey: string;
  readonly locale?: string;
}): BuiltGuide | null {
  const { release, predecessor, roleKey } = input;
  const role = staffRoleGrants(release, roleKey);
  const capabilities = capabilitiesOf(release, roleKey);
  if (!role || !capabilities) return null;
  const definition = shownDefinitionOf(release);
  const entityLabel = labels(definition.entities, 'entityId');
  const tasks = capabilities.operations
    .map((operation) =>
      taskOf(definition, operation, entityLabel, capabilities.granted),
    )
    .sort((left, right) => byCodeUnit(left.taskId, right.taskId));
  const recordTypes = definition.entities
    .filter(
      (entity) =>
        entity.lifecycle === 'active' &&
        capabilities.readableEntities.has(String(entity.entityId)),
    )
    .map((entity) => recordTypeOf(definition, entity, tasks))
    .sort((left, right) => byCodeUnit(left.entityId, right.entityId));
  const document: GuideDocument = {
    schemaVersion: GUIDE_SCHEMA_VERSION,
    rendererVersion: GUIDE_RENDERER_VERSION,
    releaseRoot: release.compiled.releaseRoot,
    locale: input.locale ?? 'en',
    role: {
      roleKey: role.roleKey,
      label: role.label,
      version: role.version,
      managesStaff: role.grants.some(
        ([permission]) => permission === STAFF_MANAGE_GRANT[0],
      ),
    },
    changes: changesFor(release, predecessor, roleKey),
    places: placesOf(definition, capabilities),
    recordTypes,
    tasks,
  };
  const bytes = new TextEncoder().encode(canonicalize(document));
  return Object.freeze({
    document,
    bytes,
    digest: hashBytes(GUIDE_DOMAIN_TAG, bytes),
  });
}

/**
 * A task's steps (step shape frozen with the id grammar, review item 3):
 * `open` the list screen; for every task that is not a create, a second
 * `open/<record screen id>` step that opens the record, whose page carries the
 * button; inputs (a create); `press`; `approve` when declared; `result`.
 * Every screen a step names is one of the role's own readable screens
 * (review item 1): a screen whose query permission the role does not hold is
 * never named, so S2's tour can never be sent to it.
 */
function taskOf(
  definition: GuideDefinition,
  operation: Json,
  entityLabel: ReadonlyMap<string, string>,
  granted: ReadonlySet<string>,
): GuideTask {
  const operationId = String(operation.operationId);
  const entityId = operationEntity(definition, operation)!;
  const record = entityLabel.get(entityId) ?? localName(entityId);
  const effect = operation.effect as Json;
  const title = commandWords(definition, operation, record);
  const screens = readableScreensFor(definition, entityId, granted);
  const listSurface = screens.find((surface) => surface.archetype === 'list');
  const steps: GuideStep[] = [];
  steps.push({
    stepId: guideStepId(operationId, 'open'),
    kind: 'open',
    text: listSurface
      ? `Open ${String(listSurface.label)}.`
      : `Open a ${record} record.`,
    anchor: listSurface ? { surfaceId: String(listSurface.surfaceId) } : {},
  });
  if (effect.kind !== 'createRecordEffect') {
    const recordSurface = recordScreenFor(screens, effect.kind);
    if (recordSurface)
      steps.push({
        stepId: guideStepId(
          operationId,
          'open',
          String(recordSurface.surfaceId),
        ),
        kind: 'open',
        text: `Open the ${record} you want to change.`,
        anchor: { surfaceId: String(recordSurface.surfaceId) },
      });
  }
  if (effect.kind === 'createRecordEffect') {
    for (const field of inputFields(definition, entityId)) {
      steps.push({
        stepId: guideStepId(operationId, 'input', String(field.fieldId)),
        kind: 'input',
        text: `Fill in ${String(field.label)} (required).`,
        anchor: { fieldId: String(field.fieldId) },
      });
    }
  }
  steps.push({
    stepId: guideStepId(operationId, 'press'),
    kind: 'press',
    text: `Press ${buttonWords(operation)}.`,
    anchor: { operationId },
  });
  if (operation.confirmation === 'humanRequired')
    steps.push({
      stepId: guideStepId(operationId, 'approve'),
      kind: 'approve',
      text: 'Confirm it when you are asked; nothing changes until you do.',
      anchor: { operationId },
    });
  steps.push({
    stepId: guideStepId(operationId, 'result'),
    kind: 'result',
    text: resultSentence(definition, effect, record),
    anchor: {},
  });
  return {
    taskId: `task:${operationId}`,
    operationId,
    entityId,
    title,
    steps,
  };
}

function recordTypeOf(
  definition: GuideDefinition,
  entity: Json,
  tasks: readonly GuideTask[],
): GuideRecordType {
  const entityId = String(entity.entityId);
  const machine = (definition.stateMachines ?? []).find(
    (candidate) => targetId(candidate.entity) === entityId,
  );
  const states = machine
    ? [...((machine.states as Json[] | undefined) ?? [])]
        .sort((left, right) => Number(left.orderKey) - Number(right.orderKey))
        .map((state) => String(state.label))
    : [];
  return {
    entityId,
    label: String(entity.label),
    lifecycle: states.length ? states.join(' → ') : null,
    fields: entityFields(definition, entityId).map((field) => ({
      fieldId: String(field.fieldId),
      label: String(field.label),
      required: mustBeGiven(field),
      classified:
        field.classification === 'confidential' ||
        field.classification === 'restricted',
    })),
    taskIds: tasks
      .filter((task) => task.entityId === entityId)
      .map((task) => task.taskId),
  };
}

function placesOf(
  definition: GuideDefinition,
  capabilities: Capabilities,
): GuidePlace[] {
  const queryPermission = new Map(
    (definition.queries ?? []).map((query) => [
      String(query.queryId),
      targetId(query.permission),
    ]),
  );
  const moduleLabel = labels(definition.modules ?? [], 'moduleId');
  // ARRANGE-MENU-1: where people find it in the menu their company arranged.
  const menu = ownMenuOf(definition) && arrangedMenu(definition);
  const stands = (surface: Json): string | undefined => {
    if (!menu) return undefined;
    const id = String(surface.surfaceId);
    return menu.noLink.includes(id)
      ? 'Not in the menu'
      : menu.top.includes(id)
        ? 'Menu'
        : menu.groups.find(({ entries }) => entries.includes(id))?.label;
  };
  return definition.surfaces
    .filter(
      (surface) =>
        surface.lifecycle === 'active' &&
        (surface.archetype === 'list' || surface.archetype === 'task') &&
        capabilities.granted.has(
          queryPermission.get(targetId(surface.dataSource)) ?? '',
        ),
    )
    .map((surface) => ({
      moduleLabel:
        stands(surface) ??
        moduleLabel.get(targetId(surface.module)) ??
        localName(targetId(surface.module)),
      surfaceId: String(surface.surfaceId),
      label: String(surface.label),
    }))
    .sort(
      (left, right) =>
        byCodeUnit(left.moduleLabel, right.moduleLabel) ||
        byCodeUnit(left.surfaceId, right.surfaceId),
    );
}

/** "What changed": role capability differences, then visible structural changes. */
function changesFor(
  release: CompiledCustomization,
  predecessor: CompiledCustomization | null,
  roleKey: string,
): GuideDocument['changes'] {
  if (!predecessor) return { firstRelease: true, lines: [] };
  const before = new Set(guideOperationIds(predecessor, roleKey));
  const after = new Set(guideOperationIds(release, roleKey));
  const now = shownDefinitionOf(release);
  const then = shownDefinitionOf(predecessor);
  const lines: string[] = [];
  for (const id of [...after].filter((id) => !before.has(id)).sort(byCodeUnit))
    lines.push(`You can now: ${operationWords(now, id)}.`);
  for (const id of [...before].filter((id) => !after.has(id)).sort(byCodeUnit))
    lines.push(`You can no longer: ${operationWords(then, id)}.`);
  const visible = new Set([
    ...visibleSubjects(release, roleKey),
    ...visibleSubjects(predecessor, roleKey),
  ]);
  const diff = diffCompiledReleases(
    predecessor.compiled as CompileSuccess,
    release.compiled as CompileSuccess,
  );
  const changed = diff.changes
    .filter(
      (change) =>
        visible.has(change.subjectId) &&
        !(
          change.subjectId.includes(':operation.') &&
          before.has(change.subjectId) !== after.has(change.subjectId)
        ),
    )
    .map((change) => {
      const label =
        subjectLabel(now, change.subjectId) ??
        subjectLabel(then, change.subjectId) ??
        localName(change.subjectId);
      return `${label} was ${change.changeKind}.`;
    });
  lines.push(...[...new Set(changed)].sort(byCodeUnit));
  return { firstRelease: false, lines };
}

/** Subjects a role can see: readable record types, their fields, its tasks. */
function visibleSubjects(
  release: CompiledCustomization,
  roleKey: string,
): string[] {
  const capabilities = capabilitiesOf(release, roleKey);
  if (!capabilities) return [];
  const definition = shownDefinitionOf(release);
  return [
    ...capabilities.readableEntities,
    ...definition.fields
      .filter((field) =>
        capabilities.readableEntities.has(targetId(field.entity)),
      )
      .map((field) => String(field.fieldId)),
    ...capabilities.operations.map((operation) =>
      String(operation.operationId),
    ),
  ];
}

function subjectLabel(
  definition: GuideDefinition,
  subjectId: string,
): string | null {
  const entity = definition.entities.find(
    (candidate) => candidate.entityId === subjectId,
  );
  if (entity) return `The record type ${String(entity.label)}`;
  const field = definition.fields.find(
    (candidate) => candidate.fieldId === subjectId,
  );
  if (field) {
    const owner = definition.entities.find(
      (candidate) => candidate.entityId === targetId(field.entity),
    );
    return `The field ${String(field.label)}${owner ? ` on ${String(owner.label)}` : ''}`;
  }
  if (
    (definition.operations ?? []).some(
      (candidate) => candidate.operationId === subjectId,
    )
  )
    return `The action ${operationWords(definition, subjectId)}`;
  return null;
}

function operationWords(definition: GuideDefinition, operationId: string) {
  const operation = (definition.operations ?? []).find(
    (candidate) => candidate.operationId === operationId,
  );
  if (!operation) return localName(operationId);
  const entityId = operationEntity(definition, operation);
  const entity = definition.entities.find(
    (candidate) => candidate.entityId === entityId,
  );
  const record = entity ? String(entity.label) : localName(entityId ?? '');
  return commandWords(definition, operation, record);
}

/**
 * The words the shell prints on the button: the declared label; Save for a
 * record form; else the last word of the operation id (`surface-contract.ts`
 * `operationLabel`).
 */
function buttonWords(operation: Json): string {
  if (typeof operation.label === 'string') return operation.label;
  // A create or update runs from the record form, whose one button is Save.
  const effect = (operation.effect as Json | undefined)?.kind;
  if (effect === 'createRecordEffect' || effect === 'updateRecordEffect')
    return 'Save';
  const operationId = String(operation.operationId);
  const local = operationId.slice(operationId.lastIndexOf('.') + 1);
  const action = local.slice(local.lastIndexOf('_') + 1);
  return action.length === 0 ? 'Run command' : capitalized(action);
}

/** A task's title: the declared label, else a fixed template. */
function commandWords(
  definition: GuideDefinition,
  operation: Json,
  record: string,
): string {
  if (typeof operation.label === 'string') return operation.label;
  const effect = operation.effect as Json;
  switch (effect.kind) {
    case 'createRecordEffect':
      return `Create ${record}`;
    case 'updateRecordEffect':
      return `Save ${record}`;
    case 'archiveRecordEffect':
      return `Archive ${record}`;
    case 'restoreRecordEffect':
      return `Restore ${record}`;
    case 'transitionStateEffect': {
      const transition = transitionOf(definition, targetId(effect.transition));
      return transition ? String(transition.label) : `Move ${record}`;
    }
    default:
      return capitalized(
        localName(String(operation.operationId)).replaceAll('_', ' '),
      );
  }
}

function resultSentence(
  definition: GuideDefinition,
  effect: Json,
  record: string,
): string {
  switch (effect.kind) {
    case 'createRecordEffect':
      return `A new ${record} is saved.`;
    case 'updateRecordEffect':
      return `The ${record} is saved with your changes.`;
    case 'archiveRecordEffect':
      return `The ${record} is archived; it can be restored.`;
    case 'restoreRecordEffect':
      return `The ${record} is back in use.`;
    case 'transitionStateEffect': {
      const transition = transitionOf(definition, targetId(effect.transition));
      const state = transition
        ? stateLabel(definition, targetId(transition.toState))
        : null;
      return state
        ? `The ${record} moves to ${state}.`
        : `The ${record} moves on.`;
    }
    default:
      return `The ${record} is updated.`;
  }
}

function transitionOf(
  definition: GuideDefinition,
  transitionId: string,
): Json | undefined {
  for (const machine of definition.stateMachines ?? [])
    for (const transition of (machine.transitions as Json[] | undefined) ?? [])
      if (transition.transitionId === transitionId) return transition;
  return undefined;
}

function stateLabel(definition: GuideDefinition, stateId: string) {
  for (const machine of definition.stateMachines ?? [])
    for (const state of (machine.states as Json[] | undefined) ?? [])
      if (state.stateId === stateId) return String(state.label);
  return null;
}

function operationEntity(
  definition: GuideDefinition,
  operation: Json,
): string | null {
  const effect = operation.effect as Json | undefined;
  if (!effect) return null;
  if (effect.entity) return targetId(effect.entity);
  if (effect.kind === 'transitionStateEffect') {
    const transitionId = targetId(effect.transition);
    const machine = (definition.stateMachines ?? []).find((candidate) =>
      ((candidate.transitions as Json[] | undefined) ?? []).some(
        (transition) => transition.transitionId === transitionId,
      ),
    );
    return machine ? targetId(machine.entity) : null;
  }
  // A registered capability names no entity; its read-back query does.
  const readBack = targetId(operation.readBack);
  const query = (definition.queries ?? []).find(
    (candidate) => candidate.queryId === readBack,
  );
  if (query) {
    const source = (query.source ?? query.entity) as Json | undefined;
    if (source) return targetId(source.entity ?? source);
    const permission = definition.permissions.find(
      (candidate) => candidate.permissionId === targetId(query.permission),
    );
    if (permission) return targetId(permission.resource);
  }
  return null;
}

/**
 * The active list and record screens over `entityId` whose query permission
 * the role holds -- the same test `placesOf` applies -- in code-unit order.
 */
function readableScreensFor(
  definition: GuideDefinition,
  entityId: string,
  granted: ReadonlySet<string>,
): Json[] {
  const queries = new Set(
    (definition.queries ?? [])
      .filter((query) => {
        const permissionId = targetId(query.permission);
        if (!granted.has(permissionId)) return false;
        const permission = definition.permissions.find(
          (candidate) => candidate.permissionId === permissionId,
        );
        return permission && targetId(permission.resource) === entityId;
      })
      .map((query) => String(query.queryId)),
  );
  return [...definition.surfaces]
    .filter(
      (surface) =>
        surface.lifecycle === 'active' &&
        (surface.archetype === 'list' || surface.archetype === 'record') &&
        queries.has(targetId(surface.dataSource)),
    )
    .sort((left, right) =>
      byCodeUnit(String(left.surfaceId), String(right.surfaceId)),
    );
}

/** An update's button is on the record form; every other one on the record page. */
function recordScreenFor(screens: readonly Json[], effectKind: unknown) {
  const records = screens.filter((surface) => surface.archetype === 'record');
  const role = effectKind === 'updateRecordEffect' ? 'form' : 'record';
  return records.find((surface) => surface.surfaceRole === role) ?? records[0];
}

/** Declared, active, non-derived fields of a record type, in declared order. */
function entityFields(definition: GuideDefinition, entityId: string) {
  return definition.fields
    .filter(
      (field) =>
        targetId(field.entity) === entityId &&
        field.lifecycle === 'active' &&
        !String(field.fieldId).includes(':derived_state_field.'),
    )
    .sort(
      (left, right) =>
        Number(left.orderKey ?? 0) - Number(right.orderKey ?? 0) ||
        byCodeUnit(String(left.fieldId), String(right.fieldId)),
    );
}

/** Required inputs stay in the steps by label, classified or not (amendment 2). */
function inputFields(definition: GuideDefinition, entityId: string) {
  return entityFields(definition, entityId).filter(
    (field) => mustBeGiven(field) && field.defaultValue === undefined,
  );
}

function labels(
  rows: readonly Json[],
  idKey: string,
): ReadonlyMap<string, string> {
  return new Map(rows.map((row) => [String(row[idKey]), String(row.label)]));
}

function targetId(reference: unknown): string {
  return typeof reference === 'object' && reference !== null
    ? String((reference as Json).targetId ?? '')
    : '';
}

function localName(id: string): string {
  return id.slice(id.lastIndexOf('.') + 1);
}

function capitalized(text: string): string {
  return text.slice(0, 1).toUpperCase() + text.slice(1);
}

function byCodeUnit(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** What the viewer holds, read from current policy (C2's input). */
export interface GuideAudience {
  /** Staff role versions held through live memberships. */
  readonly heldRoles: readonly {
    readonly roleKey: string;
    readonly version: string;
  }[];
  /** Holds the staff-manage grant or is the staff owner. */
  readonly managesStaff: boolean;
  /** Every permission id held through a live membership of a live role. */
  readonly grantedPermissionIds: ReadonlySet<string>;
}

/**
 * C2: who may read `roleKey`'s guide. A holder of that role; a staff manager;
 * or a person whose own live grants contain every application permission the
 * role holds -- that guide can show nothing their own screens do not.
 */
export function guideVisibleTo(
  release: CompiledCustomization,
  roleKey: string,
  audience: GuideAudience,
): boolean {
  const role = staffRoleGrants(release, roleKey);
  if (!role) return false;
  if (audience.managesStaff) return true;
  if (audience.heldRoles.some((held) => held.roleKey === roleKey)) return true;
  const boundaries = new Set<string>([
    ...RUNTIME_BOUNDARY_GRANTS.map(([permission]) => permission),
    STAFF_MANAGE_GRANT[0],
  ]);
  return role.grants.every(
    ([permission]) =>
      boundaries.has(permission) ||
      audience.grantedPermissionIds.has(permission),
  );
}

export type RoleGuideOutcome =
  | {
      readonly kind: 'list';
      readonly roles: readonly { roleKey: string; label: string }[];
    }
  | {
      readonly kind: 'refused';
      readonly roles: readonly { roleKey: string; label: string }[];
    }
  | {
      readonly kind: 'guide';
      readonly roles: readonly { roleKey: string; label: string }[];
      readonly guide: BuiltGuide;
      /** C1c: the viewer holds this role at another version than the live one. */
      readonly pendingRoleUpdate: boolean;
    };

const builtGuides = new Map<string, BuiltGuide | null>();
const maximumCachedGuides = 64;

/**
 * The guide page's decision: which roles the viewer may open, and the guide
 * of `roleKey` when they may. Built guides are cached in process by
 * (release root, predecessor root, role, locale, renderer version) -- never
 * by viewer, so the cache cannot carry one person's access to another.
 */
export function openRoleGuide(input: {
  readonly release: CompiledCustomization;
  readonly predecessor: CompiledCustomization | null;
  readonly audience: GuideAudience;
  readonly roleKey: string | null;
  readonly locale?: string;
}): RoleGuideOutcome {
  const { release, predecessor, audience, roleKey } = input;
  const definition = shownDefinitionOf(release);
  const roles = (definition.staffRoles ?? [])
    .filter((role) => guideVisibleTo(release, role.roleKey, audience))
    .map((role) => ({ roleKey: role.roleKey, label: role.label }))
    .sort((left, right) => byCodeUnit(left.roleKey, right.roleKey));
  if (roleKey === null) return { kind: 'list', roles };
  if (!guideVisibleTo(release, roleKey, audience))
    return { kind: 'refused', roles };
  const locale = input.locale ?? 'en';
  const key = [
    release.compiled.releaseRoot,
    predecessor?.compiled.releaseRoot ?? '',
    roleKey,
    locale,
    GUIDE_RENDERER_VERSION,
  ].join('\u0000');
  let guide = builtGuides.get(key);
  if (guide === undefined) {
    guide = buildRoleGuide({ release, predecessor, roleKey, locale });
    builtGuides.set(key, guide);
    while (builtGuides.size > maximumCachedGuides)
      builtGuides.delete(builtGuides.keys().next().value!);
  }
  if (!guide) return { kind: 'refused', roles };
  const held = audience.heldRoles.filter((role) => role.roleKey === roleKey);
  return {
    kind: 'guide',
    roles,
    guide,
    pendingRoleUpdate: held.some(
      (role) => role.version !== guide.document.role.version,
    ),
  };
}
