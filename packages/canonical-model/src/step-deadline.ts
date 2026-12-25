import { z } from 'zod';

import { clockStageOwners } from './clock-stages.js';
import { sourceTitleFieldId } from './due-again-title.js';

/**
 * FIRST-PAGE-1: by when a stage of a record must be done, as the company says
 * it: a date field of the record, or a number of days after the stage began.
 * One optional v6 key, `stepDeadlines`. What is late is worked out when
 * somebody looks; nothing is stored, sent or done by itself.
 */
export const STEP_DEADLINE_SURFACE_READER = 228;
export const MAX_STEP_DEADLINES = 128;
/** The longest time a stage may be given. */
export const MAX_STEP_DAYS = 366;

export const stepDeadlineSchemas = (id: z.ZodType<string>) => ({
  stepDeadlines: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        entityId: id,
        stateId: id,
        by: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('field'), fieldId: id }),
          z.strictObject({
            kind: z.literal('days'),
            count: z.int().min(0).max(MAX_STEP_DAYS),
          }),
          z.strictObject({
            kind: z.literal('workingDays'),
            count: z.int().min(1).max(MAX_STEP_DAYS),
            /** Monday (1) to Sunday (7), in order. */
            weekdays: z
              .array(z.int().min(1).max(7))
              .min(1)
              .max(7)
              .refine((days) =>
                days.every((day, at) => at === 0 || day > days[at - 1]!),
              ),
            /** Records of the company that each name a day, or a stretch of
             * days, on which it is closed. */
            closed: z
              .strictObject({
                entityId: id,
                fromFieldId: id,
                toFieldId: id.optional(),
              })
              .optional(),
          }),
        ]),
      }),
    )
    .min(1)
    .max(MAX_STEP_DEADLINES)
    .refine(
      (all) =>
        new Set(all.map((one) => `${one.entityId} ${one.stateId}`)).size ===
        all.length,
      'stepDeadlines: one entry for each stage',
    )
    .optional(),
});
export type StepDeadline = NonNullable<
  z.infer<ReturnType<typeof stepDeadlineSchemas>['stepDeadlines']>
>[number];

export interface BoundStepDeadline extends StepDeadline {
  readonly entityLabel: string;
  readonly stateLabel: string;
  readonly stateFieldId: string;
  readonly titleFieldId: string;
  readonly listQueryId: string;
  /** What the date it is due by is called. */
  readonly fieldLabel?: string;
  /** The list the closed days are read from. */
  readonly closedListQueryId?: string;
}

