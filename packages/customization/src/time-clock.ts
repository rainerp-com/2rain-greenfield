import { createHash } from 'node:crypto';
import {
  CanonicalIdSchema,
  TIME_CAPABILITY,
  TIME_CLOCK_NAME_TOKEN,
  TIME_ENTRIES_READ_BINDING,
  TIME_ENTRIES_READ_CAPABILITY,
  TIME_ENTRY_BINDING_VERSION,
  TimeClockRulesSchema,
  blockHost,
  PROGRESS_HOST_SENTENCES,
  countingTypes,
  dayClockEntities,
  canonicalize,
} from '@north-star/canonical-model';
import { z } from 'zod';
import {
  compiledRateAsks,
  rateAskFields,
  rateAskKey,
  rateAsksOf,
} from '../../canonical-model/src/rate-asks.js';
import { recordComposition } from './apply/editor.js';
import {
  clockedLines,
  clockedLineSentences,
  LINE_HOURS_SENTENCES,
  type LineHoursSource,
} from './line-hours.js';
import {
  RECORD_ACTION_DISPLAY_LIMIT,
  localOf,
  nextOrder,
} from './apply/shared.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

/**
 * TIME-CLOCK slice 1 (docs/design-notes/TIME-CLOCK.md §5.1, §5.2, §6.2): the
 * Customize members that let people clock in and out on a company-owned
 * record type built in Customize. `addTimeEntries` writes the block (two
 * operations, the clock permission, the Time read and two Tasks);
 * `setTimeClockRules` writes the business's tenant-wide rules. IDs are
 * derived once at draft and recorded in choices, so replay never re-derives
 * them; apply only checks that they are the derived ones.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;

const timeEntriesChoices = z.strictObject({
  /** The Time list's heading. */
  label: z.string().min(1).max(40),
  operationIds: z.strictObject({
    clockIn: id,
    clockOut: id,
    /** Slice 2 (corrections). */
    correct: id.nullable(),
  }),
  taskIds: z.strictObject({
    clockIn: id,
    clockOut: id,
    correct: id.nullable(),
  }),
  entries: z.strictObject({ queryId: id, readPermission: id }),
  permissions: z.strictObject({ clock: id, correct: id.nullable() }),
});
export type TimeEntriesChoices = z.infer<typeof timeEntriesChoices>;

export const TimeEntriesPatch = z.strictObject({
  kind: z.literal('addTimeEntries'),
  entityId: id,
  /** `ns:time.<own>`; permanent. */
  blockId: id,
  /** `ns:revision.te_<sha256(['time.entries/v1', blockId, choices])>`. */
  revision: id,
  choices: timeEntriesChoices,
});
export type TimeEntriesPatch = z.infer<typeof TimeEntriesPatch>;

const timeClockRulesChoices = TimeClockRulesSchema.omit({ revision: true });
export type TimeClockRulesChoices = z.infer<typeof timeClockRulesChoices>;

export const TimeClockRulesPatch = z.strictObject({
  kind: z.literal('setTimeClockRules'),
  /** `ns:revision.tcr_<sha256(['time.rules/v1', choices])>`. */
  revision: id,
  choices: timeClockRulesChoices,
});
export type TimeClockRulesPatch = z.infer<typeof TimeClockRulesPatch>;

/** What a new block proposes when the release carries no rules (§5.2). */
export const RECOMMENDED_TIME_CLOCK_RULES: TimeClockRulesChoices =
  Object.freeze({
    overlap: 'refuse',
    flagOpenAfterHours: 12,
    selfCorrect: 'none',
  });

