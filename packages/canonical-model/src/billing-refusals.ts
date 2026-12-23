import { BillingReviewRefusal } from './billing-evidence.js';

/**
 * BILLING-BINDINGS-1B2: the possession refusals' sentences, beside the
 * refusal class so the domain review and Generate (which knows the start its
 * issued charges used, fix round 2 R3) say them alike.
 */

/** An instant as the person reads it in the plan's zone: the day ("8 Dec"),
 * with the time ("8 Dec, 00:00") when `time`. */
export const reading =
  (zone: string, time = false) =>
  (at: string | number) =>
    new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      ...(time && { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      timeZone: zone,
    }).format(new Date(at));

/** The day of an issued start, as a refusal names it. */
export const issuedDay = (zone: string, at: string) => reading(zone)(at);

/** Two instants to compare: their days, or days and times on the same day. */
export function days(zone: string, a: string | number, b: string | number) {
  const day = reading(zone);
  return day(a) === day(b)
    ? [reading(zone, true)(a), reading(zone, true)(b)]
    : [day(a), day(b)];
}

/** BOOKED-STAGES-1: a refusal whose way out is not an edit of the record,
 * under a code that otherwise asks for one. */
const ELSEWHERE = { wayOut: 'elsewhere' } as const;

/** Fix round 2 R3: possession before the record's start, named with the
 * way out. With charges issued, that is the start they were worked out from
 * (a hand-over start would re-key an issued fee); with the hand-over before
 * even that start (actuals corrected after an issue), voiding them. */
export function possessionBeforeStart(
  zone: string,
  handedOver: string,
  anchor: string,
  issuedFrom?: string,
) {
  const [out, start] = days(zone, handedOver, anchor);
  const issued =
    issuedFrom === undefined ? undefined : issuedDay(zone, issuedFrom);
  const voids =
    issued !== undefined && Date.parse(handedOver) < Date.parse(issuedFrom!);
  return new BillingReviewRefusal(
    'billing.possessionBeforeStart',
    'Billing possession starts before the billed record',
    issued === undefined
      ? `The booked unit was handed over on ${out!}, before this record starts (${start!}). Change its start to ${out!}, then generate charges again.`
      : !voids
        ? `The booked unit was handed over on ${out!}, before this record starts (${start!}), and charges already issued for it were worked out from its start on ${issued}. Change its start back to ${issued}, then generate charges again.`
        : `The booked unit was handed over on ${out!}, before the start its issued charges were worked out from (${issued}). Void those charges, then generate charges again.`,
    { zone, handedOver, anchor, ...(voids && ELSEWHERE) },
  );
}

/** Fix round 2 R3: an issued charge the current terms no longer give. */
export function issuedChargesUnmatched(zone: string, issuedFrom?: string) {
  const from =
    issuedFrom === undefined ? undefined : issuedDay(zone, issuedFrom);
  return new BillingReviewRefusal(
    'billing.issuedChargesUnmatched',
    'Prior allocation has no matching occurrence or quantity band',
    from === undefined
      ? 'Charges already issued for this record were worked out from its earlier start or quantity, and they no longer match what it bills now. Put back the start and quantity those charges used, then generate charges again.'
      : `Charges already issued for this record were worked out from its start on ${from}, and they no longer match what it bills now. Change its start back to ${from}, then generate charges again.`,
    { zone },
  );
}

const quotedNames = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(' or ');

/** The refusals whose way out is an edit of the billed record. */
const EDITS_RECORD: ReadonlySet<BillingReviewRefusal['code']> = new Set([
  'billing.startNotAgreed',
  'billing.possessionBeforeStart',
  'billing.issuedChargesUnmatched',
  'billing.agreedEndDiffersFromBooking',
  'billing.quantityInvalid',
  'billing.quantitiesDisagree',
  'billing.periodTooLong',
]);

/**
 * BOOKED-STAGES-1: refusals that say to correct the record's own fields. A
 * record in a stage where it cannot be edited needs an action first, so it
 * is named (`way`, null when the record can be edited as it stands).
 */
export function withWayToEdit(
  error: unknown,
  way: () => readonly string[] | null,
) {
  if (
    !(error instanceof BillingReviewRefusal) ||
    !EDITS_RECORD.has(error.code) ||
    error.facts?.wayOut === ELSEWHERE.wayOut
  )
    return error;
  const names = way();
  if (names === null) return error;
  return new BillingReviewRefusal(
    error.code,
    error.message,
    `${error.sentence} ${
      names.length
        ? `It cannot be edited in its present stage: press ${quotedNames(names)} first.`
        : 'It cannot be edited in its present stage, and no action takes it back to one where it can.'
    }`,
    error.facts,
  );
}

