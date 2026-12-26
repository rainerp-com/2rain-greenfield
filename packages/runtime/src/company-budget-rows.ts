import type { BoundCompanyBudget } from '../../canonical-model/src/company-budget.js';
import { SHARED_LIST_QUERY_VERSION } from './list-behavior/index.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';

/** BUDGET-CHARTS-1: one stored row of the budget, as this person reads it. */
export interface CompanyBudgetRow {
  readonly recordId: string;
  readonly account: string;
  /** A stored day; any day of a month stands for that month. */
  readonly day: string;
  /** A plain decimal, as it is stored. */
  readonly amount: string;
}

/** The rows with all three parts, and the months of those without: null for a
 * row that lacks its month. They count nowhere, so a reader is told. */
export interface CompanyBudgetRows {
  readonly rows: readonly CompanyBudgetRow[];
  readonly incomplete: readonly (string | null)[];
}

/** Rows of a budget looked at for one statement: 400 accounts for a year. */
export const MOST_BUDGET_ROWS = 5000;

export interface BudgetRead {
  readonly gateway: Pick<
    SemanticQueryGateway,
    | 'invoke'
    | 'previewEligibility'
    | 'previewOwnRecordsOnly'
    | 'previewWithheldFields'
  >;
  readonly view: RequestRuntimeView;
}

/**
 * Whether this person may read every row of the budget and the three fields.
 * Asked without reading, so nobody is recorded as refused for looking at an
 * income statement. Somebody who sees only their own records would be shown a
 * part of the budget as if it were all of it, so they see none.
 */
export async function readsWholeBudget(
  { gateway, view }: BudgetRead,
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
 * A row without a month stands after all others, so where one can exist the
 * list is read to its end.
 */
export async function readBudgetRows(
  read: BudgetRead,
  budget: BoundCompanyBudget,
  company: string,
  from: string,
  pause: () => void = () => undefined,
): Promise<CompanyBudgetRows | null | 'many'> {
  const query = registeredQueryFromPinnedView(read.view, budget.listQueryId);
  if (
    !query?.legalEntityScope ||
    !(await readsWholeBudget(read, budget, company))
  )
    return null;
  const rows: CompanyBudgetRow[] = [];
  const incomplete: (string | null)[] = [];
  const parts = [
    budget.accountFieldId,
    budget.monthFieldId,
    budget.amountFieldId,
  ];
  let cursor: string | null = null;
  let looked = 0;
  do {
    pause();
    const page: Awaited<ReturnType<BudgetRead['gateway']['invoke']>> =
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
      // Asked first: a value kept from the reader is not an empty one.
      if (
        parts.some(
          (part) =>
            row.withheldFieldIds?.includes(part) || !(part in row.values),
        )
      )
        return null;
      const [account, day, amount] = parts.map((part) => row.values[part]);
      if (typeof day === 'string' && day < from) {
        if (budget.rowsWhole) return { rows, incomplete };
        continue;
      }
      if (
        typeof account === 'string' &&
        account.trim() !== '' &&
        typeof day === 'string' &&
        typeof amount === 'string'
      )
        rows.push({ recordId: row.recordId, account, day, amount });
      else incomplete.push(typeof day === 'string' ? day : null);
    }
    if (looked > MOST_BUDGET_ROWS) return 'many';
    const next: string | null = page.listCoverage.nextCursor;
    if (page.listCoverage.hasMore && (!page.records.length || next === cursor))
      return 'many';
    cursor = next;
  } while (cursor !== null);
  return { rows, incomplete };
}
