/**
 * BOOKS-IN-1: the old books of the year in which these start, month by month,
 * behind the catalogue (`oldBooks`). What each month moved is one journal of the
 * kind Opening on its last day, and the ledger takes it out again on the day
 * before the books start, in the same press: the old months can be read here, and
 * no day since the start changes. This engine turns a list into those months; the
 * ledger alone posts, and holds every month against what the list says of it.
 */
import { createHash } from 'node:crypto';
import { monthWords, repeatDayWords, } from '../../canonical-model/src/monthly-books.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { said } from './journal-post-step.js';
import { noBalances, NOT_STARTED, openingPresses, plain, problemOf, stands, wordsOf, } from './opening-balances-step.js';
import { insidePress } from './record-writer-transaction.js';
// ---- Amounts, exact: four places are more than any currency of the books has.
const PLACES = 4;
const units = (amount) => {
    const minus = amount.startsWith('-');
    const [whole = '0', part = ''] = amount.replace('-', '').split('.');
    const all = BigInt(whole + part.padEnd(PLACES, '0'));
    return minus ? -all : all;
};
/** Without a sign and without noughts at its end: 5000, 0.5. */
const trimmed = (value) => {
    const digits = String(value < 0n ? -value : value).padStart(PLACES + 1, '0');
    const part = digits.slice(-PLACES).replace(/0+$/u, '');
    return digits.slice(0, -PLACES) + (part ? `.${part}` : '');
};
const signed = (value) => (value < 0n ? '-' : '') + trimmed(value);
const words = (value) => stands(plain(signed(value), 2));
/** The mark of where all accounts stand, as `ledger_stood_mark` makes it. */
const markOf = (balances) => createHash('sha256')
    .update([...balances]
    .filter(([, value]) => value !== 0n)
    .sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .map(([code, value]) => `${code} ${signed(value)}`)
    .join('\n'))
    .digest('hex');
// ---- Months, written 2026-01.
const monthOf = (day) => day.slice(0, 7);
const after = (month, by = 1) => {
    const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by;
    return `${String(Math.floor(at / 12)).padStart(4, '0')}-${String((at % 12) + 1).padStart(2, '0')}`;
};
const lastDay = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
    .toISOString()
    .slice(0, 10);
