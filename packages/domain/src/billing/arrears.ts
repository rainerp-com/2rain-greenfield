import {
  billedWithTime,
  hasBillingPriceReached,
  hasBillingUnusedTimeCredit,
  hasBillingRules,
  hasBillingTiming,
  type BillingPeriod,
  type BillingPlan,
} from '../../../canonical-model/src/billing.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
  type FeeTurn,
} from '../../../canonical-model/src/billing-evidence.js';
import {
  engagementsWithUse,
  ServiceUseSnapshotSchema,
} from '../../../canonical-model/src/service-evidence.js';
import { BillingCalendar, instant, iso } from './calendar.js';
import { decimal, Fraction, integer, one, zero } from './fraction.js';
import {
  bandsWithoutCalledOff,
  calledOffSince,
  calledOffSpans,
  openedAgain,
  useWithoutCalledOff,
} from '../../../canonical-model/src/called-off.js';
import {
  occurrences,
  openedOccurrences,
  owedAdvanceOccurrences,
  termEnd,
  type Occurrence,
} from './occurrences.js';
import { blockReach, reachedPeriods } from './reached-periods.js';
import {
  chargedTime,
  isAdvanceFee,
  isAdvanceTime,
  PriceNotReached,
  quoteBillingCycle,
  statesMinimum,
} from './quote.js';
import { owedThrough } from './running-total.js';
import { digest } from './terms.js';
import {
  periodKind,
  type OwedThrough,
  type TimeSoFar,
} from '../../../canonical-model/src/billing-cover.js';
import {
  waivedCounts,
  type RentLine,
  type WaivedAsk,
} from '../../../canonical-model/src/let-go.js';
import {
  advanceComponentIds,
  type BilledStart,
} from '../../../canonical-model/src/billing-charge-set.js';
import {
  serviceUseCoverage,
  refuseReturnedBeforeStart,
  serviceUseEnd,
  serviceUseRefusal,
  serviceUseStart,
  type ServiceUseInput,
} from './service-use.js';
export type { ServiceUseInput } from './service-use.js';
import {
  issuedChargesUnmatched,
  movedBeforePrices,
  withIssuedStart,
} from '../../../canonical-model/src/billing-refusals.js';
import { movedPeriodStart, movedTermPins } from './moved-start.js';

type ServiceSpan = Pick<
  BillingQuoteEvidence,
  'zone' | 'anchor' | 'asOf' | 'serviceEnd'
>;

/** The service anchor survives invoice boundaries. A read cannot move the
 * accounting for prior coverage or make the next occurrence due early. */
type PeriodsOf = (through: number, end: number | null) => Occurrence[];
/** The invoice periods of a schedule, counted from the service anchor. */
const scheduled =
  (
    plan: BillingPlan,
    evidence: Pick<BillingQuoteEvidence, 'anchor' | 'zone'>,
  ): PeriodsOf =>
  (through, end) =>
    occurrences(
      new BillingCalendar(instant(evidence.anchor), evidence.zone),
      plan.schedule,
      through,
      end,
    );
export function dueArrearsCycle(
  plan: BillingPlan,
  evidence: Pick<
    BillingQuoteEvidence,
    'zone' | 'anchor' | 'asOf' | 'serviceEnd' | 'periodStart'
  >,
  /** s3b: `periodStart` is a coverage checkpoint; it is moved first
   * (reviewPeriodStart). */
  options?: { readonly checkpoint?: boolean },
  periodsOf?: PeriodsOf,
): { start: string; end: string } | null;
/** MERGE-RECORDS-1: not what is due, but what can still fall due. */
export function dueArrearsCycle(
  plan: BillingPlan,
  evidence: ServiceSpan & Pick<BillingQuoteEvidence, 'periodStart'>,
  options: { readonly upcoming: true },
): { readonly nextBill: string | null } | null;
export function dueArrearsCycle(
  plan: BillingPlan,
  evidence: ServiceSpan & Pick<BillingQuoteEvidence, 'periodStart'>,
  options?: { readonly checkpoint?: boolean; readonly upcoming?: boolean },
  periodsOf = scheduled(plan, evidence),
) {
  if (options?.upcoming) return upcomingBill(plan, evidence);
  if (options?.checkpoint)
    evidence.periodStart = reviewPeriodStart(plan, evidence, periodsOf);
  const anchor = instant(evidence.anchor);
  const asOf = instant(evidence.asOf);
  const start = instant(evidence.periodStart);
  const end =
    evidence.serviceEnd === null ? null : instant(evidence.serviceEnd);
  if (start < anchor || (end !== null && end <= anchor))
    throw new BillingReviewRefusal(
      'billing.invalidServicePeriod',
      'Invalid billing service period',
    );
  const horizon = Math.min(asOf, end ?? asOf);
  if (start >= horizon) return null;
  const periods = periodsOf(horizon, end);
  // Service-end occurrences are absent until the service has ended.
  if (plan.schedule.kind === 'onServiceEnd' && !periods.length) return null;
  const next = periods.find((p) => p.start === start);
  if (!next)
    throw new BillingReviewRefusal(
      'billing.checkpointRequiresCutoverEvidence',
      'Billing checkpoint requires cutover evidence',
    );
  return next.closed ? { start: iso(next.start), end: iso(next.end) } : null;
}

