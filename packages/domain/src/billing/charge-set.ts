import type { BillingPlan } from '../../../canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../../canonical-model/src/billing-evidence.js';
import { isAdvanceFee, isAdvanceTime, type BillingQuoteLine } from './quote.js';
import { digest } from './terms.js';

/**
 * BILLING-1 s3b: what a service has already drafted (its coverage), and the
 * charge set the next Generate drafts from a review. Pure: the provider
 * reads the stored coverage and writes the result in one transaction.
 *
 * A line is LIVE while its supplier row is not released (withdrawn by a
 * refresh, or its document voided) and, while its document is still a
 * draft, while its source fence equals the current read. An issued line
 * always counts: it is a sent document. A stale draft line (its source
 * moved, or the line or its draft was edited or archived by hand) is
 * withdrawn and its cents are drafted again on current evidence.
 */
export interface BillingSourceFence {
  /** The billed record and its revision as the quote read it. */
  readonly recordId: string;
  readonly revision: number;
  /** For a billed line: its parent (G1 note b: the record ID AND revision). */
  readonly parent?:
    { readonly recordId: string; readonly revision: number } | undefined;
}

export interface BillingCoverageLine {
  readonly lineId: string;
  readonly documentId: string;
  readonly chargeSetId: string;
  readonly componentId: string;
  readonly occurrence: string;
  readonly periodEnd: string;
  readonly cents: string;
  readonly issued: boolean;
  readonly released: boolean;
  /** A draft line edited or archived by hand, or on an archived draft: its
   * cents are no longer what the draft carries (never set once issued). */
  readonly edited?: boolean | undefined;
  readonly fence: BillingSourceFence;
}

export interface BillingCoverage {
  /** Bumped by every Generate that writes; compared under the row lock. */
  readonly revision: number;
  /** Every term pin a review of this service used; it never shrinks. */
  readonly termPins: NonNullable<BillingQuoteEvidence['termPins']>;
  readonly chargeSets: readonly {
    readonly chargeSetId: string;
    readonly cycleEnd: string | null;
  }[];
  readonly lines: readonly BillingCoverageLine[];
}

export const EMPTY_BILLING_COVERAGE: BillingCoverage = Object.freeze({
  revision: 0,
  termPins: [],
  chargeSets: [],
  lines: [],
});

export function sameFence(a: BillingSourceFence, b: BillingSourceFence) {
  return (
    a.recordId === b.recordId &&
    a.revision === b.revision &&
    (a.parent?.recordId ?? null) === (b.parent?.recordId ?? null) &&
    (a.parent?.revision ?? null) === (b.parent?.revision ?? null)
  );
}

const key = (componentId: string, occurrence: string) =>
  JSON.stringify([componentId, occurrence]);

/** The live lines of a coverage under the current read, and the stale ones. */
export function liveCoverage(
  coverage: BillingCoverage,
  current: BillingSourceFence,
) {
  const live: BillingCoverageLine[] = [];
  const stale: BillingCoverageLine[] = [];
  for (const line of coverage.lines) {
    if (line.released) continue;
    if (!line.issued && (line.edited || !sameFence(line.fence, current)))
      stale.push(line);
    else live.push(line);
  }
  return { live, stale };
}

/**
 * The review's prior state: the checkpoint (the latest live charge set's
 * closed cycle end; the anchor when none), the cents of live lines per
 * occurrence, and every pin. A charge set is live when it drafted nothing
 * (a closed zero cycle) or one of its lines is live.
 */
export function coverageEvidence(
  coverage: BillingCoverage,
  current: BillingSourceFence,
  anchor: string,
) {
  const { live, stale } = liveCoverage(coverage, current);
  const linesOf = new Map<string, BillingCoverageLine[]>();
  for (const line of coverage.lines)
    linesOf.set(line.chargeSetId, [
      ...(linesOf.get(line.chargeSetId) ?? []),
      line,
    ]);
  const liveIds = new Set(live.map((line) => line.lineId));
  let periodStart = anchor;
  for (const set of coverage.chargeSets) {
    const lines = linesOf.get(set.chargeSetId) ?? [];
    const isLive =
      lines.length === 0 || lines.some((line) => liveIds.has(line.lineId));
    if (
      isLive &&
      set.cycleEnd !== null &&
      Date.parse(set.cycleEnd) > Date.parse(periodStart)
    )
      periodStart = set.cycleEnd;
  }
  const cents = new Map<string, bigint>();
  for (const line of live) {
    const k = key(line.componentId, line.occurrence);
    cents.set(k, (cents.get(k) ?? 0n) + BigInt(line.cents));
  }
  const allocations = [...cents.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, value]) => {
      const [componentId, occurrence] = JSON.parse(k) as [string, string];
      return {
        componentId,
        occurrence,
        allocatedCents: String(value),
        reservedCents: '0',
      };
    });
  const stateDigest = digest({
    revision: coverage.revision,
    periodStart,
    allocations,
    stale: stale.map((line) => line.lineId).sort(),
    termPins: coverage.termPins,
  });
  return {
    periodStart,
    allocations,
    termPins: coverage.termPins,
    stale: stale.map((line) => line.lineId).sort(),
    revision: coverage.revision,
    digest: stateDigest,
  };
}