/** A plain sentence, and the record type it is about. */
export class StepDeadlineRefusal extends Error {
  constructor(
    message: string,
    readonly subject: string,
  ) {
    super(message);
  }
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export const stepDeadlinesOf = (def: unknown) =>
  rows(def, 'stepDeadlines') as unknown as readonly StepDeadline[];
export const declaresStepDeadlines = (def: unknown): boolean =>
  stepDeadlinesOf(def).length > 0;

/** The company's own list of a type that is not a line, or undefined. */
export function companyListOf(
  def: unknown,
  entityId: string,
): string | undefined {
  const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
  const line = rows(def, 'relations').some(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      ref(r.sourceEntity) === entityId,
  );
  if (!active(entity) || entity.companyOwnership !== 'entityOwned' || line)
    return undefined;
  const lists = rows(def, 'queries').filter(
    (q) =>
      active(q) &&
      q.queryType === 'list' &&
      q.tier === 'q0' &&
      !q.readModel &&
      !q.filter &&
      ref(q.sourceEntity) === entityId &&
      (q.legalEntityScope as Row | undefined)?.cardinality === 'exactlyOne',
  );
  const own = entityId.replace(':entity.', ':query.') + '_list';
  const found = lists.find((q) => q.queryId === own) ?? lists[0];
  return found && String(found.queryId);
}

/** A date field of a type, by its label; undefined for anything else. */
const dateField = (def: unknown, fieldId: string, entityId: string) => {
  const found = rows(def, 'fields').find(
    (f) =>
      f.fieldId === fieldId &&
      active(f) &&
      ref(f.entity) === entityId &&
      (f.fieldType as Row | undefined)?.kind === 'dateFieldType',
  );
  return found && String(found.label);
};

/**
 * The one check of the block. Customize apply and the compiler call it, so a
 * design is refused in the same words wherever it is written.
 */
export function bindStepDeadlines(def: unknown): readonly BoundStepDeadline[] {
  return stepDeadlinesOf(def).map((one) => {
    const no = (sentence: string): never => {
      throw new StepDeadlineRefusal(sentence, one.entityId);
    };
    const label = String(
      rows(def, 'entities').find((e) => e.entityId === one.entityId)?.label ??
        one.entityId,
    );
    const listQueryId = companyListOf(def, one.entityId);
    const titleFieldId = sourceTitleFieldId(rows(def, 'fields'), one.entityId);
    if (!listQueryId || !titleFieldId)
      return no(
        'Choose a record type that belongs to a company, has a name and its own list, and is not a line.',
      );
    const stages = clockStageOwners(def, one.entityId).find(
      (owner) => owner.entityId === one.entityId,
    );
    const stage = stages?.stages.find((s) => s.id === one.stateId);
    if (!stages || !stage) return no(`Choose a stage of ${label}.`);
    if (stage.over)
      return no(
        `At ${stage.label} the work on ${label} is over, so it cannot be late there. Choose a stage it goes on from.`,
      );
    const bound = {
      ...one,
      entityLabel: label,
      stateLabel: stage.label,
      stateFieldId: stages.stateFieldId,
      titleFieldId,
      listQueryId,
    };
    const { by } = one;
    if (by.kind === 'field') {
      const fieldLabel = dateField(def, by.fieldId, one.entityId);
      return fieldLabel === undefined
        ? no(`Choose a date of ${label}: the day ${stage.label} must be done.`)
        : { ...bound, fieldLabel };
    }
    if (by.kind === 'days' || !by.closed) return bound;
    const { closed } = by;
    const closedListQueryId = companyListOf(def, closed.entityId);
    if (
      !closedListQueryId ||
      dateField(def, closed.fromFieldId, closed.entityId) === undefined ||
      (closed.toFieldId !== undefined &&
        (closed.toFieldId === closed.fromFieldId ||
          dateField(def, closed.toFieldId, closed.entityId) === undefined))
    )
      return no(
        'Choose the closed days from a record type that belongs to a company and has its own list: the date a closed day begins, and another date of the same type for its last day, if it has one.',
      );
    return { ...bound, closedListQueryId };
  });
}

/** The first refusal of a definition, or null. */
export function stepDeadlineProblem(def: unknown): StepDeadlineRefusal | null {
  try {
    bindStepDeadlines(def);
    return null;
  } catch (error) {
    if (error instanceof StepDeadlineRefusal) return error;
    throw error;
  }
}

/** The resolved block of a pinned surface payload; empty when undeclared. */
export function boundStepDeadlines(
  surfacePayload: unknown,
): readonly BoundStepDeadline[] {
  return rows(
    surfacePayload,
    'stepDeadlines',
  ) as unknown as readonly BoundStepDeadline[];
}

const DAY = 86_400_000;
const number = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
const text = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** Whole calendar days from one day to another. */
export const daysBetween = (from: string, to: string): number =>
  number(to) - number(from);

/** One closed stretch; without a last day it is one day. */
export interface ClosedDays {
  readonly from: string;
  readonly to: string | null;
}
/** How far closed days are followed: beyond, no day can be told. */
const FARTHEST_DAY = 3660;

/**
 * The day a stage must be done by when it began on `began`: the count-th day
 * after it, or the count-th working day after it. Null when closed days leave
 * no such day within ten years.
 */
export function stepDueDay(
  began: string,
  by: Exclude<StepDeadline['by'], { kind: 'field' }>,
  closed: readonly ClosedDays[],
): string | null {
  const start = number(began);
  if (by.kind === 'days') return text(start + by.count);
  const spans = closed.map(({ from, to }) => {
    const ends = [number(from), number(to ?? from)];
    // Typed the wrong way round, both days and those between are still closed.
    return [Math.min(...ends), Math.max(...ends)] as const;
  });
  let left = by.count;
  for (let day = start + 1; day <= start + FARTHEST_DAY; day += 1) {
    // 1 January 1970 was a Thursday (4).
    const weekday = ((((day + 3) % 7) + 7) % 7) + 1;
    if (!by.weekdays.includes(weekday)) continue;
    if (spans.some(([from, to]) => day >= from && day <= to)) continue;
    left -= 1;
    if (left === 0) return text(day);
  }
  return null;
}

/** Why no day can be told: no date typed; no day it began; always closed. */
export type LateGap = 'noDate' | 'noBegin' | 'noDay';
export interface LateRow {
  readonly entityId: string;
  readonly entityLabel: string;
  readonly recordId: string;
  readonly title: string;
  readonly stage: string;
  /** The day it must be done by; null beside a gap. */
  readonly dueOn: string | null;
  /** Calendar days since then; 0 today; null beside a gap. */
  readonly daysLate: number | null;
  /** The day the stage began, where the rule counts from it. */
  readonly began: string | null;
  readonly gap: LateGap | null;
  /** What the date it lacks is called. */
  readonly fieldLabel?: string;
}
export type LateAnswer =
  | {
      readonly kind: 'late';
      readonly today: string;
      readonly company: string;
      readonly counts: {
        readonly late: number;
        readonly today: number;
        readonly unknown: number;
      };
      /** Oldest first. */
      readonly late: readonly LateRow[];
      readonly dueToday: readonly LateRow[];
      readonly unknown: readonly LateRow[];
      /** Rules left out: this person may not read all they rest on. */
      readonly withheld: number;
    }
  | { readonly kind: 'undeclared' | 'unavailable' | 'narrow' | 'failed' };
/** Rows shown of each part; the rest is counted. */
export const LATE_PAGE = 200;

/** The three parts, each in its order, from rows in any order. */
export function lateParts(all: readonly LateRow[]) {
  const by = (a: LateRow, b: LateRow) =>
    (a.dueOn ?? '').localeCompare(b.dueOn ?? '') ||
    a.title.localeCompare(b.title) ||
    a.recordId.localeCompare(b.recordId);
  const part = (keep: (row: LateRow) => boolean) => all.filter(keep).sort(by);
  return {
    late: part((row) => row.daysLate !== null && row.daysLate > 0),
    dueToday: part((row) => row.daysLate === 0),
    unknown: part((row) => row.gap !== null),
  };
}
