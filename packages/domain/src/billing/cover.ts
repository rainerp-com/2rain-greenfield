import type {
  BillingPeriod,
  TimeComponent,
} from '../../../canonical-model/src/billing.js';
import {
  type BillingCalendar,
  covered,
  hourMs,
  type Span,
} from './calendar.js';
import { decimal, type Fraction, integer, one, zero } from './fraction.js';

const descending = ['month', 'fourWeek', 'week', 'day', 'hour'] as const;
export const periodDays = (
  period: Exclude<BillingPeriod, 'hour'>,
  monthDays: number,
) => ({ day: 1, week: 7, fourWeek: 28, month: monthDays })[period];
interface Segment {
  end: Fraction;
  dayLength: Fraction;
}
export interface CoverBlock {
  period: BillingPeriod;
  covered: Fraction;
  price: Fraction;
}
export interface Budget {
  remaining: number;
}
export function timeline(
  calendar: BillingCalendar,
  day: number,
  endDay: number,
  spans: readonly Span[],
) {
  const segments: Segment[] = [];
  let end = zero;
  for (let i = day; i < endDay; i++) {
    const start = calendar.day(i),
      next = calendar.day(i + 1);
    if (next < start) throw new Error('Billing calendar days must be ordered');
    const active = covered(spans, start, next);
    if (!active) continue;
    end = end.plus(integer(active));
    const length = integer(next - start);
    if (segments.at(-1)?.dayLength.compare(length) === 0)
      segments[segments.length - 1]!.end = end;
    else segments.push({ end, dayLength: length });
  }
  return segments;
}
// A cursor is exact cumulative active milliseconds. The same cursor can be reached
// by different covers, including fractional elapsed positions across a DST day.
function advance(
  segments: readonly Segment[],
  pos: Fraction,
  period: BillingPeriod,
  size: Fraction,
) {
  let remaining = size;
  for (const segment of segments) {
    if (segment.end.compare(pos) <= 0) continue;
    const unit = period === 'hour' ? integer(hourMs) : segment.dayLength;
    const amount = segment.end.minus(pos).over(unit).min(remaining);
    pos = pos.plus(amount.times(unit));
    remaining = remaining.minus(amount);
    if (!remaining.n) break;
  }
  return { pos, fraction: size.minus(remaining).over(size) };
}
/** The charged days of a continuous window (`serviceTerm`), and how long a
 * month is that begins at a cursor: a pricing window of its own has one
 * length, here it is the month of the date the cursor's charged day began. */
