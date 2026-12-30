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
/** Adapt SCHED-1's function (§2.1 signature) to the store's question. */
export function scheduleRecurrenceFrom(recur, toInstant, fromInstant) {
    return (rule, calendar, after, through) => {
        let cursor = after;
        for (let page = 0; page < 100; page += 1) {
            const result = recur(rule, calendar, cursor, toInstant(through), 400);
            if ('refused' in result)
                return { refused: result.refused };
            if (!result.next)
                return null;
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
export function scheduleOccurrencesThrough(recurrence, rule, calendar, first, through) {
    const listed = [];
    let notListed = 0;
    let current = first;
    for (let step = 0;; step += 1) {
        if (current.dueAt.getTime() > through.getTime())
            return { listed, notListed, next: { next: current } };
        if (step >= SCHEDULE_BACKLOG_STEPS)
            throw new ScheduleRefusal('schedule.backlogTooLong');
        listed.push(current);
        if (listed.length > SCHEDULE_BACKLOG_LISTED) {
            listed.shift();
            notListed += 1;
        }
        const following = scheduleNextFrom(recurrence(rule, calendar, current.key, current.dueAt));
        if (!following.next || following.next.key <= current.key)
            return { listed, notListed, next: following };
        current = following.next;
    }
}
/**
 * The claim's question (SCHED-2b): after the claimed occurrence, which ones are
 * also due by the decision instant (the backlog), and which comes next.
 */
export function scheduleCatchUp(recurrence, occurrence, calendar) {
    const through = occurrence.decidedAt ?? occurrence.dueAt;
    const following = scheduleNextFrom(recurrence(occurrence.recurrence, calendar, occurrence.occurrenceKey, occurrence.dueAt));
    if (!following.next || following.next.key <= occurrence.occurrenceKey)
        return following;
    const { listed, notListed, next } = scheduleOccurrencesThrough(recurrence, occurrence.recurrence, calendar, following.next, through);
    return { ...next, missed: listed, notListed };
}
/** Map a recurrence answer to the store; `recurrence.invalid` is a refusal. */
export function scheduleNextFrom(answer) {
    if (answer === null)
        return { next: null, unarmed: null };
    if ('refused' in answer) {
        if (answer.refused === 'recurrence.invalid')
            throw new ScheduleRefusal('schedule.recurrenceInvalid');
        return { next: null, unarmed: 'calendar' };
    }
    return { next: answer };
}
export class ScheduleRefusal extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
        this.name = 'ScheduleRefusal';
    }
}
/**
 * SCHED-2a confirm item 13: a refusal is a decided answer (ours, or a store
 * definer's `schedule.*` exception, SQLSTATE P0001); anything else (a lock or
 * statement timeout, a lost connection, a serialization failure) is transient
 * and must never fail a day's run or suspend a healthy schedule.
 */
export function isScheduleRefusal(error) {
    if (error instanceof ScheduleRefusal)
        return true;
    if (!(error instanceof Error))
        return false;
    const code = error.code;
    return code === 'P0001' && /^schedule\.[a-zA-Z]{1,55}$/u.test(error.message);
}
export const SCHEDULE_BACKLOG_LIMIT_RECOMMENDED = 3;
/** A kind named without a policy: the design's default for three of four kinds. */
export function scheduleKindPolicy(kind) {
    const policy = typeof kind === 'string' ? { id: kind, catchUp: 'latestOnly' } : kind;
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
export function scheduleMissedWords(occurrences) {
    const count = (reason) => occurrences.filter((o) => o.state === 'skipped' && o.skipReason === reason)
        .length;
    const runs = (n) => (n === 1 ? '1 run' : `${String(n)} runs`);
    const words = [];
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
    ];
    for (const [reason, explanation] of skipped) {
        const n = count(reason);
        if (n > 0)
            words.push(runs(n) + ' ' + explanation);
    }
    const failed = occurrences.filter((o) => o.state === 'failed').length;
    if (failed > 0)
        words.push(runs(failed) + ' failed.');
    return words;
}
export const SCHEDULE_IDEMPOTENCY_SCHEME = 'schedule/v1';
/** The effect key of one step of one occurrence: the same on every attempt. */
export function scheduleIdempotencyKey(occurrence, step) {
    return createHash('sha256')
        .update(JSON.stringify([
        SCHEDULE_IDEMPOTENCY_SCHEME,
        occurrence.scheduleId,
        occurrence.occurrenceKey,
        step,
    ]))
        .digest('hex');
}
/** A handler still running when the pass budget ends is cut off (amendment 22). */
export class ScheduleHandlerDeadline extends Error {
    occurrence;
    constructor(occurrence) {
        super('schedule.handlerDeadline');
        this.occurrence = occurrence;
        this.name = 'ScheduleHandlerDeadline';
    }
}
/**
 * Race a handler against a real timer. The cut-off handler's occurrence stays
 * claimed: its lease (5 min, far beyond any pass budget) expires and it is
 * reclaimed under the same effect key, and the third expiry fails it.
 */
function withDeadline(work, ms, occurrence) {
    let timer;
    const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new ScheduleHandlerDeadline(occurrence)), Math.max(0, ms));
    });
    return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}