/** The plain refusal sentences (§5.1), with the type's label filled in. */
export const TIME_CLOCK_SENTENCES = {
  notOffered:
    'Time entries need a company-owned record type you built, or its lines.',
  /** Known by the design's own quantities, never by a name. */
  counted: PROGRESS_HOST_SENTENCES.clock('{Type}'),
  declared: '{Type} already records time.',
  pageFull:
    'The {Type} page already shows {count} actions; time entries need 2 more.',
  stale:
    'This change was drafted against an older version of {Type}; draft it again.',
  taken: '{Type} already has time entries this change did not create.',
  later: 'Correcting time is not available yet.',
  capability:
    'This app already declares time entries in a way this change cannot reuse.',
  rulesStale:
    'This change was drafted against older time rules; draft it again.',
  rulesChanged: 'The time rules were changed outside Customize.',
} as const;
export type TimeClockRefusal = keyof typeof TIME_CLOCK_SENTENCES;
export function timeClockMessage(
  cause: TimeClockRefusal,
  words: Readonly<Record<string, string>> = {},
): string {
  let text: string = TIME_CLOCK_SENTENCES[cause];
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
  rollups?: readonly Row[] | undefined;
  timeClockRules?: unknown;
};
const active = (row: Row) => row.lifecycle !== 'retired';
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
function digest(value: unknown) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}
const ns = (entityId: string) => entityId.split(':')[0]!;

/** Every ID a block on `entityId` uses (§5.1, contract "Identifiers"). */
export function timeEntriesIds(entityId: string) {
  const own = localOf(entityId);
  const at = (kind: string, suffix = '') =>
    ns(entityId) + ':' + kind + '.' + own + suffix;
  return {
    blockId: at('time'),
    operationIds: {
      clockIn: at('operation', '_clock_in'),
      clockOut: at('operation', '_clock_out'),
      correct: null,
    },
    taskIds: {
      clockIn: at('action', '_clock_in'),
      clockOut: at('action', '_clock_out'),
      correct: null,
    },
    entries: {
      queryId: at('query', '_time_entries'),
      readPermission: at('permission', '_time_entries'),
    },
    permissions: { clock: at('permission', '_clock'), correct: null },
    /** Not recorded in choices: fixed by the query ID. */
    metricId: at('metric', '_time_entries'),
    steps: {
      clockIn: at('step', '_clock_in'),
      clockOut: at('step', '_clock_out'),
    },
    noteInput: at('input', '_clock_out_note'),
    /** The type's own Customize-built members the block reads. */
    get: at('query', '_get'),
    read: at('permission', '_read'),
    update: at('permission', '_update'),
    page: at('surface', '_detail'),
  };
}

export function timeEntriesRevision(
  blockId: string,
  choices: TimeEntriesChoices,
) {
  return (
    ns(blockId) +
    ':revision.te_' +
    digest(['time.entries/v1', blockId, choices])
  );
}
export function timeClockRulesRevision(
  namespace: string,
  choices: TimeClockRulesChoices,
) {
  return namespace + ':revision.tcr_' + digest(['time.rules/v1', choices]);
}

/** OWNER-REPAIR-1: a type already named in the plural ("Jobs") stays so. */
const plural = (label: string) => (/s$/iu.test(label) ? label : label + 's');

/** The stored label of a clock permission as people read it. Display only. */
export const clockPermissionWords = (stored: string) =>
  stored.replace(/^(Clock in on .*s)s$/iu, '$1');

const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

/** Whether a record type already carries a time block. */
function hasBlock(source: Catalog, entityId: string) {
  return (source.operations ?? []).some(
    (op) =>
      active(op) &&
      typeof op.timeClock === 'object' &&
      op.timeClock !== null &&
      (op.timeClock as Row).entityId === entityId,
  );
}

/** Whether this type counts another record's quantities (`countingTypes`). */
const isCounted = (source: Catalog, entityId: string) =>
  countingTypes(source as never).has(entityId);

/** Record types offered for "Add to this record type: Time entries". */
export function timeEntriesTargets(source: Catalog) {
  const days = dayClockEntities(source);
  return source.entities.flatMap((entity) => {
    const entityId = String(entity.entityId);
    const host = blockHost(source, entityId);
    if (!host) return [];
    return [
      {
        entityId,
        label: String(entity.label),
        ...(host.parent && { lineOf: host.parent.label }),
        ...(isCounted(source, entityId) && { counted: true as const }),
        declared: hasBlock(source, entityId),
        // CLOCK-FIX-1: a whole day's clock: nothing totals, bills or costs it.
        ...(days.has(entityId) && { day: true as const }),
      },
    ];
  });
}
export type TimeEntriesTarget = ReturnType<typeof timeEntriesTargets>[number];

const members = (chain: readonly CustomizationPatch[]) =>
  chain.flatMap((change) =>
    change.kind === 'changeSet' ? change.patches : [change],
  );