/**
 * BILLING-1 s3b (design read fix 1): the cycle a stateful review starts at.
 * An issued, end-clipped cycle can grow when the service end changes.
 * Review it from its current start, with all live allocations still counted.
 * A checkpoint on a boundary is kept while a cycle closes after it.
 * Otherwise the review rates again the last cycle
 * that closes at or before the CURRENT service end (the review instant for
 * an open-ended service), or the anchor when none has closed. So a voided
 * period, a corrected return or a quantity change after the last cycle is
 * still reviewed: re-rated from the anchor against the live allocations, a
 * zero difference writes nothing. A checkpoint past a shortened end is never
 * reviewed from (the review would refuse the prefix).
 */
export function reviewPeriodStart(
  plan: BillingPlan,
  evidence: Pick<
    BillingQuoteEvidence,
    'zone' | 'anchor' | 'asOf' | 'serviceEnd' | 'periodStart'
  >,
  periodsOf = scheduled(plan, evidence),
): string {
  const anchor = instant(evidence.anchor);
  const end =
    evidence.serviceEnd === null ? null : instant(evidence.serviceEnd);
  const horizon = Math.min(instant(evidence.asOf), end ?? Infinity);
  const periods = horizon > anchor ? periodsOf(horizon, end) : [];
  const checkpoint = instant(evidence.periodStart);
  // An open occurrence's observed end is clipped at asOf. Its scheduled
  // end also covers a return corrected at the checkpoint instant itself.
  const within = periods.find(
    (o) =>
      o.start < checkpoint && checkpoint < Math.min(o.fullEnd, end ?? Infinity),
  );
  if (within) return iso(within.start);
  const last = periods.findLast((o) => o.closed);
  if (last && checkpoint < last.end) return evidence.periodStart;
  return iso(last ? last.start : anchor);
}

/** B2: the advance cycles owed at the review instant, for every advance fee.
 * They are owed whether or not an earlier review saw them (a late first
 * review still owes every opened cycle), and none opens at or after the
 * service end (keepPaidPeriod) unless the fee's minimum term holds it: then
 * the cycles to the term end are owed at the service end. */
export function dueAdvanceCycles(
  plan: BillingPlan,
  evidence: Pick<
    BillingQuoteEvidence,
    'zone' | 'anchor' | 'asOf' | 'serviceEnd' | 'noMinimum'
  >,
) {
  const calendar = new BillingCalendar(instant(evidence.anchor), evidence.zone);
  const end =
    evidence.serviceEnd === null ? null : instant(evidence.serviceEnd);
  const schedule = plan.schedule;
  return plan.components.flatMap((c) =>
    // Advance time owes the invoice cycles that have opened (s3a-ii-c).
    isAdvanceTime(c) && schedule.kind !== 'onServiceEnd'
      ? openedOccurrences(calendar, schedule, instant(evidence.asOf), end).map(
          (o) => ({
            componentId: c.id,
            start: iso(o.start),
            end: iso(o.fullEnd),
          }),
        )
      : isAdvanceFee(c)
        ? owedAdvanceOccurrences(
            calendar,
            c.occurrence.cadence,
            evidence.noMinimum ? undefined : c.minimumTerm,
            instant(evidence.asOf),
            end,
          ).owed.map((o) => ({
            componentId: c.id,
            start: iso(o.start),
            end: iso(o.term || evidence.noMinimum ? o.end : o.fullEnd),
          }))
        : [],
  );
}

/** MERGE-RECORDS-1: may time that is still to pass bring a charge under this
 * plan? Null once the service has ended by the review instant: all it owes is
 * due by then. Otherwise the instant of the next bill, or none when that
 * waits for an end nobody knows yet. `evidence` is what the review left, so
 * its service end is the one actual use set; cycles are the review's own. */
function upcomingBill(
  plan: Pick<BillingPlan, 'schedule' | 'components'>,
  evidence: ServiceSpan,
): { readonly nextBill: string | null } | null {
  const asOf = instant(evidence.asOf);
  const anchor = instant(evidence.anchor);
  const end =
    evidence.serviceEnd === null ? null : instant(evidence.serviceEnd);
  if (end !== null && end <= asOf) return null;
  const calendar = new BillingCalendar(anchor, evidence.zone);
  // The first instant after now at which a cycle of this cadence turns.
  const turns = (cadence: BillingPlan['schedule'], advance: boolean) => {
    if (cadence.kind === 'onServiceEnd') return end;
    if (advance && anchor > asOf) return anchor;
    const next = occurrences(
      calendar,
      cadence,
      Math.max(asOf, anchor) + 1,
      null,
    ).at(-1)!.fullEnd;
    return end === null ? next : Math.min(next, end);
  };
  const next = [
    turns(plan.schedule, plan.components.some(isAdvanceTime)),
    ...plan.components.flatMap((c) =>
      isAdvanceFee(c) ? [turns(c.occurrence.cadence, true)] : [],
    ),
  ].filter((at) => at !== null);
  return { nextBill: next.length ? iso(Math.min(...next)) : null };
}

/** BILL-AT-CAP-1: when the period now running would be owed. */
export interface NextDue {
  readonly start: string;
  /** Owed then in any case. */
  readonly end: string;
  /** The moment its price is reached if the time goes on; null when no time
   * is charged yet. */
  readonly from: string | null;
}

interface Reached {
  readonly quote: ReturnType<typeof quoteBillingCycle>;
  readonly evidence: BillingQuoteEvidence;
  readonly cycle: { readonly start: string; readonly end: string };
}
interface Waits {
  readonly quote: null;
  readonly next: NextDue;
}

