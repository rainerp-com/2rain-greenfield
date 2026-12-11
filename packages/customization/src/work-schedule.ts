import { createHash } from 'node:crypto';
import {
  CanonicalIdSchema,
  SCHEDULE_BINDING_VERSION,
  SCHEDULE_CAPABILITY,
  SCHEDULE_READ_BINDING,
  SCHEDULE_READ_CAPABILITY,
  ShiftPatternChoices,
  canonicalize,
  shiftPatternPreview,
  shiftPatternProblem,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { recordComposition } from './apply/editor.js';
import {
  RECORD_ACTION_DISPLAY_LIMIT,
  isTenantId,
  localOf,
  nextOrder,
  slug,
} from './apply/shared.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

/**
 * SHIFTS slice 1 (docs/design-notes/SHIFTS.md §4.1, §4.2, with the design
 * read's A9-A11): two Customize members.
 *
 * - `declareShiftPattern` adds, changes or retires one release-wide shift
 *   pattern (`shiftPatterns` on the package).
 * - `addWorkSchedule` puts Shifts on a Customize-built worker record type: a
 *   type with a stored to-one link to the workers (the account link target).
 *   It mints the four schedule operations, the Manage shifts and See shifts
 *   permissions, the Shifts read, and four Tasks on the record page.
 *
 * IDs are derived once at draft and recorded in the patch, so replay never
 * re-derives them. Nothing here names shifts, technicians or vacations in
 * code: the labels are the owner's.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;

export const ShiftPatternPatch = z.strictObject({
  kind: z.literal('declareShiftPattern'),
  /** `ns:shift_pattern.<own>`; permanent. */
  patternId: id,
  /** `ns:revision.sp_<sha256(['shift.pattern/v1', patternId, choices])>`. */
  revision: id,
  /** null retires the pattern for new schedules; schedules keep their copy. */
  choices: ShiftPatternChoices.nullable(),
});
export type ShiftPatternPatch = z.infer<typeof ShiftPatternPatch>;

const scheduleOps = z.strictObject({
  setSchedule: id,
  endSchedule: id,
  addException: id,
  voidException: id,
});
const workScheduleChoices = z.strictObject({
  /** The section heading. */
  label: z.string().min(1).max(40),
  /** The type's stored to-one link to the workers (My shifts). */
  workerRelationId: id,
  operationIds: scheduleOps,
  taskIds: scheduleOps,
  shifts: z.strictObject({ queryId: id, readPermission: id }),
  permissions: z.strictObject({ manage: id }),
});
export type WorkScheduleChoices = z.infer<typeof workScheduleChoices>;

export const WorkSchedulePatch = z.strictObject({
  kind: z.literal('addWorkSchedule'),
  entityId: id,
  /** `ns:schedule.<own>`; permanent. */
  blockId: id,
  /** `ns:revision.ws_<sha256(['work.schedule/v1', blockId, choices])>`. */
  revision: id,
  choices: workScheduleChoices,
});
export type WorkSchedulePatch = z.infer<typeof WorkSchedulePatch>;

/** The plain refusal sentences, with the type's or pattern's label filled in. */
export const SCHEDULE_SENTENCES = {
  notOffered:
    'Shifts need a record type you built with a link to your workers.',
  declared: '{Type} already has shifts.',
  pageFull:
    'The {Type} page already shows {count} actions; shifts need 4 more.',
  stale:
    'This change was drafted against an older version of {Type}; draft it again.',
  taken: '{Type} already has shifts this change did not create.',
  capability:
    'This app already declares shifts in a way this change cannot reuse.',
  noPattern: 'Add a shift pattern first.',
  patternInvalid: '{Problem}',
  patternStale:
    'This pattern was drafted against an older version; draft it again.',
  patternTaken: 'A pattern named {Pattern} already exists.',
  patternUnknown: 'There is no pattern {Pattern} to change.',
  patternRetired: '{Pattern} is no longer offered.',
  patternLast: 'Keep at least one pattern while shifts are in use.',
  patternFull: 'Up to 20 patterns can be offered at once. Retire one first.',
  patternNamespace:
    'A new pattern belongs to this application; draft it again from Shift patterns.',
} as const;
export type ScheduleRefusal = keyof typeof SCHEDULE_SENTENCES;
export function scheduleMessage(
  cause: ScheduleRefusal,
  words: Readonly<Record<string, string>> = {},
): string {
  let text: string = SCHEDULE_SENTENCES[cause];
  for (const [key, value] of Object.entries(words))
    text = text.replaceAll('{' + key + '}', value);
  return text;
}