export function draftTimeClockRules(
  namespace: string,
  choices: TimeClockRulesChoices = RECOMMENDED_TIME_CLOCK_RULES,
): TimeClockRulesPatch {
  const c = timeClockRulesChoices.parse(choices);
  return {
    kind: 'setTimeClockRules',
    revision: timeClockRulesRevision(namespace, c),
    choices: c,
  };
}

/**
 * The block's member, plus the rules member with the recommended values when
 * neither the release nor the change chain declares rules yet (§5.1: added at
 * draft, so replay stays byte-equal). `previousChain` is every change drafted
 * or published before this one, change sets included.
 */
export function draftTimeEntries(
  source: Catalog,
  input: { entityId: string; label?: string | undefined },
  previousChain: readonly CustomizationPatch[] = [],
):
  | readonly [TimeEntriesPatch]
  | readonly [TimeEntriesPatch, TimeClockRulesPatch] {
  const { entityId } = input;
  if (!blockHost(source, entityId))
    throw new Error(TIME_CLOCK_SENTENCES.notOffered + ' (' + entityId + ')');
  const words = { Type: labelOf(source, entityId) };
  if (
    hasBlock(source, entityId) ||
    members(previousChain).some(
      (p) => p.kind === 'addTimeEntries' && p.entityId === entityId,
    )
  )
    throw new Error(timeClockMessage('declared', words));
  const ids = timeEntriesIds(entityId);
  const choices = timeEntriesChoices.parse({
    label: input.label ?? 'Time',
    operationIds: ids.operationIds,
    taskIds: ids.taskIds,
    entries: ids.entries,
    permissions: ids.permissions,
  });
  const block: TimeEntriesPatch = {
    kind: 'addTimeEntries',
    entityId,
    blockId: ids.blockId,
    revision: timeEntriesRevision(ids.blockId, choices),
    choices,
  };
  const ruled =
    source.timeClockRules !== undefined ||
    members(previousChain).some((p) => p.kind === 'setTimeClockRules');
  return ruled ? [block] : [block, draftTimeClockRules(ns(entityId))];
}

/** The draft as one change: the block alone, or a change set with its rules. */
export function timeEntriesChange(
  source: Catalog,
  input: { entityId: string; label?: string | undefined },
  previousChain: readonly CustomizationPatch[] = [],
): CustomizationPatch {
  const drafted = draftTimeEntries(source, input, previousChain);
  return drafted.length === 1
    ? drafted[0]
    : { kind: 'changeSet', patches: [...drafted] };
}

export interface TimeClockProblem {
  readonly cause: TimeClockRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}

const CLOCK_WORDS = {
  job: { clockIn: 'Clock in', clockOut: 'Clock out' },
  day: { clockIn: 'Start the day', clockOut: 'End the day' },
} as const;

const CAPABILITIES = [
  [TIME_CAPABILITY, 'recordMutation'],
  [TIME_ENTRIES_READ_CAPABILITY, 'read'],
] as const;