/** BILL-AT-CAP-1: the running period rated to its end, when its price can no
 * longer change; else when that would be. The calculation decides it, never a
 * day count. Null when nothing runs, or an earlier period is not settled:
 * those that have ended come first. Beside it the periods of this rule. */
function reachedPeriod(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  said: Said,
) {
  const anchor = instant(evidence.anchor),
    asOf = instant(evidence.asOf),
    settled = instant(evidence.periodStart),
    end =
      evidence.serviceEnd === null ? Infinity : instant(evidence.serviceEnd);
  const calendar = new BillingCalendar(anchor, evidence.zone);
  const idle = isIdle(use);
  const rated: BillingQuoteEvidence = {
    ...evidence,
    owed: 'priceReached',
    ...(use &&
      !idle &&
      serviceUseCoverage(
        use,
        plan.serviceUnit,
        evidence.asOf,
        evidence.serviceEnd,
      )),
  };
  const reach = asOf + blockReach(plan.schedule);
  const charged = idle || asOf <= anchor ? [] : chargedTime(rated, reach);
  const periodsOf = (through: number, last: number | null) =>
    reachedPeriods(calendar, plan.schedule, charged, through, last);
  const found = (
    running: Reached | Waits | null,
    ahead: () => Reached | Waits | null = () => null,
  ) => ({ periodsOf, running, ahead });
  if (asOf <= anchor || end <= asOf) return found(null);
  const ahead = periodsOf(reach, null);
  const at = ahead.findIndex((o) => asOf < o.fullEnd);
  // Reviewed past this period's end before its time was corrected: bills that
  // reach further are compared with the period they reach to, never with a
  // shorter one, unless the period now running adds to them already.
  const billedTo = ahead.findIndex((o) => settled <= o.fullEnd);
  const running = () => {
    const past = billedTo < 0 ? ahead.length - 1 : billedTo;
    const now = past > at ? rate(ahead.slice(at, past)) : null;
    return now?.quote && addsToBills(now.quote)
      ? now
      : rate(ahead.slice(Math.max(at, past)));
  };
  return settled < ahead[at]!.start
    ? found(null, running)
    : found(running(), running);

  function rate(periods: ReturnType<typeof periodsOf>): Reached | Waits | null {
    // Billed past the end of the service: no period runs any more.
    if (periods[0]!.start >= end) return null;
    const start = iso(periods[0]!.start);
    let reached: Reached | null = null;
    // The rule's days can end inside a block: when the price of the whole
    // block is reached at once, it is billed at once.
    for (const period of periods) {
      const cycle = { start, end: iso(Math.min(period.fullEnd, end)) };
      const evidence = { ...rated, periodStart: start };
      const waits = (from: string | null): Reached | Waits =>
        reached ?? {
          quote: null,
          next: { ...cycle, from },
        };
      if (idle) return waits(null);
      try {
        const quote = quoteBillingCycle(plan, evidence, cycle.end);
        reached = { quote, evidence, cycle };
      } catch (error) {
        if (error instanceof PriceNotReached) return waits(error.from);
        throw said(error);
      }
      if (period.block || period.fullEnd >= end) break;
    }
    return reached;
  }
}

/** With service-use evidence, actual use first sets the service end, the
 * due cycle follows, then the engagement supplies the actual coverage. An
 * advance fee is due for each opened cycle even before any cycle closes. */
