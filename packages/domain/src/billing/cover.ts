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

const descending = [
  'month',
  'fourWeek',
  'week',
  'day',
  'hourBlock',
  'hour',
] as const;
/** Whether a price is counted in hours that really passed, not in days. */
const inHours = (period: BillingPeriod) =>
  period === 'hour' || period === 'hourBlock';
export const periodDays = (
  period: Exclude<BillingPeriod, 'hour' | 'hourBlock'>,
  monthDays: number,
) => ({ day: 1, week: 7, fourWeek: 28, month: monthDays })[period];
interface Segment {
  end: Fraction;
  dayLength: Fraction;
}
/** How many days the time is, each measured by its own length. */
export function daysIn(segments: readonly Segment[]) {
  let days = zero,
    from = zero;
  for (const { end, dayLength } of segments) {
    days = days.plus(end.minus(from).over(dayLength));
    from = end;
  }
  return days;
}
/** PRICE-DAYS-1: the time in whole started days, as a day price counts it: the
 * last day that has begun is added to its end. A day of 23 or 25 hours is one
 * day, because each segment is measured in days of its own length. */
function startedDays(segments: readonly Segment[]): readonly Segment[] {
  const last = segments.at(-1);
  if (!last) return segments;
  const days = daysIn(segments);
  const rest = days.ceil().minus(days);
  return rest.n
    ? [
        ...segments.slice(0, -1),
        { ...last, end: last.end.plus(rest.times(last.dayLength)) },
      ]
    : segments;
}
export interface CoverBlock {
  period: BillingPeriod;
  covered: Fraction;
  price: Fraction;
  /** How long it is: its days, or its hours. */
  size: Fraction;
  /** Whether a part of it would be charged by its share, not whole. */
  shared: boolean;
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
export function advance(
  segments: readonly Segment[],
  pos: Fraction,
  period: BillingPeriod,
  size: Fraction,
) {
  let remaining = size;
  for (const segment of segments) {
    if (segment.end.compare(pos) <= 0) continue;
    const unit = inHours(period) ? integer(hourMs) : segment.dayLength;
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
  if (period === 'hourBlock') return false;
  const declared = component.partial?.[period];
  if (declared) return declared === 'prorate';
  if (component.combination?.rule === 'prorate') return true;
  return shortest && component.partialTime === 'prorateShortestTail';
}

/** The part of a block that is charged: whole, the time used, or by
 * PRICE-DAYS-1 its started days. A price per hour beside it keeps the time in
 * hours, so there the days of this block are the ones that have begun in it.
 * `covered` is what an allowance earns: a share by started days as charged. */
function chargedPart(
  component: TimeComponent,
  period: BillingPeriod,
  shortest: boolean,
  used: Fraction,
  size: Fraction,
) {
  if (!prorates(component, period, shortest))
    return { part: one, covered: used, shared: false };
  const part = component.partialBy ? used.times(size).ceil().over(size) : used;
  return { part, covered: part, shared: true };
}

/** Whether a part of a day has a price of its own. */
export const pricesHours = ({ rates }: Pick<TimeComponent, 'rates'>) =>
  rates.hour !== undefined || rates.hourBlock !== undefined;

/** The size of a block of `period` that begins at a cursor, in its measure. */
function sizeOf(
  period: BillingPeriod,
  monthDays: MonthDays,
  blockHours: number | undefined,
) {
  if (period === 'month' && typeof monthDays !== 'number')
    return (pos: Fraction) => integer(monthDays.monthAt(pos));
  const size = integer(
    period === 'hour'
      ? 1
      : period === 'hourBlock'
        ? blockHours!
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
            size: sizeOf(period, monthDays, component.blockHours),
          },
        ]
      : [];
  });
}

/** One price for a pricing window's active time, under the component's
 * combination rule. Every rule returns the blocks it charged, in timeline
 * order, so per-billed-period allowances read the same shape. */
