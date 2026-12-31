import { z } from 'zod';

import {
  registerEngineFactProvider,
  type EngineFactDeclaration,
} from './engine-facts.js';
import { lineParent } from './block-host.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * TIME-CLOCK slice 1 (`docs/design-notes/TIME-CLOCK.md` §5, §6): clock in and
 * clock out on a company-owned record type built in Customize. One block per
 * record type writes two capability operations that carry the `timeClock`
 * binding below; the tenant-wide rules ride the package as `timeClockRules`
 * and compile into the storage-target payload (confirm read A3), never into
 * a projection family of their own.
 */

/** The writer capability the Clock in and Clock out operations run on. */
export const TIME_CAPABILITY = 'northstar.time:capability.entries';
/** The read model of a record's Time list (a q2 copy of the record's get). */
export const TIME_ENTRIES_READ_CAPABILITY =
  'northstar.time:capability.entries-read';
/**
 * The Time list protocol. A read-model binding is a canonical id
 * (QueryReadModelSchema), so the design's `time.entries/v1` is spelled as a
 * protocol id, as the booking reads are.
 */
export const TIME_ENTRIES_READ_BINDING = 'northstar.time:protocol.entries_v1';
/** The binding version every time-clock operation carries. */
export const TIME_ENTRY_BINDING_VERSION = 'time.entry/v1' as const;

/**
 * Reader rung 104 (operation family). A runtime that cannot read the
 * `timeClock` binding would run a clock operation without its rules, so a
 * catalog that carries one is refused below it.
 */
export const TIME_CLOCK_OPERATION_READER = 104;
/**
 * Reader rung 104 (surface family). A composition that reads the viewer's
 * clock (`{source:'timeClock'}`) or names the viewer in a Task label needs a
 * renderer that resolves those on the server.
 */
export const TIME_CLOCK_SURFACE_READER = 104;

// The language schemas import this file, so it declares its own ID shape
// (as line-stock.ts does) instead of importing schemas.ts.
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/** CLOCK-FIX-1: the stages of one record type at which a clock may start. */
const clockStageRule = z.strictObject({
  /** The type people clock on, or the type whose line it is. */
  entityId: id,
  stateFieldId: id,
  stateIds: z.array(id).min(1).max(40),
});
export type ClockStageRule = z.infer<typeof clockStageRule>;

export type ClockOpenWork = NonNullable<TimeClockClockBinding['openWork']>;

/**
 * CLOCK-FIX-1: the block clocks a person's whole day, beside the clock on a
 * job. A day and a job may run at the same time, two of one sort never; a day
 * is never a job's hours, so nothing bills, costs or totals it. Every
 * operation of the block carries the mark, or none does.
 */
const dayMark = z.literal(true).optional();
/** TIME-RULES-1: what a company asks of clocked time (`clock-asks.ts`), only on
 * Clock in. Each choice stands by itself. */
