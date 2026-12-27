/**
 * DAILY-STEP (docs/design-notes/BILL-RUN.md §4; migration `0255_daily_items.sql`):
 * the generic block "every day, for each record where X is due, do Y".
 *
 * X is a `DueReader`: given a company, a civil day in the company's zone and a
 * place to go on from, it returns due records in the order of their IDs, each with
 * what makes it due. Y is a `DailyStep`: it names one existing operation and works
 * out that operation's input for one record. The run only lists. Each record is
 * then its own item, under its own lease: one that fails never stops the rest, and
 * a second run, worker or day finds the first one's work.
 *
 * Built switched off: only the local demo can start the two kinds there are, and
 * no page offers to (test/unit/daily-work.test.ts).
 */
import { createHash } from 'node:crypto';

import { operationFaultOf } from './operation-fault.js';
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
  /**
   * The last record looked at when there are more to look at, else null. A reader
   * that has much to look through answers with what it has and says where it is:
   * the place is kept, so a long search is never begun again.
   */
  readonly next: string | null;
}

export interface DueReader {
  read(question: DueQuestion): Promise<DuePage>;
}

export interface DailyStep {
  /** The one existing operation this step carries out, fixed or named by the
   * schedule's own payload, which its owner signed. */
  readonly operationId: string | ((payload: unknown) => string);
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
  /** A refusal of this kind of work in its own words, or null. */
  readonly refusal?: (error: unknown) => string | null;
  /** JOURNAL-READY-1: carries the step out where one operation is not all of it;
   * else the host's own. The database holds what it writes to the item. */
  readonly act?: DailyAct;
}
const operationOf = ({ step }: DailyWork, payload: unknown) =>
  typeof step.operationId === 'string'
    ? step.operationId
    : step.operationId(payload);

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
  /** What an earlier attempt's receipt says, when its answer never arrived. */
  readonly receipt: Readonly<Record<string, string>> | null;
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
    /** The last record looked at; kept with the list, in one transaction. */
    looked: string | null,
  ): Promise<{
    readonly already: number;
    readonly total: number;
    readonly last: string | null;
  }>;
  /** Hand the run's lease back, to go on from its place at the next claim. */
  rest(occurrence: ClaimedOccurrence): Promise<void>;
  claim(scope: ScheduleScope, at: Date | null): Promise<ClaimedItem | null>;
  /** Null when the item is no longer the caller's. */
  request(
    item: ClaimedItem,
    input: ImmutableJsonValue,
    requestKey: string,
  ): Promise<ImmutableJsonValue | null>;
  /**
   * How the item really ended: SQL looks for the receipt of its request before it
   * calls an item anything but done. Null when it is no longer the caller's.
   */
  finish(item: ClaimedItem, end: ItemEnd): Promise<ItemEnd['state'] | null>;
  /**
   * Why no authority carries the work any more, decided and recorded in SQL;
   * `LEASE_LOST` when only the lease is gone; `DONE_AFTER_ALL` when the authority is
   * gone but the item's receipt was found; null while the authority stands.
   * `unsure`: this attempt ended without a known answer.
   */
  lapse(
    work: ClaimedOccurrence | ClaimedItem,
    unsure: boolean,
  ): Promise<string | null>;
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
  /** Why there was nothing to do after all, in words. */
  readonly nothing?: string;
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
export const DONE_AFTER_ALL = 'done';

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
  // The permission stands in these: nobody has to give a new one.
  paused:
    'The schedule was paused, so this day was not listed. Resume it to go on.',
  ended: 'The schedule was ended, so this day was not listed.',
  suspended:
    'The schedule was suspended, so this day was not listed. An owner has to look at it.',
  schedule: 'The schedule is no longer there.',
  executor:
    'The AI employee this work was given to is switched off. The schedule is suspended until an owner looks at it.',
};
const WITHHELD_OTHERWISE =
  'The permission for this work no longer stands. It is paused until an owner gives a new one.';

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

/** A run lists for this long, then hands its lease back and goes on later. */
export const DAILY_LIST_SLICE_MS = 20_000;
/** The most one turn may take, its last page included; the lease is 5 minutes. */
export const DAILY_LIST_LIMIT_MS = 60_000;

/**
 * The run of one day: it only lists, page by page. Its place is kept with every
 * page, whether or not anything was due there. A long list takes several turns, none
 * of which counts as a failed attempt.
 */
