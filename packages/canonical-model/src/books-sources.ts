/**
 * BOOKS-REPORT-1: what the ledger lists, in its own words: the lines it posted
 * and what its accounts hold. It knows no report and no page.
 */
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { active, rows, target } from './record-fact.js';
import { nameFieldsOf } from './record-name-fields.js';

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
export const BOOKS_PROVIDER = 'northstar.ledger';
const NS = 'northstar.ledger:column.';
/** The columns of both sources, by a short name. */
export const BOOKS_COLUMNS = {
  day: `${NS}day`,
  entry: `${NS}entry`,
  code: `${NS}account_number`,
  account: `${NS}account`,
  kind: `${NS}account_kind`,
  group: `${NS}account_group`,
  currency: `${NS}currency`,
  debit: `${NS}debit`,
  credit: `${NS}credit`,
  net: `${NS}net`,
  how: `${NS}how_posted`,
  from: `${NS}came_from`,
  party: `${NS}party`,
  job: `${NS}job`,
  takesBack: `${NS}takes_back`,
  undoneAt: `${NS}undone_at`,
  thisYear: `${NS}this_fiscal_year`,
} as const;
/**
 * REPORT-TWO-1: what a company marks its income and its costs with ("Result
 * by"): the record a line names, and what it is called. The kind is the
 * company's own; the ledger knows it by its ID alone.
 */
const snake = (dimensionId: string) =>
  dimensionId.replace(/[A-Z]/gu, (one) => `_${one.toLowerCase()}`);
export const markColumns = (dimensionId: string) => ({
  record: `${NS}mark.${snake(dimensionId)}`,
  title: `${NS}mark.${snake(dimensionId)}.title`,
  name: `${NS}mark.${snake(dimensionId)}.name`,
  code: `${NS}mark.${snake(dimensionId)}.code`,
});
export const markKinds = (
  definition: unknown,
): readonly {
  readonly dimensionId: string;
  readonly entityId: string;
  readonly label: string;
}[] =>
  rows(definition, 'ledgerDimensions').map((kind) => ({
    dimensionId: String(kind.dimensionId),
    entityId: String(kind.entityId),
    label: String(kind.label ?? kind.dimensionId),
  }));
export const OTHER_RECORD = 'other';
/** BOOKS-GAPS-1: where an entry is taken back, if it can be. */
const UNDONE_AT = {
  journal: 'On the journal: turn it back there',
  paper: 'On the record it came from: void or undo it there',
  nowhere: 'With a new journal',
} as const;

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const money = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'money', currency: { columnId: BOOKS_COLUMNS.currency } },
  adds: true,
});
const ACCOUNT: readonly EngineColumnDeclaration[] = [
  {
    columnId: BOOKS_COLUMNS.code,
    label: 'Account number',
    value: { kind: 'text' },
  },
  {
    columnId: BOOKS_COLUMNS.account,
    label: 'Account',
    value: { kind: 'text' },
  },
  {
    columnId: BOOKS_COLUMNS.kind,
    label: 'Kind of account',
    value: choice(ACCOUNT_KINDS),
  },
  {
    columnId: BOOKS_COLUMNS.group,
    label: 'Group of accounts',
    value: choice(ACCOUNT_GROUPS),
  },
  {
    columnId: BOOKS_COLUMNS.currency,
    label: 'Currency',
    value: { kind: 'text' },
  },
  money(BOOKS_COLUMNS.debit, 'Debit'),
  money(BOOKS_COLUMNS.credit, 'Credit'),
  money(BOOKS_COLUMNS.net, 'Debit less credit'),
];

/** The record types whose papers post to the books, with their customer or
 * supplier where the design names one. */
