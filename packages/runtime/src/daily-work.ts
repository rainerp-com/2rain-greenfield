/**
 * DAILY-STEP (docs/design-notes/BILL-RUN.md §4; migration `0246_daily_items.sql`):
 * the generic block "every day, for each record where X is due, do Y".
 *
 * X is a `DueReader`: given a company, a civil day in the company's zone and a
 * place to go on from, it returns due records in the order of their IDs, each with
 * what makes it due. Y is a `DailyStep`: it names one existing operation and works
 * out that operation's input for one record. The run only lists. Each record is
 * then its own item, under its own lease: one that fails never stops the rest, and
 * a second run, worker or day finds the first one's work.
 *
 * Built switched off: no `DailyWork` exists outside the tests, no page offers one
 * and no process starts one (test/unit/daily-work.test.ts).
 */
import { createHash } from 'node:crypto';

import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import type {
  ClaimedOccurrence,
  ScheduleKindHandler,
  ScheduleOutcome,
  ScheduleScope,
} from './schedule-work.js';

export interface DueRecord {
  readonly recordId: string;
  /**
   * What makes the record due, in the record's own terms (a period, a state it
   * reached), never the day of the run: the same cause is never acted on twice.
   */
  readonly because: string;
}

export interface DueQuestion {
  /** The run's own request: what its holder may read, in this company. */
  readonly view: RequestRuntimeView;
  readonly companyId: string;
  /** The civil day in the company's zone, `YYYY-MM-DD`. */
  readonly day: string;
  readonly payload: unknown;
  /** Only records whose ID follows this one; null from the start. */
  readonly after: string | null;
  readonly limit: number;
}

export interface DuePage {
  /** In ascending order of record ID, all after `after`, at most `limit`. */
  readonly due: readonly DueRecord[];
  /** The last record looked at when there are more to look at, else null. */
  readonly next: string | null;
}

export interface DueReader {
  read(question: DueQuestion): Promise<DuePage>;
}

export interface DailyStep {
  /** The one existing operation this step carries out. */
  readonly operationId: string;
  /**
   * The operation's input for one record, read now; or, in words, why there is
   * nothing to do any more.
   */
  prepare(
    ask: Omit<DueQuestion, 'after' | 'limit'> & DueRecord,
  ): Promise<
    { readonly input: ImmutableJsonValue } | { readonly nothing: string }
  >;
}

export interface DailyWork {
  /** The schedule kind it answers to. */
  readonly kind: string;
  readonly due: DueReader;
  readonly step: DailyStep;
}

export interface ClaimedItem extends DueRecord {
  readonly scope: ScheduleScope;
  readonly companyId: string;
  readonly scheduleId: string;
  readonly kind: string;
  readonly payload: unknown;
  readonly day: string;
  readonly step: string;
  /** The input as first tried, when an earlier attempt got that far. */
  readonly request: ImmutableJsonValue | null;
  readonly itemId: string;
  readonly leaseToken: string;
  readonly attempts: number;
}

export type ItemEnd = {
  readonly state: 'done' | 'nothing' | 'failed';
  readonly reason: string | null;
  readonly result: Readonly<Record<string, string>> | null;
};

export interface DailyItemsPort {
  scopes(): Promise<readonly ScheduleScope[]>;
  /** One request as the run; throws when no live authority carries the work. */
  asRun<T>(
    work: ClaimedOccurrence | ClaimedItem,
    run: (view: RequestRuntimeView) => Promise<T>,
  ): Promise<T>;
  list(
    occurrence: ClaimedOccurrence,
    operationId: string,
    records: readonly DueRecord[],
  ): Promise<{
    readonly already: number;
    readonly total: number;
    readonly last: string | null;
  }>;
  claim(scope: ScheduleScope, at: Date | null): Promise<ClaimedItem | null>;
  /** Null when the item is no longer the caller's. */
  request(
    item: ClaimedItem,
    input: ImmutableJsonValue,
  ): Promise<ImmutableJsonValue | null>;
  finish(item: ClaimedItem, end: ItemEnd): Promise<boolean>;
  /**
   * Why no authority carries the work any more, decided and recorded in SQL;
   * `LEASE_LOST` when only the lease is gone; null while the authority stands.
   */
  lapse(work: ClaimedOccurrence | ClaimedItem): Promise<string | null>;
}