/**
 * One bounded pass over every scope. Each scope's failure is collected and the
 * next scope still runs; a handler that throws, or is still running when the
 * pass budget ends (a real timer), leaves its occurrence claimed so the lease
 * expires and the occurrence is reclaimed under the same effect key; a finish
 * that raises is collected and the next occurrence still runs.
 */
export async function runSchedulePass(port, options) {
    const monotonic = options.monotonic ?? (() => performance.now());
    const maxCount = Math.min(options.maxOccurrencesPerPass ?? 100, 100);
    const budget = options.passBudgetMs ?? 5_000;
    const kinds = new Map(options.kinds.map((kind) => [kind.id, kind]));
    const started = monotonic();
    const failures = [];
    let claimed = 0, finished = 0;
    let stoppedBy = 'idle';
    const decideNext = (occurrence, calendar) => scheduleCatchUp(options.recurrence, occurrence, calendar);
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
                const rows = await port.claim(scope, options.clock?.() ?? null, decideNext);
                if (rows.length === 0)
                    break;
                for (const occurrence of rows) {
                    claimed += 1;
                    if (occurrence.leaseToken === null)
                        continue;
                    const context = {
                        idempotencyKey: (step) => scheduleIdempotencyKey(occurrence, step),
                    };
                    const kind = kinds.get(occurrence.kind);
                    const remaining = options.handlerLimitMs ?? budget - (monotonic() - started);
                    let outcome;
                    try {
                        outcome = kind
                            ? await withDeadline(kind.run(occurrence, context), remaining, occurrence)
                            : { state: 'failed', outcome: { reason: 'kind.unknown' } };
                    }
                    catch (error) {
                        failures.push(error);
                        continue;
                    }
                    if (outcome === null)
                        continue;
                    // A finish that raises is this occurrence's failure, not the scope's.
                    try {
                        if (await port.finish(occurrence, outcome))
                            finished += 1;
                    }
                    catch (error) {
                        failures.push(error);
                    }
                }
            }
        }
        catch (error) {
            failures.push(error);
        }
    }
    if (failures.length)
        throw new AggregateError(failures, 'Schedule pass failed');
    return { claimed, finished, stoppedBy };
}
/** Amendment 23: shown wherever schedules are saved while nothing runs them. */
export const SCHEDULES_NOT_RUNNING = "Schedules are saved but won't run until scheduled work is switched on.";
export function scheduledWorkBanner(state) {
    return state.schedulerOn && state.scheduleWorkRegistered
        ? null
        : SCHEDULES_NOT_RUNNING;
}
