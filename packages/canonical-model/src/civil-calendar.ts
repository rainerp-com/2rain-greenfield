const dayMs = 86_400_000;

/**
 * RUNNING-CHARGE-2: the wall time of an instant in a zone never changes while
 * the process runs, and one rating asks for the same few hundred again and
 * again, so each is worked out once. Both maps are bounded; a full one starts
 * afresh, which costs time and never changes an answer.
 */
interface ZoneClock {
  readonly format: Intl.DateTimeFormat;
  readonly walls: Map<number, number>;
}
const ZONES = 64;
const WALLS = 8_192;
const clocks = new Map<string, ZoneClock>();

/** ADR-0083 A1 maps a derived civil boundary through IANA gaps and folds. */
export class CivilCalendar {
  private readonly clock: ZoneClock;
  constructor(
    zone: string,
    private readonly unresolvedDayMessage = 'Unresolvable civil day',
  ) {
    const known = clocks.get(zone);
    if (known) {
      this.clock = known;
      return;
    }
    const format = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    this.clock = { format, walls: new Map() };
    if (clocks.size >= ZONES) clocks.clear();
    clocks.set(zone, this.clock);
  }
  wallAt(ms: number) {
    const { format, walls } = this.clock;
    const known = walls.get(ms);
    if (known !== undefined) return known;
    const parts = Object.fromEntries(
      format.formatToParts(ms).map((p) => [p.type, p.value]),
    );
    const date = new Date(ms);
    date.setUTCFullYear(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
    );
    date.setUTCHours(
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const wall = date.valueOf();
    if (walls.size >= WALLS) walls.clear();
    walls.set(ms, wall);
    return wall;
  }
  resolveBoundary(wall: number): number {
    const before = wall - 2 * dayMs,
      after = wall + 2 * dayMs;
    const firstOffset = this.wallAt(before) - before,
      lastOffset = this.wallAt(after) - after;
    const candidates = [wall - firstOffset, wall - lastOffset].filter(
      (ms) => this.wallAt(ms) === wall,
    );
    let ms: number;
    if (candidates.length)
      ms = Math.min(...candidates); // The first occurrence in an overlap.
    else {
      // The boundary is the first valid instant after the gap, even when the
      // requested time falls in the middle of the missing hour.
      let lo = before,
        hi = after;
      while (hi - lo > 1) {
        const mid = lo + Math.floor((hi - lo) / 2);
        if (this.wallAt(mid) - mid === firstOffset) lo = mid;
        else hi = mid;
      }
      if (!(this.wallAt(lo) < wall && wall < this.wallAt(hi)))
        throw new Error(this.unresolvedDayMessage);
      ms = hi;
    }
    return ms;
  }
}

/** A civil time `months` months on; the 31st is held to a shorter month. */
export function monthShift(wall: number, months: number) {
  const d = new Date(wall),
    original = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
  d.setUTCDate(Math.min(original, d.getUTCDate()));
  return d.valueOf();
}

/**
 * What a day and a month are, counted from one first moment: a day begins at
 * that moment's own time on the clock, a month on that day of the calendar.
 * The price block (`BillingCalendar`) and the worked-out fields
 * (FACTS-OF-DATES-1) both count by this class and by nothing else.
 */
export abstract class AnchoredCalendar extends CivilCalendar {
  /** The first moment as its own clock shows it. */
  abstract readonly wallAnchor: number;
  resolve(wall: number): number {
    return this.resolveBoundary(wall);
  }
  day(index: number) {
    return this.resolve(this.wallAnchor + dayMs * index);
  }
  monthDay(index: number) {
    return (monthShift(this.wallAnchor, index) - this.wallAnchor) / dayMs;
  }
}

class MomentCalendar extends AnchoredCalendar {
  readonly wallAnchor: number;
  constructor(
    private readonly start: number,
    zone: string,
  ) {
    super(zone);
    this.wallAnchor = this.wallAt(start);
  }
  /** The first moment itself is given, also in an hour the clock has twice. */
  override resolve(wall: number) {
    return wall === this.wallAnchor ? this.start : super.resolve(wall);
  }
}

/** Whole months, then whole weeks of what is left, then the days left. */
export interface CalendarCount {
  readonly months: number;
  readonly weeks: number;
  readonly days: number;
}

/** Of a number of charged days from the first moment of `calendar`. */
export function countOfDays(
  calendar: Pick<AnchoredCalendar, 'monthDay'>,
  days: number,
): CalendarCount {
  let months = Math.max(0, Math.floor(days / 31));
  while (calendar.monthDay(months + 1) <= days) months++;
  const left = days - calendar.monthDay(months);
  return { months, weeks: Math.floor(left / 7), days: left % 7 };
}

/**
 * FACTS-OF-DATES-1: months, weeks and days from one moment to another on the
 * clock of `zone`; a started day counts as a day, as in the price block. Null
 * when the second lies before the first.
 */
export function countBetweenMoments(
  start: number,
  end: number,
  zone: string,
): CalendarCount | null {
  if (end < start) return null;
  const calendar = new MomentCalendar(start, zone);
  // Clock changes move a day by hours, once a whole day: begin before it.
  let days = Math.max(0, Math.floor((end - start) / dayMs) - 2);
  while (calendar.day(days) < end) days++;
  return countOfDays(calendar, days);
}

/** The same between two dates, which have no time and no zone. */
export function countBetweenDates(
  start: number,
  end: number,
): CalendarCount | null {
  if (end < start) return null;
  const wall = start * dayMs;
  return countOfDays(
    { monthDay: (index) => (monthShift(wall, index) - wall) / dayMs },
    end - start,
  );
}