export function reviewArrearsCharges(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  input?: ServiceUseInput,
  /** s3b: `periodStart` is a coverage checkpoint (reviewPeriodStart). A due
   * review leaves here what it owed through earlier instants, for the days its
   * lines are for (BILLING-FOLLOWUPS-1); it is no part of the review itself. */
  options?: {
    readonly checkpoint?: boolean;
    /** EARLY-OUT-1: the starts live charges were counted from, when the
     * service now starts at another moment. */
    readonly billedFrom?: readonly BilledStart[] | undefined;
    owed?: OwedThrough | undefined;
    /** PRICE-KIND-1: asked for by `asked`: what the time until the review comes
     * to, also of a period that still runs, and what of it is not billed. */
    soFar?: 'asked' | TimeSoFar | null | undefined;
    /** HIRE-CORRECT-1: only what the whole service costs, ending as it is
     * planned now: `until` where neither it nor a rule says otherwise. The
     * amount is left here, and nothing is due. */
    readonly whole?:
      | {
          readonly until: string;
          cents?: string;
          /** The same by part of the rule. */
          parts?: Readonly<Record<string, string>>;
          /** OUTSIDE-1: what of it only a least amount or time added. */
          least?: LeastAdded;
        }
      | undefined;
    /** PAUSE-RENT-1: the same with its pauses counted as use, only when it has
     * any: whether taking them off changes the price is asked, never guessed. */
    owedUnpaused?: OwedThrough | undefined;
    /** MONEY-ASKS-1: the live lines, some of them let go by a void: what each
     * of those counts as billed is left here. Without `whole` nothing else is
     * reviewed. */
    waived?: WaivedAsk | undefined;
    /** LOST-UNIT-1B: it was lost before a minimum of the rule was reached. */
    minimumDropped?: true | undefined;
    /** FEE-AT-28-1, only of a plan that is `billedWithTime`. */
    readonly withTime?: FeeTurn | undefined;
  },
) {
  if (options && !options.whole && droppedMinimum(plan, evidence, input))
    options.minimumDropped = true;
  // The protocol shape is enforced where it is consumed, so any provider's
  // decoder is held to it (northstar.service-use/v1).
  const off = calledOffSpans(evidence);
  const use = input && {
    ...input,
    snapshot: ServiceUseSnapshotSchema.parse(input.snapshot),
  };
  if (use) use.snapshot = useWithoutCalledOff(use.snapshot, off);
  if (off.length) evidence.bands = bandsWithoutCalledOff(evidence.bands, off);
  // Early return is a rule key: it is rated under calculation v4 only, so a
  // plan that does not declare it cannot be handed one. LOST-UNIT-1B: a use that
  // ended with a loss is no early return, whatever the plan declares.
  if (use?.earlyReturn && !evidence.noMinimum && !hasBillingRules(plan))
    throw new Error('Early return requires calculation v4');
  // Advance fees are rated on the agreed interval, so its end is kept before
  // actual use moves the service end.
  if (hasBillingTiming(plan) && evidence.agreedEnd === undefined)
    evidence.agreedEnd = evidence.serviceEnd;
  if (use) {
    startService(evidence, use, options);
    // Before the service end moves: the agreed end compared is the record's.
    serviceUseRefusal(use, evidence);
    const term = evidence.noMinimum ? undefined : use.earlyReturn?.minimumTerm;
    evidence.serviceEnd = serviceUseEnd(
      use.snapshot,
      use.subjectId,
      evidence.serviceEnd,
      use.earlyReturn,
      term && minimumTermEnd(evidence, term),
    );
    // LOST-UNIT-1B: what is billed in advance is billed for the agreed time, and
    // no time is agreed after a loss: a period it cuts short is a part of one.
    if (
      evidence.noMinimum &&
      evidence.agreedEnd !== undefined &&
      evidence.serviceEnd !== null &&
      (evidence.agreedEnd === null ||
        instant(evidence.agreedEnd) > instant(evidence.serviceEnd))
    )
      evidence.agreedEnd = evidence.serviceEnd;
    refuseReturnedBeforeStart(use, evidence);
    // A rule that also bills once its price is reached has periods of its own,
    // and finds one not billed yet by itself (`unbilledPeriod`): its checkpoint
    // stays where it is.
    if (
      options?.checkpoint &&
      options.billedFrom &&
      !hasBillingPriceReached(plan)
    )
      evidence.periodStart = movedPeriodStart(plan, evidence);
  }
  const over = endCalledOff(evidence, use);
  if (options?.billedFrom && evidence.termPins)
    evidence.termPins = [...movedTermPins(plan, evidence, options.billedFrom)];
  if (options?.soFar === 'asked')
    options.soFar = timeSoFar(plan, structuredClone(evidence), use);
  if (options?.waived) {
    options.waived.counted = waivedNow(
      plan,
      structuredClone(evidence),
      use,
      options.waived.lines,
      options.whole?.until,
    );
    if (!options.whole) return { status: 'notDue' as const };
  }
  // Cancelled before any of it began: nothing is owed, also no fee or minimum.
  if (over === 'never') {
    if (options?.whole) Object.assign(options.whole, { cents: '0', parts: {} });
    const billed = options?.whole ? null : allBilled(evidence);
    return {
      status: 'notDue' as const,
      ...(billed && { overBilled: { cents: String(billed), goesOn: false } }),
    };
  }
  if (options?.whole) {
    Object.assign(
      options.whole,
      wholePrice(plan, evidence, use, options.whole.until),
    );
    return { status: 'notDue' as const };
  }
  const said = wordsFor(evidence, use, options?.billedFrom !== undefined);
  const paused = isBroken(evidence, use) && !hasBillingUnusedTimeCredit(plan);
  if (!hasBillingPriceReached(plan) && !paused)
    return reviewCharges(plan, evidence, use, options, said);
  // Before the review, which moves the evidence to the period it rates.
  const now = structuredClone(evidence);
  const review = reviewCharges(plan, evidence, use, options, said);
  // A bill that adds something, or nothing, is no more than the time until now
  // costs, so only the others are worked out once more.
  if (review.status === 'due' && !takesBack(review.quote)) return review;
  const overBilled = overBilledOf(plan, now, use, said);
  // Nothing is billed until the time costs more, whenever that may be.
  if (overBilled) return { ...review, next: undefined, overBilled };
  // PAUSE-RENT-1: the time after the bills costs by now what they charge too
  // much for the time before: nothing to give back, and nothing to refuse.
  return paused && review.status === 'due'
    ? { ...review, waits: true as const }
    : review;
}

/**
 * LOST-UNIT-1B: whether a minimum of the rule would have charged more than the
 * time until the loss costs. Both amounts are worked out by the calculation
 * that bills; a rule without a minimum is not asked.
 */
function droppedMinimum(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
): boolean {
  if (
    !evidence.noMinimum ||
    !(statesMinimum(plan) || use?.earlyReturn?.minimumTerm)
  )
    return false;
  // Its use is over, so what is recorded of it holds for all time to come, also
  // until a minimum term ends.
  const over = use && {
    ...use,
    snapshot: { ...use.snapshot, asOf: '9999-01-01T00:00:00.000Z' },
  };
  const price = (of: BillingQuoteEvidence) => {
    const whole: { until: string; cents?: string } = { until: evidence.asOf };
    reviewArrearsCharges(plan, of, structuredClone(over), { whole });
    return BigInt(whole.cents ?? '0');
  };
  const lost = structuredClone(evidence);
  const charged = price(lost);
  const bound = structuredClone(evidence);
  delete bound.noMinimum;
  // Only the minimums differ: both end the agreed time with the loss.
  if (lost.agreedEnd !== undefined) bound.agreedEnd = lost.agreedEnd;
  return price(bound) > charged;
}