const words = z.string().trim().min(1).max(80);
const wholeSeconds = z.int().min(36).max(86_400);
const clockAsks = z.strictObject({
  atEnd: z
    .array(
      z.strictObject({
        fieldId: id,
        kind: z.enum(['text', 'choice', 'photo']),
        /** Written by the compiler, never by an author: how the field is
         * called in this release, and its choices. */
        label: z.string().min(1).max(200).optional(),
        options: z
          .array(z.strictObject({ id, label: z.string().min(1).max(200) }))
          .max(500)
          .optional(),
      }),
    )
    .min(1)
    .max(6)
    .optional(),
  breaks: z
    .strictObject({
      /** What the company calls a break. */
      name: z.string().trim().min(1).max(24),
      /** People start and end one themselves. */
      pressed: z.literal(true).optional(),
      rule: z
        .strictObject({ afterSeconds: wholeSeconds, offSeconds: wholeSeconds })
        .optional(),
    })
    .optional(),
  /** A first clock of a day that starts later than this wall-clock time. */
  late: z
    .strictObject({
      after: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
      words,
    })
    .optional(),
  /** The hours of the record pass the hours planned in this field. */
  over: z.strictObject({ fieldId: id, words }).optional(),
  approve: z
    .strictObject({
      every: z.enum(['week', 'twoWeeks', 'month']),
      /** A day on which such a period begins. */
      from: z.iso.date(),
    })
    .optional(),
  /** Hours were approved here before; an approval can still be taken back. */
  wasApproved: z.literal(true).optional(),
});
export type ClockAsks = z.infer<typeof clockAsks>;
const clockBinding = z.strictObject({
  bindingVersion: z.literal(TIME_ENTRY_BINDING_VERSION),
  operation: z.enum(['clockIn', 'clockOut']),
  /** `ns:time.<own>`: the block, permanent. */
  blockId: id,
  /** The record type the block sits on. */
  entityId: id,
  /** The record type's read permission; clock in checks it in SQL (A2). */
  recordReadPermission: id,
  /** CLOCK-FIX-1: only on Clock in; absent, a clock starts at every stage
   * at which the work is not over (`overStagesOf`). */
  stages: z.array(clockStageRule).min(1).max(2).optional(),
  /** OPENED-FILLS-1: only on Clock in: the records that belong to this one by
   * `relationId` (its lines, or a type that links to it) and have a clock of
   * their own, and the stages in which one is open. While one is, a clock
   * starts on it and not on the record. */
  openWork: clockStageRule.extend({ relationId: id }).optional(),
  /** CLOCKS-1, only on Clock in of a type that belongs to another record: a
   * person may name work nobody wrote down yet. A record of this type is made
   * on that other one with the text, and the clock starts on it. */
  named: z
    .strictObject({
      relationId: id,
      parentEntityId: id,
      textFieldId: id,
      createOperationId: id,
    })
    .optional(),
  /** CLOCKS-1, only on Clock in of the day: the first clock of a day on any
   * job starts it, on a new record named after the person and the day. */
  startsWithJob: z
    .strictObject({ nameFieldId: id, createOperationId: id })
    .optional(),
  /** CLOCKS-1, only on Clock out of that day: what it does with a clock that
   * still runs on a job: ends it at the same moment, or asks first. */
  jobAtEnd: z.enum(['ends', 'asks']).optional(),
  asks: clockAsks.optional(),
  day: dayMark,
});
/**
 * LABOUR-COST-2: "Add a pay rate" of one time block. It appends one dated
 * rate line for a person (the worker record their sign-in is linked to) in
 * the record's company; it never changes a time entry or a record. The rate
 * read permission is the block's "See … pay rates", given by name only.
 */
const setRateBinding = z.strictObject({
  bindingVersion: z.literal(TIME_ENTRY_BINDING_VERSION),
  operation: z.literal('setRate'),
  blockId: id,
  entityId: id,
  recordReadPermission: id,
  /** Who may read rates and labour cost on this block's records. */
  rateReadPermission: id,
  /** The record type a rate's person is (the worker their sign-in links to). */
  workerEntityId: id,
  /** MADE-COST-1: a rate may also stand for work: what it can be for, beside
   * the person, who may then be left out (`rate-asks.ts`). Absent: only a
   * person has a rate. */
  by: z
    .array(
      z.strictObject({
        /** COST-RATE-1: a field of the record this link of the type leads to. */
        through: id.optional(),
        /** A field of the type, or a link from it. */
        fieldId: id,
        kind: z.enum(['choice', 'link', 'tick', 'text', 'number', 'day']),
        /** Of a link, and of anything one link away: as its Task calls it.
         * Else written by the compiler, with the options of a choice. */
        label: z.string().min(1).max(200).optional(),
        options: z
          .array(z.strictObject({ id, label: z.string().min(1).max(200) }))
          .max(500)
          .optional(),
        /** Written by the compiler: it leads to a record that stands for a
         * person, so a rate that names one is that person's. */
        person: z.literal(true).optional(),
        /** Written by the compiler for one link away: the right to read a
         * record of that type, which whoever adds the rate must hold. */
        readPermission: id.optional(),
      }),
    )
    .max(3)
    .optional(),
});
/**
 * CLOCK-FIX-1: "Correct time" of one time block: corrects, adds or removes an
 * entry of its records, each as a new revision with a reason. Its permission
 * is given by name only, and the owner's seat is no name: the operation leaves
 * that role out, so the owner names themselves like anybody else.
 */
