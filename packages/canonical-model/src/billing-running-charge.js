import { moneyText } from './money-text.js';
/** Cents as an exact decimal of two places ("-5" -> "-0.05"). */
export function centsAmount(cents) {
    const negative = cents < 0n;
    const digits = (negative ? -cents : cents).toString().padStart(3, '0');
    return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
/** What one review was worked out from, as those words need it. */
export function chargeCalledOffOf(rules) {
    const [first] = rules;
    const times = first?.calledOff ?? [];
    if (!first || !times.length)
        return undefined;
    const since = times.find(({ end }) => end === null)?.start ?? null;
    const at = Date.parse;
    const until = since === null
        ? undefined
        : rules
            .flatMap(({ serviceEnd, kept = [] }) => [serviceEnd, ...kept.map(({ end }) => end)].filter((end) => end !== null && at(end) > at(since)))
            .filter((end) => end !== null)
            .sort()
            .at(-1);
    return {
        zone: first.zone,
        since,
        began: since === null || rules.some(({ anchor }) => at(anchor) < at(since)),
        ...(until !== undefined && { until }),
        // Of a break only what no rule of it charges.
        breaks: times.flatMap(({ start, end }) => {
            if (end === null)
                return [];
            const from = rules
                .flatMap(({ kept = [] }) => kept)
                .filter((one) => at(one.start) <= at(start) && at(one.end) > at(start))
                .reduce((so, one) => Math.max(so, at(one.end)), at(start));
            return from < at(end)
                ? [{ start: new Date(from).toISOString(), end }]
                : [];
        }),
    };
}
/** The same of a record and its lines: said once where it is one cancelling.
 * What began of any of them began; undefined where one of them differs. */
export function calledOffTogether(parts) {
    const [first] = parts;
    const key = (one) => JSON.stringify([one?.since, one?.breaks]);
    if (!first || parts.some((one) => key(one) !== key(first)))
        return undefined;
    const until = parts
        .flatMap((one) => one?.until ?? [])
        .sort()
        .at(-1);
    return {
        ...first,
        began: parts.some((one) => one.began),
        ...(until !== undefined && { until }),
    };
}
const momentIn = (timeZone) => (instant) => {
    const part = (options) => new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).format(new Date(instant));
    return `${part({ day: 'numeric', month: 'long', year: 'numeric' })}, ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
};
/** Before the yes to an action that takes a cancelled record up again. */
export const takenUpAgainWords = (zone, since, 
/** A rule keeps a period in advance whole, so that time is in it. */
keeps) => keeps
    ? 'Its price rules charge again from this moment.'
    : `Its price rules charge again from this moment, never for the time since ${momentIn(zone)(since)}, when it was cancelled.`;
/** The one sentence about it: when its charges stopped, and what is still owed
 * for the time before. */
export function calledOffWords(charge) {
    const { calledOff } = charge;
    if (!calledOff)
        return '';
    const moment = momentIn(calledOff.zone);
    const { since, began, until, breaks } = calledOff;
    const left = (time) => /[1-9]/u.test(charge.unbilled)
        ? `${charge.currency} ${moneyText(charge.unbilled)} ${time}is still to bill`
        : `nothing ${time}is left to bill`;
    return [
        ...breaks.map(({ start, end }) => `Not charged from ${moment(start)} to ${moment(end)}, while it was cancelled.`),
        ...(since === null
            ? []
            : !began
                ? [
                    `Cancelled on ${moment(since)}, before its time began: nothing is charged for it.`,
                ]
                : until
                    ? [
                        `Cancelled on ${moment(since)}; it is charged until ${moment(until)}, by its price rule or by a bill that stands: ${left('')}.`,
                    ]
                    : [
                        `Cancelled on ${moment(since)}, and its charges stopped then: ${left('for the time before ')}.`,
                    ]),
    ].join(' ');
}
/** Every price rule of one record together, as one Generate drafts them. */
export function chargeSoFarOf(rules) {
    const currency = rules[0]?.currency;
    if (currency === undefined ||
        rules.some((rule) => rule.currency !== currency ||
            rule.drafting.some((line) => line.currency !== currency)))
        return { status: 'refused', reason: 'Its price rules use two currencies.' };
    const sum = (lines) => lines.reduce((total, line) => total + BigInt(line.cents), 0n);
    const billed = rules.reduce((total, rule) => total + sum(rule.live), 0n);
    const unbilled = rules.reduce((total, rule) => total + sum(rule.drafting), 0n);
    const upcoming = rules.flatMap((rule) => rule.upcoming ?? []);
    return {
        status: 'charge',
        total: centsAmount(billed + unbilled),
        billed: centsAmount(billed),
        unbilled: centsAmount(unbilled),
        currency,
        asOf: rules
            .map((rule) => rule.asOf)
            .sort()
            .at(-1),
        nothingDueYet: rules.every((rule) => rule.reviewStatus === 'notDue' && !rule.charged),
        atEnd: rules.every((rule) => rule.waitsForEnd)
            ? 'all'
            : rules.some((rule) => rule.waitsForEnd)
                ? 'some'
                : null,
        ...(upcoming.length > 0 && {
            running: {
                nextBill: upcoming
                    .flatMap(({ day }) => day ?? [])
                    .sort()
                    .at(0) ?? null,
            },
        }),
        ...(rules.some((rule) => rule.reasons?.length) && {
            reasons: rules.flatMap((rule) => rule.reasons ?? []),
        }),
        ...(rules.some((rule) => rule.waits) && {
            waits: rules.flatMap((rule) => (rule.waits ? [rule.waits] : [])),
        }),
        ...(rules.some((rule) => rule.byHand) && {
            byHand: rules.flatMap((rule) => rule.byHand ?? []),
        }),
        ...(rules.some((rule) => rule.overBilled) && {
            overBilled: rules.flatMap((rule) => rule.overBilled ?? []),
        }),
        ...(rules.some((rule) => rule.creditDrafts?.length) && {
            creditDrafts: rules.flatMap((rule) => rule.creditDrafts ?? []),
        }),
    };
}
/** Why a figure may still be 0.00 or incomplete, in words; empty when all of
 * it is worked out as time passes. */
export const atEndNote = (charge) => charge.atEnd === 'all'
    ? 'Billed once, when it ends.'
    : charge.atEnd === 'some'
        ? 'One part is billed once, when it ends.'
        : '';
const withoutCalledOff = (charge) => {
    const rest = { ...charge };
    delete rest.calledOff;
    return rest;
};
/** What the record page adds under the figure about what is due. */
export function dueNote(charge) {
    const next = charge.waits?.join(' ') ?? '';
    const withNext = (words) => [words, next].filter(Boolean).join(' ');
    const waits = atEndNote(charge);
    const calledOff = calledOffWords(charge);
    if (charge.calledOff?.since)
        return withNext(calledOff);
    if (calledOff)
        return [calledOff, dueNote(withoutCalledOff(charge))]
            .filter(Boolean)
            .join(' ');
    if (waits)
        return withNext(waits);
    if (charge.nothingDueYet)
        return withNext('No billing period is due yet.');
    return withNext(BigInt(charge.unbilled.replace('.', '')) === 0n &&
        BigInt(charge.billed.replace('.', '')) !== 0n
        ? 'Nothing more is due now.'
        : '');
}