/** Null when it cannot be told: a figure is then left out, never guessed. */
function timeSoFar(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
): TimeSoFar | null {
  const through = Math.min(
    instant(evidence.asOf),
    evidence.serviceEnd === null ? Infinity : instant(evidence.serviceEnd),
  );
  if (through <= instant(evidence.anchor) || isIdle(use))
    return evidence.allocations.length ? null : { total: '0', unbilled: '0' };
  try {
    const { lines } = quoteBillingCycle(
      plan,
      untilNow(plan, evidence, use),
      iso(through),
    );
    const sum = (of: (line: (typeof lines)[number]) => bigint) =>
      String(lines.reduce((total, line) => total + of(line), 0n));
    return {
      total: sum((line) => BigInt(line.entitlementCents)),
      unbilled: sum((line) => {
        const more = BigInt(line.differenceCents);
        return more > 0n ? more : 0n;
      }),
    };
  } catch {
    return null;
  }
}
/** The evidence of all the time until the review. */
const untilNow = (
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
) => ({
  ...evidence,
  periodStart: evidence.anchor,
  ...(use &&
    serviceUseCoverage(
      use,
      plan.serviceUnit,
      evidence.asOf,
      evidence.serviceEnd,
    )),
});
/** MONEY-ASKS-1: by the running total that says which days a line is for. */
function waivedNow(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  lines: readonly RentLine[],
  /** The whole service as it is planned, or absent: until the review. */
  until?: string,
) {
  const end = evidence.serviceEnd;
  const asOf =
    until && instant(until) > instant(evidence.asOf) ? until : evidence.asOf;
  const through = Math.min(
    instant(asOf),
    end === null ? Infinity : instant(end),
  );
  const begun = through > instant(evidence.anchor) && !isIdle(use);
  return waivedCounts(
    lines,
    begun
      ? owedThrough(plan, untilNow(plan, { ...evidence, asOf }, use))
      : () => 0n,
    through,
    begun && (end === null || instant(end) > through),
    advanceComponentIds(plan),
  );
}
/** HIRE-CORRECT-1: the whole service in one quote, by the calculation that
 * bills it. */
function wholePrice(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  until: string,
): {
  readonly cents: string;
  readonly parts: Record<string, string>;
  readonly least: LeastAdded;
} {
  const end = evidence.serviceEnd ?? until;
  const { lines } = quoteBillingCycle(
    plan,
    {
      ...evidence,
      periodStart: evidence.anchor,
      ...(use && serviceUseCoverage(use, plan.serviceUnit, end, end)),
      // A minimum term can end after it is back.
      asOf: Date.parse(end) > Date.parse(evidence.asOf) ? end : evidence.asOf,
    },
    end,
    false,
  );
  const parts: Record<string, string> = {};
  for (const line of lines)
    parts[line.componentId] = String(
      BigInt(parts[line.componentId] ?? '0') + BigInt(line.entitlementCents),
    );
  return {
    cents: String(
      Object.values(parts).reduce((sum, cents) => sum + BigInt(cents), 0n),
    ),
    parts,
    least: leastAdded(plan, evidence, use, lines, until),
  };
}

/** OUTSIDE-1: what a least amount or a least time of a rule added to its whole
 * price, in the cents of its lines. */
export interface LeastAdded {
  /** By part of the rule; null where a least one is stated and what it added
   * cannot be told apart. */
  readonly parts: Readonly<Record<string, string | null>>;
  /** Its least time ends after what is agreed, and all of it is charged. */
  readonly longer?: true;
}
/** Read from what the calculation says of its own lines; nothing is priced
 * again, and what it does not say is null. */
function leastAdded(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  lines: ReturnType<typeof quoteBillingCycle>['lines'],
  until: string,
): LeastAdded {
  const term = evidence.noMinimum ? undefined : use?.earlyReturn?.minimumTerm;
  const parts: Record<string, string | null> = {};
  for (const c of plan.components) {
    if (c.kind !== 'time' || !(c.minimumMoney || c.minimumDuration)) continue;
    let added: bigint | null = 0n;
    for (const line of lines.filter((one) => one.componentId === c.id)) {
      const cents = withoutLeast(line.derivation);
      added =
        added === null || cents === null
          ? null
          : added + BigInt(line.entitlementCents) - cents;
    }
    if (added !== 0n) parts[c.id] = added === null ? null : String(added);
  }
  return {
    parts,
    ...(term &&
      minimumTermEnd(evidence, term) > instant(until) && {
        longer: true as const,
      }),
  };
}
/** A fraction as `Fraction.toString` writes it, or a decimal of a price. */
const fractionOf = (text: string) => {
  const [n, d] = text.split('/');
  return d === undefined ? decimal(text) : new Fraction(BigInt(n!), BigInt(d));
};
/** What a time line comes to by its windows alone, before a least amount;
 * null where one of them was priced another way. */