const correctBinding = z.strictObject({
  bindingVersion: z.literal(TIME_ENTRY_BINDING_VERSION),
  operation: z.literal('correct'),
  blockId: id,
  entityId: id,
  recordReadPermission: id,
  /** Who puts time right must see it. */
  timeReadPermission: id,
  /** The record type sign-ins are linked to: whose time is added. */
  workerEntityId: id,
  day: dayMark,
});
export const TimeClockOperationBinding = z.discriminatedUnion('operation', [
  clockBinding,
  setRateBinding,
  correctBinding,
]);
export type TimeClockOperationBinding = z.infer<
  typeof TimeClockOperationBinding
>;
export type TimeClockClockBinding = z.infer<typeof clockBinding>;
export type TimeClockCorrectBinding = z.infer<typeof correctBinding>;
export type TimeClockSetRateBinding = z.infer<typeof setRateBinding>;

/**
 * Reader rung 142 (operation family): a runtime that cannot read `setRate`
 * would refuse the catalog, so a catalog that carries one names this floor.
 */
export const LABOUR_RATE_OPERATION_READER = 142;

/**
 * The business's rules (§5.2). The schema names every value the design
 * plans; the compiler admits only what the slices on `main` implement.
 */
export const TimeClockRulesSchema = z.strictObject({
  revision: id,
  overlap: z.enum(['refuse', 'switch', 'allow']),
  flagOpenAfterHours: z.int().min(1).max(24),
  selfCorrect: z.enum(['none', 'ownOpenEnd', 'ownUnapproved']),
});
export type TimeClockRules = z.infer<typeof TimeClockRulesSchema>;

/**
 * T7, the time-clock composition value: the viewer's own clock, resolved on
 * the server for the viewer and never supplied by a client. Generic: any
 * Task on a record type with a time block may read "is the viewer clocked in
 * here" (WORK-LOG reuses it).
 */
export const TIME_CLOCK_VALUE_FIELDS = [
  'myName',
  'myOpenEntryId',
  'myOpenRevision',
  'myOpenSince',
  'myOpenElsewhere',
  'myOpenElsewhereStale',
  /** TIME-RULES-1: since when the viewer is on a break here. */
  'myBreakSince',
] as const;
export type TimeClockValueField = (typeof TIME_CLOCK_VALUE_FIELDS)[number];
/** The one label token a Task may carry: the viewer's own name. */
export const TIME_CLOCK_NAME_TOKEN = '{timeClock.myName}';

/** The slice-1 refusal sentences (§5.2, confirm read A5). */
export const TIME_CLOCK_COMPILER_SENTENCES = {
  rulesMissing: 'Time rules are missing. Add them in Customize.',
  overlap: 'Moving people between jobs is not available yet.',
  selfCorrect: 'Correcting your own time is not available yet.',
  block:
    'Time entries need one Clock in and one Clock out on one company-owned record type you built.',
  rates:
    'Pay rates need one Add a pay rate on a record type with time entries, under add and read permissions given by name only.',
  entries: 'The Time list of a record type must be the one Customize wrote.',
  day: 'A clock for the whole day stands on a record type of its own, not on lines, and has no pay rates: the day is never the hours of a job.',
  correct:
    'Correct time needs one operation on a record type with time entries, under a permission of its own that is given by name only, and never through the owner’s seat.',
} as const;