export function applyTimeEntries(
  authored: Row,
  patch: TimeEntriesPatch,
  previous: readonly SingleCustomizationPatch[],
  /** CLOCK-FIX-1: the clock of a person's whole day, never of a job. */
  day = false,
): TimeClockProblem | null {
  const source = authored as unknown as Catalog;
  const { entityId, choices: c } = patch;
  const words = { Type: labelOf(source, entityId) };
  const host = blockHost(source, entityId);
  if (!host) return { cause: 'notOffered', subject: entityId, words };
  if (isCounted(source, entityId))
    return { cause: 'counted', subject: entityId, words };
  if (
    hasBlock(source, entityId) ||
    previous.some((p) => p.kind === 'addTimeEntries' && p.entityId === entityId)
  )
    return { cause: 'declared', subject: entityId, words };
  if (timeEntriesRevision(patch.blockId, c) !== patch.revision)
    return { cause: 'stale', subject: patch.revision, words };
  if (
    c.operationIds.correct !== null ||
    c.taskIds.correct !== null ||
    c.permissions.correct !== null
  )
    return { cause: 'later', subject: patch.blockId, words };
  const ids = timeEntriesIds(entityId);
  if (
    patch.blockId !== ids.blockId ||
    canonicalize({
      operationIds: c.operationIds,
      taskIds: c.taskIds,
      entries: c.entries,
      permissions: c.permissions,
    }) !==
      canonicalize({
        operationIds: ids.operationIds,
        taskIds: ids.taskIds,
        entries: ids.entries,
        permissions: ids.permissions,
      })
  )
    return { cause: 'stale', subject: patch.blockId, words };
  const permissions = authored.permissions as Row[];
  const queries = authored.queries as Row[];
  const operations = authored.operations as Row[];
  const taken =
    [c.permissions.clock, c.entries.readPermission].find((pid) =>
      permissions.some((p) => p.permissionId === pid),
    ) ??
    (queries.some((q) => q.queryId === c.entries.queryId)
      ? c.entries.queryId
      : undefined) ??
    [c.operationIds.clockIn, c.operationIds.clockOut].find((oid) =>
      operations.some((o) => o.operationId === oid),
    );
  if (taken) return { cause: 'taken', subject: taken, words };
  const composition = recordComposition(authored, host.page, entityId);
  const actions = composition.actions as Row[];
  const taskTaken = [c.taskIds.clockIn, c.taskIds.clockOut].find((tid) =>
    actions.some((a) => a.actionId === tid),
  );
  if (taskTaken) return { cause: 'taken', subject: taskTaken, words };
  if (actions.length + 2 > RECORD_ACTION_DISPLAY_LIMIT)
    return {
      cause: 'pageFull',
      subject: ids.page,
      words: { ...words, count: String(actions.length) },
    };
  // The capabilities, as the bookings read declares its own (one row each).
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
  // The clock permission is the type's edit permission under its own ID;
  // the Time read is the type's read permission under its own ID. Publishing
  // grants neither; roles that hold every permission receive both.
  permissions.push(
    {
      ...host.update,
      permissionId: c.permissions.clock,
      // Stored designs are applied again: these words may never change
      // ("Jobss" included). `clockPermissionWords` is what people read.
      label: 'Clock in on ' + words.Type + 's',
    },
    {
      ...host.read,
      permissionId: c.entries.readPermission,
      label: 'See ' + words.Type + ' time',
    },
  );
  queries.push({
    ...host.get,
    tier: 'q2',
    queryId: c.entries.queryId,
    permission: ref('permissionReference', c.entries.readPermission),
    selections: ((host.get.selections as Row[] | undefined) ?? []).map(
      (sel, i) => ({
        ...sel,
        selectionId:
          ns(entityId) +
          ':selection.' +
          localOf(entityId) +
          '_time_entries_' +
          String(i),
      }),
    ),
    readModel: {
      capability: ref('capabilityReference', TIME_ENTRIES_READ_CAPABILITY),
      binding: TIME_ENTRIES_READ_BINDING,
      queries: { owner: ref('queryReference', ids.get) },
      resultFields: { entries: ids.metricId },
    },
  });
  const module = host.entity.module;
  for (const operation of ['clockIn', 'clockOut'] as const)
    operations.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      // The gateway requires o1 of every registered capability effect.
      tier: 'o1',
      operationId: c.operationIds[operation],
      label: CLOCK_WORDS[day ? 'day' : 'job'][operation],
      module,
      permission: ref('permissionReference', c.permissions.clock),
      readBack: ref('queryReference', ids.get),
      confirmation: 'none',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', TIME_CAPABILITY),
      },
      timeClock: {
        bindingVersion: TIME_ENTRY_BINDING_VERSION,
        operation,
        blockId: patch.blockId,
        entityId,
        recordReadPermission: ids.read,
        ...(day && { day: true }),
      },
    });
  // §6.2: the two Tasks. No expectedRevision: clocking changes no record
  // field; the stale check is the entry's own revision.
  const recordId = {
    path: ['recordId'],
    value: { source: 'record', field: 'recordId' },
  };
  const say = CLOCK_WORDS[day ? 'day' : 'job'];
  const myOpen = (field: string) => ({ source: 'timeClock', field });
  actions.push({
    actionId: c.taskIds.clockIn,
    label: say.clockIn + ' as ' + TIME_CLOCK_NAME_TOKEN,
    description: day
      ? 'Record that your day starts now.'
      : 'Record that you start work on this ' + words.Type + ' now.',
    orderKey: nextOrder(actions),
    conditions: [
      { value: myOpen('myOpenEntryId'), operator: 'equals', compare: null },
    ],
    inputs: [],
    steps: [
      {
        stepId: ids.steps.clockIn,
        operation: ref('operationReference', c.operationIds.clockIn),
        bindings: [recordId],
      },
    ],
  });
  actions.push({
    actionId: c.taskIds.clockOut,
    label: say.clockOut + ' as ' + TIME_CLOCK_NAME_TOKEN,
    description: day
      ? 'Record that your day ends now.'
      : 'Record that you stop work on this ' + words.Type + ' now.',
    orderKey: nextOrder(actions),
    conditions: [
      {
        value: myOpen('myOpenEntryId'),
        operator: 'notEquals',
        compare: null,
      },
    ],
    inputs: [
      {
        inputId: ids.noteInput,
        label: 'Note',
        orderKey: 1,
        type: 'text',
        required: false,
        presentation: { kind: 'multiline' },
      },
    ],
    steps: [
      {
        stepId: ids.steps.clockOut,
        operation: ref('operationReference', c.operationIds.clockOut),
        bindings: [
          recordId,
          {
            path: ['arguments', 'entryId'],
            value: myOpen('myOpenEntryId'),
          },
          {
            path: ['arguments', 'entryRevision'],
            value: myOpen('myOpenRevision'),
          },
          {
            path: ['arguments', 'note'],
            value: { source: 'input', inputId: ids.noteInput },
          },
        ],
      },
    ],
  });
  return null;
}

