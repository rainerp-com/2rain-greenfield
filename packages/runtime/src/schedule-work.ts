/**
 * SCHED-2a (docs/design-notes/SCHEDULER-SHARED.md §2.2, §5; design read
 * amendments 13, 16, 22, 23, 25): one pass of the shared scheduler over a port.
 *
 * TypeScript computes every occurrence key and instant through the §2.1
 * `calendarRecurrence` signature (SCHED-1); SQL stores them and checks only that
 * keys increase. A pass is bounded by occurrence count and elapsed monotonic time,
 * and a failing scope or handler never stops the next one. A handler's effect is
 * keyed by (schedule, occurrence key, step), never by the lease or the attempt, so
 * a reclaim after a crash finds the effect it already made.
 *
 * Nothing here runs unattended: no host registers this work before SCHED-3a gives
 * a run its authority, and the only kind is the test-only one in test/helpers.
 */
import { createHash } from 'node:crypto';

/** A civil date in the company zone, `YYYY-MM-DD`: the occurrence key. */
export type OccurrenceKey = string;

/** One business calendar version as the store returns it (0073). */
export interface ScheduleCalendarVersion {
  readonly calendarId: string;
  readonly version: number;
  /**
   * ISO-8601 instant the version takes effect (SCHED-1's `CalendarVersion`);
   * null: in effect since the beginning (a tenant default's first version).
   * Never a Date: SCHED-1 refuses anything that is not an ISO string.
   */
  readonly effectiveFrom: string | null;
  readonly timeZone: string;
  readonly businessDayBoundary: string;
  readonly weekStart: number;
}

export type RecurrenceRefusal =
  'recurrence.invalid' | 'calendar.undeclared' | 'calendar.zoneUnknown';

/**
 * The §2.1 signature of SCHED-1's `calendarRecurrence`, generic over its
 * `Instant` type. Assumed: `occurrences` are the keys after `after` whose instant
 * is at or before `through`, ascending, at most `limit`; `next` is the first
 * occurrence not returned (so when `limit` truncates, `next` may be at or before
 * `through`).
 */
export type CalendarRecurrenceSignature<Instant> = (
  rule: unknown,
  calendar: readonly ScheduleCalendarVersion[],
  after: OccurrenceKey | null,
  through: Instant,
  limit: number,
) =>
  | {
      readonly occurrences: readonly {
        readonly key: OccurrenceKey;
        readonly dueAt: Instant;
        readonly calendarVersion: number;
      }[];
      readonly next: {
        readonly key: OccurrenceKey;
        readonly dueAt: Instant;
      } | null;
    }
  | { readonly refused: RecurrenceRefusal };

export interface NextOccurrence {
  readonly key: OccurrenceKey;
  readonly dueAt: Date;
}

/** What the store needs from a recurrence: the first occurrence strictly after an instant. */
export type ScheduleRecurrence = (
  rule: unknown,
  calendar: readonly ScheduleCalendarVersion[],
  after: OccurrenceKey | null,
  through: Date,
) => NextOccurrence | null | { readonly refused: RecurrenceRefusal };

/** Adapt SCHED-1's function (§2.1 signature) to the store's question. */
export function scheduleRecurrenceFrom<Instant>(
  calendarRecurrence: CalendarRecurrenceSignature<Instant>,
  toInstant: (date: Date) => Instant,
  fromInstant: (instant: Instant) => Date,
): ScheduleRecurrence {
  return (rule, calendar, after, through) => {
    let cursor = after;
    for (let page = 0; page < 100; page += 1) {
      const result = calendarRecurrence(
        rule,
        calendar,
        cursor,
        toInstant(through),
        400,
      );
      if ('refused' in result) return { refused: result.refused };
      if (!result.next) return null;
      const dueAt = fromInstant(result.next.dueAt);
      if (dueAt.getTime() > through.getTime())
        return { key: result.next.key, dueAt };
      const last = result.occurrences.at(-1);
      if (!last || (cursor !== null && last.key <= cursor))
        throw new Error('calendarRecurrence did not advance');
      cursor = last.key;
    }
    throw new Error('calendarRecurrence paged too far');
  };
}

