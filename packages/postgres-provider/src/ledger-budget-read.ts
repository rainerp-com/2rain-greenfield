import { z } from 'zod';
import {
  boundCompanyBudget,
  type BoundCompanyBudget,
} from '../../canonical-model/src/company-budget.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredQueryFromPinnedView,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  budgetOfPeriod,
  compareBudget,
  wholeMonths,
  type BudgetAccount,
  type BudgetAnswer,
  type BudgetRow,
} from './ledger-budget.js';
import type { StatementPage } from './ledger-statement-read.js';

/** Rows of a budget looked at for one statement: 400 accounts for a year. */
export const MOST_BUDGET_ROWS = 5000;

type Read = Pick<
  Parameters<SemanticQueryReadModelExecutor>[0],
  'gateway' | 'view'
>;

/**
 * Whether this person may read every row of the budget and the three fields.
 * Asked without reading, so nobody is recorded as refused for looking at an
 * income statement. Somebody who sees only their own records would be shown a
 * part of the budget as if it were all of it, so they see none.
 */
async function readsWhole(
  { gateway, view }: Read,
  budget: BoundCompanyBudget,
  company: string,
): Promise<boolean> {
  if (
    (await gateway.previewEligibility(view, budget.listQueryId, company)) !==
      'eligible' ||
    (await gateway.previewOwnRecordsOnly(view, budget.listQueryId, [company]))
  )
    return false;
  const withheld = await gateway.previewWithheldFields(
    view,
    budget.listQueryId,
    [company],
  );
  return ![
    budget.accountFieldId,
    budget.monthFieldId,
    budget.amountFieldId,
  ].some((fieldId) => withheld.has(fieldId));
}

/**
 * The live rows from the first day on, newest month first, through the type's
 * own list; `null`: not readable for this person, `many`: too many to read.
 */
export async function readBudgetRows(
  read: Read,
  budget: BoundCompanyBudget,
  company: string,
  from: string,
  pause: () => void = () => undefined,
): Promise<(BudgetRow & { readonly recordId: string })[] | null | 'many'> {
  const query = registeredQueryFromPinnedView(read.view, budget.listQueryId);
  if (!query?.legalEntityScope || !(await readsWhole(read, budget, company)))
    return null;
  const found: (BudgetRow & { readonly recordId: string })[] = [];
  let cursor: string | null = null;
  let looked = 0;
  do {
    pause();
    const page: Awaited<ReturnType<Read['gateway']['invoke']>> =
      await read.gateway.invoke(read.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: budget.listQueryId,
        arguments: {
          [query.legalEntityScope.operand.parameterId]: company,
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor,
            matchMode: 'substring',
            pageSize: query.maximumResultCount,
            search: '',
            sort: [{ fieldId: budget.monthFieldId, direction: 'descending' }],
            relationLabels: [],
          },
        },
      });
    if (page.outcome !== 'exact' || !page.listCoverage) return null;
    for (const row of page.records) {
      looked += 1;
      const values = [
        row.values[budget.accountFieldId],
        row.values[budget.monthFieldId],
        row.values[budget.amountFieldId],
      ];
      const [account, day, amount] = values;
      if (
        row.withheldFieldIds?.length ||
        typeof account !== 'string' ||
        typeof day !== 'string' ||
        typeof amount !== 'string'
      ) {
        // A row that lacks a part is no budget of any account or month.
        if (values.some((v) => v === null || v === undefined)) continue;
        return null;
      }
      if (day < from) return found;
      found.push({ recordId: row.recordId, account, day, amount });
    }
    if (looked > MOST_BUDGET_ROWS) return 'many';
    const next: string | null = page.listCoverage.nextCursor;
    if (page.listCoverage.hasMore && (!page.records.length || next === cursor))
      return 'many';
    cursor = next;
  } while (cursor !== null);
  return found;
}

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
