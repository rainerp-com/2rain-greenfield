import { reading } from '../../canonical-model/src/billing-refusals.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';
/** "2 days", "1 day 12 hours", "45 minutes": whole days as the wall clock of
 * the zone turns them, so 09:00 to 09:00 is a day also when clocks change. */
export function timeLength(spans, zone) {
    const wall = (at) => at + zoneOffsetSeconds(zone, at) * 1000;
    const minutes = Math.round(spans.reduce((all, [from, to]) => all + wall(to) - wall(from), 0) / 60_000);
    const part = (n, unit) => n ? [`${String(n)} ${unit}${n === 1 ? '' : 's'}`] : [];
    return ([
        ...part(Math.floor(minutes / 1440), 'day'),
        ...part(Math.floor((minutes % 1440) / 60), 'hour'),
        ...part(minutes % 60, 'minute'),
    ].join(' ') || 'Less than a minute');
}
const WHY = {
    serviceInterrupted: 'unit down',
    operatorRequested: 'charge stopped',
    collected: 'collected',
};
/** How many times are named one by one; the rest are counted. */
const NAMED = 2;
const timesOf = (told, zone) => {
    const at = reading(zone, true);
    const times = told.map(({ spans, open }) => {
        const from = at(spans[0][0]);
        return open ? `since ${from}` : `${from} to ${at(spans.at(-1)[1])}`;
    });
    const more = times.length - NAMED;
    return [
        ...times.slice(0, NAMED),
        ...(more > 0 ? [`${String(more)} more`] : []),
    ].join('; ');
};
/** "2 days not charged: unit down (12 May, 09:00 to 14 May, 09:00)." */
export function notChargedWords(told, zone) {
    return Object.keys(WHY)
        .flatMap((reason) => {
        const of = told.filter((one) => one.reason === reason);
        return of.length
            ? [
                `${timeLength(of.flatMap(({ spans }) => spans), zone)} not charged: ${WHY[reason]} (${timesOf(of, zone)}).`,
            ]
            : [];
    })
        .join(' ');
}
const money = (cents) => {
    const digits = cents.toString().padStart(3, '0');
    return `${digits.slice(0, -2).replace(/\B(?=(?:\d{3})+$)/gu, ',')}.${digits.slice(-2)}`;
};
/** More is billed than the time costs because of time that is not charged. While
 * the time goes on the next bills give it back, so nobody has to credit it; not
 * so what was charged for use in a period that is over (`ended`). */
export function overBilledByPauseWords(over, 
/** FEE-28-1: percentages of the time are in the amount too. */
percentages = false) {
    const ended = BigInt((over.goesOn && over.ended) || '0');
    const time = BigInt(over.cents) - ended;
    const amount = `${money(time)}${percentages ? ' (with its percentages)' : ''}`;
    return over.goesOn
        ? [
            time > 0n &&
                `Billed ${amount} more than the time costs so far, because some of it is not charged. The next bills are smaller by it: do not credit it.`,
            ended > 0n &&
                `Billed ${money(ended)} more for use in a period that is over, because some of its time is not charged. No later bill can take it off, so credit it.`,
        ]
            .filter(Boolean)
            .join(' ')
        : `Billed ${amount} more than the time costs, because some of it is not charged. No later bill can take it off, so credit it.`;
}
/** Time given back by a credit, and then billed or given back by the bills once
 * more: the bills never count a credit, so the amount is named for a person. */
export const creditedBesidePauseWords = (cents) => `${money(cents)} of the earlier bills was credited, and no later bill counts a credit. If it was for time that was marked as down, bill ${money(cents)} by hand: the bills settle that time themselves.`;
/** What is left of some spans once others are cut out of them. */
function without(spans, cut) {
    return cut.reduce((left, [from, to]) => left.flatMap(([start, end]) => to <= start || end <= from
        ? [[start, end]]
        : [
            ...(start < from ? [[start, from]] : []),
            ...(to < end ? [[to, end]] : []),
        ]), [...spans]);
}
/** One that is down when the charge stops is told once, as the stop, and one
 * that is collected after it too: the calculation takes their time off once. */
const FIRST = [
    'operatorRequested',
    'collected',
    'serviceInterrupted',
];
export const stopsOf = (pauses) => pauses.flatMap((p) => p.reason === 'operatorRequested' || p.reason === 'collected'
    ? [
        {
            reason: p.reason,
            span: [
                Date.parse(p.start),
                p.end === null ? Infinity : Date.parse(p.end),
            ],
        },
    ]
    : []);
export const toldOnce = (p, spans, stops) => {
    const own = FIRST.indexOf(p.reason ?? 'serviceInterrupted');
    return without(spans, stops
        .filter(({ reason }) => FIRST.indexOf(reason) < own)
        .map(({ span }) => span));
};
const within = (p, spans) => spans.flatMap(([from, to]) => {
    const start = Math.max(from, Date.parse(p.start));
    const end = Math.min(to, p.end === null ? Infinity : Date.parse(p.end));
    return start < end ? [[start, end]] : [];
});
/**
 * What the line of a time charge says of time that is not charged: every pause
 * inside the time the line bills, and one that was entered, changed or taken
 * back after an earlier bill for its time and that this line now settles.
 * `corrects` is whether the bills before hold something else than their own
 * time costs now; without it they knew, and said it themselves.
 */
export function pausedChargeWords({ pauses, takenBack }, line, zone) {
    const end = Math.max(...line.spans.map(([, to]) => to));
    const known = Math.max(-Infinity, ...line.earlier.map((bill) => Date.parse(bill.suppliedAt)));
    const billed = line.earlier.flatMap((bill) => bill.spans);
    /** Of a bill that was made early and ran past the time it was made: a pause
     * after that moves the days after it, and no bill has said so yet. */
    const ahead = (p) => p.recordedAt !== undefined &&
        Date.parse(p.recordedAt) > known &&
        line.earlier.some((bill) => Date.parse(bill.suppliedAt) < Date.parse(p.start) &&
            within(p, bill.spans).length > 0);
    /** Entered since the last bill, for time that a bill already charged. */
    const late = (p) => line.corrects &&
        !ahead(p) &&
        p.recordedAt !== undefined &&
        Date.parse(p.recordedAt) > known &&
        within(p, billed).length > 0;
    const stops = stopsOf(pauses);
    const told = (of, spansOf) => of.flatMap((p) => {
        const spans = toldOnce(p, spansOf(p), stops);
        return spans.length
            ? [
                {
                    spans,
                    open: p.end === null,
                    reason: p.reason ?? 'serviceInterrupted',
                },
            ]
            : [];
    });
    const sorted = [...pauses].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const own = told(sorted.filter((p) => !late(p)), (p) => within(p, ahead(p) ? [[-Infinity, end]] : line.spans));
    const since = told(sorted.filter(late), (p) => within(p, [[-Infinity, end]]));
    const back = told(takenBack.filter(late), (p) => within(p, [[-Infinity, end]]));
    return [
        notChargedWords(own, zone),
        own.length && line.samePrice && 'The price of the time stays the same.',
        since.length &&
            `${notChargedWords(since, zone)} This was entered or changed after an earlier bill, and is settled here.`,
        back.length &&
            `${timeLength(back.flatMap(({ spans }) => spans), zone)} charged after all: no longer marked as down (${timesOf(back, zone)}).`,
    ]
        .filter(Boolean)
        .join(' ');
}
