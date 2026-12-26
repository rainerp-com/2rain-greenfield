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
  incompleteWords,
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
  day: string,
  currency: string,
  /** One page of the trial balance with zero balances, after a place. */
  trialBalance: (
    /** The day to ask for; accounts have the same names on every day. */
    day: string,
    currency: string,
    seek: readonly unknown[] | null,
    pageSize: number,
  ) => Promise<unknown>,
  /** The kind of each account by its ID, or null when it cannot be read. */
  kindsOf: () => Promise<ReadonlyMap<string, string> | null>,
): Promise<ReadonlyMap<string, BudgetAccount> | null> {
  const kinds = await kindsOf();
  if (!kinds) return null;
  const accounts = new Map<string, BudgetAccount>();
  let seek: readonly unknown[] | null = null;
  // The function itself refuses more than 500 accounts.
  for (let turn = 0; turn < 12; turn += 1) {
    const page = accountPage.safeParse(
      await trialBalance(day, currency, seek, ACCOUNT_PAGE),
    );
    if (!page.success) return null;
    const rows = page.data.rows.slice(0, ACCOUNT_PAGE);
    for (const row of rows)
      if (row.account_id !== null) {
        const group = kinds.get(row.account_id);
        if (!group) return null;
        accounts.set(row.code, { ...row, group });
      }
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
  trialBalance: Parameters<typeof accountsOf>[2],
  kindsOf: Parameters<typeof accountsOf>[3],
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
  const found = await readBudgetRows(
    read,
    budget,
    meta.company,
    // The first day of the month, so a row of any day in it is seen.
    meta.from.slice(0, 7) + '-01',
    pause,
  );
  if (found === null) return null;
  if (found === 'many')
    return {
      notShown: `Budget not shown: “${budget.label}” has more rows than can be read at once (${String(MOST_BUDGET_ROWS)}). Archive the rows of months you no longer compare.`,
    };
  const { rows, incomplete } = found;
  const last = meta.through.slice(0, 7);
  const inside = rows.filter((r) => r.day.slice(0, 7) <= last);
  if (
    !inside.length &&
    !incomplete.some((day) => day === null || day.slice(0, 7) <= last)
  )
    return null;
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
      : // On the first day of the books little is posted, so many postings
        // never stand between the reader and the names of the accounts.
        ((await accountsOf(
          meta.booksStart,
          budget.currencyCode,
          trialBalance,
          kindsOf,
        )) ??
        (await accountsOf(
          meta.from,
          budget.currencyCode,
          trialBalance,
          kindsOf,
        )));
  if (!accounts)
    return {
      notShown:
        'Budget not shown: the accounts of the company could not all be read.',
    };
  const exponent =
    total?.minor_unit ?? [...accounts.values()][0]?.minor_unit ?? budget.scale;
  const lacking = incompleteWords(budget, incomplete, months);
  const planned = budgetOfPeriod(budget, inside, months, exponent);
  const answer =
    planned === null || 'notShown' in planned
      ? planned
      : compareBudget(
          budget,
          page,
          planned.byCode,
          accounts,
          exponent,
          months.length,
        );
  if (!lacking) return answer;
  if (!answer) return { notShown: `Budget not shown: ${lacking}` };
  return 'notShown' in answer
    ? { notShown: `${answer.notShown} ${lacking}` }
    : { ...answer, notes: [...answer.notes, lacking] };
}

/** How long a statement waits for its budget. */
export const BUDGET_READ_MS = 2000;
/** The statement stays whole when its budget cannot be read in time. */
export const BUDGET_NOT_READ: BudgetAnswer = {
  notShown:
    'Budget not shown: it could not be read just now. The posted figures are complete. Run the report again.',
};