type Row = Record<string, unknown>;
const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const target = (value: unknown): string | undefined =>
  record(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;

/**
 * Any operation of a definition or catalog that carries the binding. A
 * retired one is still strict-parsed by a preceding reader, so it counts.
 */
export function hasTimeClock(value: unknown): boolean {
  return rows(value, 'operations').some((operation) =>
    Object.hasOwn(operation, 'timeClock'),
  );
}

/** The active operations that carry the binding, parsed. */
export function timeClockBindings(
  value: unknown,
): readonly { operationId: string; binding: TimeClockOperationBinding }[] {
  return rows(value, 'operations').flatMap((operation) =>
    Object.hasOwn(operation, 'timeClock') && operation.lifecycle !== 'retired'
      ? [
          {
            operationId: String(operation.operationId),
            binding: TimeClockOperationBinding.parse(operation.timeClock),
          },
        ]
      : [],
  );
}

/** The record types whose clock is a person's whole day. */
export const dayClockEntities = (value: unknown): ReadonlySet<string> =>
  new Set(
    timeClockBindings(value).flatMap(({ binding }) =>
      'day' in binding && binding.day ? [binding.entityId] : [],
    ),
  );

/** The record types whose clocked time is work on that record. */
export const jobTimeEntities = (value: unknown): ReadonlySet<string> => {
  const days = dayClockEntities(value);
  return new Set([...timeClockEntities(value)].filter((id) => !days.has(id)));
};

/** The record types that carry an active time block. */
export function timeClockEntities(value: unknown): ReadonlySet<string> {
  return new Set(
    rows(value, 'operations').flatMap((operation) => {
      if (
        !Object.hasOwn(operation, 'timeClock') ||
        operation.lifecycle === 'retired'
      )
        return [];
      const parsed = TimeClockOperationBinding.safeParse(operation.timeClock);
      return parsed.success ? [parsed.data.entityId] : [];
    }),
  );
}

// ---- The clock says that somebody clocked in or out (HAPPENED-1) ----

/**
 * An entry's state as an engine fact (ADR-0073 A1). `time_apply` names each
 * change (migration 0256_time_clock_facts.sql): one occurrence per entry and
 * revision, owned by the record the person clocked on. A new entry is itself a
 * change, from "Not started", because clocking in is something a person does;
 * no trigger can wait for "Not started".
 */
export const TIME_CLOCK_STATE_FACT = 'northstar.time:fact.clock-state';
export const TIME_CLOCK_ENTRY_SUBJECT = 'northstar.time:entity.entry';
export const TIME_CLOCK_VALUES = Object.freeze({
  notStarted: 'northstar.time:value.not-started',
  clockedIn: 'northstar.time:value.clocked-in',
  clockedOut: 'northstar.time:value.clocked-out',
});

/** One clock fact per record type whose people clock in and out. */
export function timeClockEngineFacts(
  value: unknown,
): readonly EngineFactDeclaration[] {
  const owners = new Set(
    timeClockBindings(value).flatMap(({ binding }) =>
      binding.operation === 'clockIn' ? [binding.entityId] : [],
    ),
  );
  const { notStarted, clockedIn, clockedOut } = TIME_CLOCK_VALUES;
  return [...owners].sort().map((ownerTypeId) => ({
    factId: TIME_CLOCK_STATE_FACT,
    subjectId: TIME_CLOCK_ENTRY_SUBJECT,
    ownerTypeId,
    values: [
      { valueId: notStarted, label: 'Not started' },
      { valueId: clockedIn, label: 'Clocked in' },
      { valueId: clockedOut, label: 'Clocked out' },
    ],
    moves: [
      { from: notStarted, to: clockedIn, via: 'command' as const },
      { from: clockedIn, to: clockedOut, via: 'command' as const },
    ],
  }));
}

registerEngineFactProvider({
  provider: 'northstar.time',
  declarations: timeClockEngineFacts,
});

/** TIME-RULES-1: surface family; an older renderer does not know the break. */
export const CLOCK_BREAK_SURFACE_READER = 287;
/** Whether a Task asks whether the viewer is on a break. */
export const readsClockBreak = (composition: unknown): boolean =>
  rows(composition, 'actions').some((action) =>
    rows(action, 'conditions').some(
      ({ value }) => record(value) && value.field === 'myBreakSince',
    ),
  );

/** Whether a composition value or Task label reads the viewer's clock. */
export function readsTimeClock(composition: unknown): boolean {
  return rows(composition, 'actions').some(
    (action) =>
      (typeof action.label === 'string' &&
        action.label.includes('{timeClock.')) ||
      [
        ...rows(action, 'conditions').map((c) => c.value),
        ...rows(action, 'steps').flatMap((step) =>
          rows(step, 'bindings').map((b) => b.value),
        ),
      ].some((value) => record(value) && value.source === 'timeClock'),
  );
}

export interface TimeClockProblem {
  readonly subject: string;
  readonly rule: string;
}

/**
 * The declaration check the compiler runs (and release load may repeat): the
 * rules a release carries, the blocks and their Time list reads. Null when
 * the release declares nothing of time, or declares it well.
 */
export function timeClockDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): TimeClockProblem | null {
  if (pkg.languageVersion !== 'v6') return null;
  const rules = pkg.timeClockRules;
  const operations = pkg.operations.filter(
    (op) => op.lifecycle === 'active' && Object.hasOwn(op, 'timeClock'),
  );
  const fail = (subject: string, rule: string) => ({ subject, rule });
  if (rules) {
    if (rules.overlap !== 'refuse')
      return fail(rules.revision, TIME_CLOCK_COMPILER_SENTENCES.overlap);
    if (rules.selfCorrect !== 'none')
      return fail(rules.revision, TIME_CLOCK_COMPILER_SENTENCES.selfCorrect);
  }
  const entriesProblem = timeEntriesReadProblem(pkg);
  if (entriesProblem) return entriesProblem;
  if (!operations.length) return null;
  if (!rules)
    return fail(
      operations[0]!.operationId,
      TIME_CLOCK_COMPILER_SENTENCES.rulesMissing,
    );
  const requirement = pkg.capabilityRequirements.find(
    (c) => c.capabilityId === TIME_CAPABILITY,
  );
  if (
    !requirement ||
    requirement.lifecycle !== 'active' ||
    requirement.supportStatus !== 'supported' ||
    requirement.capabilityVersion !== 1 ||
    !requirement.declaredEffects.includes('recordMutation')
  )
    return fail(TIME_CAPABILITY, TIME_CLOCK_COMPILER_SENTENCES.block);
  const blocks = new Map<
    string,
    Record<TimeClockOperationBinding['operation'], number> & {
      entityId: string;
      day: boolean;
    }
  >();
  for (const op of operations) {
    const block = TIME_CLOCK_COMPILER_SENTENCES.block;
    const parsed = TimeClockOperationBinding.safeParse(
      (op as { timeClock?: unknown }).timeClock,
    );
    if (!parsed.success) return fail(op.operationId, block);
    const b = parsed.data;
    const entity = pkg.entities.find(
      (e) => e.entityId === b.entityId && e.lifecycle === 'active',
    );
    const readBack = pkg.queries.find(
      (q) => q.queryId === op.readBack.targetId,
    );
    if (
      op.effect.kind !== 'registeredCapabilityEffect' ||
      op.effect.capability.targetId !== TIME_CAPABILITY ||
      op.tier !== 'o1' ||
      op.confirmation !== 'none' ||
      !entity ||
      !('companyOwnership' in entity) ||
      entity.companyOwnership !== 'entityOwned' ||
      readBack?.sourceEntity.targetId !== b.entityId ||
      !pkg.permissions.some(
        (p) =>
          p.permissionId === b.recordReadPermission &&
          p.lifecycle === 'active' &&
          p.action === 'read' &&
          p.resource.targetId === b.entityId,
      ) ||
      !pkg.permissions.some(
        (p) =>
          p.permissionId === op.permission.targetId &&
          p.lifecycle === 'active' &&
          p.resource.targetId === b.entityId,
      )
    )
      return fail(op.operationId, block);
    const seen = blocks.get(b.blockId) ?? {
      entityId: b.entityId,
      day: 'day' in b && b.day === true,
      clockIn: 0,
      clockOut: 0,
      setRate: 0,
      correct: 0,
    };
    if (seen.entityId !== b.entityId) return fail(b.blockId, block);
    // One sort for the whole block; a day has no pay rates and is no line.
    if (
      seen.day !== ('day' in b && b.day === true) ||
      (seen.day && lineParent(pkg as never, b.entityId))
    )
      return fail(op.operationId, TIME_CLOCK_COMPILER_SENTENCES.day);
    if (b.operation === 'setRate') {
      const rateProblem = setRateProblem(pkg, op, b);
      if (rateProblem) return fail(op.operationId, rateProblem);
    }
    if (b.operation === 'correct' && !correctionHolds(pkg, op, b))
      return fail(op.operationId, TIME_CLOCK_COMPILER_SENTENCES.correct);
    seen[b.operation] += 1;
    blocks.set(b.blockId, seen);
  }
  const perEntity = new Set<string>();
  for (const [blockId, seen] of blocks) {
    if (
      seen.clockIn !== 1 ||
      seen.clockOut !== 1 ||
      perEntity.has(seen.entityId)
    )
      return fail(blockId, TIME_CLOCK_COMPILER_SENTENCES.block);
    if (seen.setRate > 1)
      return fail(blockId, TIME_CLOCK_COMPILER_SENTENCES.rates);
    if (seen.correct > 1)
      return fail(blockId, TIME_CLOCK_COMPILER_SENTENCES.correct);
    perEntity.add(seen.entityId);
  }
  return null;
}

