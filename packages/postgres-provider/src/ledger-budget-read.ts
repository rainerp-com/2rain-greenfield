import { z } from 'zod';
import { boundCompanyBudget } from '../../canonical-model/src/company-budget.js';
import {
  MOST_BUDGET_ROWS,
  readBudgetRows,
} from '../../runtime/src/company-budget-rows.js';
import type { SemanticQueryReadModelExecutor } from '../../runtime/src/semantic-query-gateway.js';
import {
  budgetOfPeriod,
  compareBudget,
  wholeMonths,
  type BudgetAccount,
  type BudgetAnswer,
} from './ledger-budget.js';
import type { StatementPage } from './ledger-statement-read.js';

type Read = Pick<
  Parameters<SemanticQueryReadModelExecutor>[0],
  'gateway' | 'view'
>;

const accountPage = z.object({
  kind: z.literal('page'),
  rows: z.array(
    z.object({
      account_id: z.string().nullable(),
      code: z.string(),
      label: z.string(),
      class: z.string(),
      minor_unit: z.int().min(0).max(4),
    }),
  ),
});
const ACCOUNT_PAGE = 50;

/** Every account of the company by code, or null when there are too many. */
async function accountsOf(
  currency: string,
  /** One page of the trial balance with zero balances, after a place. */
  trialBalance: (
    currency: string,
    seek: readonly unknown[] | null,
    pageSize: number,
  ) => Promise<unknown>,
): Promise<ReadonlyMap<string, BudgetAccount> | null> {
  const accounts = new Map<string, BudgetAccount>();
  let seek: readonly unknown[] | null = null;
  // The function itself refuses more than 500 accounts.
  for (let turn = 0; turn < 12; turn += 1) {
    const page = accountPage.safeParse(
      await trialBalance(currency, seek, ACCOUNT_PAGE),
    );
    if (!page.success) return null;
    const rows = page.data.rows.slice(0, ACCOUNT_PAGE);
    for (const row of rows)
      if (row.account_id !== null) accounts.set(row.code, row);
    const last = rows.at(-1);
    if (page.data.rows.length <= ACCOUNT_PAGE || !last) return accounts;
    seek = [
      currency,
      last.account_id === null,
      last.code,
      last.account_id ?? '',
    ];
  }
  return null;
}

/** The budget beside one income statement, for the person who asks. */
export async function budgetBeside(
  read: Read,
  page: StatementPage,
  askedCurrency: string | undefined,
  trialBalance: Parameters<typeof accountsOf>[1],
  pause: () => void,
): Promise<BudgetAnswer> {
  const { meta } = page;
  const budget = boundCompanyBudget(read.view.projections.surface.payload);
  if (
    !budget ||
    meta.statement !== 'income' ||
    (askedCurrency && askedCurrency !== budget.currencyCode)
  )
    return null;
  const rows = await readBudgetRows(
    read,
    budget,
    meta.company,
    // The first day of the month, so a row of any day in it is seen.
    meta.from.slice(0, 7) + '-01',
    pause,
  );
  if (rows === null) return null;
  if (rows === 'many')
    return {
      notShown: `Budget not shown: “${budget.label}” has more rows than can be read at once (${String(MOST_BUDGET_ROWS)}). Archive the rows of months you no longer compare.`,
    };
  const through = meta.through.slice(0, 7);
  const inside = rows.filter((r) => r.day.slice(0, 7) <= through);
  if (!inside.length) return null;
  if (meta.record)
    return {
      notShown:
        'Budget not shown: only the postings of one record are counted here, and the budget is for the whole company.',
    };
  const months = wholeMonths(meta.from, meta.through);
  if (!months)
    return {
      notShown:
        'Budget not shown: it is kept by month, and this period is not made of whole months. Choose the first day of a month in From and the last day of a month in Through.',
    };
  const total = page.totals.find(
    (t) => t.currency_code === budget.currencyCode,
  );
  const posted = new Set(
    page.rows
      .filter((r) => r.currency_code === budget.currencyCode)
      .map((r) => r.code),
  );
  const accounts =
    total && inside.every((r) => posted.has(r.account.trim()))
      ? new Map<string, BudgetAccount>()
      : await accountsOf(budget.currencyCode, trialBalance);
  if (!accounts)
    return {
      notShown:
        'Budget not shown: the accounts of the company could not all be read.',
    };
  const exponent =
    total?.minor_unit ?? [...accounts.values()][0]?.minor_unit ?? budget.scale;
  const planned = budgetOfPeriod(budget, inside, months, exponent);
  return planned === null || 'notShown' in planned
    ? planned
    : compareBudget(budget, page, planned.byCode, accounts, exponent);
}