export interface ContinuousMonths {
  /** The charged day a cursor is in, from 0. Two pauses of half a day are one
   * charged day less, so whole days always lead to whole days. */
  dayAt(pos: Fraction): number;
  monthAt(pos: Fraction): number;
}
export type MonthDays = number | ContinuousMonths;
export function continuousMonths(
  calendar: BillingCalendar,
  endDay: number,
  spans: readonly Span[],
): ContinuousMonths {
  // Each active local day: its active milliseconds and the charged days
  // before it, both cumulative.
  const days: {
    from: number;
    end: number;
    before: Fraction;
    length: number;
  }[] = [];
  /** The local day on which each charged day begins. */
  const dates: number[] = [];
  let before = zero;
  for (let day = 0, end = 0; day < endDay; day++) {
    const start = calendar.day(day),
      next = calendar.day(day + 1),
      active = covered(spans, start, next);
    if (!active) continue;
    const length = next - start;
    days.push({ from: end, end: (end += active), before, length });
    before = before.plus(integer(active).over(integer(length)));
    while (integer(dates.length).compare(before) < 0) dates.push(day);
  }
  const dayAt = (pos: Fraction) => {
    const at = Number(pos.n / pos.d);
    let low = 0,
      high = days.length - 1;
    // The first day that ends after the cursor.
    while (low < high) {
      const middle = (low + high) >> 1;
      if (days[middle]!.end > at) high = middle;
      else low = middle + 1;
    }
    const day = days[low]!;
    if (day.before.d === 1n && at < day.end) {
      // A charged day that begins with the local day, the usual case.
      return Number(day.before.n);
    }
    const charged = day.before.plus(
      pos.minus(integer(day.from)).over(integer(day.length)),
    );
    return Math.min(Number(charged.n / charged.d), dates.length - 1);
  };
  return { dayAt, monthAt: (pos) => calendar.monthLength(dates[dayAt(pos)]!) };
}
interface Path {
  price: Fraction;
  count: number;
  counts: readonly number[];
  block: CoverBlock | null;
  tail: Path | null;
}
function prefer(a: Path, b: Path) {
  const cost = a.price.compare(b.price);
  if (cost !== 0) return cost < 0;
  if (a.count !== b.count) return a.count < b.count;
  for (let i = 0; i < a.counts.length; i++)
    if (a.counts[i] !== b.counts[i]) return a.counts[i]! > b.counts[i]!;
  // Alternatives at the same cursor have distinct first periods. The suffix
  // of each path has already won the same comparison at its own cursor.
  return (
    descending.indexOf(a.block!.period) < descending.indexOf(b.block!.period)
  );
}
/** Whether a final, partly used block of `period` is charged pro rata. A
 * declared per-rate rule wins; otherwise the legacy partialTime prorates only
 * the shortest offer, and the prorate combination prorates every rate. */
function prorates(
  component: TimeComponent,
  period: BillingPeriod,
  shortest: boolean,
) {
  const declared = component.partial?.[period];
  if (declared) return declared === 'prorate';
  if (component.combination?.rule === 'prorate') return true;
  return shortest && component.partialTime === 'prorateShortestTail';
}

/** The size of a block of `period` that begins at a cursor, in its measure. */
function sizeOf(period: BillingPeriod, monthDays: MonthDays) {
  if (period === 'month' && typeof monthDays !== 'number')
    return (pos: Fraction) => integer(monthDays.monthAt(pos));
  const size = integer(
    period === 'hour'
      ? 1
      : periodDays(period, typeof monthDays === 'number' ? monthDays : 0),
  );
  return () => size;
}

function offersOf(
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  monthDays: MonthDays,
) {
  return descending.flatMap((period, i) => {
    const ref = component.rates[period];
    return ref
      ? [
          {
            period,
            i,
            rate: decimal(values[ref]!),
            size: sizeOf(period, monthDays),
          },
        ]
      : [];
  });
}

/** One price for a pricing window's active time, under the component's
 * combination rule. Every rule returns the blocks it charged, in timeline
 * order, so per-billed-period allowances read the same shape. */
export function priceCover(
  segments: readonly Segment[],
  monthDays: MonthDays,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
): { price: Fraction; blocks: CoverBlock[] } {
  switch (component.combination?.rule) {
    case 'ladder':
      return ladderCover(segments, monthDays, component, values, budget);
    case 'prorate':
      return prorateCover(segments, monthDays, component, values, budget);
    default:
      if (typeof monthDays !== 'number')
        return continuousCover(segments, monthDays, component, values, budget);
      return bestCover(segments, monthDays, component, values, budget);
  }
}

/** The cap on a window's time subtotal: a published money slot, or a whole
 * multiple of an offered rate. */
export function capValue(
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
): Fraction | null {
  const cap = component.cap;
  if (cap === undefined) return null;
  if (typeof cap === 'string') return decimal(values[cap]!);
  return decimal(values[component.rates[cap.rate]!]!).times(integer(cap.times));
}

