/**
 * BUDGET-GROUPS-1: which group of a statement an account is in, and the sums of
 * the groups. The one place for both: the income statement, its budget, the
 * period before, the balance sheet and the report by shop ask it, so they use
 * the same words and the same sums. The group comes from the kind the account
 * has in the chart. Amounts are whole minor units, added exactly.
 */
type Class = 'income' | 'expense' | 'asset' | 'liability' | 'equity';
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
} as const;
export type LedgerGroup = keyof typeof LABELS;
const ORDER = Object.keys(LABELS) as LedgerGroup[];

const KINDS: Readonly<Record<string, LedgerGroup>> = {
  revenue: 'income',
  discounts_given: 'income',
  cost_of_sales: 'costOfSales',
  purchase_price_variance: 'costOfSales',
  stock_differences: 'costOfSales',
  exchange_gain: 'otherIncome',
  exchange_loss: 'otherCosts',
  expense: 'operating',
  bank_fees: 'operating',
  fixed_asset: 'fixedAssets',
  accumulated_depreciation: 'fixedAssets',
  loan: 'loans',
};
/** Every other kind, also one the chart gets later: no account is left out. */
const OTHERS: Readonly<Record<Class, LedgerGroup>> = {
  income: 'otherIncome',
  expense: 'otherCosts',
  asset: 'currentAssets',
  liability: 'currentLiabilities',
  equity: 'equity',
};

export interface GroupedAccount {
  readonly class: Class;
  /** The kind of the account in the chart, `northstar.ledger:role.…`. */
  readonly group: string | null;
}
export const groupOf = (account: GroupedAccount): LedgerGroup =>
  KINDS[account.group?.split(':role.')[1] ?? ''] ?? OTHERS[account.class];
export const groupLabel = (account: GroupedAccount): string =>
  LABELS[groupOf(account)];

/** The accounts of one group together, otherwise as they came. */
export const inGroupOrder = <T extends GroupedAccount>(
  accounts: readonly T[],
): T[] =>
  [...accounts].sort(
    (a, b) => ORDER.indexOf(groupOf(a)) - ORDER.indexOf(groupOf(b)),
  );

/** One line: a group, or what is left of some groups after others. */
export interface GroupLine {
  readonly key: string;
  readonly label: string;
  readonly plus: readonly LedgerGroup[];
  readonly minus: readonly LedgerGroup[];
}
const group = (key: LedgerGroup): GroupLine => ({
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
} as const satisfies Record<string, readonly GroupLine[]>;
const ALWAYS = new Set(['income', 'result', 'assets', 'claims']);

/**
 * The lines of a statement over its accounts, each with one sum for every
 * amount an account has (this period, the one before; or the columns). `null`
 * is an amount kept from the reader: no sum it is part of is told, because the
 * sum less the other lines would be that amount.
 */
export function groupLines(
  statement: keyof typeof LINES,
  accounts: readonly (GroupedAccount & {
    readonly amounts: readonly (string | null)[];
  })[],
  width: number,
): readonly (GroupLine & { readonly amounts: readonly (string | null)[] })[] {
  const there = new Set(accounts.map(groupOf));
  return (LINES[statement] as readonly GroupLine[])
    .filter(
      ({ key, plus }) =>
        ALWAYS.has(key) ||
        there.has(key === 'gross' ? 'costOfSales' : plus[0]!),
    )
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
          if (!sign) continue;
          const amount = account.amounts[i] ?? null;
          if (amount === null) return null;
          sum += sign * BigInt(amount);
        }
        return sum.toString();
      }),
    }));
}

/** What stands where a sum is kept from the reader. */
export const WITHHELD = 'Withheld: a line of it is not yours to see';
