/**
 * AI-BASE-1: what the AI may do, and the limits a company may set on it.
 *
 * Owner, 28 December 2026: "ai can do whatever it needs to, build ti with all
 * permissions and then fi needed restrcitions can be applied". So no limit is
 * the beginning: every kind of deed is done at once, with or without somebody
 * there. A limit is a row that a person adds; it asks first, or forbids.
 *
 * Fixed code, asked by the host before every deed. The model never sees or
 * sets a limit. It names no record type or trade: ids come from the caller.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import { planConfirmationClasses } from './risk.js';
/**
 * An exact amount in the smallest unit of its currency; `null` when either is
 * not known. A part of the smallest unit counts as a whole one, so that an
 * amount never looks smaller than it is.
 */
export function deedAmount(currency, amount) {
    if (typeof currency !== 'string' || typeof amount !== 'string')
        return null;
    if (!Object.hasOwn(CURRENCY_MINOR_UNITS_V0, currency))
        return null;
    const units = CURRENCY_MINOR_UNITS_V0[currency];
    const parts = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount);
    if (!parts)
        return null;
    const [, minus, whole, rest = ''] = parts;
    const size = BigInt(whole + rest.slice(0, units).padEnd(units, '0')) +
        (/[1-9]/u.test(rest.slice(units)) ? 1n : 0n);
    return { currency, amount: minus ? -size : size };
}
/** The beginning: the AI may do everything. */
export const NO_LIMITS = Object.freeze([]);
/** The strongest answer to one deed, or to several that are done together. */
export function aiMay(limits, deeds, done = []) {
    const asked = Array.isArray(deeds)
        ? deeds
        : [deeds];
    const hit = limits.flatMap((limit) => {
        const about = asked.filter((deed) => isAbout(limit, deed) &&
            !(limit.when === 'nobodyThere' && deed.somebodyThere));
        if (about.length === 0)
            return [];
        const { above, limitId } = limit;
        if (above === null)
            return [{ limit, sum: [] }];
        const earlier = done.filter((deed) => isAbout(limit, deed) &&
            // What a company forbids, no yes has answered.
            (limit.how !== 'ask' || !deed.cleared(limitId)));
        const before = added(above.currency, earlier);
        const total = added(above.currency, [...earlier, ...about]);
        return total && total.amount <= above.amount
            ? []
            : [
                {
                    limit,
                    sum: [
                        {
                            limitId,
                            above,
                            before,
                            total,
                            ...(earlier.some(({ kinds }) => kinds.includes('bulk')) && {
                                begun: true,
                            }),
                        },
                    ],
                },
            ];
    });
    const never = hit.filter(({ limit }) => limit.how !== 'ask');
    const strongest = never.length > 0 ? never : hit;
    if (strongest.length === 0)
        return { may: 'do' };
    const sums = strongest.flatMap(({ sum }) => sum);
    return {
        may: never.length > 0 ? 'never' : 'ask',
        limitIds: strongest.map(({ limit }) => limit.limitId),
        ...(sums.length > 0 ? { sums } : {}),
    };
}
/** Money out may be written as a minus: its size counts, and nothing is netted. */
function added(currency, parts) {
    let sum = 0n;
    for (const { amount } of parts) {
        if (amount?.currency !== currency)
            return null;
        sum += amount.amount < 0n ? -amount.amount : amount.amount;
    }
    return { currency, amount: sum };
}
/** Its own kind, and "many at once" where it is one of many, or a job over
 * many records. */
export const kindsOf = ({ kind, also = [], bulk }, size) => [
    kind,
    ...also,
    ...(bulk
        ? ['bulk']
        : planConfirmationClasses(Array.from({ length: size }, () => 'read')).filter((one) => one === 'bulk')),
];
/**
 * What the limits say to a plan, or to one deed of a plan with `size` steps,
 * after what was `done`. Every chat asks this one, whoever works in it.
 */
export const planMay = (limits, somebodyThere, steps, done = [], size = steps.length) => aiMay(limits, steps.map((step) => ({
    kinds: kindsOf(step, size),
    recordTypeIds: step.recordTypeIds,
    somebodyThere,
    amount: step.amount,
})), done);
/** Whether any limit needs to know what was done before. */
export const addsUp = (limits) => limits.some(({ above }) => above !== null);
/**
 * The same for one deed right before it is done. A yes answers every limit that
 * asks about it, but a limit with an amount only for what the card showed: its
 * sum, and no more for this deed than was read there.
 */
export function deedMay(limits, somebodyThere, deed, size, done, yes) {
    const may = planMay(limits, somebodyThere, [deed], done, size);
    if (may.may !== 'ask' || !yes)
        return may;
    const sizeOf = ({ amount }) => (amount < 0n ? -amount : amount);
    const asRead = yes.amount === null ||
        (deed.amount?.currency === yes.amount.currency &&
            sizeOf(deed.amount) <= sizeOf(yes.amount));
    const open = (may.sums ?? []).filter(({ limitId }) => !(asRead && yes.showed(limitId)));
    return open.length === 0
        ? { may: 'do' }
        : { may: 'ask', limitIds: open.map(({ limitId }) => limitId), sums: open };
}
/** How a deed is written down before it is done, for the sums after it. */
export const movesOf = (deed, size) => ({
    kinds: kindsOf(deed, size),
    recordTypeIds: deed.recordTypeIds,
    currency: deed.amount?.currency ?? null,
    amount: deed.amount?.amount.toString() ?? null,
});
/**
 * Every deed of these runs that counts: one whose end is not known too, and one
 * that is about to be tried again. `except`: the one that is asked about.
 */
export function doneIn(runs, except) {
    return runs.flatMap((run) => run.steps
        .filter(({ no, writes, state, moves }) => writes &&
        state !== 'refused' &&
        moves !== null &&
        !(run.runId === except?.runId && no === except.no))
        .map(({ no, moves, yes }) => {
        const wait = yes && run.waits.find((w) => w.waitId === yes.waitId);
        const shown = wait?.for.kind === 'yes' ? wait.for.clears : undefined;
        return {
            kinds: moves?.kinds ?? [],
            recordTypeIds: moves?.recordTypeIds ?? [],
            amount: moves?.currency && moves.amount !== null
                ? { currency: moves.currency, amount: BigInt(moves.amount) }
                : null,
            cleared: (limitId) => shown?.[limitId] !== undefined ||
                runs.some(({ cleared }) => (cleared[limitId]?.[run.runId] ?? 0) >= no),
        };
    }));
}
/** What a card that shows these sums, taken from these runs, is about. */
export const clearedBy = (may, runs) => {
    const upTo = Object.fromEntries(runs.map(({ runId, steps }) => [runId, steps.length]));
    return Object.fromEntries((may.may === 'ask' ? (may.sums ?? []) : []).map(({ limitId }) => [
        limitId,
        upTo,
    ]));
};
/** Why a deed is not done now, for the AI and the person; `null`: it is. */
export function whyNot(may) {
    return may.may === 'never'
        ? 'Your company does not let the AI do this.'
        : may.may === 'ask'
            ? 'Your company now wants a person to say yes to this. Plan it again.'
            : null;
}
/** Whether a limit is about this deed. In doubt it is: somebody set it. */
function isAbout({ kinds, recordTypeIds }, deed) {
    return ((kinds === 'all' ||
        deed.kinds.length === 0 ||
        kinds.some((kind) => deed.kinds.includes(kind))) &&
        // A deed whose record types are not known may be about any of them.
        (recordTypeIds === 'all' ||
            deed.recordTypeIds.length === 0 ||
            deed.recordTypeIds.some((id) => recordTypeIds.includes(id))));
}
