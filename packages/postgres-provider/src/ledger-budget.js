import { groupLines, groupOf } from './ledger-groups.js';
/** The months a period is made of, or null when it is not whole months. */
export function wholeMonths(from, through) {
    const next = new Date(through + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + 1);
    if (!from.endsWith('-01') || next.getUTCDate() !== 1)
        return null;
    const months = [];
    const end = through.slice(0, 7);
    const at = new Date(from + 'T00:00:00Z');
    while (months.at(-1) !== end) {
        months.push(at.toISOString().slice(0, 7));
        at.setUTCMonth(at.getUTCMonth() + 1);
    }
    return months;
}
/** A stored decimal in minor units, or null when a digit would be lost. */
export function minorOf(value, exponent) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
    if (!match)
        return null;
    const fraction = (match[3] ?? '').replace(/0+$/u, '');
    if (fraction.length > exponent)
        return null;
    const units = BigInt(match[2] + fraction.padEnd(exponent, '0'));
    return (match[1] ? -units : units).toString();
}
export function formatMinor(value, exponent) {
    if (!/^-?\d+$/u.test(value))
        throw new Error('Whole minor units expected.');
    const n = BigInt(value);
    const digits = (n < 0n ? -n : n).toString().padStart(exponent + 1, '0');
    return ((n < 0n ? '-' : '') +
        (exponent
            ? digits.slice(0, -exponent) + '.' + digits.slice(-exponent)
            : digits));
}
const plus = (a, b) => (BigInt(a) + BigInt(b)).toString();
const LISTED = 10;
const listed = (all) => all.slice(0, LISTED).join('; ') +
    (all.length > LISTED ? `; and ${String(all.length - LISTED)} more` : '');
/** The rows of the period, one for each account and month, or why not. */
export function budgetOfPeriod(budget, rows, months, exponent) {
    const byCode = new Map();
    const seen = new Set();
    const twice = new Set();
    for (const row of rows) {
        const month = row.day.slice(0, 7);
        if (!months.includes(month))
            continue;
        const code = row.account.trim();
        const at = `account ${code}, ${month}`;
        if (seen.has(at))
            twice.add(at);
        seen.add(at);
        const amount = minorOf(row.amount, exponent);
        if (amount === null)
            return {
                notShown: `Budget not shown: the amount for ${at} in “${budget.label}” has more decimals than ${budget.currencyCode} has.`,
            };
        byCode.set(code, plus(byCode.get(code) ?? '0', amount));
    }
    if (twice.size)
        return {
            notShown: `Budget not shown: “${budget.label}” has more than one row for ${listed([...twice])}. Keep one and archive the other; adding them up could count a budget twice.`,
        };
    return byCode.size
        ? {
            byCode: new Map([...byCode].map(([code, amount]) => [
                code,
                {
                    amount,
                    missing: months.filter((month) => !seen.has(`account ${code}, ${month}`)),
                },
            ])),
        }
        : null;
}
/** What the reader is told of rows that lack a part, or null. */
export function incompleteWords(budget, incomplete, months) {
    const count = incomplete.filter((day) => day === null || months.includes(day.slice(0, 7))).length;
    return count
        ? `${String(count)} ${count === 1 ? 'row' : 'rows'} of “${budget.label}” ${count === 1 ? 'lacks' : 'lack'} the account, the month or the amount and ${count === 1 ? 'is' : 'are'} counted nowhere. Complete ${count === 1 ? 'it' : 'them'} or archive ${count === 1 ? 'it' : 'them'}.`
        : null;
}
/** The budget of each line of the statement, by the line's key. */
function budgetOfLines(rows, known) {
    const planned = groupLines('income', rows.map((r) => ({ ...r, amounts: [known.get(r.code)?.amount ?? '0'] })), 1);
    return new Map(planned.flatMap(({ key, plus: added, minus, amounts }) => {
        const of = (groups) => rows.filter((r) => groups.includes(groupOf(r)));
        const budgeted = (groups) => of(groups).some((r) => known.has(r.code));
        // What is left of income after costs has a budget when both have one.
        if (!budgeted(added) || (minus.length && !budgeted(minus)))
            return [];
        const all = of([...added, ...minus]);
        const without = all.filter((r) => r.current !== '0' && !known.has(r.code));
        const posted = (kind) => without
            .filter((r) => r.class === kind)
            .reduce((sum, r) => plus(sum, r.current), '0');
        return [
            [
                key,
                {
                    amount: amounts[0],
                    partly: all.some((r) => known.get(r.code)?.missing.length),
                    without: {
                        income: posted('income'),
                        costs: posted('expense'),
                        codes: without.map((r) => r.code),
                    },
                },
            ],
        ];
    }));
}
/** Compares a statement with the budget of its period. */
export function compareBudget(budget, page, byCode, 
/** Every account of the company in the budget's currency, by code. */
accounts, exponent, months) {
    const currency = budget.currencyCode;
    const shown = new Map(page.rows
        .filter((r) => r.currency_code === currency)
        .map((r) => [r.code, r]));
    const added = [];
    const outside = [];
    const known = new Map();
    for (const [code, line] of [...byCode].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const account = shown.get(code) ?? accounts.get(code);
        if (account?.class !== 'income' && account?.class !== 'expense') {
            outside.push(`${code} (${formatMinor(line.amount, exponent)})`);
            continue;
        }
        known.set(code, line);
        if (!shown.has(code))
            added.push({
                currency_code: currency,
                minor_unit: exponent,
                class: account.class,
                group: account.group,
                account_id: null,
                code,
                label: account.label,
                current: '0',
                prior: '0',
            });
    }
    const left = `the company has no income or cost account with this code: ${listed(outside)}.`;
    if (!known.size)
        return { notShown: `Budget not shown: ${left}` };
    return {
        currency,
        minorUnit: exponent,
        months,
        byCode: known,
        added,
        byLine: budgetOfLines([...shown.values(), ...added], known),
        notes: [
            `Budget from “${budget.label}”, in ${currency}. Difference is the posted figure less the budget.`,
            ...([...known.values()].some((line) => line.missing.length)
                ? [
                    'A month without a budget is not a budget of zero. Enter 0 for the months in which nothing is planned, and the period is compared.',
                ]
                : []),
            ...(outside.length ? [`Left out of the budget, because ${left}`] : []),
        ],
    };
}
/** The Budget and Difference cells of an account: a budget for some of the
 * months is shown as that, and is not compared with all of them. */