// Whole blocks of one rate from `pos`, then the final partly used block
// when `tail` is set (whole or pro rata by the rate's partial rule).
function fill(
  segments: readonly Segment[],
  end: Fraction,
  component: TimeComponent,
  offer: ReturnType<typeof offersOf>[number],
  shortest: boolean,
  pos: Fraction,
  tail: boolean,
  budget: Budget,
) {
  const blocks: CoverBlock[] = [];
  let price = zero;
  while (pos.compare(end) < 0) {
    if (--budget.remaining < 0)
      throw new Error('Billing cover state limit exceeded');
    const next = advance(segments, pos, offer.period, offer.size(pos));
    const whole = next.fraction.compare(one) === 0;
    if (!whole && !tail) break;
    const charged =
      !whole && prorates(component, offer.period, shortest)
        ? offer.rate.times(next.fraction)
        : offer.rate;
    blocks.push({
      period: offer.period,
      covered: next.fraction,
      price: charged,
    });
    price = price.plus(charged);
    pos = next.pos;
  }
  return { pos, price, blocks };
}

/** Ladder: whole blocks of the longest rate that fit, then of each shorter
 * rate, the remainder in started blocks of the shortest. With capAtNextTier
 * the shorter rates never charge more than one more block of the rate above
 * them (1 week + 6 days at 100/20 costs 200, not 220). */
function ladderCover(
  segments: readonly Segment[],
  monthDays: MonthDays,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
) {
  const end = segments.at(-1)?.end ?? zero;
  const offers = offersOf(component, values, monthDays);
  const capped =
    component.combination?.rule === 'ladder' &&
    component.combination.capAtNextTier;
  function tier(
    i: number,
    pos: Fraction,
  ): { price: Fraction; blocks: CoverBlock[] } {
    const offer = offers[i]!;
    const last = i === offers.length - 1;
    const head = fill(segments, end, component, offer, last, pos, last, budget);
    if (last || head.pos.compare(end) === 0) return head;
    const rest = tier(i + 1, head.pos);
    if (capped && rest.price.compare(offer.rate) > 0) {
      const next = advance(
        segments,
        head.pos,
        offer.period,
        offer.size(head.pos),
      );
      return {
        price: head.price.plus(offer.rate),
        blocks: [
          ...head.blocks,
          { period: offer.period, covered: next.fraction, price: offer.rate },
        ],
      };
    }
    return {
      price: head.price.plus(rest.price),
      blocks: [...head.blocks, ...rest.blocks],
    };
  }
  return tier(0, zero);
}

/** Prorate: the longest rate one whole block of which fits the active time
 * (the tier reached), charged pro rata for all of it. Ten days at 100 a week
 * or 20 a day costs 10/7 x 100 = 142.86; three days costs 3 x 20 = 60. */
function prorateCover(
  segments: readonly Segment[],
  monthDays: MonthDays,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
) {
  const end = segments.at(-1)?.end ?? zero;
  const offers = offersOf(component, values, monthDays);
  const reached =
    offers.find(
      (o) =>
        advance(segments, zero, o.period, o.size(zero)).fraction.compare(
          one,
        ) === 0,
    ) ?? offers.at(-1)!;
  const { price, blocks } = fill(
    segments,
    end,
    component,
    reached,
    reached === offers.at(-1),
    zero,
    true,
    budget,
  );
  return { price, blocks };
}

export function bestCover(
  segments: readonly Segment[],
  monthDays: number,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
) {
  const end = segments.at(-1)?.end ?? zero;
  const offers = offersOf(component, values, monthDays);
  const memo = new Map<string, Path>();
  const terminal: Path = {
    price: zero,
    count: 0,
    counts: descending.map(() => 0),
    block: null,
    tail: null,
  };
  function solve(pos: Fraction): Path {
    if (pos.compare(end) === 0) return terminal;
    const key = pos.toString(),
      hit = memo.get(key);
    if (hit) return hit;
    if (--budget.remaining < 0)
      throw new Error('Billing cover state limit exceeded');
    let best: Path | undefined;
    for (const offer of offers) {
      const next = advance(segments, pos, offer.period, offer.size(pos));
      const price = prorates(component, offer.period, offer === offers.at(-1))
        ? offer.rate.times(next.fraction)
        : offer.rate;
      const tail = solve(next.pos);
      const counts = [...tail.counts];
      counts[offer.i] = counts[offer.i]! + 1;
      const path = {
        price: price.plus(tail.price),
        count: tail.count + 1,
        counts,
        block: { period: offer.period, covered: next.fraction, price },
        tail,
      };
      if (!best || prefer(path, best)) best = path;
    }
    memo.set(key, best!);
    return best!;
  }
  const winner = solve(zero);
  const blocks: CoverBlock[] = [];
  for (let p: Path | null = winner; p?.block; p = p.tail) blocks.push(p.block);
  return { price: winner.price, blocks };
}

