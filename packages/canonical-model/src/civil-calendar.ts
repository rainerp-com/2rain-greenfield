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