/** Carries out one operation as the run. There is no confirmation to pass on. */
export type DailyAct = (
  view: RequestRuntimeView,
  request: {
    readonly operationId: string;
    readonly input: ImmutableJsonValue;
    readonly idempotencyKey: string;
  },
) => Promise<{
  readonly succeeded: boolean;
  readonly result: Readonly<Record<string, string>>;
}>;

export const DAILY_REQUEST_SCHEME = 'daily/v1';

/**
 * The request key of one step on one record: from what is done and why, never from
 * the day, the run or the attempt. A crash after the commit finds its receipt, and
 * so does another day with the same cause. A UUID, which the gateway asks for.
 */
export function dailyRequestKey(
  item: Pick<ClaimedItem, 'companyId' | 'step' | 'recordId' | 'because'>,
): string {
  const hex = createHash('sha256')
    .update(
      JSON.stringify([
        DAILY_REQUEST_SCHEME,
        item.companyId,
        item.step,
        item.recordId,
        item.because,
      ]),
    )
    .digest('hex');
  const variant = '89ab'[Number.parseInt(hex[16]!, 16) % 4]!;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The work is another's by now, or will be claimed again: nothing to say. */
export const LEASE_LOST = 'lease';

export class DailyWorkRefusal extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'DailyWorkRefusal';
  }
}

/** Why a run did nothing, for its owner. */
const WITHHELD: Readonly<Record<string, string>> = {
  noYes: 'No owner has given permission for this work.',
  changed:
    'The schedule was changed after an owner gave permission. It needs a new permission.',
};
const WITHHELD_OTHERWISE =
  'The permission for this work no longer stands. It is paused until an owner gives a new one.';

/**
 * A fault of the machinery (a lost connection, a timeout, a lock) is tried again
 * when the lease runs out; anything else is the record's own answer.
 */