/** Where an advanced schedule goes next (a store row's `next_*` and state). */
export type ScheduleNext =
  | { readonly next: NextOccurrence }
  | { readonly next: null; readonly unarmed: 'calendar' | null };

/** Map a recurrence answer to the store; `recurrence.invalid` is a refusal. */
export function scheduleNextFrom(
  answer: ReturnType<ScheduleRecurrence>,
): ScheduleNext {
  if (answer === null) return { next: null, unarmed: null };
  if ('refused' in answer) {
    if (answer.refused === 'recurrence.invalid')
      throw new ScheduleRefusal('schedule.recurrenceInvalid');
    return { next: null, unarmed: 'calendar' };
  }
  return { next: answer };
}

export class ScheduleRefusal extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'ScheduleRefusal';
  }
}

export const SCHEDULE_IDEMPOTENCY_SCHEME = 'schedule/v1';

/** The effect key of one step of one occurrence: the same on every attempt. */
export function scheduleIdempotencyKey(
  occurrence: Pick<ClaimedOccurrence, 'scheduleId' | 'occurrenceKey'>,
  step: string,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        SCHEDULE_IDEMPOTENCY_SCHEME,
        occurrence.scheduleId,
        occurrence.occurrenceKey,
        step,
      ]),
    )
    .digest('hex');
}

export interface ScheduleScope {
  readonly tenantId: string;
  readonly environmentId: string;
}

export interface ClaimedOccurrence {
  readonly scope: ScheduleScope;
  readonly companyId: string;
  readonly scheduleId: string;
  readonly kind: string;
  readonly revision: number;
  readonly recurrence: unknown;
  readonly payload: unknown;
  readonly occurrenceKey: OccurrenceKey;
  readonly dueAt: Date;
  /** Null when the civil date already had an occurrence: nothing to run. */
  readonly leaseToken: string | null;
  readonly attempts: number;
  /** True for a fresh claim of the schedule's next key: the store owes an advance. */
  readonly advance: boolean;
}

export type ScheduleOutcome = {
  readonly state: 'done' | 'withheld' | 'failed';
  readonly outcome: Readonly<Record<string, unknown>>;
};

export interface ScheduleRunContext {
  /** The effect key for `step`; a handler's every write carries it (§5.3). */
  idempotencyKey(step: string): string;
}

/** A host-registered kind (§2.2). SCHED-2a registers none outside tests. */
export interface ScheduleKindHandler {
  readonly id: string;
  run(
    occurrence: ClaimedOccurrence,
    context: ScheduleRunContext,
  ): Promise<ScheduleOutcome>;
}

export interface ScheduleWorkPort {
  scopes(): Promise<readonly ScheduleScope[]>;
  /**
   * In one transaction: claim at most one occurrence in the scope and, for a
   * fresh claim, store the next occurrence `decideNext` computes from the
   * company calendar. `at` null decides at the database clock.
   */
  claim(
    scope: ScheduleScope,
    at: Date | null,
    decideNext: (
      claimed: ClaimedOccurrence,
      calendar: readonly ScheduleCalendarVersion[],
    ) => ScheduleNext,
  ): Promise<readonly ClaimedOccurrence[]>;
  finish(
    occurrence: ClaimedOccurrence,
    outcome: ScheduleOutcome,
  ): Promise<boolean>;
}

export interface ScheduleWorkOptions {
  readonly kinds: readonly ScheduleKindHandler[];
  readonly recurrence: ScheduleRecurrence;
  /** The schedule clock; timing tests inject it (AGENTS §5). Null: the database clock. */
  readonly clock?: () => Date | null;
  /** Monotonic milliseconds for the pass budget (AGENTS §5). */
  readonly monotonic?: () => number;
  readonly maxOccurrencesPerPass?: number;
  readonly passBudgetMs?: number;
}