/**
 * §5.2: one active rules member for the whole business; a new one supersedes
 * the one before it. Rules nobody's member wrote are refused, not replaced.
 */
export function applyTimeClockRules(
  authored: Row,
  patch: TimeClockRulesPatch,
  previous: readonly SingleCustomizationPatch[],
): TimeClockProblem | null {
  const namespace = ns(patch.revision);
  if (timeClockRulesRevision(namespace, patch.choices) !== patch.revision)
    return { cause: 'rulesStale', subject: patch.revision };
  const current = authored.timeClockRules as Row | undefined;
  const written = previous.findLast(
    (p): p is TimeClockRulesPatch => p.kind === 'setTimeClockRules',
  );
  if (current !== undefined && current.revision !== written?.revision)
    return {
      cause: 'rulesChanged',
      subject: String(current.revision ?? 'timeClockRules'),
    };
  authored.timeClockRules = { revision: patch.revision, ...patch.choices };
  return null;
}

/** The rules in one plain sentence (§5.1 preview; A5: no promised fix). */
export function timeClockRulesSentence(rules: TimeClockRulesChoices): string {
  const overlap =
    rules.overlap === 'refuse'
      ? 'one job at a time'
      : rules.overlap === 'switch'
        ? 'clocking in on another job clocks a person out of the first'
        : 'several jobs at once';
  const hours = String(rules.flagOpenAfterHours);
  return `Time rules for the whole business: ${overlap}; entries open more than ${hours} ${rules.flagOpenAfterHours === 1 ? 'hour' : 'hours'} are marked.`;
}

/** The preview of a new block on `typeLabel` (§5.1, slice 1 only). */
export function timeEntriesSentences(
  typeLabel: string,
  day = false,
): readonly string[] {
  if (day)
    return [
      `Adds to the ${typeLabel} page: Start the day, End the day and a Time list. It is the clock of a person's whole day: it can run while they are clocked in on a job, and one person has one day at a time.`,
      `The time of a day is never the hours of a job: it is not billed, costed or totalled. My time shows each person their own days: how long, how much of it on jobs and how much on no job.`,
      `New permissions: Clock in on ${plural(typeLabel)}; See ${typeLabel} time. Roles with every permission receive them; no other role does.`,
    ];
  return [
    `Adds to the ${typeLabel} page: Clock in, Clock out and a Time list.`,
    `New permissions: Clock in on ${plural(typeLabel)}; See ${typeLabel} time. Roles with every permission receive them; no other role does.`,
    'People clock in as the worker their sign-in is linked to. Link sign-ins on the Staff page.',
  ];
}