export function postingTypes(definition: unknown): {
  readonly id: string;
  readonly label: string;
  readonly partyTypeId?: string;
}[] {
  const ids = new Map<string, string | undefined>();
  const links = new Map(
    rows(definition, 'relations').map((r) => [
      r.relationId,
      target(r.targetEntity),
    ]),
  );
  for (const item of rows(definition, 'openItems'))
    ids.set(String(item.entityId), links.get(item.counterpartyRelationId));
  for (const operation of rows(definition, 'operations')) {
    const header = (
      operation.documentPosting as { header?: { entity?: unknown } } | undefined
    )?.header?.entity;
    if (active(operation) && typeof header === 'string' && !ids.has(header))
      ids.set(header, undefined);
  }
  return rows(definition, 'entities').flatMap((entity) => {
    const id = String(entity.entityId);
    if (!active(entity) || !ids.has(id)) return [];
    const partyTypeId = ids.get(id);
    return [
      { id, label: String(entity.label), ...(partyTypeId && { partyTypeId }) },
    ];
  });
}

/** The application's own right to the statements: its income statement. The
 * engine's right alone also comes with closing the books. */
export const statementOf = (definition: unknown): string | undefined => {
  const found = rows(definition, 'queries').find((query) => {
    const model = query.readModel as
      { binding?: unknown; resultFields?: object } | undefined;
    return (
      active(query) &&
      model?.binding === JOURNAL_INQUIRY_BINDING &&
      'incomeStatement' in (model.resultFields ?? {})
    );
  });
  return found && String(found.queryId);
};
/** The list a name comes out of: its right is the right to the name. */
export const listsOf = (definition: unknown, typeIds: readonly string[]) =>
  typeIds.flatMap((typeId) => {
    const list = rows(definition, 'queries').find(
      (q) =>
        active(q) &&
        q.queryType === 'list' &&
        q.readModel === undefined &&
        target(q.sourceEntity) === typeId,
    );
    return list ? [String(list.queryId)] : [];
  });

