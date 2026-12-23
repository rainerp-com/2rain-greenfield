import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from '../../../canonical-model/src/billing-evidence.js';
import type { BillingEvidenceQuery } from '../../../canonical-model/src/billing.js';
import {
  engagementsWithUse,
  type ServiceUseSnapshot,
} from '../../../canonical-model/src/service-evidence.js';
import {
  days,
  possessionBeforeStart,
  reading,
  returnedBeforeStart,
} from '../../../canonical-model/src/billing-refusals.js';
import { decimal } from './fraction.js';

export interface ServiceUseInput {
  readonly snapshot: ServiceUseSnapshot;
  readonly subjectId: string;
  readonly owner: {
    readonly entityId: string;
    readonly recordId: string;
    readonly companyId: string;
  };
  readonly earlyReturn?: BillingEvidenceQuery['earlyReturn'];
  /** EARLY-OUT-1: what a hand-over before the record's start charges from. */
  readonly earlyHandOver?: BillingEvidenceQuery['earlyHandOver'];
  /** Generate only (fix round 2 R3): the start the record's issued charges
   * were worked out from, when any are issued; a refusal names it. */
  readonly issuedFrom?: string;
}
type EarlyReturn = NonNullable<ServiceUseInput['earlyReturn']>;

/** The identity of a band's committed interval: the time from the last
 * return to a service end held later by a declared early-return rule. */
export const committedIntervalId = (bandId: string) =>
  JSON.stringify(['committed', bandId]);

/** The engagements in the subject that carry use: the protocol's one test
 * (`engagementsWithUse`), which Booking's second-hold refusal shares. A
 * booking cancelled or expired before its hand-over has no use legs and
 * bills nothing, so a hold that lapsed and was held again leaves one
 * engagement to bill (review D2: filtered by legs, not by state). */
const usedEngagements = engagementsWithUse;

/** EARLY-OUT-1: the one place that says where a service starts. It is the
 * record's agreed start, or, for a plan that charges from the hand-over, an
 * earlier hand-over. Everything else counts from it: the billing periods, the
 * pricing windows, a minimum term, fees, and the days a charge is for. */
export function serviceUseStart(
  { snapshot, subjectId, earlyHandOver }: ServiceUseInput,
  agreedStart: string,
): string {
  if (earlyHandOver !== 'handOver') return agreedStart;
  // Several engagements are refused below, by name.
  const [engagement, ...more] = usedEngagements(snapshot, subjectId);
  if (!engagement || more.length) return agreedStart;
  return new Date(
    Math.min(
      Date.parse(agreedStart),
      ...engagement.legs.map((l) => Date.parse(l.start)),
    ),
  ).toISOString();
}

/** Under `agreedStart` a use that ended before the start leaves nothing to
 * charge, which is said and never passed over. Asked once the service end is
 * known: a hold to the agreed end or a minimum term still bills. */
export function refuseReturnedBeforeStart(
  { snapshot, subjectId, earlyHandOver, issuedFrom }: ServiceUseInput,
  evidence: Pick<BillingQuoteEvidence, 'anchor' | 'zone' | 'serviceEnd'>,
) {
  const [engagement] = usedEngagements(snapshot, subjectId);
  if (
    earlyHandOver !== 'agreedStart' ||
    !engagement ||
    evidence.serviceEnd === null ||
    Date.parse(evidence.serviceEnd) > Date.parse(evidence.anchor)
  )
    return;
  const at = (instants: readonly number[], pick: typeof Math.min) =>
    new Date(pick(...instants)).toISOString();
  throw returnedBeforeStart(
    evidence.zone,
    {
      out: at(
        engagement.legs.map((l) => Date.parse(l.start)),
        Math.min,
      ),
      back: at(
        engagement.legs.map((l) => Date.parse(l.end ?? evidence.serviceEnd!)),
        Math.max,
      ),
    },
    evidence.anchor,
    issuedFrom !== undefined,
  );
}

