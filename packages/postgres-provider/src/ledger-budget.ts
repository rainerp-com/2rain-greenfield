import type { BoundCompanyBudget } from '../../canonical-model/src/company-budget.js';
import type { StatementPage } from './ledger-statement-read.js';

/**
 * BUDGET-CHARTS-1: a company's budget beside its income statement. The rows
 * are records of the type the company named, read with the reader's own
 * rights (`readBudgetRows`); this module compares and puts it in words.
 * Amounts are whole minor units, added exactly. What would leave the reader
 * with a wrong figure gives no figure and a sentence instead.
 */

/** One stored row of the budget. */
export interface BudgetRow {
  readonly account: string;
  /** A stored day; any day of a month stands for that month. */
  readonly day: string;
  /** A plain decimal, as it is stored. */
  readonly amount: string;
}
/** An income or cost account of the company, by its code. */
export interface BudgetAccount {
  readonly code: string;
  readonly label: string;
  readonly class: string;
  readonly minor_unit: number;
}
/** The budget of one account, and the months of the period it has none for. */
export interface BudgetLine {
  readonly amount: string;
  readonly missing: readonly string[];
}
/** The budget of a sum, and what stands in the way of comparing it whole. */
export interface BudgetTotal {
  readonly amount: string;
  /** An account of it has a budget for some of the months only. */
  readonly partly: boolean;
  /** Accounts of it with a posting in the period and no budget. */
  readonly without: number;
}
export interface BudgetComparison {
  readonly currency: string;
  readonly months: number;
  /** By account code. */
  readonly byCode: ReadonlyMap<string, BudgetLine>;
  /** Accounts with a budget and nothing posted in either period. */
  readonly added: readonly StatementPage['rows'][number][];
  /** A sum nobody budgeted is absent: no budget is not a budget of zero. */
  readonly totals: {
    readonly income?: BudgetTotal;
    readonly expense?: BudgetTotal;
    readonly net?: BudgetTotal;
  };
  readonly minorUnit: number;
  readonly notes: readonly string[];
}
/** Nothing to say; a sentence instead of the columns; or the figures. */
export type BudgetAnswer =
  null | { readonly notShown: string } | BudgetComparison;

/** The months a period is made of, or null when it is not whole months. */
export function wholeMonths(from: string, through: string): string[] | null {
  const next = new Date(through + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  if (!from.endsWith('-01') || next.getUTCDate() !== 1) return null;
  const months: string[] = [];
  const end = through.slice(0, 7);
  const at = new Date(from + 'T00:00:00Z');
  while (months.at(-1) !== end) {
    months.push(at.toISOString().slice(0, 7));
    at.setUTCMonth(at.getUTCMonth() + 1);
  }
  return months;
}

/** A stored decimal in minor units, or null when a digit would be lost. */
export function minorOf(value: string, exponent: number): string | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return null;
  const fraction = (match[3] ?? '').replace(/0+$/u, '');
  if (fraction.length > exponent) return null;
  const units = BigInt(match[2]! + fraction.padEnd(exponent, '0'));
  return (match[1] ? -units : units).toString();
}

export function formatMinor(value: string, exponent: number): string {
  if (!/^-?\d+$/u.test(value)) throw new Error('Whole minor units expected.');
  const n = BigInt(value);
  const digits = (n < 0n ? -n : n).toString().padStart(exponent + 1, '0');
  return (
    (n < 0n ? '-' : '') +
    (exponent
      ? digits.slice(0, -exponent) + '.' + digits.slice(-exponent)
      : digits)
  );
}

const plus = (a: string, b: string) => (BigInt(a) + BigInt(b)).toString();
const LISTED = 10;
const listed = (all: readonly string[]) =>
  all.slice(0, LISTED).join('; ') +
  (all.length > LISTED ? `; and ${String(all.length - LISTED)} more` : '');

/** The rows of the period, one for each account and month, or why not. */
export function budgetOfPeriod(
  budget: Pick<BoundCompanyBudget, 'label' | 'currencyCode'>,
  rows: readonly BudgetRow[],
  months: readonly string[],
  exponent: number,
):
  | null
  | { readonly notShown: string }
  | { readonly byCode: ReadonlyMap<string, BudgetLine> } {
  const byCode = new Map<string, string>();
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const row of rows) {
    const month = row.day.slice(0, 7);
    if (!months.includes(month)) continue;
    const code = row.account.trim();
    const at = `account ${code}, ${month}`;
    if (seen.has(at)) twice.add(at);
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
        byCode: new Map(
          [...byCode].map(([code, amount]) => [
            code,
            {
              amount,
              missing: months.filter(
                (month) => !seen.has(`account ${code}, ${month}`),
              ),
            },
          ]),
        ),
      }
    : null;
}