interface Reach {
  readonly pos: Fraction;
  readonly price: Fraction;
  readonly count: number;
  readonly counts: readonly number[];
  readonly block: CoverBlock | null;
  readonly from: Reach | null;
}
/** The order of ADR-0083 step 3: price, fewer blocks, longer blocks. */
function order(a: Reach, b: Reach) {
  const cost = a.price.compare(b.price) || a.count - b.count;
  if (cost) return cost;
  for (let i = 0; i < a.counts.length; i++)
    if (a.counts[i] !== b.counts[i]) return b.counts[i]! - a.counts[i]!;
  return 0;
}
/** How much further one of two ways must stand to stop the other, when hours
 * and months are offered: a started hour is a smaller part of a day of 25
 * hours than of 24, so a lead of a few minutes can be lost again. */
const hourLead = integer(hourMs / 10);
/** The most started hours a cheapest cover needs: as many as cost a day are
 * replaced by one day, taken where the first of them is missed, which is the
 * better order too, so the best cover never has them. Not used when they
 * nearly fill a day, which on a clock change has 23 hours. */
function mostHours(
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
) {
  const { hour, day } = component.rates;
  if (!hour || !day) return Infinity;
  const [price, whole] = [decimal(values[hour]!), decimal(values[day]!)];
  for (let count = 1; count <= 22; count++)
    if (price.times(integer(count)).compare(whole) >= 0) return count - 1;
  return Infinity;
}
/**
 * The least cover of one continuous window (`serviceTerm`), however long. It
 * walks the charged days forward. Of two ways to stand on the same charged
 * day, the one that is further and costs no more can take the same blocks as
 * the other and ends no earlier: hours, days and weeks keep their order, and
 * so do months, whose length is that of the day they begin on. Only a started
 * hour can part the two at midnight; the further one then takes it after the
 * month, which `hourLead` makes room for. So only the ways that are further
 * or cheaper go on.
 */