export function isPassingFault(error: unknown): boolean {
  for (let e = error, depth = 0; e && depth < 4; depth += 1) {
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (
      typeof code === 'string' &&
      /^(?:08...|40001|40P01|53...|55P03|57P0.|57014|ECONN[A-Z]+|EPIPE|ETIMEDOUT)$/u.test(
        code,
      )
    )
      return true;
    if (
      typeof message === 'string' &&
      /connection (?:terminated|timeout)|timeout exceeded when trying to connect/iu.test(
        message,
      )
    )
      return true;
    if (e instanceof AggregateError && e.errors.some(isPassingFault))
      return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** A page out of order would skip records silently when a run goes on. */
function checkedPage(page: DuePage, after: string | null, limit: number) {
  let last = after ?? '';
  for (const { recordId, because } of page.due) {
    if (!uuid.test(recordId) || recordId <= last)
      throw new DailyWorkRefusal('daily.dueOutOfOrder');
    if (because.length < 1 || because.length > 200)
      throw new DailyWorkRefusal('daily.dueWithoutCause');
    last = recordId;
  }
  if (
    page.due.length > limit ||
    (page.next !== null && (!uuid.test(page.next) || page.next < last)) ||
    (page.next !== null && page.next === after)
  )
    throw new DailyWorkRefusal('daily.dueOutOfOrder');
  return page;
}

export const DAILY_PAGE = 200;

/**
 * The run of one day: it only lists. Cut off in the middle, it goes on after the
 * last record it listed.
 */
export function dailyListing(
  work: DailyWork,
  port: DailyItemsPort,
  words: (error: unknown) => string,
): ScheduleKindHandler {
  return {
    id: work.kind,
    async run(occurrence): Promise<ScheduleOutcome> {
      try {
        return await port.asRun(occurrence, async (view) => {
          const { operationId } = work.step;
          let already = 0;
          let { total, last: after } = await port.list(
            occurrence,
            operationId,
            [],
          );
          for (;;) {
            const page = checkedPage(
              await work.due.read({
                view,
                companyId: occurrence.companyId,
                day: occurrence.occurrenceKey,
                payload: occurrence.payload,
                after,
                limit: DAILY_PAGE,
              }),
              after,
              DAILY_PAGE,
            );
            if (page.due.length > 0) {
              const listed = await port.list(occurrence, operationId, page.due);
              already += listed.already;
              total = listed.total;
            }
            if (page.next === null)
              return { state: 'done', outcome: { listed: total, already } };
            after = page.next;
          }
        });
      } catch (error) {
        const lapsed = await port.lapse(occurrence);
        if (lapsed === LEASE_LOST) throw error;
        if (lapsed !== null)
          return {
            state: 'withheld',
            outcome: {
              reason: lapsed,
              words: WITHHELD[lapsed] ?? WITHHELD_OTHERWISE,
            },
          };
        if (isPassingFault(error)) throw error;
        return { state: 'failed', outcome: { reason: words(error) } };
      }
    },
  };
}

export interface DailyDrainOptions {
  readonly works: readonly DailyWork[];
  readonly act: DailyAct;
  /** A refusal in plain words, at most 500 characters. */
  readonly words: (error: unknown) => string;
  /** Null: the database clock (AGENTS §5). */
  readonly clock?: () => Date | null;
  readonly monotonic?: () => number;
  readonly maxItemsPerPass?: number;
  readonly passBudgetMs?: number;
}

export interface DailyDrainReport {
  readonly done: number;
  readonly nothing: number;
  readonly failed: number;
  readonly stopped: number;
  readonly stoppedBy: 'idle' | 'count' | 'time';
}

/**
 * One bounded pass over the items of every scope, one at a time. Each asks for the
 * run's authority anew. An item whose authority is gone is stopped, and SQL stops
 * the rest of that schedule's items and no other's. A fault of the machinery leaves
 * its item leased: it is claimed again when the lease runs out, three times at most.
 */
export async function drainDailyItems(
  port: DailyItemsPort,
  options: DailyDrainOptions,
): Promise<DailyDrainReport> {
  const monotonic = options.monotonic ?? (() => performance.now());
  const started = monotonic();
  const budget = options.passBudgetMs ?? 5_000;
  const most = options.maxItemsPerPass ?? 1_000;
  const works = new Map(options.works.map((work) => [work.kind, work]));
  const count = { done: 0, nothing: 0, failed: 0, stopped: 0 };
  const faults: unknown[] = [];
  let taken = 0;
  let stoppedBy: DailyDrainReport['stoppedBy'] = 'idle';
  scopes: for (const scope of await port.scopes()) {
    try {
      for (;;) {
        if (taken >= most) {
          stoppedBy = 'count';
          break scopes;
        }
        if (monotonic() - started >= budget) {
          stoppedBy = 'time';
          break scopes;
        }
        const item = await port.claim(scope, options.clock?.() ?? null);
        if (!item) break;
        taken += 1;
        try {
          const ended = await carryOut(port, options, works, item);
          if (ended) count[ended] += 1;
        } catch (error) {
          faults.push(error);
        }
      }
    } catch (error) {
      faults.push(error);
    }
  }
  if (faults.length > 0)
    throw new AggregateError(faults, 'Daily items pass failed');
  return { ...count, stoppedBy };
}

async function carryOut(
  port: DailyItemsPort,
  options: DailyDrainOptions,
  works: ReadonlyMap<string, DailyWork>,
  item: ClaimedItem,
): Promise<ItemEnd['state'] | 'stopped' | null> {
  const finish = async (end: ItemEnd) =>
    (await port.finish(item, end)) ? end.state : null;
  const failed = (reason: string) =>
    finish({ state: 'failed', reason: reason.slice(0, 500), result: null });
  const work = works.get(item.kind);
  if (!work || work.step.operationId !== item.step)
    return failed('This kind of work is not known here.');
  let end: ItemEnd | null;
  try {
    end = await port.asRun(item, async (view): Promise<ItemEnd | null> => {
      let input = item.request;
      if (input === null) {
        const prepared = await work.step.prepare({ view, ...item });
        if ('nothing' in prepared)
          return { state: 'nothing', reason: prepared.nothing, result: null };
        input = await port.request(item, prepared.input);
        if (input === null) return null;
      }
      const { succeeded, result } = await options.act(view, {
        operationId: item.step,
        input,
        idempotencyKey: dailyRequestKey(item),
      });
      return succeeded
        ? { state: 'done', reason: null, result }
        : {
            state: 'failed',
            reason: 'The app cannot carry this step out.',
            result: null,
          };
    });
  } catch (error) {
    const lapsed = await port.lapse(item);
    if (lapsed === LEASE_LOST) return null;
    if (lapsed !== null) return 'stopped';
    if (isPassingFault(error)) throw error;
    return failed(options.words(error));
  }
  return end && finish(end);
}

/** One day of one schedule, as its owner reads it. */
export interface DailyRunLine {
  readonly day: string;
  readonly state:
    | 'listed'
    | 'foundNothing'
    | 'missed'
    | 'paused'
    | 'withheld'
    | 'failed'
    | 'underWay';
  readonly words: string;
}

/**
 * What became of each day, from what the schedule's owner may already read (its
 * summary and its occurrences, 0143). A run that found nothing, a missed one and a
 * paused one never look alike. The result of each record is not here: that read
 * needs a right nobody has yet.
 */
export function dailyRunLines(
  schedule: {
    readonly state: 'active' | 'paused' | 'ended' | 'suspended';
    readonly nextKey: string | null;
    readonly nextDueAt: Date | null;
  },
  occurrences: readonly {
    readonly occurrenceKey: string;
    readonly state: string;
    readonly skipReason: string | null;
    readonly outcome: unknown;
  }[],
  now: Date,
  graceMs = 3_600_000,
): DailyRunLine[] {
  const lines = occurrences.map((o): DailyRunLine => {
    const day = o.occurrenceKey;
    const outcome = (o.outcome ?? {}) as {
      listed?: number;
      already?: number;
      reason?: string;
      words?: string;
    };
    if (o.state === 'done') {
      const listed = outcome.listed ?? 0;
      const already = outcome.already ?? 0;
      return listed + already === 0
        ? { day, state: 'foundNothing', words: 'Nothing was due.' }
        : {
            day,
            state: 'listed',
            words:
              `Records listed: ${String(listed)}.` +
              (already > 0
                ? ` Already listed before: ${String(already)}.`
                : ''),
          };
    }
    if (o.state === 'withheld')
      return {
        day,
        state: 'withheld',
        words: outcome.words ?? WITHHELD_OTHERWISE,
      };
    if (o.state === 'failed')
      return {
        day,
        state: 'failed',
        words: 'The list of due records could not be made.',
      };
    if (o.state !== 'skipped')
      return { day, state: 'underWay', words: 'Not finished yet.' };
    return ['paused', 'suspended', 'ended'].includes(o.skipReason ?? '')
      ? {
          day,
          state: 'paused',
          words: 'Did not happen: the schedule was paused or stopped.',
        }
      : {
          day,
          state: 'missed',
          words: 'Did not happen on its day. The next run covers it.',
        };
  });
  const { nextKey, nextDueAt } = schedule;
  if (schedule.state === 'paused' || schedule.state === 'suspended')
    lines.unshift({
      day: nextKey ?? '',
      state: 'paused',
      words: 'The schedule is paused. Nothing happens until an owner acts.',
    });
  else if (
    schedule.state === 'active' &&
    nextKey !== null &&
    nextDueAt !== null &&
    now.getTime() - nextDueAt.getTime() > graceMs
  )
    lines.unshift({
      day: nextKey,
      state: 'missed',
      words: `The daily run has not happened since it was due on ${nextKey}.`,
    });
  return lines;
}