/**
 * LABOUR-COST-2: a rate operation's add permission and the rate read are
 * permissions of the block's record type, distinct from every other
 * permission of it, and BOTH given by name only, so no role with all
 * permissions holds either (the brief's rule; owner seat and naming roles
 * only). The person is an active record type.
 */
function setRateProblem(
  pkg: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >,
  op: { readonly permission: { readonly targetId: string } },
  b: TimeClockSetRateBinding,
): string | null {
  const byName = (permissionId: string, action?: string) =>
    pkg.permissions.some(
      (p) =>
        p.permissionId === permissionId &&
        p.lifecycle === 'active' &&
        p.resource.targetId === b.entityId &&
        (action === undefined || p.action === action) &&
        (p as { byNameOnly?: unknown }).byNameOnly === true,
    );
  if (
    !byName(b.rateReadPermission, 'read') ||
    !byName(op.permission.targetId) ||
    op.permission.targetId === b.rateReadPermission ||
    b.rateReadPermission === b.recordReadPermission ||
    !pkg.entities.some(
      (e) => e.entityId === b.workerEntityId && e.lifecycle === 'active',
    )
  )
    return TIME_CLOCK_COMPILER_SENTENCES.rates;
  return null;
}

/** The role key of the owner's seat, which holds every permission. */
export const OWNER_SEAT_ROLE = 'staff-owner';
/**
 * CLOCK-FIX-1: nobody holds Correct time without being named for it. Its
 * permission is its own and given by name only, so no role with every
 * permission holds it, and the operation leaves the owner's seat out.
 */
