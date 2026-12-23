import { hasBillingPriceReached, type BillingPlan } from './billing.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from './billing-evidence.js';
import { canonicalizeAndHash } from './canonicalize.js';

const digest = (v: unknown) => canonicalizeAndHash(v).contentHash;
/** The content digest Billing records (the domain's terms digest). */
export const chargeDigest = digest;

/** The review line fields a charge set reads (the domain's quote line). */
export interface BillingQuoteLine {
  readonly componentId: string;
  readonly occurrence: string;
  readonly differenceCents: string;
  readonly servicePeriodStart: string;
  readonly servicePeriodEnd: string;
  readonly currency: string;
  readonly taxClassification: string;
}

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
  /** The review's evidence cursor (design read fix 2): service use has its
   * own counter, so a return or a corrected pickup moves it without moving
   * the billed record's revision. The agreed interval's is the revision. */
  readonly cursor: string;
  /** For a billed line: its parent (G1 note b: the record ID AND revision). */
  readonly parent?:
    { readonly recordId: string; readonly revision: number } | undefined;
  /** RATE-START-1: on a drafted time line of a continuous window, the opening
   * of the pinned prices it was charged at. Kept with the line, never
   * compared: a line does not go stale by it. */
  readonly pricedAt?: string | undefined;
  /** BILL-AT-CAP-1: on a drafted time line of a rule that also bills once its
   * price is reached. Its periods are shorter than those of the same rule
   * without that. Kept with the line, never compared. */
  readonly reached?: true | undefined;
}

export interface BillingCoverageLine {
  readonly lineId: string;
  readonly documentId: string;
  readonly chargeSetId: string;
  readonly componentId: string;
  readonly occurrence: string;
  readonly periodStart: string;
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
  /** Every term pin a review of this service used; it never shrinks while
   * the customer stays the same. */
  readonly termPins: NonNullable<BillingQuoteEvidence['termPins']>;
  /** The customer the pins were chosen for (design read fix 3): a table is
   * selected per customer, so another customer's pins are never carried. */
  readonly pinsCustomerId: string | null;
  readonly chargeSets: readonly {
    readonly chargeSetId: string;
    readonly cycleEnd: string | null;
  }[];
  readonly lines: readonly BillingCoverageLine[];
}

export const EMPTY_BILLING_COVERAGE: BillingCoverage = Object.freeze({
  revision: 0,
  termPins: [],
  pinsCustomerId: null,
  chargeSets: [],
  lines: [],
});

