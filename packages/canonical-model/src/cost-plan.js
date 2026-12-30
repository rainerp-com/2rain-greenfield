import { compareCodeUnits } from './diagnostics.js';
import { finishMoney, finishOther } from './stock-finish.js';
export const COST_PLAN_HEADS = [
    'What',
    'Planned quantity',
    'Planned cost',
    'Used so far',
    'Cost so far',
    'Difference',
];
const NONE = '—';
/** Nothing of hours is said here: the owner has not decided it. */
export const COST_PLAN_HOURS = 'Hours and overhead are in neither figure. The cost is always compared with the first plan: it does not change when a price, the lines or the parts list change later, or when the record is opened again.';
const more = (minor, at) => minor === 0n
    ? finishMoney('0', at)
    : `${finishMoney(String(minor < 0n ? -minor : minor), at)} ${minor > 0n ? 'more' : 'less'}`;
/** A cost of one with all the places it has, never fewer than its currency. */
const costOfOne = (line) => {
    const [whole = '0', part = ''] = (line.unit ?? '0').split('.');
    const places = part.padEnd(line.scale ?? 0, '0');
    return `${line.currency ?? ''} ${whole}${places ? `.${places}` : ''}`.trim();
};
/** `3 BOX`, or the number alone in the item's own unit. */
const howMany = (line) => line.measure === undefined
    ? line.quantity
    : `${line.quantity} ${line.measure}`;
