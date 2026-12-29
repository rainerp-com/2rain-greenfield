/**
 * SCHED-2a (docs/design-notes/SCHEDULER-SHARED.md §2.2, §5; design read
 * amendments 13, 16, 22, 23, 25): one pass of the shared scheduler over a port.
 *
 * TypeScript computes every occurrence key and instant through the §2.1
 * recurrence signature (SCHED-1); SQL stores them and checks only that
 * keys increase. A pass is bounded by occurrence count and elapsed monotonic time,
 * and a failing scope or handler never stops the next one. A handler's effect is
 * keyed by (schedule, occurrence key, step), never by the lease or the attempt, so
 * a reclaim after a crash finds the effect it already made.
 *
 * Nothing here runs unattended: no host registers this work before SCHED-3a gives
 * a run its authority, and the only kind is the test-only one in test/helpers.
 */
import { createHash } from 'node:crypto';

import type { CalendarVersion } from '@north-star/canonical-model';

/** A civil date in the company zone, `YYYY-MM-DD`: the occurrence key. */
export type OccurrenceKey = string;

/**
 * One business calendar version as the store returns it (0073): SCHED-1's
 * `CalendarVersion` itself, imported as a type only (SCHED-2a confirm ruling,
 * item 12). `effectiveFrom` is an ISO-8601 instant or null (the unbounded first
 * version; the store maps 0073's '-infinity' to null), never a Date.
 */
export type ScheduleCalendarVersion = CalendarVersion;

export type RecurrenceRefusal =
  | 'recurrence.invalid'
  | 'calendar.undeclared'
  | 'calendar.invalid'
  | 'calendar.zoneUnknown';

/**
 * The §2.1 signature of SCHED-1's recurrence function, generic over its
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
  recur: CalendarRecurrenceSignature<Instant>,
  toInstant: (date: Date) => Instant,
  fromInstant: (instant: Instant) => Date,
): ScheduleRecurrence {
  return (rule, calendar, after, through) => {
    let cursor = after;
    for (let page = 0; page < 100; page += 1) {
      const result = recur(rule, calendar, cursor, toInstant(through), 400);
      if ('refused' in result) return { refused: result.refused };
      if (!result.next) return null;
      const dueAt = fromInstant(result.next.dueAt);
      if (dueAt.getTime() > through.getTime())
        return { key: result.next.key, dueAt };
      const last = result.occurrences.at(-1);
      if (!last || (cursor !== null && last.key <= cursor))
        throw new Error('the recurrence did not advance');
      cursor = last.key;
    }
    throw new Error('the recurrence paged too far');
  };
}

/**
 * Where an advanced schedule goes next (a store row's `next_*` and state) and,
 * SCHED-2b, the occurrences it missed on the way: after the claimed key, due by
 * the claim's decision, oldest first (at most `SCHEDULE_BACKLOG_LISTED`; older
 * ones are counted in `notListed`). The store applies the catch-up policy.
 */
export type ScheduleNext = (
  | { readonly next: NextOccurrence }
  | { readonly next: null; readonly unarmed: 'calendar' | null }
) & {
  readonly missed?: readonly NextOccurrence[];
  readonly notListed?: number;
};

/** The most missed occurrences listed one by one; older ones are counted. */
export const SCHEDULE_BACKLOG_LISTED = 400;
const SCHEDULE_BACKLOG_STEPS = 20_000;

/**
 * SCHED-2b: every occurrence from `first` whose instant is at or before
 * `through`, oldest first, keeping the newest `SCHEDULE_BACKLOG_LISTED` (older
 * ones counted), and where the schedule goes after them. Pure; one recurrence
 * call per occurrence. An answer that does not move forward ends the listing and
 * is handed on as `next` (the store refuses it: keys only increase).
 */
export function scheduleOccurrencesThrough(
  recurrence: ScheduleRecurrence,
  rule: unknown,
  calendar: readonly ScheduleCalendarVersion[],
  first: NextOccurrence,
  through: Date,
): {
  readonly listed: readonly NextOccurrence[];
  readonly notListed: number;
  readonly next: ScheduleNext;
} {
  const listed: NextOccurrence[] = [];
  let notListed = 0;
  let current = first;
  for (let step = 0; ; step += 1) {
    if (current.dueAt.getTime() > through.getTime())
      return { listed, notListed, next: { next: current } };
    if (step >= SCHEDULE_BACKLOG_STEPS)
      throw new ScheduleRefusal('schedule.backlogTooLong');
    listed.push(current);
    if (listed.length > SCHEDULE_BACKLOG_LISTED) {
      listed.shift();
      notListed += 1;
    }
    const following = scheduleNextFrom(
      recurrence(rule, calendar, current.key, current.dueAt),
    );
    if (!following.next || following.next.key <= current.key)
      return { listed, notListed, next: following };
    current = following.next;
  }
}