/** Generate (fix round 2 R3): a refusal raised where the issued start was
 * not known (the quote read), said again with it. Others pass unchanged. */
export function withIssuedStart(error: unknown, issuedFrom?: string) {
  if (!(error instanceof BillingReviewRefusal) || issuedFrom === undefined)
    return error;
  const f = error.facts;
  if (
    error.code === 'billing.possessionBeforeStart' &&
    f?.zone &&
    f.handedOver &&
    f.anchor
  )
    return possessionBeforeStart(f.zone, f.handedOver, f.anchor, issuedFrom);
  if (error.code === 'billing.issuedChargesUnmatched' && f?.zone)
    return issuedChargesUnmatched(f.zone, issuedFrom);
  return error;
}

/** The quantity a person entered cannot be billed (zero has its own words). */
export const QUANTITY_INVALID = 'Billing quantity is not a number above zero';

type AnswerCode = ConstructorParameters<typeof BillingReviewRefusal>[0];
/** What the calculation refuses for a reason in the person's own record. */
const ANSWERS: Readonly<
  Record<string, readonly [AnswerCode, string, typeof ELSEWHERE?]>
> = {
  'Empty billing quantity': [
    'billing.quantityInvalid',
    'This record’s quantity is zero, so there is nothing to bill. Enter its quantity, then generate charges again.',
  ],
  [QUANTITY_INVALID]: [
    'billing.quantityInvalid',
    'This record’s quantity cannot be billed: it must be a number above zero, with at most nine decimals. Correct its quantity, then generate charges again.',
  ],
  'Billing requires actual use with an unambiguous commercial quantity': [
    'billing.quantitiesDisagree',
    'The hand-overs recorded for this record have different quantities or units, or none, so its charges cannot be worked out. Correct the hand-overs so that they agree, then generate charges again.',
    ELSEWHERE,
  ],
  'Billing meter readings require one commercial unit': [
    'billing.quantitiesDisagree',
    'This record bills meter readings, which cover one unit, but its quantity is not one. Use one record for each unit, then generate charges again.',
    ELSEWHERE,
  ],
  'A per-quantity fee requires one commercial quantity': [
    'billing.quantitiesDisagree',
    'A fee charged for each unit needs one quantity for the whole record, and this record does not have one. Correct its quantities, then generate charges again.',
  ],
  'Advance time requires one commercial quantity': [
    'billing.quantitiesDisagree',
    'Time billed in advance needs one quantity for the whole record, and this record does not have one. Correct its quantities, then generate charges again.',
  ],
  'Billing meter reading decreased': [
    'billing.readingsInvalid',
    'A meter reading is lower than the one before it. Correct the readings, then generate charges again.',
  ],
  'Conflicting billing meter readings': [
    'billing.readingsInvalid',
    'Two meter readings have the same date and time. Correct one of them, then generate charges again.',
  ],
  'Billing meter reading is not yet taken': [
    'billing.readingsInvalid',
    'A meter reading is dated in the future. Correct its date and time, then generate charges again.',
  ],
  ...Object.fromEntries(
    [
      'Billing service exceeds the calendar horizon',
      'Billing schedule horizon exceeded',
    ].map((message) => [
      message,
      [
        'billing.periodTooLong',
        'This record’s dates cover more than ten years, which is longer than charges can be worked out for. Check its start and end, then generate charges again.',
      ] as const,
    ]),
  ),
  ...Object.fromEntries(
    [
      'Pinned billing terms are no longer published',
      'Pinned billing terms disagree',
    ].map((message) => [
      message,
      [
        'billing.pricesReplaced',
        'This record was first billed at prices published for this rate plan before its terms changed, and those prices no longer belong to it. Put the plan’s earlier terms back, then generate charges again.',
      ] as const,
    ]),
  ),
};

/**
 * BILLING-FOLLOWUPS-1 (N3): an answer about the person's own record, said as
 * a sentence by the quote and by Generate alike, with one binding or several.
 * Only the calculation's own errors listed above are worded; a coded error
 * and every failure pass unchanged and stay system errors.
 */
export function billingAnswer(error: unknown): unknown {
  if (
    !(error instanceof Error) ||
    error instanceof BillingReviewRefusal ||
    (error as { code?: unknown }).code !== undefined ||
    !Object.hasOwn(ANSWERS, error.message)
  )
    return error;
  const [code, sentence, facts] = ANSWERS[error.message]!;
  return Object.assign(
    new BillingReviewRefusal(code, error.message, sentence, facts),
    { cause: error },
  );
}