export function lineCells(kind, posted, line, budget) {
    const amount = formatMinor(line.amount, budget.minorUnit);
    return line.missing.length
        ? [
            `${amount} for ${String(budget.months - line.missing.length)} of ${String(budget.months)} months`,
            `Not compared: no budget for ${listed(line.missing)}`,
        ]
        : [amount, differenceWords(kind, posted, line.amount, budget.minorUnit)];
}
/** The same two cells of a group, of Gross result and of Result. */
export function totalCells(kind, posted, total, exponent) {
    return [
        formatMinor(total.amount, exponent),
        total.partly
            ? 'Not compared: an account has a budget for some of the months only'
            : differenceWords(kind, posted, total.amount, exponent) +
                (total.without.codes.length
                    ? `; ${withoutWords(kind, total.without, exponent)}`
                    : ''),
    ];
}
/** “23.10 without a budget (5200)”; a line of both says which is which. */
function withoutWords(kind, { income, costs, codes }, exponent) {
    const amounts = kind === 'net'
        ? [
            ['income', income],
            ['costs', costs],
        ]
            .filter(([, amount]) => amount !== '0')
            .map(([side, amount]) => `${side} ${formatMinor(amount, exponent)}`)
            .join(' and ')
        : formatMinor(kind === 'income' ? income : costs, exponent);
    return `${amounts || formatMinor('0', exponent)} without a budget (${listed(codes)})`;
}
/** The difference, in words that say which way it goes. */
export function differenceWords(kind, posted, budget, exponent) {
    const n = BigInt(posted) - BigInt(budget);
    if (n === 0n)
        return formatMinor('0', exponent) + ', as budgeted';
    if (kind === 'expense')
        return (formatMinor((n < 0n ? -n : n).toString(), exponent) +
            (n > 0n ? ' over budget' : ' under budget'));
    return (formatMinor(n.toString(), exponent) +
        (kind === 'income'
            ? n < 0n
                ? ', less income than budgeted'
                : ', more income than budgeted'
            : n < 0n
                ? ', worse than budgeted'
                : ', better than budgeted'));
}
