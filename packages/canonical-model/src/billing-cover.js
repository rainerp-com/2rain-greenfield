/**
 * BILLING-FOLLOWUPS-1 round 2: the days a charge line's amount is for. The
 * dates printed on a line do not say it: time is rated as one running total
 * from the service start, so a line can bill a voided earlier week, or correct
 * weeks already billed, under later dates. The days are worked out once, when
 * the line is drafted, and stored with it.
 */
/** What an occurrence charges for, read from its own stored key: time or a
 * recurring fee is for days, and so is a percentage of either. */
export function periodKind(occurrence) {
    let parts;
    try {
        parts = JSON.parse(occurrence);
    }
    catch {
        return 'unknown';
    }
    const [kind, base] = Array.isArray(parts) ? parts : [];
    switch (kind) {
        case 'time':
        case 'fee':
            return kind;
        case 'serviceStart':
        case 'serviceEnd':
        case 'meter':
            return 'other';
        case 'pct':
            return typeof base === 'string' ? periodKind(base) : 'unknown';
        default:
            return 'unknown';
    }
}
/** The days a stored line covers. One stored without them covers every day up
 * to its end: a day that cannot be read counts as billed. */
export function coverSpans(line) {
    return line.covers?.length
        ? line.covers.map(([s, e]) => [Date.parse(s), Date.parse(e)])
        : [[Number.NEGATIVE_INFINITY, Date.parse(line.periodEnd)]];
}
export const spansMeet = (a, b) => a.some(([s, e]) => b.some(([from, to]) => s < to && from < e));
/** The parts of [from, to) that no span covers, in order. */
export function uncovered(from, to, spans) {
    const out = [];
    let at = from;
    for (const [s, e] of [...spans].sort((a, b) => a[0] - b[0])) {
        if (s > at && at < to)
            out.push([at, Math.min(s, to)]);
        if (e > at)
            at = e;
    }
    if (at < to)
        out.push([at, to]);
    return out;
}
/** Whether every day of `spans` is one of `runs`. */
export const daysWithin = (spans, runs) => spans.every(([s, e]) => uncovered(s, e, runs).length === 0);
/**
 * The days a record runs on, as its review read them: the intervals it was in
 * use (or its agreed ones) between its present start and end, without its
 * pauses. The start, the end and a hand-over can all be corrected after a
 * charge, so a charge may be for days that are no longer among these.
 */
export function runDays(evidence) {
    const from = Date.parse(evidence.anchor);
    const to = evidence.serviceEnd ? Date.parse(evidence.serviceEnd) : Infinity;
    const span = (i) => [
        Date.parse(i.start),
        i.end === null ? Infinity : Date.parse(i.end),
    ];
    const used = evidence.bands.flatMap((band) => band.intervals.map(span));
    const idle = [
        ...(used.length ? uncovered(from, to, used) : []),
        ...evidence.pauses.map(span),
    ];
    return uncovered(from, to, idle);
}
export const coverOf = (spans) => spans.map(([s, e]) => [new Date(s).toISOString(), new Date(e).toISOString()]);
/**
 * The days a new line of a running total is for. The total is split at the
 * instants the live lines leave open: when those lines hold exactly what
 * their own days cost, the difference is the open days', and a day that costs
 * nothing (a week at no price) is not one of them. Otherwise the line also
 * corrects days already billed, by an amount no single day owns, so it covers
 * every day of the total (`exact` is then false).
 */
export function runningCover(o) {
    const whole = { exact: false, spans: [[o.from, o.to]] };
    const held = o.live.reduce((sum, line) => sum + line.cents, 0n);
    // The end of the total is what the line itself says it is.
    const at = (instant) => instant === o.from
        ? 0n
        : instant === o.to
            ? held + o.difference
            : o.owed(instant);
    const cost = ([s, e]) => {
        const [a, b] = [at(s), at(e)];
        return a === null || b === null ? null : b - a;
    };
    const open = uncovered(o.from, o.to, o.live.flatMap((line) => line.spans));
    const spans = [];
    let found = 0n;
    for (const [s, e] of open)
        for (const part of (s < o.reviewed && o.reviewed < e
            ? [
                [s, o.reviewed],
                [o.reviewed, e],
            ]
            : [[s, e]])) {
            const cents = cost(part);
            if (cents === null)
                return whole;
            found += cents;
            const last = spans.at(-1);
            if (cents === 0n)
                continue;
            if (last && last[1] === part[0])
                spans[spans.length - 1] = [last[0], part[1]];
            else
                spans.push(part);
        }
    return found === o.difference && spans.length
        ? { exact: true, spans }
        : whole;
}
