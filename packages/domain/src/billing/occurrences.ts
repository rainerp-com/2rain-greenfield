import type {
  BillingPeriod,
  BillingSchedule,
} from '../../../canonical-model/src/billing.js';
import {
  type BillingCalendar,
  hourMs,
  monthShift,
  monthStart,
} from './calendar.js';
import { periodDays } from './cover.js';

export interface Occurrence {
  start: number;
  end: number;
  fullStart: number;
  fullEnd: number;
  closed: boolean;
}
/** What a time price is priced in, when it is not one continuous window. */
export type PricingWindow =
  Exclude<BillingPeriod, 'hour' | 'hourBlock'> | 'calendarMonth';
type LengthPeriod = Exclude<BillingPeriod, 'hourBlock'>;
export interface PricedWindow extends Occurrence {
  /** Its first charged day, and the first after it, from the start. */
  readonly day: number;
  readonly next: number;
  readonly monthDays: number;
  /** PRICE-DAYS-1: the civil midnights of a calendar month. Its days are those
   * that begin between them, counted from the first charged moment of each
   * unit (`daysOf` in `quote.ts`); `day` and `next` are not read. */
  readonly month?: { readonly from: number; readonly to: number };
}
/** The calendar months of a service: the first opens with it, every other at
 * midnight, wherever its days begin, so a corrected start moves none of them. */
function calendarMonths(
  calendar: BillingCalendar,
  through: number,
  serviceEnd: number | null,
): PricedWindow[] {
  const result: PricedWindow[] = [];
  for (let i = 0, start = calendar.start; start < through; i++) {
    const from = monthStart(calendar.wallAnchor, i),
      to = monthStart(calendar.wallAnchor, i + 1);
    const fullEnd = calendar.resolve(to),
      end = Math.min(fullEnd, through);
    if (i > 121)
      throw new Error('Billing service exceeds the calendar horizon');
    if (fullEnd <= start) throw new Error('Empty pricing window');
    result.push({
      day: 0,
      next: 0,
      start,
      // An allowance for a month is for all of it.
      fullStart: calendar.resolve(from),
      end,
      fullEnd,
      closed: end === fullEnd || end === serviceEnd,
      monthDays: Math.round((to - from) / (24 * hourMs)),
      month: { from, to },
    });
    start = fullEnd;
  }
  return result;
}
export function pricingWindows(
  calendar: BillingCalendar,
  period: PricingWindow,
  through: number,
  serviceEnd: number | null,
): PricedWindow[] {
  if (period === 'calendarMonth')
    return calendarMonths(calendar, through, serviceEnd);
  const result: PricedWindow[] = [];
  let day = 0;
  for (let i = 0; calendar.day(day) < through; i++) {
    const next =
      period === 'month'
        ? calendar.monthDay(i + 1)
        : day + periodDays(period, 0);
    if (next > 3660)
      throw new Error('Billing service exceeds the calendar horizon');
    const start = calendar.day(day),
      fullEnd = calendar.day(next),
      end = Math.min(fullEnd, through);
    if (fullEnd <= start) throw new Error('Empty pricing window');
    result.push({
      day,
      next,
      start,
      fullStart: start,
      end,
      fullEnd,
      closed: end === fullEnd || end === serviceEnd,
      monthDays: period === 'month' ? next - day : calendar.monthLength(day),
    });
    day = next;
  }
  return result;
}
/** The continuous window (`serviceTerm`): one window from the calendar's own
 * start, the first charged moment, through the time now rated. */
