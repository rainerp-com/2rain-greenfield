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
  return new BillingReviewRefusal(
    'billing.possessionBeforeStart',
    'Billing possession starts before the billed record',
    issued === undefined
      ? `The booked unit was handed over on ${out!}, before this record starts (${start!}). Change its start to ${out!}, then generate charges again.`
      : Date.parse(handedOver) >= Date.parse(issuedFrom!)
        ? `The booked unit was handed over on ${out!}, before this record starts (${start!}), and charges already issued for it were worked out from its start on ${issued}. Change its start back to ${issued}, then generate charges again.`
        : `The booked unit was handed over on ${out!}, before the start its issued charges were worked out from (${issued}). Void those charges, then generate charges again.`,
    { zone, handedOver, anchor },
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

/**
 * BOOKED-STAGES-1: the refusals above say to change the record's start or end.
 * A record in a stage where it cannot be edited needs an action first, so it
 * is named (`way`, null when the record can be edited as it stands).
 */
export function withWayToEdit(
  error: unknown,
  way: () => readonly string[] | null,
) {
  if (
    !(error instanceof BillingReviewRefusal) ||
    !/[Cc]hange (?:its|this)|Put back/u.test(error.sentence ?? '')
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