/**
 * The claim's question (SCHED-2b): after the claimed occurrence, which ones are
 * also due by the decision instant (the backlog), and which comes next.
 */
export function scheduleCatchUp(
  recurrence: ScheduleRecurrence,
  occurrence: ClaimedOccurrence,
  calendar: readonly ScheduleCalendarVersion[],
): ScheduleNext {
  const through = occurrence.decidedAt ?? occurrence.dueAt;
  const following = scheduleNextFrom(
    recurrence(
      occurrence.recurrence,
      calendar,
      occurrence.occurrenceKey,
      occurrence.dueAt,
    ),
  );
  if (!following.next || following.next.key <= occurrence.occurrenceKey)
    return following;
  const { listed, notListed, next } = scheduleOccurrencesThrough(
    recurrence,
    occurrence.recurrence,
    calendar,
    following.next,
    through,
  );
  return { ...next, missed: listed, notListed };
}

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

/**
 * SCHED-2a confirm item 13: a refusal is a decided answer (ours, or a store
 * definer's `schedule.*` exception, SQLSTATE P0001); anything else (a lock or
 * statement timeout, a lost connection, a serialization failure) is transient
 * and must never fail a day's run or suspend a healthy schedule.
 */
export function isScheduleRefusal(error: unknown): boolean {
  if (error instanceof ScheduleRefusal) return true;
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  return code === 'P0001' && /^schedule\.[a-zA-Z]{1,55}$/u.test(error.message);
}

/**
 * A kind's catch-up defaults (design §2.2, §6, D7; amendment 15), stored on the
 * schedule when it is created; the owner may change them afterwards.
 */
export interface ScheduleKindPolicy {
  readonly id: string;
  /** `each`: every missed occurrence fires (newest `backlogLimit`); `latestOnly`: the last. */
  readonly catchUp: 'each' | 'latestOnly';
  /** An occurrence later than this is skipped 'stale' instead of firing. */
  readonly staleAfterMinutes?: number | null;
  /** Amendment 15: at most this many missed occurrences fire unasked (Recommended 3). */
  readonly backlogLimit?: number;
}

export const SCHEDULE_BACKLOG_LIMIT_RECOMMENDED = 3;

/** A kind named without a policy: the design's default for three of four kinds. */
export function scheduleKindPolicy(
  kind: string | ScheduleKindPolicy,
): Required<ScheduleKindPolicy> {
  const policy: ScheduleKindPolicy =
    typeof kind === 'string' ? { id: kind, catchUp: 'latestOnly' } : kind;
  return {
    id: policy.id,
    catchUp: policy.catchUp,
    staleAfterMinutes: policy.staleAfterMinutes ?? null,
    backlogLimit: policy.backlogLimit ?? SCHEDULE_BACKLOG_LIMIT_RECOMMENDED,
  };
}

/**
 * Design §6: missed occurrences said in words, never silent. `occurrences` as
 * the store lists them (state and skip reason).
 */
export function scheduleMissedWords(
  occurrences: readonly {
    readonly state: string;
    readonly skipReason: string | null;
  }[],
): string[] {
  const count = (reason: string) =>
    occurrences.filter((o) => o.state === 'skipped' && o.skipReason === reason)
      .length;
  const runs = (n: number) => (n === 1 ? '1 run' : `${String(n)} runs`);
  const words: string[] = [];
  // A history row cannot tell us whether the schedule still permits retry,
  // whether the stale window has closed, or how many attempts remain.
  const skipped = [
    ['superseded', 'did not run because a newer date was due.'],
    ['backlog', 'exceeded the catch-up limit.'],
    ['stale', 'came too late to be useful and did not run.'],
    ['paused', 'did not run while this schedule was paused.'],
    ['suspended', 'did not run while this schedule was suspended.'],
    ['ended', 'did not run because this schedule was ended.'],
    ['beforeArmed', 'fell before this schedule was switched on.'],
  ] as const;
  for (const [reason, explanation] of skipped) {
    const n = count(reason);
    if (n > 0) words.push(runs(n) + ' ' + explanation);
  }
  const failed = occurrences.filter((o) => o.state === 'failed').length;
  if (failed > 0) words.push(runs(failed) + ' failed.');
  return words;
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
  /** SCHED-2b: how many times a person has retried this occurrence (same key). */
  readonly retries?: number;
  /** True for a fresh claim of the schedule's next key: the store owes an advance. */
  readonly advance: boolean;
  /** SCHED-2b: the instant the claim decided at; the backlog is listed through it. */
  readonly decidedAt?: Date;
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
  /**
   * Null when the handler handed its lease back with its place kept: there is no
   * ending to store, and the occurrence is claimed again (DAILY-STEP).
   */
  run(
    occurrence: ClaimedOccurrence,
    context: ScheduleRunContext,
  ): Promise<ScheduleOutcome | null>;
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
    /** START-1: the companies whose work is not taken up now. */
    busy?: readonly string[],
  ): Promise<readonly ClaimedOccurrence[]>;
  finish(
    occurrence: ClaimedOccurrence,
    outcome: ScheduleOutcome,
  ): Promise<boolean>;
}

