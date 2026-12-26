/**
 * FEE-AT-28-1: a fee charged once that goes with the first bill of the time it
 * belongs to (`billedWithTime`). This is the one place that says when: Generate,
 * its preview, the daily run, the charge so far and "Ready to bill" all ask it.
 * It works out no amount and no moment of its own. The time a fee belongs to are
 * the rules for time, or for an amount that repeats, that the same Generate
 * bills for the same record; for a fee on a record that is billed with its
 * lines, also those of any of its lines.
 */
import {
  billedWithTime,
  type AuthoredBillingPlan,
} from '../../canonical-model/src/billing.js';
import {
  liveCoverage,
  type BillingChargeLine,
  type BillingCoverage,
  type BillingSourceFence,
} from '../../canonical-model/src/billing-charge-set.js';
import type { BillingQuoteEvidence } from '../../canonical-model/src/billing-evidence.js';
import { periodKind } from '../../canonical-model/src/billing-cover.js';
import type { FeeTurn } from '../../domain/src/billing/arrears.js';
import { upcomingCharge } from './billing-quote.js';

/** What a press drafts of one period of a rule. */
interface DraftedLines {
  readonly set: { readonly lines: readonly BillingChargeLine[] };
}
/** What the bills of one rule say to the fees that go with it. */
export interface TimeBilled {
  /** The end of the first period this press bills time for. */
  readonly billing: string | null;
  /** The drafts its charges stand on, as they are now. */
  readonly drafts: readonly string[];
  /** Time that is still to pass may bring a charge. */
  readonly goesOn: boolean;
}

/** Time, or an amount that repeats: never a meter, or a fee charged once. */
const forDays = (line: {
  readonly occurrence: string;
  readonly cents: string;
}) =>
  BigInt(line.cents) > 0n &&
  ['time', 'fee'].includes(periodKind(line.occurrence));

/** The rules a fee may go with: every one that is no such fee itself. */
export function timeBilled<Period extends DraftedLines>(
  rules: readonly {
    readonly charge: {
      readonly plan: AuthoredBillingPlan;
      readonly coverage: BillingCoverage;
      readonly current: BillingSourceFence;
      readonly reviewed: { readonly evidence: BillingQuoteEvidence };
      readonly next?: Parameters<typeof upcomingCharge>[2];
    };
    readonly periods: readonly Period[];
  }[],
  endOf: (period: Period) => number,
): readonly TimeBilled[] {
  return rules.flatMap(({ charge, periods }) => {
    const { plan, coverage, current, reviewed, next } = charge;
    if (
      billedWithTime(plan) ||
      !plan.components.some(
        (c) =>
          c.kind === 'time' ||
          (c.kind === 'fixed' && c.occurrence.kind === 'recurring'),
      )
    )
      return [];
    const ends = periods
      .filter(({ set }) => set.lines.some(forDays))
      .map(endOf);
    return [
      {
        billing: ends.length ? new Date(Math.min(...ends)).toISOString() : null,
        drafts: liveCoverage(coverage, current).live.flatMap((line) =>
          !line.issued && forDays(line) ? [line.documentId] : [],
        ),
        goesOn: upcomingCharge(plan, reviewed.evidence, next) !== null,
      },
    ];
  });
}

/**
 * When a fee is billed: with the first period that this press bills; or again on
 * the draft it stood on, beside the time that still stands there; or, while time
 * goes on, not yet. Undefined: no time is left to wait for, so it is owed once
 * its own service has ended.
 */
export function feeTurn(
  fee: {
    readonly coverage: BillingCoverage;
    readonly current: BillingSourceFence;
  },
  time: readonly TimeBilled[],
): FeeTurn | undefined {
  const billing = time.flatMap((one) => one.billing ?? []).sort();
  if (billing.length) return { end: billing[0]! };
  const drafts = new Set(time.flatMap((one) => one.drafts));
  const again = liveCoverage(fee.coverage, fee.current).stale.find((line) =>
    drafts.has(line.documentId),
  );
  if (again) return { end: again.periodEnd };
  return time.some((one) => one.goesOn) ? 'waits' : undefined;
}

/**
 * A fee never stays on a draft that its time was taken off: it goes with it, and
 * comes back with the next bill of the time. An order's own fee is not touched by
 * what changes on one of its lines, so its draft line would look good as it was.
 * With no time left to wait for, it stays: then it is billed by itself.
 */
export function withoutTimelessDraft(
  coverage: BillingCoverage,
  time: readonly TimeBilled[],
  turn: FeeTurn | undefined,
): BillingCoverage {
  if (!turn) return coverage;
  const drafts = new Set(time.flatMap((one) => one.drafts));
  return {
    ...coverage,
    lines: coverage.lines.map((line) =>
      line.issued || line.released || drafts.has(line.documentId)
        ? line
        : { ...line, edited: true },
    ),
  };
}

/** Whether a fee of these rules asks what else is billed. */
export const feesWithTime = (
  rules: readonly { readonly plan: Pick<AuthoredBillingPlan, 'id'> }[],
): boolean => rules.some(({ plan }) => billedWithTime(plan));