/**
 * The components an advance-only review rates (no cycle closed): advance
 * fees and time, and percentages of them. Allocations of the others are not
 * the review's to match.
 */
export function advanceComponentIds(plan: BillingPlan): ReadonlySet<string> {
  const ids = new Set(
    plan.components
      .filter((c) => isAdvanceFee(c) || isAdvanceTime(c))
      .map((c) => c.id),
  );
  for (const c of plan.components)
    if (c.kind === 'percentage' && ids.has(c.base.componentId)) ids.add(c.id);
  return ids;
}

export interface BillingChargeLine {
  readonly componentId: string;
  readonly occurrence: string;
  /** The incremental period: from the end already covered by live lines. */
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly cents: string;
  readonly currency: string;
  readonly taxClassification: string;
}

export type BillingChargeSet =
  | {
      readonly status: 'draft';
      readonly lines: readonly BillingChargeLine[];
      /** Issued documents whose covered period a line corrects. */
      readonly supplements: readonly string[];
      /** Stale draft lines the draft withdraws. */
      readonly withdraw: readonly string[];
    }
  | { readonly status: 'nothingDue' }
  | {
      readonly status: 'refused';
      readonly reason: 'billing.negativeDifference';
      readonly lines: readonly {
        readonly componentId: string;
        readonly occurrence: string;
        readonly differenceCents: string;
      }[];
    };

/**
 * The charge set of one review against the coverage it was given. Lines are
 * the positive differences only: a negative difference is a credit (s4a),
 * never a negative line, so it refuses the whole Generate and stays visible.
 * Nothing positive and no closed cycle means nothing is written.
 */
export function chargeSetOf(
  lines: readonly BillingQuoteLine[],
  closedCycle: boolean,
  coverage: BillingCoverage,
  current: BillingSourceFence,
): BillingChargeSet {
  const negative = lines.filter((line) => BigInt(line.differenceCents) < 0n);
  if (negative.length)
    return {
      status: 'refused',
      reason: 'billing.negativeDifference',
      lines: negative.map((line) => ({
        componentId: line.componentId,
        occurrence: line.occurrence,
        differenceCents: line.differenceCents,
      })),
    };
  const { live, stale } = liveCoverage(coverage, current);
  const drafted: BillingChargeLine[] = [];
  const supplements = new Set<string>();
  for (const line of lines) {
    if (BigInt(line.differenceCents) <= 0n) continue;
    const prior = live.filter(
      (entry) =>
        entry.componentId === line.componentId &&
        entry.occurrence === line.occurrence,
    );
    const covered = prior.reduce(
      (m, entry) => Math.max(m, Date.parse(entry.periodEnd)),
      Number.NEGATIVE_INFINITY,
    );
    const end = Date.parse(line.servicePeriodEnd);
    // A difference that adds no new period corrects an issued one.
    const issued = prior.filter((entry) => entry.issued);
    const issuedThrough = issued.reduce(
      (m, entry) => Math.max(m, Date.parse(entry.periodEnd)),
      Number.NEGATIVE_INFINITY,
    );
    if (issued.length && end <= issuedThrough)
      for (const entry of issued) supplements.add(entry.documentId);
    drafted.push({
      componentId: line.componentId,
      occurrence: line.occurrence,
      periodStart:
        covered > Date.parse(line.servicePeriodStart) && covered < end
          ? new Date(covered).toISOString()
          : line.servicePeriodStart,
      periodEnd: line.servicePeriodEnd,
      cents: line.differenceCents,
      currency: line.currency,
      taxClassification: line.taxClassification,
    });
  }
  if (!drafted.length && !closedCycle && !stale.length)
    return { status: 'nothingDue' };
  return {
    status: 'draft',
    lines: drafted,
    supplements: [...supplements].sort(),
    withdraw: stale.map((line) => line.lineId).sort(),
  };
}