export function sameFence(a: BillingSourceFence, b: BillingSourceFence) {
  return (
    a.recordId === b.recordId &&
    a.revision === b.revision &&
    a.cursor === b.cursor &&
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
  customerId: string,
) {
  const { live, stale } = liveCoverage(coverage, current);
  // Another customer starts with no pins; a live issued line was sent to the
  // earlier customer, so it must be voided first (design read fix 3).
  const sameCustomer =
    coverage.pinsCustomerId === null || coverage.pinsCustomerId === customerId;
  if (!sameCustomer && live.some((line) => line.issued))
    throw new BillingReviewRefusal(
      'billing.customerChanged',
      'The service has issued charges for another customer',
    );
  const termPins = sameCustomer ? coverage.termPins : [];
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
  // Time already billed keeps its prices when the first charged moment is
  // corrected (ADR-0083: under the original rates). An issued line decides; a
  // draft that is still current was charged at the same prices.
  const pricedAt = (
    live.find((l) => l.issued && l.fence.pricedAt) ??
    live.find((l) => l.fence.pricedAt)
  )?.fence.pricedAt;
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
    termPins,
    customerId,
    ...(pricedAt && { pricedAt }),
  });
  return {
    periodStart,
    allocations,
    termPins,
    pricedAt,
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
  // Advance fees (recurring fixed) and advance time, as the domain's
  // isAdvanceFee and isAdvanceTime read them.
  const ids = new Set(
    plan.components
      .filter(
        (c) =>
          (c.kind === 'fixed' &&
            c.occurrence.kind === 'recurring' &&
            c.timing?.when === 'advance') ||
          (c.kind === 'time' && c.timing?.when === 'advance'),
      )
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
 * BILL-AT-CAP-1: `overBilled` says the review states itself how much too much
 * is billed. That is shown and nothing is refused, so other charges go on.
 */
export function chargeSetOf(
  lines: readonly BillingQuoteLine[],
  closedCycle: boolean,
  coverage: BillingCoverage,
  current: BillingSourceFence,
  overBilled = false,
): BillingChargeSet {
  const negative = overBilled
    ? []
    : lines.filter((line) => BigInt(line.differenceCents) < 0n);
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
    // An occurrence is rated cumulatively from its own start, so a period
    // released before the line's own period is a gap too.
    const gaps = uncovered(
      Math.min(
        Date.parse(line.servicePeriodStart),
        ...prior.map((entry) => Date.parse(entry.periodStart)),
      ),
      Date.parse(line.servicePeriodEnd),
      prior,
    );
    // The difference fills the periods no live line covers: a new period,
    // or a released one (void, withdrawn) re-billed under its OWN label,
    // never the next period's (design read finding 8). With no uncovered
    // period it corrects covered ones: a supplement of the issued documents
    // among them (ADR-0083); on drafts only, it simply joins the draft.
    const first = gaps[0],
      last = gaps.at(-1);
    if (!first || !last)
      for (const entry of prior)
        if (entry.issued) supplements.add(entry.documentId);
    drafted.push({
      componentId: line.componentId,
      occurrence: line.occurrence,
      periodStart: first
        ? new Date(first[0]).toISOString()
        : line.servicePeriodStart,
      periodEnd: last ? new Date(last[1]).toISOString() : line.servicePeriodEnd,
      cents: line.differenceCents,
      currency: line.currency,
      taxClassification: line.taxClassification,
    });
  }
  if (!drafted.length && (!closedCycle || overBilled) && !stale.length)
    return { status: 'nothingDue' };
  return {
    status: 'draft',
    lines: drafted,
    supplements: [...supplements].sort(),
    withdraw: stale.map((line) => line.lineId).sort(),
  };
}

/** The parts of [from, to) no live line covers, in order. */
function uncovered(
  from: number,
  to: number,
  prior: readonly BillingCoverageLine[],
): [number, number][] {
  const spans = prior
    .map((entry) => [
      Date.parse(entry.periodStart),
      Date.parse(entry.periodEnd),
    ])
    .sort((a, b) => a[0]! - b[0]!);
  const out: [number, number][] = [];
  let at = from;
  for (const [s, e] of spans) {
    if (s! > at && at < to) out.push([at, Math.min(s!, to)]);
    if (e! > at) at = e!;
  }
  if (at < to) out.push([at, to]);
  return out;
}

/**
 * The open draft a Generate may add to (design read fix 4): a draft one of
 * the service's live charge sets names, whose counterparty, currency and
 * company equal the review's. Any other draft is never reused: its lines
 * are stale and the charges go on a new draft.
 */
export function reusableDraft(
  drafts: readonly {
    readonly documentId: string;
    readonly counterpartyId: string;
    readonly currency: string;
    readonly companyId: string;
  }[],
  review: {
    readonly counterpartyId: string;
    readonly currency: string;
    readonly companyId: string;
  },
): string | undefined {
  return drafts.find(
    (d) =>
      d.counterpartyId === review.counterpartyId &&
      d.currency === review.currency &&
      d.companyId === review.companyId,
  )?.documentId;
}

/**
 * Design read fix 6: live coverage of the billed record under a plan id that
 * the active release does not bind to its record type (BILLING-MANY-1 fix
 * round 2: declared is not enough, a rolled back binding leaves its plan
 * declared). A replaced plan would otherwise start with no coverage and bill
 * every period again (ADR-0083: "refuse unknown coverage"). Two plans bound
 * to one record type keep their own coverage.
 */
export function unknownCoveragePlans(
  livePlanIds: readonly string[],
  boundPlanIds: ReadonlySet<string>,
): string[] {
  return [...new Set(livePlanIds)].filter((id) => !boundPlanIds.has(id)).sort();
}

/**
 * BATCH-251L (review B1): the live lines whose component the plan version now
 * drafted does not have. Coverage is kept per plan ID, so an ID used again for
 * other work finds the old charges, but a review compares them only when it
 * rates something: "not due" ends before them, and an advance-only review
 * drops them. Another plan would then bill the same days again. A newer
 * version that keeps its components has none. A component ID used again for
 * another KIND of charge is not seen here: that needs the stored plan version.
 */
export function unaccountedLines(
  live: readonly BillingCoverageLine[],
  plan: { readonly components: readonly { readonly id: string }[] },
): BillingCoverageLine[] {
  const rated = new Set(plan.components.map((c) => c.id));
  return live.filter((line) => !rated.has(line.componentId));
}

/**
 * RATE-START-1 (review B3): the unreleased time lines drafted while this plan
 * ID priced its time in the other form. A line of one continuous window keeps
 * `pricedAt`, a line of any other window never does, so a rule rolled back and
 * made again under its own name is seen here although its plan and component
 * IDs are the same. Its prices are other prices: an issued line refuses, a
 * draft line is drafted again. BILL-AT-CAP-1: a rule that also bills once its
 * price is reached is another form too. It has price lists of its own, and
 * the periods it billed can be shorter than those of the rule without it.
 */
export function otherFormLines<
  L extends Pick<BillingCoverageLine, 'componentId' | 'released' | 'fence'>,
>(
  lines: readonly L[],
  plan: {
    readonly pricingWindow?: string | undefined;
    readonly schedule?: object | undefined;
    readonly components: readonly {
      readonly id: string;
      readonly kind: string;
    }[];
  },
): L[] {
  const time = new Set(
    plan.components.filter((c) => c.kind === 'time').map((c) => c.id),
  );
  const reached = hasBillingPriceReached(plan);
  return lines.filter(
    (line) =>
      !line.released &&
      (plan.pricingWindow === 'serviceTerm'
        ? time.has(line.componentId) &&
          (!line.fence.pricedAt || !!line.fence.reached !== reached)
        : !!line.fence.pricedAt),
  );
}

/**
 * The pins a review may still use. While a line is live, all of them: they
 * are its prices. With none live, only those of prices this rule has: a pin
 * from before the rule was made again names a price list it cannot read, and
 * would refuse the time for good after its invoice was voided.
 */
export function usablePins(
  coverage: BillingCoverage,
  current: BillingSourceFence,
  tables: BillingQuoteEvidence['tables'],
): BillingCoverage['termPins'] {
  if (liveCoverage(coverage, current).live.length) return coverage.termPins;
  const known = new Set(
    tables.map(({ publishedAt, ...table }) => {
      void publishedAt; // a pin digests the price list without it
      return digest(table);
    }),
  );
  return coverage.termPins.filter((pin) => known.has(pin.tableDigest));
}
