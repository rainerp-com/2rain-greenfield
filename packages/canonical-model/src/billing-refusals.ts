import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from './billing-evidence.js';
import { AGREED_FOR_ANOTHER } from './billing-selection.js';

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
 * even that start (actuals corrected after an issue), voiding them first. */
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
        : `The booked unit was handed over on ${out!}, before the start its issued charges were worked out from (${issued}). Void those charges, change its start to ${out!}, then generate charges again.`,
    { zone, handedOver, anchor },
  );
}

/** EARLY-OUT-1: back before the agreed start, under a rule that charges from
 * the agreed start. Nothing is owed, and a silent "nothing to charge" would
 * hide that it was out. */
export function returnedBeforeStart(
  zone: string,
  use: { readonly out: string; readonly back: string },
  anchor: string,
  charged: boolean,
) {
  const [back, start] = days(zone, use.back, anchor);
  return new BillingReviewRefusal(
    'billing.returnedBeforeStart',
    'Billing possession ended before the billed record starts',
    `The booked unit came back on ${back!}, before the agreed start (${start!}), and this rule charges from the agreed start, so there is no time to charge. ${
      charged
        ? 'Void the charges already issued for it.'
        : `To charge the time it was out, change the start to ${reading(zone, true)(use.out)}, then generate charges again.`
    }`,
    { zone, ...(charged && ELSEWHERE) },
  );
}

/** Fix round 2 R3: an issued charge the current terms no longer give. With
 * `handOver` (EARLY-OUT-1) the start is the hand-over, which was corrected:
 * the record's own start is then no way out. */
