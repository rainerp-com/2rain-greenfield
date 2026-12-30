const LABELS = {
    income: 'Income',
    costOfSales: 'Cost of sales',
    operating: 'Operating expenses',
    otherIncome: 'Other income',
    otherCosts: 'Other costs',
    currentAssets: 'Current assets',
    fixedAssets: 'Fixed assets',
    currentLiabilities: 'Current liabilities',
    loans: 'Loans',
    equity: 'Equity',
};
const ORDER = Object.keys(LABELS);
const KINDS = {
    revenue: 'income',
    discounts_given: 'income',
    cost_of_sales: 'costOfSales',
    purchase_price_variance: 'costOfSales',
    stock_differences: 'costOfSales',
    expense: 'operating',
    bank_fees: 'operating',
    fixed_asset: 'fixedAssets',
    accumulated_depreciation: 'fixedAssets',
    loan: 'loans',
};
/** Every other kind, also one the chart gets later: no account is left out. */
const OTHERS = {
    income: 'otherIncome',
    expense: 'otherCosts',
    asset: 'currentAssets',
    liability: 'currentLiabilities',
    equity: 'equity',
};
export const groupOf = (account) => KINDS[account.group?.split(':role.')[1] ?? ''] ?? OTHERS[account.class];
export const groupLabel = (account) => LABELS[groupOf(account)];
/** The accounts of one group together, otherwise as they came. */
export const inGroupOrder = (accounts) => [...accounts].sort((a, b) => ORDER.indexOf(groupOf(a)) - ORDER.indexOf(groupOf(b)));
const group = (key) => ({
    key,
    label: LABELS[key],
    plus: [key],
    minus: [],
});
const LINES = {
    income: [
        group('income'),
        group('costOfSales'),
        {
            key: 'gross',
            label: 'Gross result',
            plus: ['income'],
            minus: ['costOfSales'],
        },
        group('operating'),
        group('otherIncome'),
        group('otherCosts'),
        {
            key: 'result',
            label: 'Result',
            plus: ['income', 'otherIncome'],
            minus: ['costOfSales', 'operating', 'otherCosts'],
        },
    ],
    balance: [
        group('currentAssets'),
        group('fixedAssets'),
        {
            key: 'assets',
            label: 'Assets',
            plus: ['currentAssets', 'fixedAssets'],
            minus: [],
        },
        group('currentLiabilities'),
        group('loans'),
        group('equity'),
        {
            key: 'claims',
            label: 'Liabilities and equity',
            plus: ['currentLiabilities', 'loans', 'equity'],
            minus: [],
        },
    ],
};
const ALWAYS = new Set(['income', 'result', 'assets', 'claims']);
/**
 * The lines of a statement over its accounts, each with one sum for every
 * amount an account has (this period, the one before; or the columns). `null`
 * is an amount kept from the reader: no sum it is part of is told, because the
 * sum less the other lines would be that amount.
 */
export function groupLines(statement, accounts, width) {
    const there = new Set(accounts.map(groupOf));
    return LINES[statement]
        .filter(({ key, plus }) => ALWAYS.has(key) ||
        there.has(key === 'gross' ? 'costOfSales' : plus[0]))
        .map((line) => ({
        ...line,
        amounts: Array.from({ length: width }, (_, i) => {
            let sum = 0n;
            for (const account of accounts) {
                const of = groupOf(account);
                const sign = line.plus.includes(of)
                    ? 1n
                    : line.minus.includes(of)
                        ? -1n
                        : 0n;
                if (!sign)
                    continue;
                const amount = account.amounts[i] ?? null;
                if (amount === null)
                    return null;
                sum += sign * BigInt(amount);
            }
            return sum.toString();
        }),
    }));
}
/** What stands where a sum is kept from the reader. */
export const WITHHELD = 'Withheld: a line of it is not yours to see';