/** The lines of a plan that are compared, by item. */
const compared = (plan) => Map.groupBy((plan?.lines ?? []).filter((l) => l.left !== 'notStocked'), (l) => l.item);
/** What a plan comes to in each currency; null when an item has no cost. */
function comesTo(plan) {
    const totals = new Map();
    for (const line of [...compared(plan).values()].flat()) {
        if (line.minor === undefined || line.currency === undefined)
            return null;
        const had = totals.get(line.currency);
        totals.set(line.currency, {
            currency: line.currency,
            scale: line.scale ?? 0,
            minor: (had?.minor ?? 0n) + BigInt(line.minor),
        });
    }
    return totals;
}
/** What opening the record again changed in its plan, beside the first one. */
function changedSince(first, later, name) {
    // Work is compared with no cost, and is part of the plan all the same.
    const [was, is] = [first, later].map((plan) => Map.groupBy(plan.lines, (l) => l.item));
    const all = (lines) => (lines ?? []).map(howMany).join(' + ');
    const why = [...new Set([...was.keys(), ...is.keys()])]
        .sort((a, b) => compareCodeUnits(name(a), name(b)))
        .flatMap((id) => {
        const [before, now] = [was.get(id), is.get(id)];
        if (!before)
            return [`${name(id)} added, ${all(now)}`];
        if (!now)
            return [`${name(id)} taken off`];
        const [one, other] = [before[0], now[0]];
        return [
            ...(all(before) === all(now)
                ? []
                : [`${name(id)} ${all(now)} instead of ${all(before)}`]),
            ...(one.unit === other.unit && one.currency === other.currency
                ? []
                : [
                    `one ${name(id)} at ${other.unit === undefined ? 'a cost that is not known' : costOfOne(other)}, not ${one.unit === undefined ? 'known before' : costOfOne(one)}`,
                ]),
        ];
    });
    if (!why.length)
        return `Opened again on ${later.day}: the plan was the same.`;
    const [before, now] = [comesTo(first), comesTo(later)];
    const sums = before && now
        ? [...new Set([...before.keys(), ...now.keys()])]
            .sort(compareCodeUnits)
            .map((currency) => more((now.get(currency)?.minor ?? 0n) -
            (before.get(currency)?.minor ?? 0n), (now.get(currency) ?? before.get(currency))))
            .join(', ')
        : 'the difference is not known';
    const same = before &&
        now &&
        [...new Set([...before.keys(), ...now.keys()])].every((c) => (before.get(c)?.minor ?? 0n) === (now.get(c)?.minor ?? 0n));
    return `Plan changed on ${later.day}: ${same ? 'its cost is the same' : before && now ? `${sums} than the first` : sums} (${why.join('; ')}). The cost is still compared with the first.`;
}
export function costPlanWords(standing, clocked) {
    if (standing.status === 'withheld')
        return {
            rows: [],
            notes: [
                'What it was planned to cost and what it cost is not shown to you.',
            ],
        };
    if (standing.status === 'noStockBooks')
        return {
            rows: [],
            notes: [
                'This company does not keep its stock in the books, so no plan of the cost is kept.',
            ],
        };
    const { plan, later, parts, other, names } = standing;
    const name = (id) => names[id] ?? 'An item';
    const planned = compared(plan);
    const items = [
        ...new Set([...planned.keys(), ...parts.map((p) => p.item)]),
    ].sort((a, b) => compareCodeUnits(name(a), name(b)));
    const totals = new Map();
    const add = ({ currency, scale }, key, minor) => {
        const total = totals.get(currency) ?? { scale, planned: 0n, actual: 0n };
        total[key] += BigInt(minor);
        totals.set(currency, total);
    };
    const costs = (of) => of.flatMap(({ currency, scale, minor }) => minor !== null &&
        minor !== undefined &&
        currency !== null &&
        currency !== undefined
        ? [{ currency, scale: scale ?? 0, minor }]
        : []);
    const sum = (of) => of.reduce((total, c) => total + BigInt(c.minor), 0n);
    const said = (of) => of.map((c) => finishMoney(c.minor, c)).join(' + ');
    const unknown = [];
    const waiting = [];
    const rows = [];
    for (const id of items) {
        const lines = planned.get(id) ?? [];
        const used = parts.filter((p) => p.item === id);
        const was = costs(lines);
        const is = costs(used);
        // One amount where its lines agree on the currency, as they do unless
        // two items became one.
        const one = was.length === lines.length &&
            new Set(was.map((c) => c.currency)).size === 1
            ? { ...was[0], minor: String(sum(was)) }
            : null;
        if (lines.length && was.length !== lines.length)
            unknown.push(id);
        else
            for (const cost of was)
                add(cost, 'planned', cost.minor);
        const waits = used.some((p) => p.minor === null && p.quantity !== '0');
        if (waits)
            waiting.push(name(id));
        for (const cost of is)
            add(cost, 'actual', cost.minor);
        rows.push([
            name(id),
            plan ? lines.map(howMany).join(' + ') || '0' : NONE,
            was.length && was.length === lines.length
                ? said(one ? [one] : was)
                : lines.length
                    ? 'Not known'
                    : plan
                        ? 'Not planned'
                        : NONE,
            used.length ? used.map((p) => p.quantity).join(' + ') : '0',
            is.length
                ? said(is)
                : used.some((p) => p.quantity !== '0')
                    ? 'Not in the books yet'
                    : one
                        ? finishMoney('0', one)
                        : NONE,
            waits
                ? NONE
                : one && is.every((c) => c.currency === one.currency)
                    ? more(sum(is) - BigInt(one.minor), one)
                    : plan && !lines.length && is.length === 1
                        ? more(BigInt(is[0].minor), is[0])
                        : NONE,
        ]);
    }
    for (const cost of other) {
        add(cost, 'actual', cost.minor);
        rows.push([
            'Supplier bills and later costs',
            NONE,
            plan ? 'Not planned' : NONE,
            NONE,
            finishMoney(cost.minor, cost),
            plan ? more(BigInt(cost.minor), cost) : NONE,
        ]);
    }
    for (const [currency, total] of [...totals].sort(([a], [b]) => compareCodeUnits(a, b))) {
        const at = { currency, scale: total.scale };
        // A plan with a hole in it has no total; the holes are named below.
        const whole = plan !== null && !unknown.length;
        rows.push([
            `Total ${currency}`,
            '',
            whole ? finishMoney(String(total.planned), at) : NONE,
            '',
            waiting.length ? NONE : finishMoney(String(total.actual), at),
            whole && !waiting.length ? more(total.actual - total.planned, at) : NONE,
        ]);
    }
    const inUnit = unknown.flatMap((id) => (planned.get(id) ?? []).filter((l) => l.left === 'unit'));
    const noCost = unknown.filter((id) => planned.get(id).some((l) => l.minor === undefined && l.left === undefined));
    // Of every plan: what is only on a later one is not compared either.
    const work = new Map();
    for (const kept of plan ? [plan, ...later] : [])
        for (const [id, lines] of Map.groupBy(kept.lines.filter((l) => l.left === 'notStocked'), (l) => l.item))
            if (!work.has(id))
                work.set(id, `${name(id)} (${lines.map(howMany).join(' + ')})`);
    return {
        rows,
        notes: [
            plan
                ? `Planned on ${plan.day}, when it was opened first, at each item’s standard cost, or at its average in stock where it has none.`
                : 'No plan was kept: it is not opened yet, or was opened before plans were kept.',
            ...(plan && !planned.size
                ? ['It had no parts when it was opened first, so everything is more.']
                : []),
            ...(plan ? later.map((one) => changedSince(plan, one, name)) : []),
            ...(noCost.length
                ? [
                    `No cost was known then for ${noCost.map(name).join(', ')}, so the plan has no total. Fill in a standard cost before a record is opened.`,
                ]
                : []),
            ...inUnit.map((l) => `${name(l.item)} stands on a line in ${l.measure ?? 'another unit'}, which is not its own unit, so its cost is not known and the plan has no total.`),
            ...(waiting.length
                ? [
                    `The cost of ${waiting.join(', ')} is not in the books yet, so there is no total of the cost so far.`,
                ]
                : []),
            ...(work.size
                ? [
                    `Not in this comparison, because it is not kept in stock: ${[...work.values()].join(', ')}.${clocked ? ` Clocked on this record so far: ${clocked.hours} (${clocked.label}).` : ''}`,
                ]
                : []),
            'Parts put back are taken off. What it makes is in neither figure, and goods it made and put into stock keep what they cost here.',
            ...(standing.notCounted.length ? [finishOther(standing.notCounted)] : []),
            COST_PLAN_HOURS,
        ],
    };
}