type Row = Record<string, unknown>;
type Catalog = {
  entities: readonly Row[];
  queries: readonly Row[];
  permissions?: readonly Row[] | undefined;
  operations?: readonly Row[] | undefined;
  surfaces?: readonly Row[] | undefined;
  relations?: readonly Row[] | undefined;
  shiftPatterns?: readonly Row[] | undefined;
};
const active = (row: Row) => row.lifecycle !== 'retired';
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
const target = (value: unknown) =>
  typeof value === 'object' && value !== null
    ? (value as Row).targetId
    : undefined;
function digest(value: unknown) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}
const ns = (entityId: string) => entityId.split(':')[0]!;
const members = (chain: readonly CustomizationPatch[]) =>
  chain.flatMap((change) =>
    change.kind === 'changeSet' ? change.patches : [change],
  );

// ---------------------------------------------------------------- patterns

export function shiftPatternRevision(
  patternId: string,
  choices: z.infer<typeof ShiftPatternChoices> | null,
) {
  return (
    ns(patternId) +
    ':revision.sp_' +
    digest(['shift.pattern/v1', patternId, choices])
  );
}

/** The live patterns a schedule may be set on, in label order. */
export function offeredPatterns(source: { shiftPatterns?: unknown }) {
  const list = Array.isArray(source.shiftPatterns)
    ? (source.shiftPatterns as Row[])
    : [];
  return list
    .filter((p) => p.retired !== true)
    .map((p) => ({ patternId: String(p.patternId), label: String(p.label) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Drafts a pattern from the owner's answers. A new pattern takes its id from
 * the label once; a change names the pattern it changes.
 */
export function draftShiftPattern(
  source: { shiftPatterns?: unknown },
  namespace: string,
  input: z.input<typeof ShiftPatternChoices> | null,
  patternId?: string,
): ShiftPatternPatch {
  const choices = input === null ? null : ShiftPatternChoices.parse(input);
  const list = Array.isArray(source.shiftPatterns)
    ? (source.shiftPatterns as Row[])
    : [];
  const pid =
    patternId ??
    namespace + ':shift_pattern.custom_' + slug(choices?.label ?? 'pattern');
  if (!patternId && list.some((p) => p.patternId === pid))
    throw new Error(
      scheduleMessage('patternTaken', { Pattern: choices?.label ?? pid }),
    );
  if (choices) {
    const problem = shiftPatternProblem(choices);
    if (problem) throw new Error(problem);
  }
  return {
    kind: 'declareShiftPattern',
    patternId: pid,
    revision: shiftPatternRevision(pid, choices),
    choices,
  };
}

export interface ScheduleProblem {
  readonly cause: ScheduleRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}

export function applyShiftPattern(
  authored: Row,
  patch: ShiftPatternPatch,
): ScheduleProblem | null {
  if (shiftPatternRevision(patch.patternId, patch.choices) !== patch.revision)
    return { cause: 'patternStale', subject: patch.revision };
  const list = Array.isArray(authored.shiftPatterns)
    ? (authored.shiftPatterns as Row[])
    : [];
  const index = list.findIndex((p) => p.patternId === patch.patternId);
  const existing = index >= 0 ? list[index] : undefined;
  const label = String(existing?.label ?? patch.choices?.label ?? '');
  if (patch.choices === null) {
    if (!existing || existing.retired === true)
      return {
        cause: 'patternUnknown',
        subject: patch.patternId,
        words: { Pattern: label || patch.patternId },
      };
    const blocks = scheduleBlocks(authored as unknown as Catalog);
    if (blocks.length && offeredPatterns(authored).length <= 1)
      return { cause: 'patternLast', subject: patch.patternId };
    list[index] = { ...existing, revision: patch.revision, retired: true };
  } else {
    const problem = shiftPatternProblem(patch.choices);
    if (problem)
      return {
        cause: 'patternInvalid',
        subject: patch.patternId,
        words: { Problem: problem },
      };
    if (existing?.retired === true)
      return {
        cause: 'patternRetired',
        subject: patch.patternId,
        words: { Pattern: label },
      };
    if (!existing && offeredPatterns(authored).length >= 20)
      return { cause: 'patternFull', subject: patch.patternId };
    // A new pattern's id is minted in the package's own namespace.
    const namespace = (authored.package as Row | undefined)?.namespace;
    if (
      !existing &&
      (typeof namespace !== 'string' ||
        !patch.patternId.startsWith(`${namespace}:shift_pattern.custom_`))
    )
      return { cause: 'patternNamespace', subject: patch.patternId };
    const row = {
      patternId: patch.patternId,
      revision: patch.revision,
      retired: false,
      ...patch.choices,
    };
    if (existing) list[index] = row;
    else list.push(row);
  }
  authored.shiftPatterns = list;
  refreshPatternChoices(authored);
  return null;
}

/** Every Set schedule Task offers exactly the live patterns. */
function refreshPatternChoices(authored: Row) {
  const offered = offeredPatterns(authored);
  if (!offered.length) return;
  for (const block of scheduleBlocks(authored as unknown as Catalog)) {
    const ids = scheduleIds(block.entityId);
    const page = ((authored.surfaces as Row[] | undefined) ?? []).find(
      (s) => s.surfaceId === ids.page,
    );
    const composition = page?.composition as Row | undefined;
    for (const action of (composition?.actions as Row[] | undefined) ?? []) {
      if (action.actionId !== block.setTask) continue;
      for (const input of (action.inputs as Row[]) ?? [])
        if (input.inputId === ids.inputs.pattern)
          input.presentation = {
            kind: 'choice',
            options: offered.map((p) => ({
              value: p.patternId,
              label: p.label,
            })),
          };
    }
  }
}

/** The plain preview lines of a pattern change. */
export function shiftPatternSentences(patch: ShiftPatternPatch, label = '') {
  return patch.choices
    ? [shiftPatternPreview(patch.choices)]
    : [
        `${label || 'This pattern'} is no longer offered for new schedules. People on it keep their hours.`,
      ];
}

// --------------------------------------------------------------- schedules

/** Every ID a block on `entityId` uses. */
export function scheduleIds(entityId: string) {
  const own = localOf(entityId);
  const at = (kind: string, suffix = '') =>
    ns(entityId) + ':' + kind + '.' + own + suffix;
  const four = (prefix: string) => ({
    setSchedule: at(prefix, '_shift_set'),
    endSchedule: at(prefix, '_shift_end'),
    addException: at(prefix, '_shift_change'),
    voidException: at(prefix, '_shift_change_void'),
  });
  return {
    blockId: at('schedule'),
    operationIds: four('operation'),
    taskIds: four('action'),
    steps: four('step'),
    shifts: {
      queryId: at('query', '_shifts'),
      readPermission: at('permission', '_shifts'),
    },
    permissions: { manage: at('permission', '_shifts_manage') },
    metricId: at('metric', '_shifts'),
    inputs: {
      pattern: at('input', '_shift_pattern'),
      from: at('input', '_shift_from'),
      cycleStart: at('input', '_shift_cycle_start'),
      lastDay: at('input', '_shift_last_day'),
      date: at('input', '_shift_date'),
      kind: at('input', '_shift_kind'),
      start: at('input', '_shift_start'),
      end: at('input', '_shift_end_time'),
      unpaid: at('input', '_shift_unpaid'),
      reason: at('input', '_shift_reason'),
      voidDate: at('input', '_shift_void_date'),
      voidReason: at('input', '_shift_void_reason'),
    },
    get: at('query', '_get'),
    read: at('permission', '_read'),
    update: at('permission', '_update'),
    page: at('surface', '_detail'),
  };
}

export function scheduleRevision(
  blockId: string,
  choices: WorkScheduleChoices,
) {
  return (
    ns(blockId) +
    ':revision.ws_' +
    digest(['work.schedule/v1', blockId, choices])
  );
}

const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

/** The type's to-one links to the workers (the account link target). */
function workerLinks(source: Catalog, entityId: string) {
  return (source.relations ?? []).filter((r) => {
    if (!active(r) || target(r.sourceEntity) !== entityId) return false;
    if (r.cardinality !== 'manyToOne' || r.ownership === 'parentScopedChild')
      return false;
    const to = source.entities.find(
      (e) => e.entityId === target(r.targetEntity),
    );
    return Boolean(to?.accountLinkTarget);
  });
}

/** The pieces a block needs on its record type, or null when not offered. */
function blockHost(source: Catalog, entityId: string) {
  const entity = source.entities.find(
    (e) => e.entityId === entityId && active(e),
  );
  const ids = scheduleIds(entityId);
  const isLine = (source.relations ?? []).some(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
  const get = source.queries.find(
    (q) =>
      q.queryId === ids.get &&
      active(q) &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel,
  );
  const permission = (permissionId: string, action: string) =>
    (source.permissions ?? []).find(
      (p) =>
        p.permissionId === permissionId &&
        active(p) &&
        p.action === action &&
        target(p.resource) === entityId,
    );
  const read = permission(ids.read, 'read');
  const update = permission(ids.update, 'update');
  const page = (source.surfaces ?? []).find(
    (s) => s.surfaceId === ids.page && s.surfaceRole === 'record' && active(s),
  );
  const links = workerLinks(source, entityId);
  if (
    !entity ||
    !isTenantId(entityId) ||
    isLine ||
    !get ||
    target(get.permission) !== ids.read ||
    !read ||
    !update ||
    !page ||
    links.length === 0
  )
    return null;
  return { entity, get, read, update, page, ids, links };
}

/** The schedule blocks a catalog already carries. */
function scheduleBlocks(source: Catalog) {
  const seen = new Map<string, { entityId: string; setTask: string }>();
  for (const op of source.operations ?? []) {
    const binding = op.workSchedule as Row | undefined;
    if (!active(op) || !binding) continue;
    const entityId = String(binding.entityId);
    seen.set(entityId, {
      entityId,
      setTask: scheduleIds(entityId).taskIds.setSchedule,
    });
  }
  return [...seen.values()];
}

/** Record types offered for "Add to this record type: Shifts". */
export function workScheduleTargets(source: Catalog) {
  const declared = new Set(scheduleBlocks(source).map((b) => b.entityId));
  return source.entities.flatMap((entity) => {
    const entityId = String(entity.entityId);
    const host = blockHost(source, entityId);
    if (!host) return [];
    return [
      {
        entityId,
        label: String(entity.label),
        declared: declared.has(entityId),
        workerLinks: host.links.map((r) => ({
          relationId: String(r.relationId),
          label: String(r.label ?? r.relationId),
        })),
      },
    ];
  });
}
export type WorkScheduleTarget = ReturnType<typeof workScheduleTargets>[number];

export interface WorkScheduleDraftInput {
  readonly entityId: string;
  readonly label?: string | undefined;
  /** Which link to the workers says whose shifts these are; the first when omitted. */
  readonly workerRelationId?: string | undefined;
}

export function draftWorkSchedule(
  source: Catalog,
  input: WorkScheduleDraftInput,
  previousChain: readonly CustomizationPatch[] = [],
): WorkSchedulePatch {
  const { entityId } = input;
  const host = blockHost(source, entityId);
  if (!host)
    throw new Error(SCHEDULE_SENTENCES.notOffered + ' (' + entityId + ')');
  const words = { Type: labelOf(source, entityId) };
  if (
    scheduleBlocks(source).some((b) => b.entityId === entityId) ||
    members(previousChain).some(
      (p) => p.kind === 'addWorkSchedule' && p.entityId === entityId,
    )
  )
    throw new Error(scheduleMessage('declared', words));
  const relation =
    host.links.find((r) => r.relationId === input.workerRelationId) ??
    host.links[0]!;
  const ids = host.ids;
  const choices = workScheduleChoices.parse({
    label: input.label ?? 'Shifts',
    workerRelationId: relation.relationId,
    operationIds: ids.operationIds,
    taskIds: ids.taskIds,
    shifts: ids.shifts,
    permissions: ids.permissions,
  });
  return {
    kind: 'addWorkSchedule',
    entityId,
    blockId: ids.blockId,
    revision: scheduleRevision(ids.blockId, choices),
    choices,
  };
}

const CAPABILITIES = [
  [SCHEDULE_CAPABILITY, 'recordMutation'],
  [SCHEDULE_READ_CAPABILITY, 'read'],
] as const;

const text = (
  inputId: string,
  label: string,
  required: boolean,
  order: number,
) => ({
  inputId,
  label,
  orderKey: order,
  type: 'text',
  required,
});
const arg = (name: string, inputId: string) => ({
  path: ['arguments', name],
  value: { source: 'input', inputId },
});

export function applyWorkSchedule(
  authored: Row,
  patch: WorkSchedulePatch,
  previous: readonly SingleCustomizationPatch[],
): ScheduleProblem | null {
  const source = authored as unknown as Catalog;
  const { entityId, choices: c } = patch;
  const words = { Type: labelOf(source, entityId) };
  const host = blockHost(source, entityId);
  if (!host) return { cause: 'notOffered', subject: entityId, words };
  if (
    scheduleBlocks(source).some((b) => b.entityId === entityId) ||
    previous.some(
      (p) => p.kind === 'addWorkSchedule' && p.entityId === entityId,
    )
  )
    return { cause: 'declared', subject: entityId, words };
  if (scheduleRevision(patch.blockId, c) !== patch.revision)
    return { cause: 'stale', subject: patch.revision, words };
  const ids = host.ids;
  if (
    patch.blockId !== ids.blockId ||
    canonicalize({
      operationIds: c.operationIds,
      taskIds: c.taskIds,
      shifts: c.shifts,
      permissions: c.permissions,
    }) !==
      canonicalize({
        operationIds: ids.operationIds,
        taskIds: ids.taskIds,
        shifts: ids.shifts,
        permissions: ids.permissions,
      }) ||
    !host.links.some((r) => r.relationId === c.workerRelationId)
  )
    return { cause: 'stale', subject: patch.blockId, words };
  const patterns = offeredPatterns(authored);
  if (!patterns.length) return { cause: 'noPattern', subject: entityId, words };
  const permissions = authored.permissions as Row[];
  const queries = authored.queries as Row[];
  const operations = authored.operations as Row[];
  const taken =
    [c.permissions.manage, c.shifts.readPermission].find((pid) =>
      permissions.some((p) => p.permissionId === pid),
    ) ??
    (queries.some((q) => q.queryId === c.shifts.queryId)
      ? c.shifts.queryId
      : undefined) ??
    Object.values(c.operationIds).find((oid) =>
      operations.some((o) => o.operationId === oid),
    );
  if (taken) return { cause: 'taken', subject: taken, words };
  const composition = recordComposition(authored, host.page, entityId);
  const actions = composition.actions as Row[];
  const tasks = Object.values(c.taskIds);
  const clash = tasks.find((t) => actions.some((a) => a.actionId === t));
  if (clash) return { cause: 'taken', subject: clash, words };
  if (actions.length + tasks.length > RECORD_ACTION_DISPLAY_LIMIT)
    return {
      cause: 'pageFull',
      subject: ids.page,
      words: { ...words, count: String(actions.length) },
    };
  const requirements = authored.capabilityRequirements as Row[];
  for (const [capabilityId, effect] of CAPABILITIES) {
    const existing = requirements.find(
      (row) => row.capabilityId === capabilityId,
    );
    if (
      existing &&
      (!active(existing) ||
        existing.capabilityVersion !== 1 ||
        existing.supportStatus !== 'supported' ||
        !(existing.declaredEffects as string[]).includes(effect))
    )
      return { cause: 'capability', subject: capabilityId, words };
  }
  for (const [capabilityId, effect] of CAPABILITIES)
    if (!requirements.some((row) => row.capabilityId === capabilityId))
      requirements.push({
        kind: 'capabilityRequirement',
        schemaVersion: 'v6',
        capabilityId,
        capabilityVersion: 1,
        supportStatus: 'supported',
        declaredEffects: [effect],
        requiredProjections: ['operation', 'policy', 'query', 'storage'],
      });
  // Manage is the type's edit permission under its own ID; See shifts is the
  // type's read permission under its own ID. Publishing grants neither.
  permissions.push(
    {
      ...host.update,
      permissionId: c.permissions.manage,
      label: 'Manage ' + words.Type + ' shifts',
    },
    {
      ...host.read,
      permissionId: c.shifts.readPermission,
      label: 'See ' + words.Type + ' shifts',
    },
  );
  queries.push({
    ...host.get,
    tier: 'q2',
    queryId: c.shifts.queryId,
    permission: ref('permissionReference', c.shifts.readPermission),
    selections: ((host.get.selections as Row[] | undefined) ?? []).map(
      (sel, i) => ({
        ...sel,
        selectionId:
          ns(entityId) +
          ':selection.' +
          localOf(entityId) +
          '_shifts_' +
          String(i),
      }),
    ),
    readModel: {
      capability: ref('capabilityReference', SCHEDULE_READ_CAPABILITY),
      binding: SCHEDULE_READ_BINDING,
      queries: { owner: ref('queryReference', ids.get) },
      resultFields: { shifts: ids.metricId },
    },
  });
  const labels = {
    setSchedule: 'Set schedule',
    endSchedule: 'End schedule',
    addException: 'Add shift change',
    voidException: 'Remove shift change',
  } as const;
  for (const name of Object.keys(labels) as (keyof typeof labels)[])
    operations.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      // The gateway requires o1 of every registered capability effect.
      tier: 'o1',
      operationId: c.operationIds[name],
      label: labels[name],
      module: host.entity.module,
      permission: ref('permissionReference', c.permissions.manage),
      readBack: ref('queryReference', ids.get),
      confirmation: 'none',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', SCHEDULE_CAPABILITY),
      },
      workSchedule: {
        bindingVersion: SCHEDULE_BINDING_VERSION,
        operation: name,
        blockId: patch.blockId,
        entityId,
        workerRelationId: c.workerRelationId,
        recordReadPermission: ids.read,
        shiftsReadPermission: c.shifts.readPermission,
        sectionLabel: c.label,
      },
    });
  const recordBinding = {
    path: ['recordId'],
    value: { source: 'record', field: 'recordId' },
  };
  const i = ids.inputs;
  const task = (
    name: keyof typeof labels,
    description: string,
    inputs: Row[],
    bindings: Row[],
  ) =>
    actions.push({
      actionId: c.taskIds[name],
      label: labels[name],
      description,
      orderKey: nextOrder(actions),
      conditions: [],
      inputs,
      steps: [
        {
          stepId: ids.steps[name],
          operation: ref('operationReference', c.operationIds[name]),
          bindings: [recordBinding, ...bindings],
        },
      ],
    });
  task(
    'setSchedule',
    'Put this ' +
      words.Type +
      ' on a shift pattern from a date. Dates are written 2027-01-04.',
    [
      {
        ...text(i.pattern, 'Pattern', true, 1),
        presentation: {
          kind: 'choice',
          options: patterns.map((p) => ({
            value: p.patternId,
            label: p.label,
          })),
        },
      },
      text(i.from, 'Starts on', true, 2),
      text(i.cycleStart, 'Day 1 of the cycle (optional)', false, 3),
    ],
    [
      arg('patternId', i.pattern),
      arg('effectiveFrom', i.from),
      arg('cycleStart', i.cycleStart),
    ],
  );
  task(
    'endSchedule',
    'End the schedule after a last working day. Past days keep their hours.',
    [text(i.lastDay, 'Last day', true, 1)],
    [arg('lastDay', i.lastDay)],
  );
  task(
    'addException',
    'Change one day: an extra shift, a day off, or changed hours. Times are written 06:00.',
    [
      text(i.date, 'Date', true, 1),
      {
        ...text(i.kind, 'Change', true, 2),
        presentation: {
          kind: 'choice',
          options: [
            { value: 'extra', label: 'Extra shift' },
            { value: 'off', label: 'Day off' },
            { value: 'replace', label: 'Changed hours' },
          ],
        },
      },
      text(i.start, 'Starts at', false, 3),
      text(i.end, 'Ends at', false, 4),
      text(i.unpaid, 'Unpaid break minutes', false, 5),
      text(i.reason, 'Reason', true, 6),
    ],
    [
      arg('civilDate', i.date),
      arg('kind', i.kind),
      arg('start', i.start),
      arg('end', i.end),
      arg('unpaidBreakMinutes', i.unpaid),
      arg('reason', i.reason),
    ],
  );
  task(
    'voidException',
    'Remove the shift changes of one day. The change stays in the history.',
    [text(i.voidDate, 'Date', true, 1), text(i.voidReason, 'Reason', true, 2)],
    [arg('civilDate', i.voidDate), arg('reason', i.voidReason)],
  );
  return null;
}

/** The preview of a new block on `typeLabel`. */
export function workScheduleSentences(
  typeLabel: string,
  sectionLabel = 'Shifts',
): readonly string[] {
  return [
    `Adds to the ${typeLabel} page: Set schedule, End schedule, Add shift change, Remove shift change and a ${sectionLabel} list.`,
    `New permissions: Manage ${typeLabel} shifts; See ${typeLabel} shifts. Roles with every permission receive them; no other role does.`,
    `Each person sees their own shifts under My shifts, through the ${typeLabel} their sign-in is linked to.`,
    'One schedule per person at a time. A schedule keeps the pattern it was set on; changing a pattern later does not move it.',
  ];
}

/** The change summary's shift lines: new patterns and blocks. */
export function workScheduleChangeSentences(
  from: { readonly operations?: readonly Row[]; shiftPatterns?: unknown },
  to: {
    readonly operations?: readonly Row[];
    readonly entities: readonly Row[];
    shiftPatterns?: unknown;
  },
): string[] {
  const out: string[] = [];
  const before = new Map(
    (Array.isArray(from.shiftPatterns)
      ? (from.shiftPatterns as Row[])
      : []
    ).map((p) => [String(p.patternId), p]),
  );
  for (const pattern of Array.isArray(to.shiftPatterns)
    ? (to.shiftPatterns as Row[])
    : []) {
    const was = before.get(String(pattern.patternId));
    if (was?.revision === pattern.revision) continue;
    if (pattern.retired === true)
      out.push(
        `${String(pattern.label)} is no longer offered for new schedules. People on it keep their hours.`,
      );
    else {
      const parsed = ShiftPatternChoices.safeParse({
        label: pattern.label,
        cycleDays: pattern.cycleDays,
        shifts: pattern.shifts,
      });
      if (parsed.success) out.push(shiftPatternPreview(parsed.data));
    }
  }
  for (const operation of to.operations ?? []) {
    const binding = operation.workSchedule as Row | undefined;
    if (
      binding?.operation !== 'setSchedule' ||
      (from.operations ?? []).some(
        (o) => o.operationId === operation.operationId,
      )
    )
      continue;
    const entityId = String(binding.entityId);
    out.push(
      ...workScheduleSentences(
        String(
          to.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
        ),
        String(binding.sectionLabel ?? 'Shifts'),
      ),
    );
  }
  return out;
}