export const booksSources = (
  definition: unknown,
): readonly EngineSourceDeclaration[] => {
  const statement = statementOf(definition);
  if (statement === undefined) return [];
  // The ledger tells what a line came from only for a type with one plain
  // read; any other stands under "Another kind of record" for everybody.
  const papers = postingTypes(definition).filter(({ id }) => {
    const reads = rows(definition, 'queries').filter(
      (q) =>
        active(q) &&
        q.queryType === 'get' &&
        q.tier === 'q0' &&
        q.readModel === undefined &&
        (q.legalEntityScope as { cardinality?: unknown } | undefined)
          ?.cardinality === 'exactlyOne' &&
        target(q.sourceEntity) === id,
    );
    return reads.length === 1;
  });
  // The name of a customer or supplier is read from the paper, then from the
  // list of its parties: both rights are asked.
  const withParty = papers.filter((p) => p.partyTypeId !== undefined);
  const parties = listsOf(definition, [
    ...new Set(withParty.flatMap((p) => [p.id, p.partyTypeId!])),
  ]);
  const jobTypes = rows(definition, 'costObjects').map((one) =>
    String(one.entityId),
  );
  // What a line came from, and its job, are told with the right to the lists
  // that name them: without it a condition on them would find nothing, and
  // their money would stand somewhere else without a word.
  const paperLists = listsOf(
    definition,
    papers.map(({ id }) => id),
  );
  const jobLists = listsOf(definition, [...new Set(jobTypes)]);
  const parts = [
    {
      partId: `${BOOKS_PROVIDER}:part.books`,
      label: 'The books',
      rests: wholeLists([statement]),
    },
  ];
  return [
    {
      sourceId: BOOKS_LINES_SOURCE,
      label: 'Posted lines of the books',
      row: 'one line of a posted entry',
      columns: [
        { columnId: BOOKS_COLUMNS.day, label: 'Day', value: { kind: 'date' } },
        {
          columnId: BOOKS_COLUMNS.entry,
          label: 'Journal entry',
          value: { kind: 'text' },
        },
        ...ACCOUNT,
        {
          columnId: BOOKS_COLUMNS.how,
          label: 'How it was posted',
          value: choice(JOURNALS),
        },
        {
          columnId: BOOKS_COLUMNS.from,
          label: 'What it came from',
          empty: true,
          value: {
            kind: 'choice',
            options: [
              ...papers.map(({ id, label }) => ({ optionId: id, label })),
              { optionId: OTHER_RECORD, label: 'Another kind of record' },
            ],
          },
          ...(paperLists.length && { rests: wholeLists(paperLists) }),
        },
        ...(parties.length
          ? [
              {
                columnId: BOOKS_COLUMNS.party,
                label: 'Customer or supplier',
                empty: true as const,
                value: { kind: 'text' as const },
                rests: wholeLists(parties),
              },
            ]
          : []),
        ...(jobTypes.length
          ? [
              {
                columnId: BOOKS_COLUMNS.job,
                label: 'Job',
                empty: true as const,
                value: { kind: 'text' as const },
                ...(jobLists.length && { rests: wholeLists(jobLists) }),
              },
            ]
          : []),
        ...markKinds(definition).flatMap(
          ({ dimensionId, entityId, label }): EngineColumnDeclaration[] => {
            const lists = listsOf(definition, [entityId]);
            // Without a list there is no right to ask for the name.
            if (!lists.length) return [];
            const ids = markColumns(dimensionId);
            const by = nameFieldsOf(definition, entityId);
            // The whole list, and every field it is called by: who may not see
            // one of them is not told which record a line is marked with.
            const rests = {
              ...wholeLists(lists),
              fieldIds: Object.values(by),
            };
            const text = (columnId: string, called: string) => ({
              columnId,
              label: called,
              empty: true as const,
              value: { kind: 'text' as const },
              rests,
            });
            return [
              {
                columnId: ids.record,
                label,
                empty: true,
                value: {
                  kind: 'record',
                  typeIds: [entityId],
                  title: { columnId: ids.title },
                  ...(by.name && { name: { columnId: ids.name } }),
                  ...(by.code && { code: { columnId: ids.code } }),
                },
                rests,
              },
              text(ids.title, `${label}, as it is called`),
              ...(by.name ? [text(ids.name, `${label}, its name`)] : []),
              ...(by.code ? [text(ids.code, `${label}, its code`)] : []),
            ];
          },
        ),
        {
          columnId: BOOKS_COLUMNS.takesBack,
          label: 'Takes an earlier entry back',
          value: { kind: 'yesNo' },
        },
        {
          columnId: BOOKS_COLUMNS.undoneAt,
          label: 'Where it is taken back',
          value: choice(UNDONE_AT),
        },
      ],
      parts,
      companies: 'one',
      speaksOf: 'period',
      stoodAt: BOOKS_BALANCES_SOURCE,
      together: { columnId: BOOKS_COLUMNS.entry },
      takesBack: { columnId: BOOKS_COLUMNS.takesBack },
      order: [
        { columnId: BOOKS_COLUMNS.day, direction: 'ascending' },
        { columnId: BOOKS_COLUMNS.entry, direction: 'ascending' },
      ],
      // Its readers add up in the database; what comes out has its own limit.
      limits: { rows: 1_000_000 },
    },
    {
      sourceId: BOOKS_BALANCES_SOURCE,
      label: 'Balances of the accounts',
      row: 'what one account holds in one currency at the end of a day',
      columns: [
        ...ACCOUNT,
        {
          columnId: BOOKS_COLUMNS.thisYear,
          label: 'Of the fiscal year of that day',
          value: { kind: 'yesNo' },
        },
      ],
      parts,
      companies: 'one',
      speaksOf: 'day',
      order: [{ columnId: BOOKS_COLUMNS.code, direction: 'ascending' }],
      limits: { rows: 20_000 },
    },
  ];
};

registerEngineSourceProvider({
  provider: BOOKS_PROVIDER,
  sources: booksSources,
});