export function issuedChargesUnmatched(
  zone: string,
  issuedFrom?: string,
  handOver = false,
) {
  if (handOver)
    return new BillingReviewRefusal(
      'billing.issuedChargesUnmatched',
      'Prior allocation has no matching occurrence or quantity band',
      'Charges already issued for this record were counted from an earlier hand-over, start or quantity, and their billing periods no longer match what it bills now. Void those charges, then generate charges again.',
      { zone, ...ELSEWHERE },
    );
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

/** PRICE-KIND-1: a rule prices what is booked, and nothing is. */
export const pricedItemMissing = () =>
  new BillingReviewRefusal(
    'billing.pricedItemMissing',
    'The billed record has nothing booked to price',
    'The price of this record goes by what is booked on it, and nothing is booked now. Book it first, then generate charges again.',
  );
/** PAUSE-RENT-1: hours billed by meter readings are told apart by time only
 * where a reading stands. A pause without one at its two ends would leave the
 * hours beside it off the bill, so it is asked for instead. `missing`: when. */
export function pauseNeedsReadings(zone: string, missing: readonly string[]) {
  const times = new Intl.ListFormat('en-GB').format(
    missing.map(reading(zone, true)),
  );
  return new BillingReviewRefusal(
    'billing.pauseNeedsReadings',
    'Billing meter readings do not reach a pause',
    `Some of its time is not charged, because it was down or its charge stopped, and its hours are billed by meter readings, so a reading is needed at ${times}. Enter ${missing.length === 1 ? 'it' : 'them'} on this record, or take that entry off and bill these hours by hand, then generate charges again.`,
    { zone },
  );
}
/**
 * PAUSE-RENT-1: the starts and ends of pauses at which a meter has no reading,
 * where a period of it is `pending`. A pause tells its hours apart only there:
 * without them the hours of the whole period are left out.
 * RENT-STOPS-1: a stop, a collection behind it and down time overlap, so what
 * they cover together has two ends; and nothing is counted behind the return,
 * so one that lasts until it asks for no reading there.
 */
export function unreadPauseEdges(
  plan: {
    readonly components: readonly {
      readonly kind: string;
      readonly streamId?: string;
    }[];
  },
  {
    pauses: entered,
    bands = [],
    meterReadings = [],
  }: Pick<BillingQuoteEvidence, 'pauses' | 'bands' | 'meterReadings'>,
  pending: readonly { readonly start: string; readonly end: string }[],
): string[] {
  const at = Date.parse;
  const streams = plan.components.flatMap((c) =>
    c.kind === 'meter' && c.streamId !== undefined ? [c.streamId] : [],
  );
  const legs = bands.flatMap((band) => band.intervals);
  const back = legs.some(({ end }) => end === null)
    ? null
    : Math.max(...legs.map(({ end }) => at(end!)));
  const pauses: { band: string; start: string; end: string | null }[] = [];
  for (const { bandId: band = '', start, end } of [...entered].sort(
    (a, b) => at(a.start) - at(b.start),
  )) {
    const before = pauses.findLast((one) => one.band === band);
    if (!before || (before.end !== null && at(before.end) < at(start)))
      pauses.push({ band, start, end });
    else if (before.end !== null && (end === null || at(end) > at(before.end)))
      before.end = end;
  }
  const edges = pauses
    .filter((pause) =>
      pending.some(
        (period) =>
          at(pause.start) < at(period.end) &&
          (pause.end === null || at(period.start) < at(pause.end)),
      ),
    )
    .flatMap((pause) => [
      pause.start,
      ...(pause.end && at(pause.end) !== back ? [pause.end] : []),
    ])
    .filter((edge) =>
      streams.some(
        (stream) =>
          !meterReadings.some(
            (r) => r.streamId === stream && at(r.at) === at(edge),
          ),
      ),
    );
  return [...new Set(edges)].sort((a, b) => at(a) - at(b));
}

/**
 * REPEAT-BILL-1: more units than the days before were invoiced for, under a price
 * that depends on how long a unit was there (the cheapest of several rates, a
 * most or a least amount). The added ones would ride on what the first ones have
 * reached, for too little or nothing, so nobody bills it silently.
 */
export const quantityAdded = (
  zone: string,
  since: string,
  before: string,
  now: string,
) =>
  new BillingReviewRefusal(
    'billing.quantityAdded',
    'Units were added under a price that counts from the first day',
    `This record was invoiced for ${before} until ${issuedDay(zone, new Date(Date.parse(since) - 1).toISOString())} and has ${now} now. Its price depends on how long each one is there, so the added ones cannot be billed here. Put its quantity back to ${before}, and make a record of its own for the added ones, from their own first day. Then generate charges again.`,
    { zone },
  );

const quotedNames = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(' or ');

/** The refusals whose way out is an edit of the billed record. */
const EDITS_RECORD: ReadonlySet<BillingReviewRefusal['code']> = new Set([
  'billing.startNotAgreed',
  'billing.possessionBeforeStart',
  'billing.issuedChargesUnmatched',
  'billing.returnedBeforeStart',
  'billing.movedAcrossPrices',
  'billing.movedBeforePrices',
  'billing.agreedEndDiffersFromBooking',
  'billing.endNotAgreed',
  'billing.quantityInvalid',
  'billing.quantitiesDisagree',
  'billing.quantityAdded',
  'billing.periodTooLong',
  'billing.pauseNeedsReadings',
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
  [AGREED_FOR_ANOTHER]: [
    'billing.pricedItemMissing',
    'The price agreed for this record was agreed for something else than what is on it now. Under “Show prices”, agree the price again or take it back, then generate charges again.',
  ],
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

/** The way back of a moved start: under a rule that charges from the hand-over
 * that is what moved it, or an edit of the record. */
const putBack = (fromHandOver: boolean) =>
  fromHandOver ? 'Put the hand-over or the start back' : 'Put the start back';

/** The days price lists apply from, each once and in order; none when they
 * are not told apart by it. */
function appliesFrom(zone: string, from: readonly (string | undefined)[]) {
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: zone,
  });
  const days = from.map((at) => at && day.format(new Date(at)));
  const lists = new Set(days);
  return lists.size > 1 && !lists.has(undefined)
    ? ` (the prices that apply from ${[...lists].join(' and from ')})`
    : '';
}

/** EARLY-OUT-1: a start moved so far that one pricing period now holds days
 * billed at different prices: no price list is right for all of them. `from`:
 * since when each of the lists applies. */
export const movedAcrossPrices = (
  zone: string,
  fromHandOver: boolean,
  from: readonly (string | undefined)[],
) =>
  new BillingReviewRefusal(
    'billing.movedAcrossPrices',
    'A moved start puts time billed at different prices into one pricing period',
    `Its start was moved, and days that were billed at different prices${appliesFrom(zone, from)} now fall into one pricing period; time that is billed is not priced again. ${putBack(fromHandOver)}, or void those invoices (take any payment or credit off them first), then generate charges again.`,
    { zone, ...(fromHandOver && ELSEWHERE) },
  );

/** EARLY-OUT-1: a billed start moved to a moment before any price applies, by
 * so much that the first pricing period holds no billed day whose prices it
 * could keep. Voiding is no way out: the period would still have no price. */
export function movedBeforePrices(
  zone: string,
  anchor: string,
  from: string,
  fromHandOver: boolean,
) {
  const [start, applies] = days(zone, anchor, from);
  return new BillingReviewRefusal(
    'billing.movedBeforePrices',
    'A moved start opens a pricing period before any price applies',
    `Its start was moved to ${start!}, and its first price applies from ${applies!}, so there is no price for the time before. ${putBack(fromHandOver)}, or publish a price that applies from ${start!}, then generate charges again.`,
    { zone, ...(fromHandOver && ELSEWHERE) },
  );
}
