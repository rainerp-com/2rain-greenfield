import { instant } from './calendar.js';
import { decimal, zero } from './fraction.js';
/** One stream's cumulative readings, ordered: consecutive readings form
 * segments, and each segment's increase belongs to at most one meter period
 * (BILLING-G8). */
export function readingSegments(readings, asOf) {
    const points = readings
        .map((r) => ({ at: instant(r.at), value: decimal(r.reading) }))
        .sort((a, b) => a.at - b.at);
    for (const [i, p] of points.entries()) {
        if (p.at > asOf)
            throw new Error('Billing meter reading is not yet taken');
        const prior = points[i - 1];
        if (prior && prior.at === p.at)
            throw new Error('Conflicting billing meter readings');
        if (prior && p.value.compare(prior.value) < 0)
            throw new Error('Billing meter reading decreased');
    }
    return points;
}
const clip = (spans, start, end) => spans
    .map((s) => ({
    start: Math.max(s.start, start),
    end: Math.min(s.end, end),
}))
    .filter((s) => s.end > s.start);
/** The use in one meter period [start, end), or null while it is pending a
 * reading. `pieces` is possession: each use leg minus pauses, clipped to the
 * review, never a held interval. A segment's increase is the period's only
 * when one piece covers the segment between the first pickup and the last
 * return (`bounds`, unclipped: a review clip or a pause edge is not a return),
 * that piece lies inside the period, and neither reading sits on a junction
 * between two legs. So the only idle time a segment may hold is before the
 * first pickup or after the last return (design read findings 1 and 2; build
 * review findings 1 and 3). A segment without possession is not use and is
 * dropped. Any other segment is never split pro rata: its periods wait for a
 * boundary reading. A period without possession has no use. */
export function periodUsage(points, pieces, bounds, start, end) {
    const inside = clip(pieces, start, end).sort((a, b) => a.start - b.start);
    if (!inside.length)
        return zero;
    const first = points[0], last = points.at(-1);
    // Possession before the baseline or after the latest reading is unread.
    if (!first ||
        !last ||
        inside[0].start < first.at ||
        inside.at(-1).end > last.at)
        return null;
    let usage = zero;
    for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i], b = points[i + 1];
        const met = clip(pieces, a.at, b.at);
        if (!met.length)
            continue;
        if (!clip(met, start, end).length)
            continue;
        // Exactly one piece (a swap or an overlap pends),
        // inside the period, with neither reading on a junction between legs.
        const from = Math.max(a.at, bounds.pickup), to = Math.min(b.at, bounds.lastReturn);
        if (met.length !== 1 ||
            met[0].start > from ||
            met[0].end < to ||
            met[0].start < start ||
            met[0].end > end ||
            bounds.junctions.has(a.at) ||
            bounds.junctions.has(b.at))
            return null;
        usage = usage.plus(b.value.minus(a.value));
    }
    return usage;
}
