import type { BillingSchedule } from '../../../canonical-model/src/billing.js';
import { BillingCalendar, hourMs, type Span } from './calendar.js';
import { advance, timeline } from './cover.js';
import { integer, zero } from './fraction.js';
import { occurrences, type Occurrence } from './occurrences.js';

/** The most unbilled periods one press for a record drafts together. Here, in
 * a file that imports no provider: the Generate press and the figures of a page
 * both read it while they load, and each imports the other. */
export const MOST_PERIODS = 60;

export interface ReachedPeriod extends Occurrence {
  /** It ends with a full block, whose price the next one adds to. */
  readonly block: boolean;
}
/** How far past the review the running period and the next one can end. */
export const blockReach = (schedule: BillingSchedule) =>
  schedule.kind === 'fixedDays' ? 2 * (schedule.days + 1) * 24 * hourMs : 0;

/**
 * BILL-AT-CAP-1, review B1: the periods a rule bills that also bills as soon
 * as a price is reached (`schedule.orWhen`). The price counts from the first
 * charged moment, so a block of the rule's days counted from there, in charged
 * time, ends a period of its own: that is when its price can be owed. Each
 * period ends with such a block, or after the rule's days, whichever comes
 * first, so there are never more days than that without one. They begin at the
 * agreed start and follow each other without a gap; charged on time and
 * without a pause they are the invoice periods of any other rule, and so they
 * are for a schedule by months.
 *
 * `charged` is the time charged until the review and, from there on, the time
 * that would be if nothing stops it, for at least `blockReach` more.
 */
export function reachedPeriods(
  calendar: BillingCalendar,
  schedule: BillingSchedule,
  charged: readonly Span[],
  through: number,
  serviceEnd: number | null,
): ReachedPeriod[] {
  const opening = charged[0]?.start;
  if (schedule.kind !== 'fixedDays' || opening === undefined)
    return occurrences(calendar, schedule, through, serviceEnd).map((o) => ({
      ...o,
      block: opening !== undefined,
    }));
  if (through - calendar.start > 3660 * 24 * hourMs)
    throw new Error('Billing schedule horizon exceeded');
  const last = charged.at(-1)!.end;
  const pricing = new BillingCalendar(opening, calendar.zone);
  let endDay = 1;
  while (pricing.day(endDay) < last) endDay++;
  const segments = timeline(pricing, 0, endDay, charged);
  const size = integer(schedule.days);
  let at = zero;
  /** The moment the next block of charged days is full. */
  const nextBlock = () => {
    const next = advance(segments, at, 'day', size);
    at = next.pos;
    if (next.fraction.compare(integer(1)) < 0) return Infinity;
    let left = Number(at.n / at.d);
    for (const span of charged) {
      if (left <= span.end - span.start) return span.start + left;
      left -= span.end - span.start;
    }
    return Infinity;
  };
  const out: ReachedPeriod[] = [];
  let from = calendar,
    count = 0,
    start = calendar.start,
    block = nextBlock();
  while (start < through) {
    const latest = from.day((count + 1) * schedule.days);
    const fullEnd = Math.min(latest, block);
    const full = block <= latest;
    if (full) {
      from = new BillingCalendar(block, calendar.zone);
      count = 0;
      block = nextBlock();
    } else count++;
    const end = Math.min(fullEnd, through);
    if (fullEnd <= start) throw new Error('Empty billing cycle');
    out.push({
      start,
      end,
      fullStart: start,
      fullEnd,
      closed: end === fullEnd || end === serviceEnd,
      block: full,
    });
    start = fullEnd;
  }
  return out;
}