/** A handler still running when the pass budget ends is cut off (amendment 22). */
export class ScheduleHandlerDeadline extends Error {
  constructor(readonly occurrence: ClaimedOccurrence) {
    super('schedule.handlerDeadline');
    this.name = 'ScheduleHandlerDeadline';
  }
}

/**
 * Race a handler against a real timer. The cut-off handler's occurrence stays
 * claimed: its lease (5 min, far beyond any pass budget) expires and it is
 * reclaimed under the same effect key, and the third expiry fails it.
 */
function withDeadline<T>(
  work: Promise<T>,
  ms: number,
  occurrence: ClaimedOccurrence,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ScheduleHandlerDeadline(occurrence)),
      Math.max(0, ms),
    );
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

export interface SchedulePassReport {
  readonly claimed: number;
  readonly finished: number;
  readonly stoppedBy: 'idle' | 'count' | 'time';
}

/**
 * One bounded pass over every scope. Each scope's failure is collected and the
 * next scope still runs; a handler that throws, or is still running when the
 * pass budget ends (a real timer), leaves its occurrence claimed so the lease
 * expires and the occurrence is reclaimed under the same effect key; a finish
 * that raises is collected and the next occurrence still runs.
 */
export async function runSchedulePass(
  port: ScheduleWorkPort,
  options: ScheduleWorkOptions,
): Promise<SchedulePassReport> {
  const monotonic = options.monotonic ?? (() => performance.now());
  const maxCount = Math.min(options.maxOccurrencesPerPass ?? 100, 100);
  const budget = options.passBudgetMs ?? 5_000;
  const kinds = new Map(options.kinds.map((kind) => [kind.id, kind]));
  const started = monotonic();
  const failures: unknown[] = [];
  let claimed = 0,
    finished = 0;
  let stoppedBy: SchedulePassReport['stoppedBy'] = 'idle';
  const decideNext = (
    occurrence: ClaimedOccurrence,
    calendar: readonly ScheduleCalendarVersion[],
  ) =>
    scheduleNextFrom(
      options.recurrence(
        occurrence.recurrence,
        calendar,
        occurrence.occurrenceKey,
        occurrence.dueAt,
      ),
    );
  scopes: for (const scope of await port.scopes()) {
    try {
      for (;;) {
        if (claimed >= maxCount) {
          stoppedBy = 'count';
          break scopes;
        }
        if (monotonic() - started >= budget) {
          stoppedBy = 'time';
          break scopes;
        }
        const rows = await port.claim(
          scope,
          options.clock?.() ?? null,
          decideNext,
        );
        if (rows.length === 0) break;
        for (const occurrence of rows) {
          claimed += 1;
          if (occurrence.leaseToken === null) continue;
          const context: ScheduleRunContext = {
            idempotencyKey: (step) => scheduleIdempotencyKey(occurrence, step),
          };
          const kind = kinds.get(occurrence.kind);
          const remaining = budget - (monotonic() - started);
          let outcome: ScheduleOutcome;
          try {
            outcome = kind
              ? await withDeadline(
                  kind.run(occurrence, context),
                  remaining,
                  occurrence,
                )
              : { state: 'failed', outcome: { reason: 'kind.unknown' } };
          } catch (error) {
            failures.push(error);
            continue;
          }
          // A finish that raises is this occurrence's failure, not the scope's.
          try {
            if (await port.finish(occurrence, outcome)) finished += 1;
          } catch (error) {
            failures.push(error);
          }
        }
      }
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length)
    throw new AggregateError(failures, 'Schedule pass failed');
  return { claimed, finished, stoppedBy };
}

/** Amendment 23: shown wherever schedules are saved while nothing runs them. */
export const SCHEDULES_NOT_RUNNING =
  "Schedules are saved but won't run until scheduled work is switched on.";

export function scheduledWorkBanner(state: {
  readonly schedulerOn: boolean;
  readonly scheduleWorkRegistered: boolean;
}): string | null {
  return state.schedulerOn && state.scheduleWorkRegistered
    ? null
    : SCHEDULES_NOT_RUNNING;
}