const ANOTHER = 'Held back: another month of this list is wrong, and each stands on the one before.';
/** One currency of a list: what each of its months comes to. */
export function turnedMonths(list, own, currency, now) {
    const listed = own
        .map((at) => {
        const { day, lines } = list.records[at];
        const rows = new Map();
        const from = new Map();
        for (const [line, one] of lines.entries()) {
            const amount = units(one.amount);
            rows.set(one.of, (rows.get(one.of) ?? 0n) + (one.side === 0 ? amount : -amount));
            if (!from.has(one.of))
                from.set(one.of, [at, line]);
        }
        return { at, month: monthOf(day), rows, from };
    })
        .sort((a, b) => (a.month < b.month ? -1 : 1));
    const wrong = new Map();
    const stop = (why) => ({
        says: [],
        records: listed.map(({ at }) => ({ at, why })),
    });
    const bad = () => ({
        says: [],
        records: listed.map(({ at }) => ({ at, why: wrong.get(at) ?? ANOTHER })),
    });
    if (!now.standing.some((one) => one.currency === currency))
        return stop(noBalances(currency, now.day));
    for (const { at } of listed)
        // Its own rows say what is wrong with it.
        if (!list.records[at].good)
            wrong.set(at, ANOTHER);
    if (wrong.size)
        return bad();
    const moved = list.way === 'moved';
    const last = monthOf(now.day);
    const year = monthOf(now.yearFrom);
    const [before, ...rest] = moved ? listed : [undefined, ...listed];
    const [first] = rest;
    if (!first)
        return stop(`A list of what moved begins with where each account stood before: the rows of ${monthWords(listed[0].month)} are read as that, and no month comes after it.`);
    for (const [index, one] of listed.entries()) {
        const sum = [...one.rows.values()].reduce((all, value) => all + value, 0n);
        if (sum !== 0n)
            wrong.set(one.at, `Debit and credit of ${monthWords(one.month)} are ${words(sum < 0n ? -sum : sum)} ${currency} apart. A row is missing, or an amount is wrong.`);
        else if (one.month > last)
            wrong.set(one.at, `The books start on ${repeatDayWords(now.booksStart)}, and ${monthWords(one.month)} comes after that. Leave it out.`);
        else if (one !== before && one.month < year)
            wrong.set(one.at, `Only months of the year in which these books start come in, and that year begins on ${repeatDayWords(now.yearFrom)}. What was before is in the balances.`);
        else if (index > 0 && one.month !== after(listed[index - 1].month))
            wrong.set(one.at, `${monthWords(after(listed[index - 1].month))} is missing before it. Months follow each other without a gap, also one in which nothing moved.`);
    }
    if (!wrong.size && listed.at(-1).month !== last)
        return stop(`The list ends with ${monthWords(listed.at(-1).month)}. It has to go through ${monthWords(last)}, the month before the books start: it is held against the balances that are in.`);
    if (wrong.size)
        return bad();
    // Where all accounts stand at the end of each month, and what moved in it.
    let stood = new Map();
    const from = new Map();
    const add = (to, rows) => {
        for (const [code, value] of rows)
            to.set(code, (to.get(code) ?? 0n) + value);
    };
    if (before) {
        add(stood, before.rows);
        for (const [code, one] of before.from)
            from.set(code, one);
    }
    // The first month has what stood before it as well.
    let opened = new Map();
    const records = [];
    const quiet = [];
    for (const one of rest) {
        for (const [code, place] of one.from)
            from.set(code, place);
        const end = moved ? new Map(stood) : new Map();
        add(end, one.rows);
        if (one.month === last) {
            stood = end;
            break;
        }
        const lines = [...new Set([...end.keys(), ...opened.keys()])].flatMap((code) => {
            const value = (end.get(code) ?? 0n) - (opened.get(code) ?? 0n);
            return value === 0n
                ? []
                : [
                    {
                        from: from.get(code),
                        side: value > 0n ? 0 : 1,
                        amount: trimmed(value),
                    },
                ];
        });
        stood = end;
        opened = new Map(end);
        if (lines.length)
            records.push({
                at: one.at,
                day: lastDay(one.month),
                lines,
                memo: `Old books, ${monthWords(one.month)}`,
                told: { stood: markOf(end) },
            });
        else
            quiet.push(monthWords(one.month));
    }
    // The month in which the books start is held against the balances, not booked.
    const here = new Map(now.stood.map(({ code, amount }) => [code, units(amount)]));
    const differs = [...new Set([...stood.keys(), ...here.keys()])]
        .sort()
        .filter((code) => (stood.get(code) ?? 0n) !== (here.get(code) ?? 0n));
    const end = listed.at(-1);
    if (differs.length) {
        wrong.set(end.at, [
            `On ${repeatDayWords(now.day)} the list says something else than the balances that are in.`,
            ...differs
                .slice(0, 12)
                .map((code) => `${code} is ${words(stood.get(code) ?? 0n)} ${currency} in the list and ${words(here.get(code) ?? 0n)} here.`),
            ...(differs.length > 12
                ? [`And ${String(differs.length - 12)} accounts more.`]
                : []),
            moved
                ? `The rows of ${monthWords(before.month)} were read as where each account stood before, and all later ones as what moved.`
                : 'Every month was read as where each account stood at its end.',
        ].join(' '));
        return bad();
    }
    if (!records.length)
        return stop(`The list has ${monthWords(last)} alone, the month in which the books start. What stood then is in already.`);
    return {
        says: [
            moved
                ? `${currency}: the rows of ${monthWords(before.month)} are where each account stood before, and go into the first month. The later ones are what moved.`
                : `${currency}: each month is where all accounts stood at its end. What moved in it is worked out from the month before.`,
            `${monthWords(last)} is not booked. On ${repeatDayWords(now.day)} it says the same of all ${String([...here.values()].filter((value) => value !== 0n).length)} accounts as the balances that are in.`,
            ...(quiet.length
                ? [`Nothing moved in ${quiet.join(', ')}: no journal is made of it.`]
                : []),
        ],
        records,
    };
}
export function oldBooksEngine(options) {
    const { pool, operationGateway } = options;
    const { actsOf, invoke, movingIn, review, press, back } = openingPresses(options);
    return Object.freeze({
        kind: 'oldBooks',
        async may(view, thing) {
            const acts = actsOf(view, thing);
            return (acts !== null &&
                (await operationGateway.previewTaskEligibility(view, [acts.ready, acts.post], thing.company)) === 'eligible');
        },
        async read(view, thing, answers, { filled }) {
            const acts = actsOf(view, thing);
            if (!acts)
                return { kind: 'refused', reason: 'unavailable' };
            if (answers.way === 'back')
                return back(view, thing, acts.post);
            if (!filled || !thing.recordId) {
                const now = await movingIn(view, thing, acts.post);
                if (!now)
                    return { kind: 'refused', reason: 'notAllowed' };
                if (!now.booksStart)
                    return { kind: 'nothing', says: NOT_STARTED };
                const last = monthWords(monthOf(now.day));
                if (!now.standing.length)
                    return {
                        kind: 'nothing',
                        says: `The balances of ${repeatDayWords(now.day)}, the day before the books start, are not in yet. Bring them in first: old books are held against them.`,
                    };
                return {
                    kind: 'ask',
                    parts: [
                        {
                            kind: 'follows',
                            sentences: [
                                `Bring the months from ${monthWords(monthOf(now.yearFrom))} through ${last}: a month, an account, and its debit or credit. A list of what moved has one month more in front, with where each account stood before.`,
                                `Each month becomes one journal on its last day, and its exact opposite on ${repeatDayWords(now.day)}. So the reports of those months are as they were, and no day since the books start changes.`,
                                `${last} itself is not booked. It has to say the same as the balances that are in, account by account, or nothing comes in.`,
                                'What customers and suppliers owed is there as a sum for each month, without its papers. Sales tax of those months is on no return of these books.',
                                'Months of earlier years stay out: what they left is in the balances.',
                            ],
                        },
                        {
                            kind: 'facts',
                            rows: [...new Set(now.months.map((one) => one.currency))].map((currency) => ({
                                label: '',
                                value: `In already in ${currency}: ${now.months
                                    .filter((one) => one.currency === currency)
                                    .map((one) => monthWords(one.month))
                                    .join(', ')}.`,
                            })),
                        },
                    ],
                    starts: {},
                    problem: null,
                };
            }
            if (!insidePress(pool, trustedContextForRequestRuntimeView(view)))
                return { kind: 'refused', reason: 'unavailable' };
            const { recordId } = thing;
            const { stood } = answers;
            // It comes of a list alone, which was read as a whole.
            if (!stood)
                return { kind: 'refused', reason: 'unavailable' };
            try {
                const ready = await invoke(view, thing, acts.ready, { recordId, expectedRevision: Number(answers.revision) }, openedRecordKey(recordId, `${answers.mode ?? ''} old books ready`), false);
                const revision = ready.readBack?.revision;
                if (ready.outcome !== 'succeeded' || !revision)
                    return { kind: 'refused', reason: 'unavailable' };
                const found = await review(view, thing, acts.post, false);
                if (!found)
                    return { kind: 'refused', reason: 'unavailable' };
                const problem = problemOf(found);
                if (problem)
                    return problem;
                const { currency } = found;
                const amount = plain(found.debit, found.places);
                const input = {
                    recordId,
                    expectedRevision: revision,
                    arguments: {
                        openingDigest: found.digest,
                        // While the list is tried each month stands alone; at the yes all
                        // before it are in, and the ledger holds it against the list.
                        ...(answers.mode === 'yes' && { stood }),
                    },
                };
                return {
                    kind: 'review',
                    parts: [
                        {
                            kind: 'totals',
                            rows: [
                                { label: 'Debit', amount, currency },
                                {
                                    label: 'Credit',
                                    amount: plain(found.credit, found.places),
                                    currency,
                                },
                            ],
                        },
                        {
                            kind: 'follows',
                            sentences: [
                                `${monthWords(monthOf(found.date))}: ${String(found.count)} ${found.count === 1 ? 'account' : 'accounts'} moved, ${stands(amount)} ${currency} on each side. Its opposite stands on ${found.day}.`,
                            ],
                        },
                    ],
                    moves: { currency, amount },
                    agreed: {
                        day: found.date,
                        out: found.day,
                        currency,
                        debit: found.debit,
                        credit: found.credit,
                        count: found.count,
                        stood,
                    },
                    locks: null,
                    run: ({ requestKey }) => press(view, thing, acts.post, input, requestKey),
                };
            }
            catch (error) {
                return said(error);
            }
        },
        async words(view, thing, all) {
            const acts = actsOf(view, thing);
            const now = acts && (await movingIn(view, thing, acts.post));
            return now ? wordsOf(now, all) : [];
        },
        async turns(view, thing, list) {
            const acts = actsOf(view, thing);
            const by = new Map();
            for (const [at, { currency }] of list.records.entries())
                by.set(currency, [...(by.get(currency) ?? []), at]);
            const says = [];
            const records = [];
            for (const [currency, own] of by) {
                const now = acts && (await movingIn(view, thing, acts.post, currency));
                if (!now?.booksStart)
                    return {
                        says: [],
                        records: list.records.map((_, at) => ({ at, why: NOT_STARTED })),
                    };
                const turned = turnedMonths(list, own, currency, now);
                says.push(...turned.says);
                records.push(...turned.records);
            }
            return { says, records };
        },
    });
}
