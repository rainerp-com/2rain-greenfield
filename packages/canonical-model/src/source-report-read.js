import { reportColumns, perOf, } from './source-report.js';
import { answersThereAre } from './source-condition.js';
/** Unsorted bundles that are listed; the others are counted. */
export const MOST_BUNDLES_LISTED = 50;
// ---- Exact decimals ---------------------------------------------------------
const SCALE = 18;
const SHIFT = 10n ** BigInt(SCALE);
const NOTHING = { units: 0n, places: 0 };
export function sourceExact(text) {
    const parts = /^(-?)(\d{1,38})(?:\.(\d{1,18}))?$/u.exec(text);
    if (!parts)
        throw new Error('A source gave a figure that is no number');
    const fraction = parts[3] ?? '';
    const units = BigInt(parts[2]) * SHIFT + BigInt(fraction.padEnd(SCALE, '0') || '0');
    return { units: parts[1] ? -units : units, places: fraction.length };
}
const plus = (a, b) => ({
    units: a.units + b.units,
    places: Math.max(a.places, b.places),
});
const minus = (a) => ({ units: -a.units, places: a.places });
export function sourceExactText({ units, places }) {
    const all = (units < 0n ? -units : units).toString().padStart(SCALE + 1, '0');
    const whole = all.slice(0, -SCALE);
    const fraction = all.slice(-SCALE);
    const kept = fraction.slice(0, places) + fraction.slice(places).replace(/0+$/u, '');
    return `${units < 0n ? '-' : ''}${whole}${kept ? `.${kept}` : ''}`;
}
// ---- Days -------------------------------------------------------------------
export const addSourceDays = (day, count) => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
const lastOfMonth = (day) => addSourceDays(day, 1).endsWith('-01');
/** The same day some months away; the 31st is the last day of a shorter month. */
function monthsAway(day, count) {
    const at = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + count;
    const [year, month] = [Math.floor(at / 12), at % 12];
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const wanted = Math.min(Number(day.slice(8, 10)), last);
    return new Date(Date.UTC(year, month, wanted)).toISOString().slice(0, 10);
}
/** The period to set beside another: whole months stay whole months. */
export function comparedPeriod(period, compare) {
    const { from, through } = period;
    const whole = from.endsWith('-01') && lastOfMonth(through);
    const shifted = (count) => {
        const end = monthsAway(through, count);
        return {
            from: monthsAway(from, count),
            through: whole
                ? addSourceDays(monthsAway(`${end.slice(0, 7)}-01`, 1), -1)
                : end,
        };
    };
    if (compare === 'yearBefore')
        return shifted(-12);
    if (whole) {
        const months = Number(through.slice(0, 4)) * 12 +
            Number(through.slice(5, 7)) -
            Number(from.slice(0, 4)) * 12 -
            Number(from.slice(5, 7)) +
            1;
        return shifted(-months);
    }
    const days = (Date.parse(through) - Date.parse(from)) / 86_400_000 + 1;
    return {
        from: addSourceDays(from, -days),
        through: addSourceDays(from, -1),
    };
}
/** Code-point order; what has no answer stands last. */
const compareText = (a, b) => a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;
const compareKeys = (a, b) => {
    for (const [i, key] of a.entries()) {
        const order = compareText(key, b[i] ?? null);
        if (order)
            return order;
    }
    return 0;
};
/** Numbers in their order, "9" before "10"; other names by their letters. */
export const compareNumber = (a, b) => {
    const [x, y] = [a, b].map((one) => /^\d+$/u.test(one));
    return x && y
        ? a.length - b.length || compareText(a, b)
        : x === y
            ? compareText(a, b)
            : x
                ? -1
                : 1;
};
export const sourceColumn = (source, id) => {
    const column = reportColumns(source).find((c) => c.columnId === id);
    if (!column)
        throw new Error('A report names a column its source lacks');
    return column;
};
export const figureColumnsOf = (choices) => [
    ...new Set(choices.figures.map((f) => f.columnId)),
];
// ---- A record as a name -----------------------------------------------------
/** Between the title and the record: a row sorts by its title, and two records
 * of one name stay two. */
export const RECORD_MARK = '\u001f';
const recordOf = (key) => {
    const [typeId, recordId] = key?.split(RECORD_MARK)[1]?.split(' ') ?? [];
    return typeId && recordId ? { typeId, recordId } : null;
};
/** How an answer is written in an address. */
const askValue = (key) => recordOf(key)?.recordId ?? key ?? '';
/** The day of a movement: the first `date` its order names, else its first. */
export const dayColumnOf = (source) => {
    const days = source.columns.filter((c) => c.value.kind === 'date');
    return (source.order.find(({ columnId }) => days.some((day) => day.columnId === columnId))?.columnId ?? days[0]?.columnId);
};
const keyOf = (keys) => JSON.stringify(keys);
/** Money keeps the places it was written with, all alike; a quantity has none
 * that say nothing. */