export interface ScheduleWorkOptions {
  readonly kinds: readonly ScheduleKindHandler[];
  readonly recurrence: ScheduleRecurrence;
  /** START-1: another host runs the other kinds of this store: leave them to it.
   * Without it a kind nobody registered here is ended as unknown. */
  readonly ownKindsOnly?: true;
  /** The schedule clock; timing tests inject it (AGENTS §5). Null: the database clock. */
  readonly clock?: () => Date | null;
  /** Monotonic milliseconds for the pass budget (AGENTS §5). */
  readonly monotonic?: () => number;
  readonly maxOccurrencesPerPass?: number;
  readonly passBudgetMs?: number;
  /**
   * A handler's own limit, in place of what is left of the pass; the pass budget
   * then only decides whether another one starts. Well inside the lease.
   */
  readonly handlerLimitMs?: number;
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
  ) => scheduleCatchUp(options.recurrence, occurrence, calendar);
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
          const remaining =
            options.handlerLimitMs ?? budget - (monotonic() - started);
          let outcome: ScheduleOutcome | null;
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
          if (outcome === null) continue;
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

/**
 * START-1: scheduled work that may take long, beside the other work of its host.
 * A company has one occurrence under way at a time, a few companies side by side,
 * and each has its turn before one has a second. One look waits a short while
 * for what it took up and then lets it go on; the next look takes up the other
 * companies' and waits for those alone. A handler's own limit ends it, as in a pass.
 */
export function scheduleLanes(
  port: ScheduleWorkPort,
  options: ScheduleWorkOptions & { readonly handlerLimitMs: number },
  { lanes, waitMs }: { readonly lanes: number; readonly waitMs: number },
): { poll(): Promise<void> } {
  const kinds = new Map(options.kinds.map((kind) => [kind.id, kind]));
  const failures: unknown[] = [];
  const keyOf = (scope: ScheduleScope, company = '') =>
    `${scope.tenantId}/${scope.environmentId}/${company}`;
  /** What is under way, and who had their turn, by company. */
  const under = new Map<string, Promise<void>>();
  const served = new Set<string>();
  const carry = async (occurrence: ClaimedOccurrence) => {
    try {
      const kind = kinds.get(occurrence.kind);
      const outcome: ScheduleOutcome | null = kind
        ? await withDeadline(
            kind.run(occurrence, {
              idempotencyKey: (step) =>
                scheduleIdempotencyKey(occurrence, step),
            }),
            options.handlerLimitMs,
            occurrence,
          )
        : { state: 'failed', outcome: { reason: 'kind.unknown' } };
      if (outcome) await port.finish(occurrence, outcome);
    } catch (error) {
      failures.push(error);
    }
  };
  /** One for each scope, as far as there are lanes; false: nothing is due. */
  const takeUp = async (scopes: readonly ScheduleScope[]) => {
    let any = false;
    for (const scope of scopes) {
      if (under.size >= lanes) return any;
      const here = keyOf(scope);
      try {
        const rows = await port.claim(
          scope,
          options.clock?.() ?? null,
          (occurrence, calendar) =>
            scheduleCatchUp(options.recurrence, occurrence, calendar),
          [...new Set([...under.keys(), ...served])].flatMap((key) =>
            key.startsWith(here) ? [key.slice(here.length)] : [],
          ),
        );
        for (const occurrence of rows) {
          any = true;
          const key = keyOf(scope, occurrence.companyId);
          served.add(key);
          if (occurrence.leaseToken !== null)
            under.set(
              key,
              carry(occurrence).finally(() => under.delete(key)),
            );
        }
      } catch (error) {
        failures.push(error);
      }
    }
    return any;
  };
  return {
    async poll() {
      const scopes = await port.scopes();
      const before = new Set(under.values());
      let timer: ReturnType<typeof setTimeout> | undefined;
      let over = false;
      const waited = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          over = true;
          resolve();
        }, waitMs);
      });
      try {
        while (!over) {
          if (await takeUp(scopes)) continue;
          // Everybody who has something due had a turn: around again.
          if (under.size < lanes && served.size) {
            served.clear();
            if (await takeUp(scopes)) continue;
          }
          const mine = [...under.values()].filter((one) => !before.has(one));
          if (!mine.length) break;
          await Promise.race([...mine, waited]);
        }
      } finally {
        clearTimeout(timer);
      }
      if (failures.length)
        throw new AggregateError(failures.splice(0), 'Schedule pass failed');
    },
  };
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