/** Review D1/D2: possession this review cannot bill truthfully is refused by
 * name, before the service end or any coverage is derived, so the quote and
 * Generate refuse with the same code. Never a clamp: the clamp at the anchor
 * stays, and these refusals keep possession from reaching it unseen.
 * - More than one engagement with use: charges cover one booking per record.
 *   Booking refuses the second hold on such a role (fix round 2 R1); this is
 *   the backstop, with no remedy it cannot offer.
 * - A use leg starting before the record's start (the Hold "When" is typed
 *   freely and the hand-over is checked against the booking only). Use is
 *   read with no lower bound (R2), so possession wholly before is seen. With
 *   charges issued (Generate's `issuedFrom`), the way out is that start (R3).
 *   A plan that states `earlyHandOver` (EARLY-OUT-1) is not refused: from the
 *   agreed start the time before it is not charged, and the invoice line says
 *   so; from the hand-over the anchor has moved there (`serviceUseStart`).
 * - Under earlyReturn agreedEnd, a record end that is not the booking's end,
 *   only where it changes the amount (R4): every leg returned, before the
 *   later of the two ends. While the unit is out, or after a late return,
 *   the service ends at the return whichever end is used.
 * The hold window is never required to equal the record's dates. */
export function serviceUseRefusal(
  {
    snapshot,
    subjectId,
    earlyReturn,
    earlyHandOver,
    issuedFrom,
  }: ServiceUseInput,
  evidence: Pick<BillingQuoteEvidence, 'anchor' | 'zone' | 'serviceEnd'>,
) {
  const engagements = usedEngagements(snapshot, subjectId);
  if (engagements.length > 1) {
    const starts = engagements
      .map((e) => Math.min(...e.legs.map((l) => Date.parse(l.start))))
      .sort((a, b) => a - b)
      .map(reading(evidence.zone));
    throw new BillingReviewRefusal(
      'billing.oneBookingPerRecord',
      'Billing requires one booking with use per record',
      `This record’s unit was handed over on ${String(engagements.length)} bookings (${starts.join(', ')}), and charges cover one booking per record, so they cannot be generated for it. Bill these rentals on an invoice by hand.`,
    );
  }
  const engagement = engagements[0];
  if (!engagement) return;
  const out = Math.min(...engagement.legs.map((l) => Date.parse(l.start)));
  const first =
    earlyHandOver === 'agreedStart'
      ? Math.max(out, Date.parse(evidence.anchor))
      : out;
  if (first < Date.parse(evidence.anchor))
    throw possessionBeforeStart(
      evidence.zone,
      new Date(first).toISOString(),
      evidence.anchor,
      issuedFrom,
    );
  const booked = engagement.agreedEnd;
  const agreed = evidence.serviceEnd;
  if (
    earlyReturn?.bill !== 'agreedEnd' ||
    agreed === null ||
    booked === undefined ||
    (booked !== null && Date.parse(booked) === Date.parse(agreed)) ||
    engagement.legs.some((l) => l.end === null)
  )
    return;
  const returned = Math.max(...engagement.legs.map((l) => Date.parse(l.end!)));
  // Billed to the later of the return and an end: the two ends give the
  // same amount once the return is at or after both.
  if (returned >= Math.max(Date.parse(agreed), Date.parse(booked ?? agreed)))
    return;
  const [ends, other] = days(evidence.zone, agreed, booked ?? returned);
  throw new BillingReviewRefusal(
    'billing.agreedEndDiffersFromBooking',
    'Billing agreed end differs from the booking end',
    booked === null
      ? `This record ends on ${ends!}, but its booking had no end and the unit came back on ${other!}; an early return is billed to the record’s end. Change this record’s end to ${other!}, then generate charges again.`
      : `This record ends on ${ends!}, but its booking ended on ${other!}; an early return is billed to the record’s end. Change this record’s end to ${other!}, then generate charges again.`,
  );
}

/** Actual use sets the service end (ADR-0083, calculation v3). A live use
 * leg keeps the service open, so cycles continue through the review instant.
 * Once every leg is returned the service ends at the later of the agreed end
 * and the last recorded return; an early return keeps the agreed end. Without
 * exactly one engagement with use in the subject the agreed end stands, and
 * the coverage below refuses any review that falls due (none with use: a
 * plain error, as before; more than one: serviceUseRefusal, by name). */