/** What the reader is told of rows that lack a part, or null. */
export function incompleteWords(
  budget: Pick<BoundCompanyBudget, 'label'>,
  incomplete: readonly (string | null)[],
  months: readonly string[],
): string | null {
  const count = incomplete.filter(
    (day) => day === null || months.includes(day.slice(0, 7)),
  ).length;
  return count
    ? `${String(count)} ${count === 1 ? 'row' : 'rows'} of “${budget.label}” ${count === 1 ? 'lacks' : 'lack'} the account, the month or the amount and ${count === 1 ? 'is' : 'are'} counted nowhere. Complete ${count === 1 ? 'it' : 'them'} or archive ${count === 1 ? 'it' : 'them'}.`
    : null;
}

/** Compares a statement with the budget of its period. */
export function compareBudget(
  budget: Pick<BoundCompanyBudget, 'label' | 'currencyCode'>,
  page: StatementPage,
  byCode: ReadonlyMap<string, BudgetLine>,
  /** Every account of the company in the budget's currency, by code. */
  accounts: ReadonlyMap<string, BudgetAccount>,
  exponent: number,
  months: number,
): BudgetComparison | { readonly notShown: string } {
  const currency = budget.currencyCode;
  const shown = new Map(
    page.rows
      .filter((r) => r.currency_code === currency)
      .map((r) => [r.code, r]),
  );
  const added: StatementPage['rows'][number][] = [];
  const outside: string[] = [];
  const known = new Map<string, BudgetLine>();
  const sums: Partial<Record<'income' | 'expense', BudgetTotal>> = {};
  for (const [code, line] of [...byCode].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const account = shown.get(code) ?? accounts.get(code);
    if (account?.class !== 'income' && account?.class !== 'expense') {
      outside.push(`${code} (${formatMinor(line.amount, exponent)})`);
      continue;
    }
    known.set(code, line);
    const before = sums[account.class];
    sums[account.class] = {
      amount: plus(before?.amount ?? '0', line.amount),
      partly: (before?.partly ?? false) || line.missing.length > 0,
      without: [...shown.values()].filter(
        (r) =>
          r.class === account.class && r.current !== '0' && !byCode.has(r.code),
      ).length,
    };
    if (!shown.has(code))
      added.push({
        currency_code: currency,
        minor_unit: exponent,
        class: account.class,
        group: null,
        account_id: null,
        code,
        label: account.label,
        current: '0',
        prior: '0',
      });
  }
  const left = `the company has no income or cost account with this code: ${listed(outside)}.`;
  if (!known.size) return { notShown: `Budget not shown: ${left}` };
  const { income, expense } = sums;
  return {
    currency,
    minorUnit: exponent,
    months,
    byCode: known,
    added,
    totals: {
      ...sums,
      ...(income &&
        expense && {
          net: {
            amount: (BigInt(income.amount) - BigInt(expense.amount)).toString(),
            partly: income.partly || expense.partly,
            without: income.without + expense.without,
          },
        }),
    },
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
export function lineCells(
  kind: 'income' | 'expense',
  posted: string,
  line: BudgetLine,
  budget: Pick<BudgetComparison, 'minorUnit' | 'months'>,
): [string, string] {
  const amount = formatMinor(line.amount, budget.minorUnit);
  return line.missing.length
    ? [
        `${amount} for ${String(budget.months - line.missing.length)} of ${String(budget.months)} months`,
        `Not compared: no budget for ${listed(line.missing)}`,
      ]
    : [amount, differenceWords(kind, posted, line.amount, budget.minorUnit)];
}

/** The same two cells of Revenue, Expenses and Net result. */
export function totalCells(
  kind: 'income' | 'expense' | 'net',
  posted: string,
  total: BudgetTotal,
  exponent: number,
): [string, string] {
  return [
    formatMinor(total.amount, exponent),
    total.partly
      ? 'Not compared: an account has a budget for some of the months only'
      : differenceWords(kind, posted, total.amount, exponent) +
        (total.without
          ? `; ${String(total.without)} posted ${total.without === 1 ? 'account has' : 'accounts have'} no budget`
          : ''),
  ];
}

/** The difference, in words that say which way it goes. */
export function differenceWords(
  kind: 'income' | 'expense' | 'net',
  posted: string,
  budget: string,
  exponent: number,
): string {
  const n = BigInt(posted) - BigInt(budget);
  if (n === 0n) return formatMinor('0', exponent) + ', as budgeted';
  if (kind === 'expense')
    return (
      formatMinor((n < 0n ? -n : n).toString(), exponent) +
      (n > 0n ? ' over budget' : ' under budget')
    );
  return (
    formatMinor(n.toString(), exponent) +
    (kind === 'income'
      ? n < 0n
        ? ', less income than budgeted'
        : ', more income than budgeted'
      : n < 0n
        ? ', worse than budgeted'
        : ', better than budgeted')
  );
}
