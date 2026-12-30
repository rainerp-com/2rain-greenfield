import { zoneOffsetSeconds } from './date-time-field.js';
const DAY = 86_400_000;
const LENGTHS = {
    day: 1,
    week: 7,
    fourWeek: 28,
};
/**
 * PRICE-KIND-1: when the pricing period that holds `at` opened, for a rule
 * priced period by period from `anchor`: the engine's own calendar, for a page
 * that says which prices such a period took. A period is counted in local days
 * at the anchor's wall time, and a month ends on the anchor's day of the month
 * or on its last one.
 */
export function pricingOpening(window, zone, anchor, at) {
    if (at <= anchor)
        return anchor;
    const wall = (instant) => instant + zoneOffsetSeconds(zone, instant) * 1000;
    const from = wall(anchor), to = wall(at);
    const start = new Date(from);
    const month = (count) => {
        const first = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + count);
        const last = new Date(first);
        last.setUTCMonth(last.getUTCMonth() + 1, 0);
        return (first +
            (Math.min(start.getUTCDate(), last.getUTCDate()) - 1) * DAY +
            (from % DAY));
    };
    let opened;
    if (window === 'calendarMonth') {
        // The first month opens with the service, every other at midnight.
        const day = new Date(to);
        opened = Math.max(from, Date.UTC(day.getUTCFullYear(), day.getUTCMonth()));
    }
    else if (window === 'month') {
        let count = 0;
        while (month(count + 1) <= to)
            count += 1;
        opened = month(count);
    }
    else {
        const length = (LENGTHS[window] ?? 1) * DAY;
        opened = from + Math.floor((to - from) / length) * length;
    }
    if (opened === from)
        return anchor;
    // The instant of a wall time: its offset is that of the instant itself.
    const guess = opened - zoneOffsetSeconds(zone, opened) * 1000;
    return opened - zoneOffsetSeconds(zone, guess) * 1000;
}
