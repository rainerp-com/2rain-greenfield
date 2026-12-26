import { instant } from '../../../canonical-model/src/billing-selection.js';
import { CivilCalendar as SharedCivilCalendar } from '../../../canonical-model/src/civil-calendar.js';

export { instant };

export class CivilCalendar extends SharedCivilCalendar {
  constructor(zone: string) {
    super(zone, 'Unresolvable billing day');
  }
}
export const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

// Integer wall-clock coordinates are used only for civil date arithmetic.
// Offset resolution always comes from the enrollment's IANA zone.
export const iso = (v: number) => new Date(v).toISOString();
export function monthShift(wall: number, months: number) {
  const d = new Date(wall),
    original = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
  d.setUTCDate(Math.min(original, d.getUTCDate()));
  return d.valueOf();
}

/** Midnight at the start of the first day of a civil time's month, `months` on. */
export const monthStart = (wall: number, months = 0) => {
  const d = new Date(wall);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months);
};

export interface CalendarPin {
  zone: string;
  zoneData: string;
  boundaries: readonly {
    local: string;
    instant: string;
    offsetMilliseconds: number;
  }[];
  /** The boundaries of a continuous pricing window, which is counted from its
   * own first charged moment (`serviceTerm`); the first is that moment. */
  pricing?: CalendarPin['boundaries'];
}
export class BillingCalendar extends CivilCalendar {
  readonly wallAnchor: number;
  private readonly cache = new Map<number, number>();
  constructor(
    readonly start: number,
    readonly zone: string,
    private readonly pinned?: CalendarPin,
  ) {
    super(zone);
    if (pinned) {
      if (pinned.zone !== zone || pinned.boundaries.length > 4097)
        throw new Error('Incompatible pinned calendar');
      for (const b of pinned.boundaries)
        this.cache.set(instant(b.local + 'Z'), instant(b.instant));
      const first = pinned.boundaries.find(
        (b) =>
          instant(b.instant) === start &&
          instant(b.local + 'Z') === start + b.offsetMilliseconds,
      );
      if (!first) throw new Error('Billing replay lacks the original anchor');
      this.wallAnchor = instant(first.local + 'Z');
    } else this.wallAnchor = this.wallAt(start);
    this.cache.set(this.wallAnchor, start); // The source gives the first instant explicitly.
  }
  resolve(wall: number): number {
    const cached = this.cache.get(wall);
    if (cached !== undefined) return cached;
    if (this.pinned) throw new Error('Billing replay lacks a pinned boundary');
    if (this.cache.size > 4096)
      throw new Error('Billing calendar boundary limit exceeded');
    const ms = this.resolveBoundary(wall);
    this.cache.set(wall, ms);
    return ms;
  }
  day(index: number) {
    return this.resolve(this.wallAnchor + dayMs * index);
  }
  monthDay(index: number) {
    return (monthShift(this.wallAnchor, index) - this.wallAnchor) / dayMs;
  }
  monthLength(dayIndex: number) {
    const wall = this.wallAnchor + dayIndex * dayMs;
    return (monthShift(wall, 1) - wall) / dayMs;
  }
  /** PRICE-DAYS-1: the first charged day that begins at or after a civil time,
   * never one before the first. */
  dayFrom(wall: number) {
    return Math.max(0, Math.ceil((wall - this.wallAnchor) / dayMs));
  }
  get boundaries() {
    if (this.pinned) return this.pinned.boundaries;
    return Array.from(this.cache, ([wall, ms]) => ({
      local: iso(wall).slice(0, -1),
      instant: iso(ms),
      offsetMilliseconds: this.wallAt(ms) - ms,
    })).sort((a, b) => a.local.localeCompare(b.local, 'en'));
  }
}
export interface Span {
  start: number;
  end: number;
}
export function union(spans: readonly Span[]) {
  const result: Span[] = [];
  for (const span of [...spans].sort(
    (a, b) => a.start - b.start || a.end - b.end,
  )) {
    if (span.start >= span.end) continue;
    const last = result.at(-1);
    if (last && last.end >= span.start) last.end = Math.max(last.end, span.end);
    else result.push({ ...span });
  }
  return result;
}
export function exclude(spans: readonly Span[], pauses: readonly Span[]) {
  const result: Span[] = [];
  for (const span of spans) {
    let cursor = span.start;
    for (const pause of pauses) {
      if (pause.end <= cursor) continue;
      if (pause.start >= span.end) break;
      if (cursor < pause.start)
        result.push({ start: cursor, end: pause.start });
      cursor = Math.max(cursor, pause.end);
    }
    if (cursor < span.end) result.push({ start: cursor, end: span.end });
  }
  return result;
}
export function covered(spans: readonly Span[], start: number, end: number) {
  return spans.reduce(
    (sum, span) =>
      sum + Math.max(0, Math.min(span.end, end) - Math.max(span.start, start)),
    0,
  );
}