function withoutLeast(derivation: readonly unknown[]): bigint | null {
  let sum = zero;
  for (const window of derivation as readonly Readonly<
    Record<string, unknown>
  >[]) {
    const { raw, cap, quantity, discountRate } = window;
    if (
      typeof raw !== 'string' ||
      typeof quantity !== 'string' ||
      window.agreed
    )
      return null;
    const price = fractionOf(raw);
    const kept =
      typeof discountRate === 'string'
        ? one.minus(decimal(discountRate).over(integer(100)))
        : one;
    sum = sum.plus(
      (typeof cap === 'string' ? price.min(fractionOf(cap)) : price)
        .times(kept)
        .times(fractionOf(quantity)),
    );
  }
  return sum.cents();
}

/** More is billed than the time until the review costs. */
export interface OverBilled {
  readonly cents: string;
  /** Time after the review is charged as far as known now, so later bills can
   * take it off; else only a credit can. */
  readonly goesOn: boolean;
  /** PAUSE-RENT-1: the part of it that no later bill takes off although time
   * goes on: use or a fee of a period of its own, never of the running time. */
  readonly ended?: string;
}

/**
 * BILL-AT-CAP-1, review round 2: how much more the live bills charge than the
 * time until the review costs. An early bill is the price of the time so far,
 * so only time corrected since can make it more. Billing goes on, and the
 * next bills are smaller by it; it must never go unsaid.
 */
function overBilledOf(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  said: Said,
): OverBilled | null {
  const billed = allBilled(evidence);
  if (billed === null) return null;
  const through = Math.min(
    instant(evidence.asOf),
    evidence.serviceEnd === null ? Infinity : instant(evidence.serviceEnd),
  );
  // Not begun, or not handed over any more: the time costs nothing.
  if (through <= instant(evidence.anchor) || isIdle(use))
    return { cents: String(billed), goesOn: true };
  try {
    const until = untilNow(plan, evidence, use);
    const { lines } = quoteBillingCycle(plan, until, iso(through));
    const overOf = (of: typeof lines) =>
      of.reduce((sum, line) => {
        const difference = BigInt(line.differenceCents);
        return difference < 0n ? sum - difference : sum;
      }, 0n);
    const over = overOf(lines);
    if (over <= 0n) return null;
    const ended = overOf(
      lines.filter((line) => periodKind(line.occurrence) !== 'time'),
    );
    // RENT-STOPS-1: one that is on its way back is charged no more, so no later
    // bill can take anything off, although its use has no end yet.
    const collected = use?.snapshot.engagements.some(
      (one) =>
        one.subjectId === use.subjectId &&
        one.pauses.some((p) => p.reason === 'collected' && p.end === null),
    );
    const goesOn =
      !collected &&
      until.bands.some((band) =>
        band.intervals.some(
          (span) =>
            span.end === null || instant(span.end) > instant(evidence.asOf),
        ),
      );
    return {
      cents: String(over),
      goesOn,
      ...(goesOn && ended > 0n && { ended: String(ended) }),
    };
  } catch (error) {
    throw said(error);
  }
}

interface LeftOwed {
  owed?: OwedThrough | undefined;
  owedUnpaused?: OwedThrough | undefined;
}
function leaveOwed(
  left: LeftOwed,
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
) {
  left.owed = owedThrough(plan, evidence);
  if (evidence.pauses.length)
    left.owedUnpaused = owedThrough(plan, { ...evidence, pauses: [] });
}