export function dailyListing(
  work: DailyWork,
  port: DailyItemsPort,
  words: (error: unknown) => string,
  {
    sliceMs = DAILY_LIST_SLICE_MS,
    monotonic = () => performance.now(),
  }: {
    readonly sliceMs?: number;
    readonly monotonic?: () => number;
  } = {},
): ScheduleKindHandler {
  return {
    id: work.kind,
    async run(occurrence): Promise<ScheduleOutcome | null> {
      const started = monotonic();
      try {
        return await port.asRun(occurrence, async (view) => {
          const operationId = operationOf(work, occurrence.payload);
          let {
            already,
            total,
            last: after,
          } = await port.list(occurrence, operationId, [], null);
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
            const looked = page.next ?? page.due.at(-1)?.recordId ?? null;
            if (looked !== null)
              ({ already, total } = await port.list(
                occurrence,
                operationId,
                page.due,
                looked,
              ));
            if (page.next === null)
              return { state: 'done', outcome: { listed: total, already } };
            after = page.next;
            if (monotonic() - started >= sliceMs) {
              await port.rest(occurrence);
              return null;
            }
          }
        });
      } catch (error) {
        const lapsed = await port.lapse(occurrence, false);
        if (lapsed === LEASE_LOST) throw error;
        if (lapsed !== null)
          return {
            state: 'withheld',
            outcome: {
              reason: lapsed,
              words: WITHHELD[lapsed] ?? WITHHELD_OTHERWISE,
            },
          };
        if (operationFaultOf(error)) throw error;
        return {
          state: 'failed',
          outcome: { reason: work.refusal?.(error) ?? words(error) },
        };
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

const NOTHING_LEFT = 'There is nothing to do for this record any more.';

/** An item is one record's: an input that names a record names that one. */
const namesAnotherRecord = (input: ImmutableJsonValue, recordId: string) =>
  typeof input === 'object' &&
  input !== null &&
  'recordId' in input &&
  String(input.recordId).toLowerCase() !== recordId;

async function carryOut(
  port: DailyItemsPort,
  options: DailyDrainOptions,
  works: ReadonlyMap<string, DailyWork>,
  item: ClaimedItem,
): Promise<ItemEnd['state'] | 'stopped' | null> {
  const finish = (end: ItemEnd) => port.finish(item, end);
  const failed = (reason: string) =>
    finish({ state: 'failed', reason: reason.slice(0, 500), result: null });
  // The answer to an earlier attempt was lost, and its receipt is there.
  if (item.receipt)
    return finish({ state: 'done', reason: null, result: item.receipt });
  const work = works.get(item.kind);
  if (!work || operationOf(work, item.payload) !== item.step)
    return failed('This kind of work is not known here.');
  const idempotencyKey = dailyRequestKey(item);
  let end: ItemEnd | null;
  try {
    end = await port.asRun(item, async (view): Promise<ItemEnd | null> => {
      let input = item.request;
      if (input === null) {
        const prepared = await work.step.prepare({ view, ...item });
        if ('nothing' in prepared)
          return {
            state: 'nothing',
            reason: prepared.nothing.trim().slice(0, 500) || NOTHING_LEFT,
            result: null,
          };
        if (namesAnotherRecord(prepared.input, item.recordId))
          throw new DailyWorkRefusal('daily.otherRecord');
        input = await port.request(item, prepared.input, idempotencyKey);
        if (input === null) return null;
      }
      const { succeeded, nothing, result } = await (work.act ?? options.act)(
        view,
        {
          operationId: item.step,
          input,
          idempotencyKey,
        },
      );
      if (nothing) return { state: 'nothing', reason: nothing, result: null };
      return succeeded
        ? { state: 'done', reason: null, result }
        : {
            state: 'failed',
            reason: 'The app cannot carry this step out.',
            result: null,
          };
    });
  } catch (error) {
    // Only a refusal is an ending. A fault leaves the item leased, and the next
    // attempt looks for the receipt before it does anything.
    const fault = operationFaultOf(error);
    const lapsed = await port.lapse(item, fault === 'unknown');
    if (lapsed === LEASE_LOST) return null;
    if (lapsed === DONE_AFTER_ALL) return 'done';
    if (lapsed !== null) return 'stopped';
    if (fault) throw error;
    return failed(work.refusal?.(error) ?? options.words(error));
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