export function priceCover(
  used: readonly Segment[],
  monthDays: MonthDays,
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
  budget: Budget,
): { price: Fraction; blocks: CoverBlock[] } {
  // PRICE-DAYS-1: 8 days and 12 hours are 9 days before any price is chosen,
  // so they cost what 9 days cost whichever way the prices add up.
  const segments =
    component.partialBy && !pricesHours(component) ? startedDays(used) : used;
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
    const size = offer.size(pos);
    const next = advance(segments, pos, offer.period, size);
    const whole = next.fraction.compare(one) === 0;
    if (!whole && !tail) break;
    const { part, covered, shared } = chargedPart(
      component,
      offer.period,
      shortest,
      next.fraction,
      size,
    );
    const charged = offer.rate.times(part);
    blocks.push({
      period: offer.period,
      covered,
      price: charged,
      size,
      shared,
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
      const size = offer.size(head.pos);
      const next = advance(segments, head.pos, offer.period, size);
      return {
        price: head.price.plus(offer.rate),
        blocks: [
          ...head.blocks,
          {
            period: offer.period,
            covered: next.fraction,
            price: offer.rate,
            size,
            shared: false,
          },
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
      const size = offer.size(pos);
      const next = advance(segments, pos, offer.period, size);
      const { part, covered, shared } = chargedPart(
        component,
        offer.period,
        offer === offers.at(-1),
        next.fraction,
        size,
      );
      const price = offer.rate.times(part);
      const tail = solve(next.pos);
      const counts = [...tail.counts];
      counts[offer.i] = counts[offer.i]! + 1;
      const path = {
        price: price.plus(tail.price),
        count: tail.count + 1,
        counts,
        block: { period: offer.period, covered, price, size, shared },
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
/** The most started hours a cheapest cover needs. As many as cost a day are
 * replaced by one day at the end, which reaches as far and is the better
 * order too, so the best cover never has them. Only while they fit in the
 * shortest day of the time: dearer days are for the search itself. */
function mostHours(
  segments: readonly Segment[],
  component: TimeComponent,
  values: Readonly<Record<string, string>>,
) {
  const { hour, day } = component.rates;
  if (!hour || !day) return Infinity;
  const [price, whole] = [decimal(values[hour]!), decimal(values[day]!)];
  const shortest = segments
    .map((s) => s.dayLength)
    .reduce((a, b) => a.min(b))
    .over(integer(hourMs));
  for (let count = 1; integer(count).compare(shortest) <= 0; count++)
    if (price.times(integer(count)).compare(whole) >= 0) return count - 1;
  return Infinity;
}
/**
 * The least cover of one continuous window (`serviceTerm`), however long. It
 * walks the charged days forward. Of two ways to stand on the same charged
 * day, the one that is further and costs no more can take the same blocks as
 * the other and ends no earlier: hours, days and weeks keep their order, and
 * so do months, whose length is that of the day they begin on. So only the
 * ways that are further or cheaper go on. All the hours of a way
 * (`mostHours`) fit in one day, so none of them carries it over midnight and
 * into a month of another length.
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
  const hours = pricesHours(component);
  // A block charged for the part used is not the same for both ways.
  const sameOnly =
    hours &&
    offers.some((o) => prorates(component, o.period, o === offers.at(-1)));
  const hourMost = sameOnly ? Infinity : mostHours(segments, component, values);
  days.set(0, [start]);
  const last = months.dayAt(end);
  let finished: Reach | null = null;
  for (let day = 0; day <= last; day++) {
    // Further ways cost more, nearest first: a started hour can stay within
    // the day and joins those still open.
    const open = days.get(day) ?? [];
    for (let at = open.shift(); at; at = open.shift()) {
      if (--budget.remaining < 0)
        throw new Error('Billing cover state limit exceeded');
      for (const offer of offers) {
        if (offer.period === 'hour' && at.counts[offer.i]! >= hourMost)
          continue;
        const size = offer.size(at.pos);
        const next = advance(segments, at.pos, offer.period, size);
        const { part, covered, shared } = chargedPart(
          component,
          offer.period,
          offer === offers.at(-1),
          next.fraction,
          size,
        );
        const price = offer.rate.times(part);
        const total = at.price.plus(price);
        onWay?.(next.pos, total);
        const finishes = next.pos.compare(end) === 0;
        const to = finishes ? -1 : months.dayAt(next.pos);
        let others = days.get(to);
        if (!others) days.set(to, (others = []));
        // The nearest way that is as far or further: the cheapest of those.
        let k = 0;
        for (let high = others.length; k < high;) {
          const middle = (k + high) >> 1;
          if (others[middle]!.pos.compare(next.pos) < 0) k = middle + 1;
          else high = middle;
        }
        const same = others[k]?.pos.compare(next.pos) === 0;
        const ahead = finishes
          ? finished
          : sameOnly && !same
            ? null
            : others[k];
        // Most ways are dearer than one already found: no way is made of them.
        if (ahead && ahead.price.compare(total) < 0) continue;
        const counts = [...at.counts];
        counts[offer.i] = counts[offer.i]! + 1;
        const reach: Reach = {
          pos: next.pos,
          price: total,
          count: at.count + 1,
          counts,
          block: { period: offer.period, covered, price, size, shared },
          from: at,
        };
        if (ahead && order(ahead, reach) <= 0) continue;
        if (finishes) {
          finished = reach;
          continue;
        }
        let first = k;
        while (!sameOnly && first && order(others[first - 1]!, reach) >= 0)
          first--;
        others.splice(first, k - first + (same ? 1 : 0), reach);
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

/** When a minimum duration that counts from a window's opening ends. */
export function durationEnd(
  calendar: BillingCalendar,
  day: number,
  endDay: number | null,
  monthDays: number,
  duration: NonNullable<TimeComponent['minimumDuration']>,
): number {
  return duration.period === 'hour'
    ? calendar.day(day) + duration.count * hourMs
    : calendar.day(
        endDay === null && duration.period === 'month'
          ? calendar.monthDay(duration.count)
          : day + periodDays(duration.period, monthDays) * duration.count,
      );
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
    const end = durationEnd(calendar, day, endDay, monthDays, duration);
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