function reviewCharges(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  options:
    | ({
        readonly checkpoint?: boolean;
        readonly withTime?: FeeTurn | undefined;
      } & LeftOwed)
    | undefined,
  said: Said,
) {
  // The service end is current here (actual use moved it above).
  const early = hasBillingPriceReached(plan)
    ? reachedPeriod(plan, evidence, use, said)
    : undefined;
  const reached = early?.running;
  if (reached?.quote) {
    const { quote, cycle } = reached;
    Object.assign(evidence, reached.evidence);
    if (options) leaveOwed(options, plan, evidence);
    return {
      status: 'due' as const,
      cycle,
      quote,
      quoteDigest: digest({
        cycle,
        inputDigest: quote.inputDigest,
        resultDigest: quote.resultDigest,
      }),
    };
  }
  const next = reached && { next: reached.next };
  let cycle = dueArrearsCycle(plan, evidence, options, early?.periodsOf);
  if (early && !cycle) cycle = unbilledPeriod(early.periodsOf);
  const turn = billedWithTime(plan) ? options?.withTime : undefined;
  if (turn) {
    const billed = withItsTime(turn);
    if (!billed) return { status: 'notDue' as const, ...next };
    if (options) leaveOwed(options, plan, evidence);
    const { cycle, quote } = billed;
    return {
      status: 'due' as const,
      cycle,
      quote,
      quoteDigest: digest({
        cycle,
        inputDigest: quote.inputDigest,
        resultDigest: quote.resultDigest,
      }),
    };
  }
  const timed = plan.components.some(
    (c) => isAdvanceFee(c) || isAdvanceTime(c),
  );
  const advance = timed ? dueAdvanceCycles(plan, evidence) : [];
  if (!cycle && !advance.length) return { status: 'notDue' as const, ...next };
  // s3b: an advance-only review rates only advance components, so it matches
  // only their prior allocations (an arrears line drafted earlier is not the
  // review's to match). Plans without allocations are unchanged.
  if (!cycle && evidence.allocations.length) {
    const rated = advanceComponentIds(plan);
    evidence.allocations = evidence.allocations.filter((a) =>
      rated.has(a.componentId),
    );
  }
  // Advance coverage reads actual use through the review instant, so the
  // snapshot must be complete through it, not only through a closed cycle.
  if (use)
    Object.assign(
      evidence,
      serviceUseCoverage(
        use,
        plan.serviceUnit,
        advance.length ? evidence.asOf : cycle!.end,
        evidence.serviceEnd,
      ),
    );
  // With no closed cycle the arrears prefix is empty: only advance is rated.
  let quote = rate(cycle?.end ?? evidence.periodStart);
  // BILL-AT-CAP-1: time corrected after a bill can make an ended period cost
  // less than all the bills until now, which paid for later time too. They
  // are compared with the next periods then; only the whole service, once it
  // has ended, can say that something has to be given back.
  while (early && cycle && takesBack(quote)) {
    const from = instant(cycle.end);
    const end = evidence.serviceEnd && instant(evidence.serviceEnd);
    const later = early
      .periodsOf(Math.min(instant(evidence.asOf), end || Infinity), end || null)
      .find((o) => o.closed && o.start >= from);
    if (!later) {
      const ahead = early.ahead();
      if (!ahead) break;
      if (!ahead.quote) return { status: 'notDue' as const, next: ahead.next };
      if (takesBack(ahead.quote)) return { status: 'notDue' as const };
      Object.assign(evidence, ahead.evidence);
      ({ cycle, quote } = ahead);
      break;
    }
    cycle = { start: iso(later.start), end: iso(later.end) };
    evidence.periodStart = cycle.start;
    quote = rate(cycle.end);
  }
  const periodsOf = early?.periodsOf ?? scheduled(plan, evidence);
  // BATCH-275: the same where bills for later time stand and the periods are
  // others now (another rhythm): an ended period costs less than those bills.
  // Nothing is too much while all the time until now costs at least what is
  // billed: the later periods bill the rest. Once the service has ended, only
  // its last period can say how much is too much; while it runs, the first says.
  if (cycle && !early && takesBack(quote) && !addsToBills(quote)) {
    const over = overBilledOf(plan, structuredClone(evidence), use, said);
    const ended =
      evidence.serviceEnd !== null &&
      instant(evidence.serviceEnd) <= instant(evidence.asOf);
    while ((!over || ended) && !addsToBills(quote)) {
      const later = laterPeriod(cycle.end);
      if (!later) {
        if (!over) return { status: 'notDue' as const, ...next };
        break;
      }
      cycle = later;
      evidence.periodStart = cycle.start;
      quote = rate(cycle.end);
    }
  }
  // PAUSE-RENT-1: the same for down time entered after a bill: later periods
  // take off what the earlier ones cost less. One whose time costs nothing more
  // is passed too, or it would read as if nothing after it were due. A period
  // that still has another charge to make is billed first.
  while (cycle && isBroken(evidence, use) && !addsToBills(quote)) {
    // CREDIT-AHEAD-1: such a rule says itself what it gives back, and when;
    // time that costs nothing more is passed there too.
    if (hasBillingUnusedTimeCredit(plan) && takesBack(quote)) break;
    const later = laterPeriod(cycle.end);
    if (!later) {
      // Nor may it hide the period now running, once its price is reached.
      const ahead = early?.ahead();
      if (ahead?.quote && addsToBills(ahead.quote)) {
        Object.assign(evidence, ahead.evidence);
        ({ cycle, quote } = ahead);
      }
      break;
    }
    cycle = later;
    evidence.periodStart = cycle.start;
    quote = rate(cycle.end);
  }
  if (options) leaveOwed(options, plan, evidence);
  const quoteDigest = digest({
    cycle,
    inputDigest: quote.inputDigest,
    resultDigest: quote.resultDigest,
  });
  // Plans without an advance fee keep their review bytes.
  return timed
    ? { status: 'due' as const, cycle, advance, quote, quoteDigest }
    : { status: 'due' as const, cycle, quote, quoteDigest, ...next };

  /** FEE-AT-28-1: a fee on the bill of a period of its time, from the start of
   * the service on. A bill for days before that start is not one of its own. */
  function withItsTime(turn: FeeTurn) {
    if (turn === 'waits' || instant(turn.end) <= instant(evidence.anchor))
      return null;
    const cycle = { start: evidence.anchor, end: turn.end };
    evidence.owed = 'withTime';
    evidence.periodStart = cycle.start;
    if (use)
      Object.assign(
        evidence,
        serviceUseCoverage(
          use,
          plan.serviceUnit,
          // What is known of the use ends now, also on a bill that ends later.
          iso(Math.min(instant(cycle.end), instant(evidence.asOf))),
          evidence.serviceEnd,
        ),
      );
    return { cycle, quote: rate(cycle.end) };
  }
  /** The first period that has ended and begins at this moment or later. */
  function laterPeriod(from: string) {
    const end = evidence.serviceEnd && instant(evidence.serviceEnd);
    const later = periodsOf(
      Math.min(instant(evidence.asOf), end || Infinity),
      end || null,
    ).find((o) => o.closed && o.start >= instant(from));
    return later && { start: iso(later.start), end: iso(later.end) };
  }
  function rate(end: string, of = evidence) {
    try {
      return quoteBillingCycle(plan, of, end);
    } catch (error) {
      throw said(error);
    }
  }
  /** Review round 2: a period that ended and is not billed although a review
   * went past it: the draft it stood on was withdrawn after a correction, or
   * its invoice voided. The first whose time costs more than the live bills. */
  function unbilledPeriod(periodsOf: PeriodsOf) {
    const end =
      evidence.serviceEnd === null ? null : instant(evidence.serviceEnd);
    const through = Math.min(instant(evidence.asOf), end ?? Infinity);
    if (through <= instant(evidence.anchor) || isIdle(use)) return null;
    const ended = periodsOf(through, end).filter((o) => o.closed);
    const adds = (o: Occurrence) => {
      const of = {
        ...evidence,
        periodStart: iso(o.start),
        ...(use &&
          serviceUseCoverage(
            use,
            plan.serviceUnit,
            iso(o.end),
            evidence.serviceEnd,
          )),
      };
      return addsToBills(rate(iso(o.end), of));
    };
    const last = ended.at(-1);
    if (!last || !adds(last)) return null;
    const first = ended.find(adds)!;
    evidence.periodStart = iso(first.start);
    return { start: evidence.periodStart, end: iso(first.end) };
  }
}