export function continuousWindow(
  calendar: BillingCalendar,
  through: number,
  serviceEnd: number | null,
): PricedWindow[] {
  const start = calendar.start;
  if (start >= through) return [];
  let next = 1;
  while (calendar.day(next) < through) next++;
  return [
    {
      day: 0,
      next,
      start,
      fullStart: start,
      end: through,
      fullEnd: through,
      closed: through === serviceEnd,
      monthDays: calendar.monthLength(0),
    },
  ];
}
export function occurrences(
  calendar: BillingCalendar,
  schedule: BillingSchedule,
  through: number,
  serviceEnd: number | null,
): Occurrence[] {
  const start = calendar.start;
  if (schedule.kind === 'onServiceEnd')
    return serviceEnd !== null && serviceEnd <= through && serviceEnd > start
      ? [
          {
            start,
            end: serviceEnd,
            fullStart: start,
            fullEnd: serviceEnd,
            closed: true,
          },
        ]
      : [];
  let wall = calendar.wallAnchor;
  const closingDay =
    schedule.kind === 'calendarMonth' ? schedule.closingDay : undefined;
  if (schedule.kind === 'calendarMonth') {
    const date = new Date(wall);
    date.setUTCDate(1);
    date.setUTCHours(0, schedule.boundaryMinutes, 0, 0);
    wall = date.valueOf();
    if (calendar.resolve(wall) > start) wall = monthShift(wall, -1);
    // The period that holds the start may have begun a month earlier.
    if (closingDay !== undefined && closesAfter(wall, closingDay) > start)
      wall = monthShift(wall, -1);
  }
  /** The moment after the last day billed in a month, which its first moment
   * names; a shorter month ends with its own last day. */
  function closesAfter(first: number, day: number) {
    const days = (monthShift(first, 1) - first) / (24 * hourMs);
    return calendar.resolve(first + Math.min(day, days) * 24 * hourMs);
  }
  const boundary = (i: number) =>
    schedule.kind === 'fixedDays'
      ? calendar.day(i * schedule.days)
      : closingDay !== undefined
        ? closesAfter(monthShift(wall, i), closingDay)
        : calendar.resolve(
            monthShift(
              wall,
              i * (schedule.kind === 'anniversary' ? schedule.months : 1),
            ),
          );
  const out: Occurrence[] = [];
  for (let i = 0, fullStart = boundary(0); fullStart < through; i++) {
    if (i >= 3660 || through - start > 3660 * 24 * hourMs)
      throw new Error('Billing schedule horizon exceeded');
    const fullEnd = boundary(i + 1),
      end = Math.min(fullEnd, through);
    if (fullEnd <= fullStart) throw new Error('Empty billing cycle');
    out.push({
      fullStart,
      fullEnd,
      start: Math.max(fullStart, start),
      end,
      closed: end === fullEnd || end === serviceEnd,
    });
    fullStart = fullEnd;
  }
  return out;
}

/** B2 advance billing: the cycles owed at `asOf`. A cycle is owed once it has
 * opened (its start, clamped to the service anchor, is at or before `asOf`)
 * and only if it opened before the service end; an open service owes every
 * opened cycle. One rule for a timely and a late review. */
export function openedOccurrences(
  calendar: BillingCalendar,
  cadence: Exclude<BillingSchedule, { kind: 'onServiceEnd' }>,
  asOf: number,
  serviceEnd: number | null,
): Occurrence[] {
  return occurrences(calendar, cadence, asOf + 1, serviceEnd).filter(
    (o) => o.start <= asOf && (serviceEnd === null || o.start < serviceEnd),
  );
}

/** The end of a term counted in periods from the service anchor, on the same
 * civil calendar as the pricing windows (months clamp from the original day;
 * a day is one local day at the anchor's wall time). */
export function termEnd(
  calendar: BillingCalendar,
  term: { period: LengthPeriod; count: number },
) {
  if (term.period === 'hour') return calendar.start + term.count * hourMs;
  return term.period === 'month'
    ? calendar.resolve(monthShift(calendar.wallAnchor, term.count))
    : calendar.day(term.count * periodDays(term.period, 0));
}

/** A fixed fee's minimum term (calculation v5) once it binds: the service
 * ended before the term elapsed, and the ending is visible at `horizon`. The
 * fee for [service end, term end) is then owed. */
export function bindingTerm(
  calendar: BillingCalendar,
  term: { period: LengthPeriod; count: number } | undefined,
  serviceEnd: number | null,
  horizon: number,
) {
  if (!term || serviceEnd === null || serviceEnd > horizon) return null;
  const end = termEnd(calendar, term);
  return end > serviceEnd ? { start: serviceEnd, end } : null;
}

/** The advance cycles a fee owes at `asOf`: its opened cycles and, once a
 * minimum term binds, every cycle that starts from the service end up to the
 * term end (the last one ends at the term end). Natural occurrence identities:
 * each cycle appears once. */
export function owedAdvanceOccurrences(
  calendar: BillingCalendar,
  cadence: Exclude<BillingSchedule, { kind: 'onServiceEnd' }>,
  term: { period: LengthPeriod; count: number } | undefined,
  asOf: number,
  serviceEnd: number | null,
) {
  const opened = openedOccurrences(calendar, cadence, asOf, serviceEnd).map(
    (o) => ({ ...o, term: false }),
  );
  const binding = bindingTerm(calendar, term, serviceEnd, asOf);
  if (!binding) return { owed: opened, binding };
  const held = occurrences(calendar, cadence, binding.end, null)
    .filter((o) => o.start >= binding.start)
    .map((o) => ({ ...o, term: true }));
  return { owed: [...opened, ...held], binding };
}