function correctionHolds(
  pkg: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >,
  op: {
    readonly operationId: string;
    readonly permission: { readonly targetId: string };
  },
  b: TimeClockCorrectBinding,
): boolean {
  const own = op.permission.targetId;
  return (
    pkg.permissions.some(
      (p) =>
        (p as { byNameOnly?: unknown }).byNameOnly === true &&
        p.permissionId === own,
    ) &&
    !pkg.operations.some(
      (other) =>
        other.operationId !== op.operationId &&
        other.permission.targetId === own,
    ) &&
    pkg.queries.some(
      (q) =>
        isTimeEntriesRead(q) &&
        q.sourceEntity.targetId === b.entityId &&
        q.permission.targetId === b.timeReadPermission,
    ) &&
    (pkg.operationRoleNarrowings ?? []).some(
      (one) =>
        one.operationId === op.operationId && one.roleKey === OWNER_SEAT_ROLE,
    ) &&
    pkg.entities.some(
      (e) => e.entityId === b.workerEntityId && e.lifecycle === 'active',
    )
  );
}

/**
 * LABOUR-COST-2: the pay rates of a record type's time block, from the
 * package itself (its active Add a pay rate). `null` when it has none. The
 * permission the SQL checks comes from here, in the compiled release, never
 * from a request.
 */
