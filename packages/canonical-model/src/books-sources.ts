/**
 * BOOKS-REPORT-1: what the ledger lists, in its own words: the lines it posted
 * and what its accounts hold. It knows no report and no page.
 */
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { active, rows } from './record-fact.js';
import { registerReportSources } from './report-sources.js';
import type { EngineSource, SourceColumn } from './source-report.js';

export const BOOKS_LINES_SOURCE = 'northstar.ledger:source.posted_lines';
export const BOOKS_BALANCES_SOURCE = 'northstar.ledger:source.account_balances';

/** The kinds an account can have in the chart, in its order. */
export const ACCOUNT_KINDS = {
  cash: 'Cash and bank',
  undeposited_funds: 'Undeposited funds',
  receivable: 'Owed by customers',
  tax_recoverable: 'Tax to get back',
  prepaid_expense: 'Prepaid costs',
  inventory_asset: 'Stock',
  fixed_asset: 'Fixed assets',
  accumulated_depreciation: 'Depreciation of fixed assets',
  other_current_asset: 'Other current assets',
  supplier_prepayments: 'Paid to suppliers in advance',
  supplier_credit: 'Credit at suppliers',
  currency_clearing: 'Currency clearing',
  payable: 'Owed to suppliers',
  tax_payable: 'Tax to pay',
  deferred_revenue: 'Income of later months',
  customer_deposits: 'Deposits of customers',
  customer_credit: 'Credit of customers',
  accrued_liability: 'Costs owed, no bill yet',
  other_current_liability: 'Other current debts',
  loan: 'Loans',
  owner_equity: 'Owner',
  retained_earnings: 'Kept earnings',
  opening_balance: 'Opening balances',
  revenue: 'Sales',
  other_income: 'Other income',
  discounts_given: 'Discounts given',
  expense: 'Costs',
  cost_of_sales: 'Cost of sales',
  purchase_price_variance: 'Price difference',
  stock_differences: 'Stock differences',
  other_expense: 'Other costs',
  bank_fees: 'Bank fees',
  rounding_difference: 'Rounding',
} as const;
export const ACCOUNT_GROUPS = {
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
const JOURNALS = {
  posting: 'From a record',
  manual: 'By hand',
  opening: 'Opening',
  recognition: 'Spread over months',
  reclass: 'Moved between accounts',
  repost: 'Posted again',
  reversal: 'Turned back',
} as const;
/** There is one, and this person may not see it. */
export const NOT_SHOWN = 'hidden';
export const OTHER_RECORD = 'other';

const options = (of: Readonly<Record<string, string>>) =>
  Object.entries(of).map(([id, label]) => ({ id, label }));

const ACCOUNT: readonly SourceColumn[] = [
  { columnId: 'account', label: 'Account number', kind: 'text' },
  { columnId: 'accountName', label: 'Account', kind: 'text' },
  {
    columnId: 'accountKind',
    label: 'Kind of account',
    kind: 'choice',
    options: options(ACCOUNT_KINDS),
  },
  {
    columnId: 'accountGroup',
    label: 'Group of accounts',
    kind: 'choice',
    options: options(ACCOUNT_GROUPS),
  },
  { columnId: 'currency', label: 'Currency', kind: 'text' },
  { columnId: 'debit', label: 'Debit', kind: 'amount', per: 'currency' },
  { columnId: 'credit', label: 'Credit', kind: 'amount', per: 'currency' },
  {
    columnId: 'net',
    label: 'Debit less credit',
    kind: 'amount',
    per: 'currency',
  },
];

/** The record types whose papers post to the books. */
export function postingTypes(
  definition: unknown,
): { readonly id: string; readonly label: string }[] {
  const ids = new Set<string>();
  for (const item of rows(definition, 'openItems'))
    ids.add(String(item.entityId));
  for (const operation of rows(definition, 'operations')) {
    const header = (
      operation.documentPosting as { header?: { entity?: unknown } } | undefined
    )?.header?.entity;
    if (active(operation) && typeof header === 'string') ids.add(header);
  }
  return rows(definition, 'entities').flatMap((entity) =>
    active(entity) && ids.has(String(entity.entityId))
      ? [{ id: String(entity.entityId), label: String(entity.label) }]
      : [],
  );
}

const hasBooks = (definition: unknown) =>
  rows(definition, 'queries').some(
    (query) =>
      active(query) &&
      (query.readModel as { binding?: unknown } | undefined)?.binding ===
        JOURNAL_INQUIRY_BINDING,
  );

export const booksSources = (definition: unknown): readonly EngineSource[] => {
  if (!hasBooks(definition)) return [];
  return [
    {
      sourceId: BOOKS_LINES_SOURCE,
      label: 'Posted lines of the books',
      row: 'one line of a posted entry',
      columns: [
        { columnId: 'day', label: 'Day', kind: 'day' },
        { columnId: 'entry', label: 'Journal entry', kind: 'text' },
        ...ACCOUNT,
        {
          columnId: 'journal',
          label: 'How it was posted',
          kind: 'choice',
          options: options(JOURNALS),
        },
        {
          columnId: 'from',
          label: 'What it came from',
          kind: 'choice',
          options: [
            ...postingTypes(definition),
            { id: OTHER_RECORD, label: 'Another kind of record' },
            { id: NOT_SHOWN, label: 'Not shown to you' },
          ],
        },
        { columnId: 'party', label: 'Customer or supplier', kind: 'text' },
        { columnId: 'job', label: 'Job', kind: 'text' },
        {
          columnId: 'takenBack',
          label: 'Takes an earlier entry back',
          kind: 'choice',
          options: [
            { id: 'yes', label: 'Yes' },
            { id: 'no', label: 'No' },
          ],
        },
      ],
      dayColumnId: 'day',
      bundleColumnId: 'entry',
      takenBackColumnId: 'takenBack',
      stoodAt: BOOKS_BALANCES_SOURCE,
    },
    {
      sourceId: BOOKS_BALANCES_SOURCE,
      label: 'Balances of the accounts',
      row: 'one account in one currency',
      columns: ACCOUNT,
    },
  ];
};

registerReportSources({ provider: 'northstar.ledger', sources: booksSources });
