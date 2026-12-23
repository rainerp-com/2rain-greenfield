import {
  hasBillingRules,
  hasBillingTiming,
  type BillingPeriod,
  type BillingPlan,
} from '../../../canonical-model/src/billing.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from '../../../canonical-model/src/billing-evidence.js';
import { ServiceUseSnapshotSchema } from '../../../canonical-model/src/service-evidence.js';
import { BillingCalendar, instant, iso } from './calendar.js';
import {
  occurrences,
  openedOccurrences,
  owedAdvanceOccurrences,
  termEnd,
} from './occurrences.js';
import { isAdvanceFee, isAdvanceTime, quoteBillingCycle } from './quote.js';
import { owedThrough } from './running-total.js';
import { digest } from './terms.js';
import type { OwedThrough } from '../../../canonical-model/src/billing-cover.js';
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

/** The service anchor survives invoice boundaries. A read cannot move the
 * accounting for prior coverage or make the next occurrence due early. */
export function dueArrearsCycle(
  plan: BillingPlan,
  evidence: Pick<
    BillingQuoteEvidence,
    'zone' | 'anchor' | 'asOf' | 'serviceEnd' | 'periodStart'
  >,
  /** s3b: `periodStart` is a coverage checkpoint; it is moved first
   * (reviewPeriodStart). */
  options?: { readonly checkpoint?: boolean },
) {
  if (options?.checkpoint)
    evidence.periodStart = reviewPeriodStart(plan, evidence);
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
  const periods = occurrences(
    new BillingCalendar(anchor, evidence.zone),
    plan.schedule,
    horizon,
    end,
  );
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
): string {
  const anchor = instant(evidence.anchor);
  const end =
    evidence.serviceEnd === null ? null : instant(evidence.serviceEnd);
  const horizon = Math.min(instant(evidence.asOf), end ?? Infinity);
  const periods =
    horizon > anchor
      ? occurrences(
          new BillingCalendar(anchor, evidence.zone),
          plan.schedule,
          horizon,
          end,
        )
      : [];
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
    'zone' | 'anchor' | 'asOf' | 'serviceEnd'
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
            c.minimumTerm,
            instant(evidence.asOf),
            end,
          ).owed.map((o) => ({
            componentId: c.id,
            start: iso(o.start),
            end: iso(o.term ? o.end : o.fullEnd),
          }))
        : [],
  );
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
  },
) {
  // The protocol shape is enforced where it is consumed, so any provider's
  // decoder is held to it (northstar.service-use/v1).
  const use = input && {
    ...input,
    snapshot: ServiceUseSnapshotSchema.parse(input.snapshot),
  };
  // Early return is a rule key: it is rated under calculation v4 only, so a
  // plan that does not declare it cannot be handed one.
  if (use?.earlyReturn && !hasBillingRules(plan))
    throw new Error('Early return requires calculation v4');
  // Advance fees are rated on the agreed interval, so its end is kept before
  // actual use moves the service end.
  if (hasBillingTiming(plan) && evidence.agreedEnd === undefined)
    evidence.agreedEnd = evidence.serviceEnd;
  if (use) {
    startService(evidence, use, options);
    // Before the service end moves: the agreed end compared is the record's.
    serviceUseRefusal(use, evidence);
    const term = use.earlyReturn?.minimumTerm;
    evidence.serviceEnd = serviceUseEnd(
      use.snapshot,
      use.subjectId,
      evidence.serviceEnd,
      use.earlyReturn,
      term && minimumTermEnd(evidence, term),
    );
    refuseReturnedBeforeStart(use, evidence);
    if (options?.checkpoint && options.billedFrom)
      evidence.periodStart = movedPeriodStart(plan, evidence);
  }
  if (options?.billedFrom && evidence.termPins)
    evidence.termPins = [...movedTermPins(plan, evidence, options.billedFrom)];
  // The service end is current here (actual use moved it above).
  const cycle = dueArrearsCycle(plan, evidence, options);
  const timed = plan.components.some(
    (c) => isAdvanceFee(c) || isAdvanceTime(c),
  );
  const advance = timed ? dueAdvanceCycles(plan, evidence) : [];
  if (!cycle && !advance.length) return { status: 'notDue' as const };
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
  // Fix round 2 R3: an unmatched issued charge names the issued start
  // when Generate knows it.
  let quote;
  try {
    quote = quoteBillingCycle(
      plan,
      evidence,
      cycle?.end ?? evidence.periodStart,
    );
  } catch (error) {
    const first = Math.min(
      ...evidence.tables.map((t) => instant(t.effectiveFrom)),
    );
    if (
      options?.billedFrom &&
      error instanceof Error &&
      error.message === 'Missing effective rate table' &&
      Number.isFinite(first) &&
      first > instant(evidence.anchor)
    )
      throw movedBeforePrices(evidence.zone, evidence.anchor, iso(first));
    throw use?.earlyHandOver === 'handOver' &&
      error instanceof BillingReviewRefusal &&
      error.code === 'billing.issuedChargesUnmatched'
      ? issuedChargesUnmatched(evidence.zone, undefined, true)
      : withIssuedStart(error, use?.issuedFrom);
  }
  if (options) options.owed = owedThrough(plan, evidence);
  const quoteDigest = digest({
    cycle,
    inputDigest: quote.inputDigest,
    resultDigest: quote.resultDigest,
  });
  // Plans without an advance fee keep their review bytes.
  return timed
    ? { status: 'due' as const, cycle, advance, quote, quoteDigest }
    : { status: 'due' as const, cycle, quote, quoteDigest };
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
