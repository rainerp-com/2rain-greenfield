import { z } from 'zod';
import { BillingRateTableSchema } from './billing.js';

/** A review refusal that Generate can report as a named input error. A
 * refusal the person can resolve carries a plain `sentence` saying what to
 * change; its message is then the code and the sentence, read alike by the
 * quote and by Generate. */
export class BillingReviewRefusal extends Error {
  constructor(
    readonly code:
      | 'billing.invalidServicePeriod'
      | 'billing.startNotAgreed'
      | 'billing.checkpointRequiresCutoverEvidence'
      | 'billing.customerChanged'
      | 'billing.coverageUnknown'
      | 'billing.possessionBeforeStart'
      | 'billing.returnedBeforeStart'
      | 'billing.neverHandedOver'
      | 'billing.movedAcrossPrices'
      | 'billing.movedBeforePrices'
      | 'billing.agreedEndDiffersFromBooking'
      | 'billing.endNotAgreed'
      | 'billing.oneBookingPerRecord'
      | 'billing.issuedChargesUnmatched'
      | 'billing.quantityInvalid'
      | 'billing.quantitiesDisagree'
      | 'billing.quantityAdded'
      | 'billing.readingsInvalid'
      | 'billing.pauseNeedsReadings'
      | 'billing.periodTooLong'
      | 'billing.pricesReplaced'
      | 'billing.pricedItemMissing'
      | 'billing.rhythmUnclear',
    message: string,
    readonly sentence?: string,
    /** The instants a sentence was built from, so a caller that knows more
     * (Generate: the start its issued charges used) can say it again. */
    readonly facts?: Readonly<Record<string, string>>,
  ) {
    super(sentence ? `${code}: ${sentence}` : message);
  }
}