/** Whether `to` bills or costs the time of a record for the first time. */
function newUseOfTime(
  from: TimeDesign,
  to: TimeDesign,
  entityId: string,
): boolean {
  // By identity: a change that takes one use off and adds another is new.
  const uses = (design: TimeDesign): readonly Row[] => [
    ...(design.operations ?? []).filter(
      (operation) =>
        (operation.timeClock as Row | undefined)?.operation === 'setRate' &&
        (operation.timeClock as Row).entityId === entityId,
    ),
    ...((design.documentGenerations ?? []) as readonly Row[]).filter(
      (generation) => {
        const made = generation.target as Row | undefined;
        return (
          generation.sourceEntityId === entityId &&
          made?.kind === 'bill' &&
          (made.lines as Row | undefined)?.kind === 'time'
        );
      },
    ),
  ];
  const before = new Set(uses(from).map((use) => use.operationId));
  return uses(to).some((use) => !before.has(use.operationId));
}
interface TimeDesign {
  readonly operations?: readonly Row[];
  readonly documentGenerations?: readonly object[] | undefined;
}

/**
 * COST-RATE-1: what an owner reads before something a rate may name goes away.
 * Rates are never told here, for who approves may have no right to them: only
 * what they are for, and what then becomes of the hours.
 */
export function rateAskLossSentences(from: unknown, to: unknown): string[] {
  const types = (from as { entities?: readonly Row[] }).entities ?? [];
  return types.flatMap(({ entityId: id, label: type }) => {
    const entityId = String(id);
    const was = rateAsksOf(from, entityId);
    if (!was?.length) return [];
    const now = new Set((rateAsksOf(to, entityId) ?? []).map(rateAskKey));
    const there = new Set(rateAskFields(to, entityId).map(rateAskKey));
    const asks = compiledRateAsks(from, { entityId, by: [...was] }).by;
    const named = (rows: typeof asks) =>
      rows.map(({ label }) => `“${label!}”`).join(' and ');
    const lost = asks.filter((one) => !there.has(rateAskKey(one)));
    const kept = asks.filter(
      (one) => there.has(rateAskKey(one)) && !now.has(rateAskKey(one)),
    );
    return [
      ...(lost.length
        ? [
            `Pay rates of ${String(type)} may name ${named(lost)}, which goes away. A rate that names it then fits no hour: hours that are not in the books yet go to the next closest rate, or are named as without one where there is none. Hours in the books stay as they are.`,
          ]
        : []),
      ...(kept.length
        ? [
            `No new pay rate of ${String(type)} can name ${named(kept)}. Rates that name it stay and go on counting; a closer one takes the place of one of them.`,
          ]
        : []),
    ];
  });
}

/** The change summary's time lines: new blocks, then changed rules. */
export function timeClockChangeSentences(
  from: TimeDesign & { timeClockRules?: unknown },
  to: TimeDesign &
    Omit<LineHoursSource, 'operations' | 'entities'> & {
      readonly entities: readonly Row[];
      timeClockRules?: unknown;
    },
): string[] {
  const out: string[] = [];
  // LINE-HOST-1: whose lines are clocked, and what their record then shows.
  const onLines = clockedLines(to);
  for (const operation of to.operations ?? []) {
    const binding = operation.timeClock as Row | undefined;
    if (
      binding?.operation !== 'clockIn' ||
      (from.operations ?? []).some(
        (o) => o.operationId === operation.operationId,
      )
    )
      continue;
    const entityId = String(binding.entityId);
    out.push(
      ...timeEntriesSentences(
        String(
          to.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
        ),
        binding.day === true,
      ),
    );
    const lines = onLines.find((one) => one.entityId === entityId);
    if (lines) out.push(...clockedLineSentences(lines));
  }
  for (const lines of onLines)
    if (newUseOfTime(from, to, lines.parent.entityId)) {
      const said = LINE_HOURS_SENTENCES.notBilled(
        lines.label,
        lines.parent.label,
      );
      if (!out.includes(said)) out.push(said);
    }
  const rules = TimeClockRulesSchema.safeParse(to.timeClockRules);
  if (
    rules.success &&
    canonicalize(to.timeClockRules) !==
      canonicalize(from.timeClockRules ?? null)
  )
    out.push(timeClockRulesSentence(rules.data));
  out.push(...rateAskLossSentences(from, to));
  return out;
}
