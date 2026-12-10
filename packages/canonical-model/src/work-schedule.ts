import { z } from 'zod';

import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * SHIFTS slice 1 (`docs/design-notes/SHIFTS.md` §4.1, §4.2, §5 M1, §6, with
 * the design read's A9-A11): shift patterns as a release member and work
 * schedules on a worker-like record type built in Customize.
 *
 * - `shiftPatterns` is a package member (one entry per `declareShiftPattern`),
 *   copied into the storage payload so the writer freezes the pattern's
 *   choices into the schedule row it writes (door 4).
 * - A schedule block mints four capability operations carrying the
 *   `workSchedule` binding below, the record's Shifts read and its Tasks.
 *
 * This file is the contract the writer (`0138_work_schedules.sql`), the
 * provider, the compiler, Customize and the web renderer share.
 */

/** The writer capability the four schedule operations run on. */
export const SCHEDULE_CAPABILITY = 'northstar.schedule:capability.work';
/** The read model of a record's shifts (a q2 copy of the record's get). */
export const SCHEDULE_READ_CAPABILITY =
  'northstar.schedule:capability.shifts-read';
/** A read-model binding is a canonical id, so `schedule.shifts/v1` is spelled so. */
export const SCHEDULE_READ_BINDING = 'northstar.schedule:protocol.shifts_v1';
/** The binding version every schedule operation carries. */
export const SCHEDULE_BINDING_VERSION = 'schedule.work/v1' as const;

/** Reader rung 106 (operation family): a runtime below it would run a schedule command without its binding. */
export const SCHEDULE_OPERATION_READER = 106;

const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/** A local wall time, "06:00". */
export const WALL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;
const wall = z.string().regex(WALL_TIME);

export const ShiftPatternShift = z.strictObject({
  /** Day of the cycle, 1..cycleDays. */
  day: z.int().min(1).max(56),
  start: wall,
  /** `end <= start` means it ends the next civil day; equal means 24 hours. */
  end: wall,
  label: z.string().trim().min(1).max(40).optional(),
  /** Planned; paid rests are not modelled. */
  unpaidBreakMinutes: z.int().min(0).max(120),
});
export type ShiftPatternShift = z.infer<typeof ShiftPatternShift>;

export const ShiftPatternChoices = z.strictObject({
  label: z.string().trim().min(1).max(60),
  /** 7 weekly (day 1 is Monday); 14 a two-week rotation; 8 for 4-on/4-off. */
  cycleDays: z.int().min(1).max(56),
  shifts: z.array(ShiftPatternShift).min(1).max(112),
});
export type ShiftPatternChoices = z.infer<typeof ShiftPatternChoices>;

/**
 * One declared pattern in the release. A retired pattern keeps its last
 * choices (existing schedules keep their frozen copy) and is refused for a
 * new schedule (`schedule.patternRetired`).
 */
export const ShiftPatternDeclaration = ShiftPatternChoices.extend({
  patternId: id,
  revision: id,
  retired: z.boolean(),
});
export type ShiftPatternDeclaration = z.infer<typeof ShiftPatternDeclaration>;
export const ShiftPatternsSchema = z.array(ShiftPatternDeclaration).max(64);

const minutes = (wallTime: string) =>
  Number(wallTime.slice(0, 2)) * 60 + Number(wallTime.slice(3, 5));
/** A shift's length in wall minutes (the stored instants decide real length). */
export function shiftWallMinutes(
  shift: Pick<ShiftPatternShift, 'start' | 'end'>,
) {
  const start = minutes(shift.start);
  const end = minutes(shift.end);
  return end > start ? end - start : end + 1440 - start;
}
const named = (shift: ShiftPatternShift) =>
  `Day ${String(shift.day)} ${shift.label ?? shift.start}`;

/**
 * The compile refusals of §4.1 with the design read's A9 wrap check, as one
 * plain sentence, or null. Shifts are laid on the cycle's minute line; the
 * last day's night that runs into day 1 of the next cycle is checked too.
 */
export function shiftPatternProblem(
  choices: ShiftPatternChoices,
): string | null {
  const total = choices.cycleDays * 1440;
  const spans: { shift: ShiftPatternShift; from: number; to: number }[] = [];
  for (const shift of choices.shifts) {
    if (shift.day > choices.cycleDays)
      return `Day ${String(shift.day)} is past the end of a ${String(choices.cycleDays)}-day cycle.`;
    const length = shiftWallMinutes(shift);
    if (length < 15) return `${named(shift)} is shorter than 15 minutes.`;
    if (shift.unpaidBreakMinutes >= length)
      return `The unpaid break of ${named(shift)} is as long as the shift.`;
    const from = (shift.day - 1) * 1440 + minutes(shift.start);
    spans.push({ shift, from, to: from + length });
  }
  for (let i = 0; i < spans.length; i += 1)
    for (let j = i + 1; j < spans.length; j += 1) {
      const a = spans[i]!;
      const b = spans[j]!;
      for (const shift of [-total, 0, total])
        if (a.from < b.to + shift && b.from + shift < a.to)
          return `${named(a.shift)} overlaps ${named(b.shift)}.`;
    }
  return null;
}

/** The plain preview line of a pattern (§4.1). */
export function shiftPatternPreview(choices: ShiftPatternChoices): string {
  const paid = choices.shifts.reduce(
    (sum, s) => sum + shiftWallMinutes(s) - s.unpaidBreakMinutes,
    0,
  );
  const hours = (paid / 60).toFixed(2);
  const per =
    choices.cycleDays === 7
      ? 'a week'
      : `per ${String(choices.cycleDays)}-day cycle`;
  const lines = choices.shifts
    .map(
      (s) =>
        `day ${String(s.day)} ${s.start}–${s.end}${s.unpaidBreakMinutes ? `, ${String(s.unpaidBreakMinutes)} minutes unpaid` : ''}`,
    )
    .join('; ');
  return `${choices.label}: ${lines} (${hours} paid hours ${per}).`;
}

export const WorkScheduleOperationBinding = z.strictObject({
  bindingVersion: z.literal(SCHEDULE_BINDING_VERSION),
  operation: z.enum([
    'setSchedule',
    'endSchedule',
    'addException',
    'voidException',
  ]),
  /** `ns:schedule.<own>`: the block, permanent. */
  blockId: id,
  /** The worker-like record type the block sits on. */
  entityId: id,
  /** Its stored to-one link to the workers (the account link target): My shifts. */
  workerRelationId: id,
  /** The record type's read permission; every command checks it in SQL. */
  recordReadPermission: id,
  /** The Shifts read permission (labels and reasons, A11). */
  shiftsReadPermission: id,
  /** The section's heading as the owner wrote it. */
  sectionLabel: z.string().min(1).max(40),
});
export type WorkScheduleOperationBinding = z.infer<
  typeof WorkScheduleOperationBinding
>;

/** One schedule as the Shifts read returns it. */
export interface ScheduleReadRow {
  scheduleId: string;
  revision: number;
  patternLabel: string;
  effectiveFrom: string;
  /**
   * Exclusive end date, or null while open-ended. An active schedule set
   * before the worker's next one ends where that one starts; a withdrawn one
   * (ended before it started) has an empty range.
   */
  effectiveTo: string | null;
  cycleStart: string;
  state: 'active' | 'ended' | 'withdrawn';
}
/** One shift change (exception) as the Shifts read returns it. */
export interface ScheduleChangeRow {
  exceptionId: string;
  civilDate: string;
  kind: 'extra' | 'off' | 'replace';
  start: string | null;
  end: string | null;
  unpaidBreakMinutes: number;
  reason: string;
}
/** One resolved shift of the coming days, local text in the calendar's zone. */
export interface ScheduleShiftRow {
  civilDate: string;
  startAt: string;
  endAt: string;
  /** "Mon 7 Dec 06:00–16:30". */
  text: string;
  label: string | null;
  source: 'pattern' | 'extra' | 'replace';
  unpaidBreakMinutes: number;
}
export interface ScheduleReadView {
  schedules: ScheduleReadRow[];
  changes: ScheduleChangeRow[];
  shifts: ScheduleShiftRow[];
}

/** The slice-1 compiler sentences. */
export const SCHEDULE_COMPILER_SENTENCES = {
  block:
    'Shifts need one schedule block on a worker record type you built, with its four actions.',
  pattern: 'A shift pattern of this release is not valid.',
  shifts: 'The Shifts list of a record type must be the one Customize wrote.',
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

/** Any operation of a definition or catalog that carries the binding. */
export function hasWorkSchedule(value: unknown): boolean {
  return rows(value, 'operations').some((operation) =>
    Object.hasOwn(operation, 'workSchedule'),
  );
}

/** Whether a query is the Shifts read the block mints. */
export function isScheduleRead(query: unknown): boolean {
  return (
    record(query) &&
    record(query.readModel) &&
    target(query.readModel.capability) === SCHEDULE_READ_CAPABILITY
  );
}

export interface WorkScheduleProblem {
  readonly subject: string;
  readonly rule: string;
}

const OPERATIONS = [
  'setSchedule',
  'endSchedule',
  'addException',
  'voidException',
] as const;

/**
 * The declaration check the compiler runs: every pattern is valid and named
 * once; every active schedule operation is well-formed; one block per record
 * type with each of the four commands once, on a Customize-built record type
 * with a to-one link to the workers, under its own Shifts read. Null when the
 * release declares neither, or declares them well.
 */
export function workScheduleDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): WorkScheduleProblem | null {
  if (pkg.languageVersion !== 'v6') return null;
  const fail = (subject: string, rule: string): WorkScheduleProblem => ({
    subject,
    rule,
  });
  const patterns = pkg.shiftPatterns ?? [];
  const seenPatterns = new Set<string>();
  for (const pattern of patterns) {
    const problem = shiftPatternProblem(pattern);
    if (problem || seenPatterns.has(pattern.patternId))
      return fail(
        pattern.patternId,
        problem ?? SCHEDULE_COMPILER_SENTENCES.pattern,
      );
    seenPatterns.add(pattern.patternId);
  }
  const readProblem = scheduleReadProblem(pkg);
  if (readProblem) return readProblem;
  const operations = pkg.operations.filter(
    (op) => op.lifecycle === 'active' && Object.hasOwn(op, 'workSchedule'),
  );
  if (!operations.length) return null;
  const requirement = pkg.capabilityRequirements.find(
    (c) => c.capabilityId === SCHEDULE_CAPABILITY,
  );
  if (
    !requirement ||
    requirement.lifecycle !== 'active' ||
    requirement.supportStatus !== 'supported' ||
    requirement.capabilityVersion !== 1 ||
    !requirement.declaredEffects.includes('recordMutation')
  )
    return fail(SCHEDULE_CAPABILITY, SCHEDULE_COMPILER_SENTENCES.block);
  const blocks = new Map<
    string,
    { binding: WorkScheduleOperationBinding; commands: string[] }
  >();
  for (const op of operations) {
    const parsed = WorkScheduleOperationBinding.safeParse(
      (op as { workSchedule?: unknown }).workSchedule,
    );
    if (!parsed.success)
      return fail(op.operationId, SCHEDULE_COMPILER_SENTENCES.block);
    const b = parsed.data;
    const entity = pkg.entities.find(
      (e) => e.entityId === b.entityId && e.lifecycle === 'active',
    );
    const relation = pkg.relations.find(
      (r) => r.relationId === b.workerRelationId && r.lifecycle === 'active',
    );
    const workers = relation
      ? pkg.entities.find((e) => e.entityId === relation.targetEntity.targetId)
      : undefined;
    const readBack = pkg.queries.find(
      (q) => q.queryId === op.readBack.targetId,
    );
    const permitted = (permissionId: string) =>
      pkg.permissions.some(
        (p) =>
          p.permissionId === permissionId &&
          p.lifecycle === 'active' &&
          p.resource.targetId === b.entityId,
      );
    if (
      op.effect.kind !== 'registeredCapabilityEffect' ||
      op.effect.capability.targetId !== SCHEDULE_CAPABILITY ||
      op.tier !== 'o1' ||
      op.confirmation !== 'none' ||
      !entity ||
      !relation ||
      relation.sourceEntity.targetId !== b.entityId ||
      relation.cardinality !== 'manyToOne' ||
      !workers ||
      !('accountLinkTarget' in workers && workers.accountLinkTarget) ||
      readBack?.sourceEntity.targetId !== b.entityId ||
      !pkg.queries.some(
        (q) =>
          isScheduleRead(q) &&
          q.lifecycle === 'active' &&
          q.sourceEntity.targetId === b.entityId &&
          q.permission.targetId === b.shiftsReadPermission,
      ) ||
      !permitted(b.recordReadPermission) ||
      !permitted(b.shiftsReadPermission) ||
      !permitted(op.permission.targetId)
    )
      return fail(op.operationId, SCHEDULE_COMPILER_SENTENCES.block);
    const seen = blocks.get(b.blockId) ?? { binding: b, commands: [] };
    const shared = (x: WorkScheduleOperationBinding) =>
      JSON.stringify({ ...x, operation: null });
    if (shared(b) !== shared(seen.binding))
      return fail(b.blockId, SCHEDULE_COMPILER_SENTENCES.block);
    seen.commands.push(b.operation);
    blocks.set(b.blockId, seen);
  }
  const perEntity = new Set<string>();
  for (const [blockId, seen] of blocks) {
    if (
      seen.commands.length !== OPERATIONS.length ||
      OPERATIONS.some((name) => !seen.commands.includes(name)) ||
      perEntity.has(seen.binding.entityId)
    )
      return fail(blockId, SCHEDULE_COMPILER_SENTENCES.block);
    perEntity.add(seen.binding.entityId);
  }
  return null;
}

/**
 * The Shifts read is a q2 get over the record's own q0 get, under its own read
 * permission, returning one `shifts` figure (as the work log does).
 */
function scheduleReadProblem(
  pkg: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >,
): WorkScheduleProblem | null {
  for (const query of pkg.queries) {
    if (!isScheduleRead(query) || !('readModel' in query)) continue;
    const model = query.readModel!;
    const owner = pkg.queries.find(
      (q) => q.queryId === model.queries.owner?.targetId,
    );
    if (
      model.binding !== SCHEDULE_READ_BINDING ||
      Object.keys(model.resultFields).length !== 1 ||
      !model.resultFields.shifts ||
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
          c.capabilityId === SCHEDULE_READ_CAPABILITY &&
          c.capabilityVersion === 1 &&
          c.lifecycle === 'active' &&
          c.supportStatus === 'supported' &&
          c.declaredEffects.includes('read'),
      )
    )
      return {
        subject: query.queryId,
        rule: SCHEDULE_COMPILER_SENTENCES.shifts,
      };
  }
  return null;
}

/**
 * The storage payload's `shiftPatterns` member: an exact copy of the
 * package's patterns, sorted by id. Both the compiler and release admission
 * derive it from the stored definition; no patterns, no member.
 */
export function compileShiftPatterns(
  revision: VersionedNormalizedApplicationPackage,
): ShiftPatternDeclaration[] | undefined {
  if (revision.languageVersion !== 'v6' || !revision.shiftPatterns?.length)
    return undefined;
  return [...revision.shiftPatterns]
    .map((p) => ShiftPatternDeclaration.parse(p))
    .sort((a, b) =>
      a.patternId < b.patternId ? -1 : a.patternId > b.patternId ? 1 : 0,
    );
}