type Said = (error: unknown) => unknown;
/** What a refusal of the calculation says, wherever the review asks it. Fix
 * round 2 R3: an unmatched issued charge names the issued start when Generate
 * knows it. EARLY-OUT-1: the start may be a hand-over, and a start that moved
 * may lie before every price. */
function wordsFor(
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
  moved: boolean,
): Said {
  const fromHandOver = use?.earlyHandOver === 'handOver';
  return (error) => {
    const first = Math.min(
      ...evidence.tables.map((table) => instant(table.effectiveFrom)),
    );
    if (
      moved &&
      error instanceof Error &&
      error.message === 'Missing effective rate table' &&
      first > instant(evidence.anchor)
    )
      return movedBeforePrices(
        evidence.zone,
        evidence.anchor,
        iso(first),
        fromHandOver,
      );
    return fromHandOver &&
      error instanceof BillingReviewRefusal &&
      error.code === 'billing.issuedChargesUnmatched'
      ? issuedChargesUnmatched(evidence.zone, undefined, true)
      : withIssuedStart(error, use?.issuedFrom);
  };
}

/** EARLY-OUT-1: puts the evidence on the service's one start before anything
 * is counted from it. A plan that does not charge from the hand-over, and a
 * hand-over at the agreed start or later, leave it as it was read. */
function startService(
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput,
  options?: { readonly checkpoint?: boolean },
) {
  const agreed = evidence.anchor;
  const start = serviceUseStart(use, agreed);
  if (Date.parse(start) < Date.parse(agreed)) {
    evidence.agreedStart = agreed;
    evidence.anchor = start;
    // Without a checkpoint the review starts where the service does.
    if (!options?.checkpoint) evidence.periodStart = start;
  }
}

/** Not handed over (any more): nothing runs, and nothing is wrong either. */
const isIdle = (use: ServiceUseInput | undefined) =>
  use !== undefined &&
  engagementsWithUse(use.snapshot, use.subjectId).length === 0;

/** PAUSE-RENT-1: a pause stands on the use that is billed. */
const isPaused = (use: ServiceUseInput | undefined) =>
  use !== undefined &&
  engagementsWithUse(use.snapshot, use.subjectId).some(
    ({ pauses }) => pauses.length > 0,
  );

/** The same where the billed record was cancelled for a while. */
const isBroken = (
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
) => isPaused(use) || openedAgain(evidence);

/** What stands on bills under this rule; null when nothing does. */
function allBilled(evidence: BillingQuoteEvidence): bigint | null {
  const billed = evidence.allocations.reduce(
    (sum, a) => sum + BigInt(a.allocatedCents) + BigInt(a.reservedCents),
    0n,
  );
  return billed > 0n ? billed : null;
}

/**
 * CANCELLED-CHARGES-1: a cancelled record's service ended when it was
 * cancelled. What the rule itself says of an early end still counts: a minimum
 * term, and an early return that is billed to the agreed end. `never`: none of
 * its time had begun, or what it bills by never was out.
 */
function endCalledOff(
  evidence: BillingQuoteEvidence,
  use: ServiceUseInput | undefined,
): 'never' | undefined {
  const since = calledOffSince(evidence);
  if (since === null) return undefined;
  const idle = isIdle(use);
  const held =
    !idle &&
    (use?.earlyReturn?.bill === 'agreedEnd' ||
      use?.earlyReturn?.minimumTerm !== undefined);
  if (
    !held &&
    (evidence.serviceEnd === null || instant(evidence.serviceEnd) > since)
  )
    evidence.serviceEnd = iso(since);
  return idle ||
    since <= instant(evidence.anchor) ||
    (evidence.serviceEnd !== null &&
      instant(evidence.serviceEnd) <= instant(evidence.anchor))
    ? 'never'
    : undefined;
}

const addsToBills = (quote: ReturnType<typeof quoteBillingCycle>) =>
  quote.lines.some((line) => BigInt(line.differenceCents) > 0n);
const takesBack = (quote: ReturnType<typeof quoteBillingCycle>) =>
  quote.lines.some((line) => BigInt(line.differenceCents) < 0n);

/** The end of a minimum term counted in periods from service start, on the
 * same civil calendar as the pricing windows (months clamp from the original
 * day; a day is one local day at the anchor's wall time). */
function minimumTermEnd(
  evidence: Pick<BillingQuoteEvidence, 'anchor' | 'zone'>,
  term: { period: BillingPeriod; count: number },
) {
  return termEnd(
    new BillingCalendar(instant(evidence.anchor), evidence.zone),
    term,
  );
}