export function continuousCover(
  segments: readonly Segment[],
  months: ContinuousMonths,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
  /** Told every place a way gets to and its cost until there. A way that is
   * left out ends no later than another and costs no less. */
  onWay?: (pos: Fraction, price: Fraction) => void,
) {
  const end = segments.at(-1)?.end ?? zero;
  const offers = offersOf(component, values, months);
  const days = new Map<number, Reach[]>();
  const start: Reach = {
    pos: zero,
    price: zero,
    count: 0,
    counts: descending.map(() => 0),
    block: null,
    from: null,
  };
  if (!end.n) return { price: zero, blocks: [] };
  const hours = component.rates.hour !== undefined;
  // A block charged for the part used is not the same for both ways.
  const sameOnly =
    hours &&
    offers.some((o) => prorates(component, o.period, o === offers.at(-1)));
  const hourMost = sameOnly ? Infinity : mostHours(component, values);
  // Hours that cost less than days all the time need no room: the way that
  // would be missed is at most one such hour cheaper, for a few minutes of
  // return times, and keeping it would outgrow the step limit in two years.
  const lead =
    component.rates.month && Number.isFinite(hourMost) ? hourLead : zero;
  days.set(0, [start]);
  const last = months.dayAt(end);
  let finished: Reach | null = null;
  for (let day = 0; day <= last; day++) {
    for (;;) {
      const open = days.get(day);
      if (!open?.length) break;
      // The nearest cursor first: a started hour can stay within the day.
      const at = open.reduce((a, b) => (b.pos.compare(a.pos) < 0 ? b : a));
      open.splice(open.indexOf(at), 1);
      if (--budget.remaining < 0)
        throw new Error('Billing cover state limit exceeded');
      for (const offer of offers) {
        if (offer.period === 'hour' && at.counts[offer.i]! >= hourMost)
          continue;
        const next = advance(
          segments,
          at.pos,
          offer.period,
          offer.size(at.pos),
        );
        const price = prorates(component, offer.period, offer === offers.at(-1))
          ? offer.rate.times(next.fraction)
          : offer.rate;
        const total = at.price.plus(price);
        onWay?.(next.pos, total);
        const finishes = next.pos.compare(end) === 0;
        const to = finishes ? -1 : months.dayAt(next.pos);
        const others = days.get(to) ?? [];
        // Far enough ahead of this way, or on the same place.
        const ahead = others.length ? next.pos.plus(lead) : zero;
        const ends = (o: Reach) =>
          (!sameOnly && o.pos.compare(ahead) >= 0) ||
          o.pos.compare(next.pos) === 0;
        // Most ways are dearer than one already found: no way is made of them.
        if (
          finishes
            ? finished && finished.price.compare(total) < 0
            : others.some((o) => o.price.compare(total) < 0 && ends(o))
        )
          continue;
        const counts = [...at.counts];
        counts[offer.i] = counts[offer.i]! + 1;
        const reach: Reach = {
          pos: next.pos,
          price: total,
          count: at.count + 1,
          counts,
          block: { period: offer.period, covered: next.fraction, price },
          from: at,
        };
        if (finishes) {
          if (!finished || order(reach, finished) < 0) finished = reach;
          continue;
        }
        if (others.some((o) => order(o, reach) <= 0 && ends(o))) continue;
        const behind = next.pos.minus(lead);
        days.set(to, [
          ...others.filter(
            (o) =>
              order(o, reach) < 0 ||
              ((sameOnly || o.pos.compare(behind) > 0) &&
                o.pos.compare(next.pos) !== 0),
          ),
          reach,
        ]);
      }
    }
    days.delete(day);
  }
  // The last block of some way always reaches the end.
  const winner: Reach = finished!;
  const blocks: CoverBlock[] = [];
  for (let r: Reach | null = winner; r?.block; r = r.from) blocks.push(r.block);
  return { price: winner.price, blocks: blocks.reverse() };
}

/** `endDay` null: a continuous window, which any minimum duration fits. */
export function durationFloor(
  calendar: BillingCalendar,
  day: number,
  endDay: number | null,
  monthDays: number,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
) {
  let floor = component.minimumMoney
    ? decimal(values[component.minimumMoney]!)
    : zero;
  const duration = component.minimumDuration;
  if (duration) {
    const start = calendar.day(day);
    const end =
      duration.period === 'hour'
        ? start + duration.count * hourMs
        : calendar.day(
            endDay === null && duration.period === 'month'
              ? calendar.monthDay(duration.count)
              : day + periodDays(duration.period, monthDays) * duration.count,
          );
    if (endDay !== null && end > calendar.day(endDay))
      throw new Error('Minimum duration exceeds the pricing window');
    const span = [{ start, end }];
    let through = endDay ?? day;
    if (endDay === null) while (calendar.day(through) < end) through++;
    floor = floor.max(
      priceCover(
        timeline(calendar, day, through, span),
        endDay === null ? continuousMonths(calendar, through, span) : monthDays,
        component,
        values,
        budget,
      ).price,
    );
  }
  return floor;
}
