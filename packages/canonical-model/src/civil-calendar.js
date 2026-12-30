const dayMs = 86_400_000;
const ZONES = 64;
const WALLS = 8_192;
const clocks = new Map();
/** ADR-0083 A1 maps a derived civil boundary through IANA gaps and folds. */
export class CivilCalendar {
    unresolvedDayMessage;
    clock;
    constructor(zone, unresolvedDayMessage = 'Unresolvable civil day') {
        this.unresolvedDayMessage = unresolvedDayMessage;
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
        if (clocks.size >= ZONES)
            clocks.clear();
        clocks.set(zone, this.clock);
    }
    wallAt(ms) {
        const { format, walls } = this.clock;
        const known = walls.get(ms);
        if (known !== undefined)
            return known;
        const parts = Object.fromEntries(format.formatToParts(ms).map((p) => [p.type, p.value]));
        const date = new Date(ms);
        date.setUTCFullYear(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
        date.setUTCHours(Number(parts.hour), Number(parts.minute), Number(parts.second));
        const wall = date.valueOf();
        if (walls.size >= WALLS)
            walls.clear();
        walls.set(ms, wall);
        return wall;
    }
    resolveBoundary(wall) {
        const before = wall - 2 * dayMs, after = wall + 2 * dayMs;
        const firstOffset = this.wallAt(before) - before, lastOffset = this.wallAt(after) - after;
        const candidates = [wall - firstOffset, wall - lastOffset].filter((ms) => this.wallAt(ms) === wall);
        let ms;
        if (candidates.length)
            ms = Math.min(...candidates); // The first occurrence in an overlap.
        else {
            // The boundary is the first valid instant after the gap, even when the
            // requested time falls in the middle of the missing hour.
            let lo = before, hi = after;
            while (hi - lo > 1) {
                const mid = lo + Math.floor((hi - lo) / 2);
                if (this.wallAt(mid) - mid === firstOffset)
                    lo = mid;
                else
                    hi = mid;
            }
            if (!(this.wallAt(lo) < wall && wall < this.wallAt(hi)))
                throw new Error(this.unresolvedDayMessage);
            ms = hi;
        }
        return ms;
    }
}
/** A civil time `months` months on; the 31st is held to a shorter month. */
export function monthShift(wall, months) {
    const d = new Date(wall), original = d.getUTCDate();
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
export class AnchoredCalendar extends CivilCalendar {
    resolve(wall) {
        return this.resolveBoundary(wall);
    }
    day(index) {
        return this.resolve(this.wallAnchor + dayMs * index);
    }
    monthDay(index) {
        return (monthShift(this.wallAnchor, index) - this.wallAnchor) / dayMs;
    }
}
class MomentCalendar extends AnchoredCalendar {
    start;
    wallAnchor;
    constructor(start, zone) {
        super(zone);
        this.start = start;
        this.wallAnchor = this.wallAt(start);
    }
    /** The first moment itself is given, also in an hour the clock has twice. */
    resolve(wall) {
        return wall === this.wallAnchor ? this.start : super.resolve(wall);
    }
}
/** Of a number of charged days from the first moment of `calendar`. */
export function countOfDays(calendar, days) {
    let months = Math.max(0, Math.floor(days / 31));
    while (calendar.monthDay(months + 1) <= days)
        months++;
    const left = days - calendar.monthDay(months);
    return { months, weeks: Math.floor(left / 7), days: left % 7 };
}
/**
 * FACTS-OF-DATES-1: months, weeks and days from one moment to another on the
 * clock of `zone`; a started day counts as a day, as in the price block. Null
 * when the second lies before the first.
 */
export function countBetweenMoments(start, end, zone) {
    if (end < start)
        return null;
    const calendar = new MomentCalendar(start, zone);
    // Clock changes move a day by hours, once a whole day: begin before it.
    let days = Math.max(0, Math.floor((end - start) / dayMs) - 2);
    while (calendar.day(days) < end)
        days++;
    return countOfDays(calendar, days);
}
/** The same between two dates, which have no time and no zone. */
export function countBetweenDates(start, end) {
    if (end < start)
        return null;
    const wall = start * dayMs;
    return countOfDays({ monthDay: (index) => (monthShift(wall, index) - wall) / dayMs }, end - start);
}