const id = z.string().min(1).max(160);
const time = z.iso.datetime({ precision: 3 });
const value = z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,9})?$/u);
// A 128-digit fraction numerator can produce at most 130 digits in cents.
const cents = z.string().regex(/^(0|[1-9]\d{0,129})$/u);
const revision = { id, revision: id };
const interval = z.strictObject({
  ...revision,
  start: time,
  end: time.nullable(),
});
const assignment = z.strictObject({
  publishedAt: time,
  listId: id,
  priority: z.int(),
  effectiveFrom: time,
  effectiveEnd: time.optional(),
  revision: id,
});
export const BillingQuoteEvidenceSchema = z.strictObject({
  schemaVersion: z.literal('northstar.billing-quote-evidence/v1'),
  release: id,
  sourceQueryId: id,
  sourceRevision: id,
  cursor: id,
  serviceId: id,
  companyId: id,
  tenantId: id,
  environmentId: id,
  customerId: id,
  serviceUnit: id,
  currency: z.enum(['CAD', 'USD', 'EUR']),
  anchor: time,
  zone: z.string().min(1).max(100),
  asOf: time,
  // Arrears can be reviewed after close, using terms published by the review.
  coverageThrough: time.optional(),
  // BILL-AT-CAP-1: why this period is owed. Absent: it has ended by `asOf`.
  // Present: it has not, and the time until `asOf` already costs what the
  // whole period costs, which the calculation proves again on every replay.
  // FEE-AT-28-1, `withTime`: a fee charged once is on the bill of this period of
  // the time it belongs to, which may end after `asOf`.
  owed: z.enum(['priceReached', 'withTime']).optional(),
  serviceEnd: time.nullable(),
  // TIME-PRICE-1, only for a plan with `bindings.serviceEnds`: what ended the
  // service, or has not yet (`at` null). `out`: how many things were handed
  // over, `back`: how many of them are back. A line keeps it, so a bill shows
  // what stopped it.
  endedBy: z
    .strictObject({
      kind: z.enum(['onDay', 'firstBack', 'allBack']),
      at: time.nullable(),
      out: z.int().min(0).max(100_000).optional(),
      back: z.int().min(0).max(100_000).optional(),
      // What ended it was lost and is not back.
      lost: z.literal(true).optional(),
    })
    .optional(),
  // LOST-UNIT-1B: the service ended because what was out is lost. What it cost
  // until then is charged: no minimum term, time or amount of the rule binds.
  noMinimum: z.literal(true).optional(),
  // The agreed end before actual use moves the service end (calculation v5).
  // Advance fees are rated on agreed coverage; absent on earlier plans.
  agreedEnd: time.nullable().optional(),
  periodStart: time,
  basis: z.enum(['actual', 'agreed', 'usageOnly']),
  // Each band follows the same commercial quantity through swaps and returns.
  bands: z
    .array(
      z.strictObject({
        id,
        quantity: value,
        intervals: z.array(interval).max(256),
      }),
    )
    .max(32),
  pauses: z.array(interval.extend({ bandId: id.optional() })).max(256),
  // CANCELLED-CHARGES-1, only when there was any: the time in which the billed
  // record was cancelled, in order and apart. An open one still stands.
  calledOff: z
    .array(z.strictObject({ start: time, end: time.nullable() }))
    .max(256)
    .optional(),
  // Beside it: what of that time was billed ahead before it was cancelled, by
  // the part of the rule. Such a period stays as it is billed.
  billedAhead: z
    .array(z.strictObject({ componentId: id, start: time, end: time }))
    .max(4096)
    .optional(),
  periodMeter: z
    .strictObject({
      streamId: id,
      unit: id,
      opening: z.strictObject({ at: time, reading: value }),
      closing: z.strictObject({ at: time, reading: value }),
    })
    .optional(),
  // BILLING-G8: cumulative readings of a meter stream beside an interval or
  // service-use source. Absent on every earlier plan, so their bytes stay.
  meterReadings: z
    .array(
      z.strictObject({
        ...revision,
        streamId: id,
        unit: id,
        at: time,
        reading: value,
      }),
    )
    .max(256)
    .optional(),
  usage: z
    .array(
      z.strictObject({
        ...revision,
        streamId: id,
        unit: id,
        at: time,
        quantity: value,
        bandId: id.optional(),
      }),
    )
    .max(2048),
  assignments: z.array(assignment).max(128),
  tables: z
    .array(BillingRateTableSchema.extend({ publishedAt: time }))
    .min(1)
    .max(256),
  allocations: z
    .array(
      z.strictObject({
        componentId: id,
        occurrence: id.max(512),
        allocatedCents: cents,
        reservedCents: cents,
      }),
    )
    .max(4096),
  // Allow daily windows and the distinct calendar boundaries of 32 components.
  // Allocations keep the exact terms from the allocating quote by opening.
  termPins: z
    .array(
      z.strictObject({
        opening: time,
        publishedAt: time,
        tableDigest: z.string().regex(/^[0-9a-f]{64}$/u),
        version: id,
        assignment: assignment.nullable(),
      }),
    )
    .max(8192)
    .optional(),
  // RATE-START-1, only with one continuous window (`serviceTerm`): the opening
  // whose pinned prices already billed this service's time. A corrected first
  // charged moment moves the window, never the prices of what was billed.
  pricedAt: time.optional(),
  // REPEAT-BILL-1, only when a period was invoiced for another quantity than
  // the bands have now: the quantity those days were invoiced for. The amount
  // of invoiced days never moves with a quantity changed since.
  billedQuantities: z
    .array(
      z.strictObject({
        componentId: id,
        occurrence: id.max(512),
        start: time,
        end: time,
        quantity: value,
      }),
    )
    .max(4096)
    .optional(),
  // EARLY-OUT-1, only when the plan charges from an early hand-over and there
  // was one: the start that was agreed. `anchor` is then the hand-over.
  agreedStart: time.optional(),
  // PRICE-KIND-1, only for a plan with `bindings.pricedBy`: what the billed
  // record's prices may be for, beside the record (`serviceId`) itself.
  priced: z
    .strictObject({
      itemId: id.optional(),
      groupId: id.optional(),
      // When it was handed over: prices published since are for others.
      frozenAt: time.optional(),
    })
    .optional(),
});
export type BillingQuoteEvidence = z.infer<typeof BillingQuoteEvidenceSchema>;

/**
 * FEE-AT-28-1: what the bills of the time a fee belongs to say of it: the end
 * of the period it is billed with, or that it waits for the first of them.
 * Absent, a fee that goes with them is owed when its own service has ended.
 */
export type FeeTurn = { readonly end: string } | 'waits';

/** EARLY-OUT-1: a hand-over before the agreed start, as the evidence of a
 * review carries it, and which of the two the charges count from; null when
 * it went out at the agreed start or later. */
export function earlyHandOver(
  evidence: Pick<
    BillingQuoteEvidence,
    'basis' | 'anchor' | 'agreedStart' | 'bands'
  >,
): {
  readonly out: string;
  readonly agreed: string;
  readonly from: 'agreedStart' | 'handOver';
} | null {
  if (evidence.agreedStart !== undefined)
    return {
      out: evidence.anchor,
      agreed: evidence.agreedStart,
      from: 'handOver',
    };
  if (evidence.basis !== 'actual') return null;
  const [out] = evidence.bands
    .flatMap((band) => band.intervals.map((interval) => interval.start))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return out !== undefined && Date.parse(out) < Date.parse(evidence.anchor)
    ? { out, agreed: evidence.anchor, from: 'agreedStart' }
    : null;
}

/** The identity of a band's committed interval: the time from the last
 * return to a service end held later by a declared early-return rule. */
export const committedIntervalId = (bandId: string) =>
  JSON.stringify(['committed', bandId]);