export function labourRateRead(
  pkg: { readonly operations: readonly unknown[] },
  entityId: string,
): {
  readonly blockId: string;
  readonly operationId: string;
  readonly rateReadPermission: string;
  readonly workerEntityId: string;
} | null {
  for (const operation of rows({ operations: pkg.operations }, 'operations')) {
    if (operation.lifecycle === 'retired') continue;
    const parsed = TimeClockOperationBinding.safeParse(operation.timeClock);
    if (
      parsed.success &&
      parsed.data.operation === 'setRate' &&
      parsed.data.entityId === entityId
    )
      return Object.freeze({
        blockId: parsed.data.blockId,
        operationId: String(operation.operationId),
        rateReadPermission: parsed.data.rateReadPermission,
        workerEntityId: parsed.data.workerEntityId,
      });
  }
  return null;
}

/**
 * The pay-rate permissions of a definition: the rate read and the add
 * permission of every Add a pay rate. Each stands on its own: holding one
 * says nothing about reading the record type.
 */
export function payRatePermissionIds(value: unknown): ReadonlySet<string> {
  return new Set(
    rows(value, 'operations').flatMap((operation) =>
      record(operation.timeClock) && operation.timeClock.operation === 'setRate'
        ? [
            String(operation.timeClock.rateReadPermission),
            ...(record(operation.permission)
              ? [String(operation.permission.targetId)]
              : []),
          ]
        : [],
    ),
  );
}

/** Whether a definition or catalog carries an Add a pay rate. */
export function hasLabourRates(value: unknown): boolean {
  return rows(value, 'operations').some(
    (operation) =>
      record(operation.timeClock) &&
      operation.timeClock.operation === 'setRate',
  );
}

/** Whether a query is a Time list read (the q2 the block mints). */
export function isTimeEntriesRead(query: unknown): boolean {
  return (
    record(query) &&
    record(query.readModel) &&
    target(query.readModel.capability) === TIME_ENTRIES_READ_CAPABILITY
  );
}

/**
 * A Time list read is a q2 get over the record's own q0 get (its owner),
 * under its own read permission on the record type, and returns one
 * `entries` figure (as the bookings read does).
 */
function timeEntriesReadProblem(
  pkg: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >,
): TimeClockProblem | null {
  for (const query of pkg.queries) {
    if (!isTimeEntriesRead(query) || !('readModel' in query)) continue;
    const model = query.readModel!;
    const owner = pkg.queries.find(
      (q) => q.queryId === model.queries.owner?.targetId,
    );
    if (
      model.binding !== TIME_ENTRIES_READ_BINDING ||
      Object.keys(model.resultFields).length !== 1 ||
      !model.resultFields.entries ||
      Object.keys(model.queries).length !== 1 ||
      query.queryType !== 'get' ||
      query.tier !== 'q2' ||
      query.lifecycle !== 'active' ||
      !owner ||
      owner.queryType !== 'get' ||
      owner.tier !== 'q0' ||
      owner.lifecycle !== 'active' ||
      ('readModel' in owner && owner.readModel) ||
      owner.sourceEntity.targetId !== query.sourceEntity.targetId ||
      owner.permission.targetId === query.permission.targetId ||
      !pkg.permissions.some(
        (p) =>
          p.permissionId === query.permission.targetId &&
          p.action === 'read' &&
          p.resource.targetId === query.sourceEntity.targetId &&
          p.lifecycle === 'active',
      ) ||
      !pkg.capabilityRequirements.some(
        (c) =>
          c.capabilityId === TIME_ENTRIES_READ_CAPABILITY &&
          c.capabilityVersion === 1 &&
          c.lifecycle === 'active' &&
          c.supportStatus === 'supported' &&
          c.declaredEffects.includes('read'),
      )
    )
      return {
        subject: query.queryId,
        rule: TIME_CLOCK_COMPILER_SENTENCES.entries,
      };
  }
  return null;
}