export function serviceUseEnd(
  snapshot: ServiceUseSnapshot,
  subjectId: string,
  agreedEnd: string | null,
  earlyReturn?: EarlyReturn,
  termEnd?: number,
) {
  const engagements = usedEngagements(snapshot, subjectId);
  if (engagements.length !== 1) return agreedEnd;
  const legs = engagements[0]!.legs;
  let returned = Number.NEGATIVE_INFINITY;
  for (const leg of legs) {
    if (leg.end === null) return null;
    returned = Math.max(returned, Date.parse(leg.end));
  }
  // A declared early-return rule (B9): actualEnd ends the service at the last
  // return, agreedEnd at the later of that and the agreed end; a minimum term
  // holds either open until it has elapsed.
  if (earlyReturn) {
    const ends = [returned, termEnd ?? returned];
    if (earlyReturn.bill === 'agreedEnd' && agreedEnd !== null)
      ends.push(Date.parse(agreedEnd));
    return new Date(Math.max(...ends)).toISOString();
  }
  return new Date(
    agreedEnd === null ? returned : Math.max(returned, Date.parse(agreedEnd)),
  ).toISOString();
}

/** The actual coverage of one engagement through a closed cycle: one band
 * with one commercial quantity, its use legs and its pauses. */
export function serviceUseCoverage(
  { snapshot, subjectId, owner, earlyReturn }: ServiceUseInput,
  unit: string,
  cycleEnd: string,
  serviceEnd?: string | null,
) {
  if (
    snapshot.owner.entityId !== owner.entityId ||
    snapshot.owner.recordId !== owner.recordId ||
    snapshot.owner.companyId !== owner.companyId
  )
    throw new Error('Billing service-use owner or company disagrees');
  if (!snapshot.complete || Date.parse(snapshot.asOf) < Date.parse(cycleEnd))
    throw new Error('Incomplete service-use snapshot');
  const engagements = usedEngagements(snapshot, subjectId);
  const engagement = engagements[0];
  if (!engagement)
    throw new Error(
      'Billing requires one identifiable actual engagement in its subject: none has use',
    );
  if (
    engagements.length !== 1 ||
    engagement.mode !== 'actual' ||
    engagement.unit !== unit
  )
    throw new Error(
      'Billing requires one identifiable actual engagement in its subject',
    );
  const { id: bandId, legs, pauses } = engagement;
  const bandQuantity = legs[0]?.quantity;
  if (
    !bandQuantity ||
    legs.some(
      (r) =>
        r.unit !== unit ||
        !r.quantity ||
        decimal(r.quantity).compare(decimal(bandQuantity)) !== 0,
    )
  )
    throw new Error(
      'Billing requires actual use with an unambiguous commercial quantity',
    );
  const interval = (r: (typeof pauses)[number]) => ({
    id: r.id,
    revision: r.revision,
    start: r.start,
    end: r.end,
  });
  // Under a declared early-return rule the time from the last return to the
  // service end (the agreed end, or the minimum term) is committed coverage:
  // it is charged like use once it has elapsed, never before (arrears).
  // The committed identity is reserved: a use leg carrying it would be read
  // as a declared hold and clip the cycles after it (quote.ts).
  if (legs.some((r) => r.id === committedIntervalId(bandId)))
    throw new Error('Billing service-use leg uses a reserved identity');
  const intervals = legs.map(interval);
  const lastReturn = legs.every((r) => r.end !== null)
    ? Math.max(...legs.map((r) => Date.parse(r.end!)))
    : null;
  if (
    earlyReturn &&
    serviceEnd &&
    lastReturn !== null &&
    Date.parse(serviceEnd) > lastReturn
  )
    intervals.push({
      id: committedIntervalId(bandId),
      revision: snapshot.cursor,
      start: new Date(lastReturn).toISOString(),
      end: serviceEnd,
    });
  return {
    basis: 'actual',
    cursor: snapshot.cursor,
    bands: [{ id: bandId, quantity: bandQuantity, intervals }],
    pauses: pauses.map((r) => ({ ...interval(r), bandId })),
  } satisfies Pick<
    BillingQuoteEvidence,
    'basis' | 'cursor' | 'bands' | 'pauses'
  >;
}