class Writer {
    source;
    #places = new Map();
    constructor(source, readings) {
        this.source = source;
        for (const { sorted, opening = [], closing = [] } of readings) {
            for (const one of [...sorted.lines, ...sorted.groups])
                this.#seen(one.figureId, one.per, one.net);
            for (const one of [...opening, ...closing])
                this.#seen('', one.per, one.net);
        }
    }
    #seen(id, per, text) {
        const places = sourceExact(text).places;
        for (const key of [`${id} ${per ?? ''}`, ` ${per ?? ''}`])
            this.#places.set(key, Math.max(this.#places.get(key) ?? 0, places));
    }
    say(id, per, value) {
        return sourceExactText({
            units: value.units,
            places: sourceColumn(this.source, id).value.kind === 'money'
                ? (this.#places.get(` ${per ?? ''}`) ?? 0)
                : 0,
        });
    }
}
export function composeSourceReport(input) {
    return input.choices.rows.kind === 'by'
        ? composeGroups(input)
        : composeStatement(input);
}
const answerLabel = (source) => {
    const columns = new Map(source.columns.map((c) => [c.columnId, c]));
    return (id, value) => {
        const column = columns.get(id);
        return value === null || !column
            ? value
            : column.value.kind === 'record' && value.includes(RECORD_MARK)
                ? value.split(RECORD_MARK)[0] || 'A record with no name'
                : (answersThereAre(column)?.find((o) => o.optionId === value)?.label ??
                    value);
    };
};
const HIDDEN = { amounts: [], unknown: 0, hidden: true };
function composeGroups({ source, choices, readings, hidden, only, }) {
    const { rows, figures } = choices;
    if (rows.kind !== 'by')
        return [];
    const writer = new Writer(source, readings);
    const named = answerLabel(source);
    const groups = new Map();
    const asked = (keys) => rows.columns.every(({ columnId }, i) => {
        const chosen = only?.get(columnId);
        // What has no answer may belong to any of them: it is never left out.
        return (!chosen?.length ||
            keys[i] === null ||
            chosen.includes(askValue(keys[i])));
    });
    const every = readings.flatMap(({ sorted }) => sorted.groups);
    for (const { keys } of every)
        if (asked(keys))
            groups.set(keyOf(keys), keys);
    const asks = rows.ask?.map((columnId) => {
        const at = rows.columns.findIndex((c) => c.columnId === columnId);
        const answers = new Map(every
            .map(({ keys }) => keys[at])
            .toSorted(compareText)
            .map((key) => [askValue(key), named(columnId, key) ?? 'Not given']));
        return {
            columnId,
            answers: [...answers].map(([value, label]) => ({ value, label })),
        };
    });
    const cells = (mine) => readings.map(({ sorted }) => figures.map(({ columnId: id, show }) => {
        if (hidden?.has(id))
            return HIDDEN;
        const sums = new Map();
        let unknown = 0;
        for (const one of sorted.groups) {
            if (one.figureId !== id || !asked(one.keys) || !mine(one.keys))
                continue;
            unknown += one.unknown;
            // A group in which nothing is known has no amount at all.
            if (one.per === null && one.unknown && !sourceExact(one.net).units)
                continue;
            sums.set(one.per, plus(sums.get(one.per) ?? NOTHING, sourceExact(one[show])));
        }
        return {
            amounts: [...sums]
                .sort(([a], [b]) => compareText(a, b))
                .map(([per, value]) => ({
                per,
                value: writer.say(id, per, value),
            })),
            unknown,
        };
    }));
    const sorted = [...groups.values()].sort(compareKeys);
    const alike = (a, b, upTo) => b !== undefined && a.slice(0, upTo).every((key, i) => key === b[i]);
    // The innermost sum first, as a person adds up.
    const depths = (rows.sums ?? [])
        .map((id) => rows.columns.findIndex((c) => c.columnId === id) + 1)
        .toSorted((a, b) => b - a);
    const names = (keys) => keys.map((key, i) => named(rows.columns[i].columnId, key));
    const body = sorted.flatMap((keys, at) => {
        const id = keyOf(keys);
        const opens = keys.map(recordOf);
        return [
            {
                kind: 'group',
                keys: names(keys),
                ...(opens.some(Boolean) && { opens }),
                cells: cells((other) => keyOf(other) === id),
            },
            ...depths.flatMap((upTo) => 
            // One row alone needs no sum.
            alike(keys, sorted[at + 1], upTo) || !alike(keys, sorted[at - 1], upTo)
                ? []
                : [
                    {
                        kind: 'sum',
                        keys: names(keys).map((key, i) => (i < upTo ? key : '')),
                        cells: cells((other) => alike(keys, other, upTo)),
                    },
                ]),
        ];
    });
    return [
        {
            per: null,
            ...(asks && { asks }),
            rows: [
                ...body,
                ...(choices.total === undefined
                    ? []
                    : [
                        {
                            kind: 'total',
                            keys: rows.columns.map(() => null),
                            cells: cells(() => true),
                        },
                    ]),
            ],
        },
    ];
}
function composeStatement({ source, choices, readings, hidden, }) {
    const { rows, figures, balance } = choices;
    if (rows.kind !== 'lines')
        return [];
    const writer = new Writer(source, readings);
    const named = answerLabel(source);
    const pers = new Set();
    for (const { sorted, opening = [], closing = [] } of readings)
        for (const one of [...sorted.lines, ...opening, ...closing])
            pers.add(one.per);
    // A statement in which nothing stands is still that statement.
    if (!pers.size && !rows.onlyFilled) {
        const per = perOf(sourceColumn(source, figures[0].columnId));
        pers.add(typeof per === 'string' ? per : null);
    }
    return [...pers].sort(compareText).map((per) => {
        const cells = (mine, turn = false) => readings.map(({ sorted }) => figures.map(({ columnId: id, show }) => {
            if (hidden?.has(id))
                return HIDDEN;
            let sum = NOTHING;
            let unknown = 0;
            for (const one of sorted.lines) {
                if (one.figureId !== id || one.per !== per || !mine(one))
                    continue;
                unknown += one.unknown;
                sum = plus(sum, sourceExact(one[show]));
            }
            return {
                amounts: [
                    {
                        per,
                        value: writer.say(id, per, turn ? minus(sum) : sum),
                    },
                ],
                unknown,
            };
        }));
        const entries = readings.flatMap(({ sorted }) => sorted.lines.filter((one) => one.per === per && (one.filled || one.unknown > 0)));
        const members = (line) => line.kind === 'sum' ? line.of : [line.lineId];
        const out = rows.lines
            .filter((line) => !rows.onlyFilled ||
            entries.some((one) => one.line !== null && members(line).includes(one.line)))
            .map((line) => ({
            kind: line.kind === 'sum' ? 'sum' : 'line',
            keys: [line.label],
            cells: cells((one) => one.line !== null && members(line).includes(one.line), line.turned),
        }));
        const owns = [
            ...new Set(entries.flatMap((o) => o.line === null && o.own !== null ? [o.own] : [])),
        ].sort(compareText);
        for (const own of owns)
            out.push({
                kind: 'own',
                keys: [named(rows.restBy, own)],
                cells: cells((o) => o.line === null && o.own === own),
            });
        if (entries.some((o) => o.line === null && o.own === null))
            out.push({
                kind: 'rest',
                keys: [rows.rest],
                cells: cells((o) => o.line === null && o.own === null),
                bundles: readings.map(({ sorted }) => ({
                    listed: hidden?.has(figures[0].columnId)
                        ? []
                        : sorted.bundles
                            .filter((one) => one.per === per)
                            .sort((a, b) => compareNumber(a.number, b.number))
                            .map(({ number, day, value }) => ({
                            number,
                            day,
                            value: writer.say(figures[0].columnId, per, sourceExact(value)),
                        })),
                    all: sorted.bundleCount.find((one) => one.per === per)?.all ?? 0,
                })),
            });
        if (choices.total !== undefined)
            out.push({ kind: 'total', keys: [null], cells: cells(() => true) });
        if (!balance || hidden?.has(figures[0].columnId))
            return { per, rows: out };
        const id = figures[0].columnId;
        const say = (value) => writer.say(id, per, value);
        const balances = readings.map(({ sorted, opening = [], closing = [] }) => {
            const mine = (all) => new Map(all
                .filter((one) => one.per === per)
                .map((one) => [
                keyOf(one.keys),
                { keys: one.keys, net: sourceExact(one.net) },
            ]));
            const [start, end] = [mine(opening), mine(closing)];
            const whole = (all) => [...all.values()].reduce((sum, one) => plus(sum, one.net), NOTHING);
            const [first, last] = [whole(start), whole(end)];
            const moved = sorted.lines
                .filter((one) => one.figureId === id && one.per === per)
                .reduce((sum, one) => plus(sum, sourceExact(one.net)), NOTHING);
            const each = balance.by.length
                ? [...new Map([...start, ...end]).entries()]
                    .sort(([, a], [, b]) => compareKeys(a.keys, b.keys))
                    .map(([key, { keys }]) => {
                    const from = start.get(key)?.net ?? NOTHING;
                    const to = end.get(key)?.net ?? NOTHING;
                    return {
                        keys: keys.map((one, i) => named(balance.by[i], one)),
                        opening: say(from),
                        movement: say(plus(to, minus(from))),
                        closing: say(to),
                    };
                })
                : [];
            return [
                ...each,
                {
                    keys: null,
                    opening: say(first),
                    movement: say(moved),
                    closing: say(last),
                    // The closing was read, never worked out from the movement.
                    ties: plus(first, moved).units === last.units,
                },
            ];
        });
        return { per, rows: out, balances };
    });
}
