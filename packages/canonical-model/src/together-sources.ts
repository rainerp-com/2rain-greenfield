/**
 * TOGETHER-1: several companies as one, as rows any report can read: what each
 * account holds and what is taken out between the companies, the posted lines
 * behind it, and what does not match. It knows no report and no page.
 *
 * On which shared line an account stands is said by a list of the company's own:
 * any record type of one company whose rows are an account number and a line. A
 * report names the list it goes by (`chooses`), so two reports can group in two
 * ways. Nothing here is stored.
 */
import { createHash } from 'node:crypto';

import { ACCOUNT_GROUPS, listsOf, statementOf } from './books-sources.js';
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import { active, rows, target } from './record-fact.js';

export const TOGETHER_PROVIDER = 'northstar.together';
const NS = `${TOGETHER_PROVIDER}:`;
export const TOGETHER_SOURCE = `${NS}source.companies`;
export const TOGETHER_LINES_SOURCE = `${NS}source.posted_lines`;
export const TOGETHER_DIFFERS_SOURCE = `${NS}source.differences`;
export const TOGETHER_LIST_CHOICE = `${NS}choice.shared_lines`;

const C = `${NS}column.`;
export const TOGETHER_COLUMNS = {
  statement: `${C}statement`,
  group: `${C}group`,
  line: `${C}shared_line`,
  company: `${C}company`,
  code: `${C}account_number`,
  account: `${C}account`,
  what: `${C}what_it_is`,
  currency: `${C}currency`,
  own: `${C}in_the_companies`,
  out: `${C}taken_out`,
  together: `${C}together`,
  day: `${C}day`,
  entry: `${C}entry`,
  amount: `${C}amount`,
  first: `${C}first_company`,
  second: `${C}second_company`,
  why: `${C}why`,
  firstSays: `${C}first_says`,
  secondSays: `${C}second_says`,
  difference: `${C}difference`,
  twice: `${C}counted_twice`,
  firstPaper: `${C}first_paper`,
  secondPaper: `${C}second_paper`,
} as const;

export const STATEMENTS = {
  income: 'Income statement',
  balance: 'Balance sheet',
} as const;
/** The groups of the books, by IDs that sort as a statement is read. */
export const TOGETHER_GROUPS = {
  a_income: ACCOUNT_GROUPS.income,
  b_cost_of_sales: ACCOUNT_GROUPS.costOfSales,
  c_operating: ACCOUNT_GROUPS.operating,
  d_other_income: ACCOUNT_GROUPS.otherIncome,
  e_other_costs: ACCOUNT_GROUPS.otherCosts,
  f_current_assets: ACCOUNT_GROUPS.currentAssets,
  g_fixed_assets: ACCOUNT_GROUPS.fixedAssets,
  h_current_liabilities: ACCOUNT_GROUPS.currentLiabilities,
  i_loans: ACCOUNT_GROUPS.loans,
  j_equity: ACCOUNT_GROUPS.equity,
  k_differs: 'Differs between the companies',
} as const;
export type TogetherGroup = keyof typeof TOGETHER_GROUPS;
export const TOGETHER_GROUP_OF: Readonly<
  Record<keyof typeof ACCOUNT_GROUPS, TogetherGroup>
> = {
  income: 'a_income',
  costOfSales: 'b_cost_of_sales',
  operating: 'c_operating',
  otherIncome: 'd_other_income',
  otherCosts: 'e_other_costs',
  currentAssets: 'f_current_assets',
  fixedAssets: 'g_fixed_assets',
  currentLiabilities: 'h_current_liabilities',
  loans: 'i_loans',
  equity: 'j_equity',
};
export const TOGETHER_WHAT = {
  own: 'From the books of a company',
  differs: 'Differs between two companies',
  goods: 'Gain on goods between the companies',
} as const;
export const TOGETHER_WHY = {
  owed: 'They do not say the same of what one owes the other',
  papers: 'An invoice and its bill are not open for the same',
  no_bill:
    'The linked bill of this invoice is not booked, or not open any more',
  halves:
    'Not taken out: invoice and bill do not come to the same in this time',
  untied: 'Not taken out: the goods are not tied to both papers',
  cost: 'Not taken out: what the goods cost may not be read',
  returned:
    'Goods that came back are not taken out: the books of the two do not both say so',
  credited:
    'A credit is not taken out: the two do not say the same in this time',
  unused:
    'Credits that are used on no invoice or bill the two companies share: not taken out',
  back: 'Goods sent back on both sides: taken out',
  stocked:
    'Its goods may stand in stock with a gain that is not known, and not taken out',
  twice: 'Goods that came back stand in the stock of both',
  lost: 'A gain in goods from own companies that could not be taken out',
  unbilled: 'No bill that stands was made from this invoice',
  no_invoice: 'The invoice of this bill is not open any more',
  books: 'Nothing taken out: papers and books do not agree',
  accounts: 'Nothing taken out: it stands on more than one account',
  unread: 'Nothing taken out: the papers could not all be read',
  unset: 'They have set no accounts for each other',
} as const;
export type TogetherWhy = keyof typeof TOGETHER_WHY;

/** A list of the company's own that says on which line an account stands. */
export interface SharedLineList {
  readonly entityId: string;
  readonly label: string;
  readonly queryId: string;
  readonly accountFieldId: string;
  readonly lineFieldId: string;
  /** Where the line is a choice: its words. */
  readonly lines?: Readonly<Record<string, string>>;
}

const kindOf = (field: Readonly<Record<string, unknown>>) =>
  (field.fieldType as { readonly kind?: unknown } | undefined)?.kind;

/**
 * Every list that can say it, by the ID a report keeps: a type of one company
 * without stages, that is no lines of another record, and of which exactly two
 * fields must be filled in: the account number, a text, and the line, a text or
 * a choice. So no row can say half. The ID is made of the type and both fields:
 * another field is another list.
 */
export function sharedLineLists(
  definition: unknown,
): ReadonlyMap<string, SharedLineList> {
  const found = new Map<string, SharedLineList>();
  for (const entity of rows(definition, 'entities')) {
    if (!active(entity) || entity.companyOwnership !== 'entityOwned') continue;
    const entityId = String(entity.entityId);
    if (
      rows(definition, 'relations').some(
        (r) =>
          active(r) &&
          target(r.sourceEntity) === entityId &&
          (r.ownership === 'parentScopedChild' ||
            r.presence === 'required' ||
            r.required === true),
      ) ||
      rows(definition, 'stateMachines').some(
        (m) => active(m) && target(m.entity) === entityId,
      )
    )
      continue;
    const must = rows(definition, 'fields').filter(
      (f) =>
        active(f) && target(f.entity) === entityId && f.presence === 'required',
    );
    const queryId = listsOf(definition, [entityId])[0];
    if (must.length !== 2 || queryId === undefined) continue;
    for (const [account, line] of [must, must.toReversed()] as const) {
      if (
        kindOf(account!) !== 'textFieldType' ||
        !['textFieldType', 'enumFieldType'].includes(String(kindOf(line!)))
      )
        continue;
      const accountFieldId = String(account!.fieldId);
      const lineFieldId = String(line!.fieldId);
      const { options } = line!.fieldType as {
        readonly options?: readonly {
          readonly optionId: string;
          readonly label: string;
        }[];
      };
      found.set(
        `l${createHash('sha256')
          .update([entityId, accountFieldId, lineFieldId].join(' '))
          .digest('hex')
          .slice(0, 24)}`,
        {
          entityId,
          queryId,
          accountFieldId,
          lineFieldId,
          label: `${String(entity.label)}: “${String(account!.label)}” stands on “${String(line!.label)}”`,
          ...(options && {
            lines: Object.fromEntries(
              options.map((one) => [one.optionId, one.label]),
            ),
          }),
        },
      );
    }
  }
  return found;
}

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const text = (
  columnId: string,
  label: string,
  empty = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  ...(empty && { empty: true as const }),
});
const money = (
  columnId: string,
  label: string,
  empty = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'money', currency: { columnId: TOGETHER_COLUMNS.currency } },
  adds: true,
  ...(empty && { empty: true as const }),
});

export function togetherSources(
  definition: unknown,
): readonly EngineSourceDeclaration[] {
  const statement = statementOf(definition);
  const lists = sharedLineLists(definition);
  if (statement === undefined || !lists.size) return [];
  const T = TOGETHER_COLUMNS;
  const of = [
    {
      columnId: T.statement,
      label: 'Statement',
      value: choice(STATEMENTS),
    },
    {
      columnId: T.group,
      label: 'Group of accounts',
      value: choice(TOGETHER_GROUPS),
    },
    text(T.line, 'Shared line'),
    text(T.company, 'Company', true),
    text(T.code, 'Account number', true),
    text(T.account, 'Account', true),
  ];
  const currency = text(T.currency, 'Currency', true);
  const shared = {
    companies: 'several' as const,
    speaksOf: 'period' as const,
    parts: [
      {
        partId: `${NS}part.books`,
        label: 'The books',
        rests: wholeLists([statement]),
      },
    ],
    chooses: [
      {
        choiceId: TOGETHER_LIST_CHOICE,
        label: 'Accounts stand on the shared lines of',
        words:
          'A company is in it once a row of this list places one of its accounts.',
        options: [...lists].map(([optionId, { label }]) => ({
          optionId,
          label,
        })),
      },
    ],
    detail: { lists: Object.fromEntries(lists) },
  };
  return [
    {
      ...shared,
      sourceId: TOGETHER_SOURCE,
      label: 'Several companies as one',
      row: 'what one account of one company holds, or what two companies do not agree on; income and what is owned above zero, costs and what is owed below, so an income statement ends at the result and a balance sheet at 0.00. It holds both statements: keep one of them. Every company counts whole, and only companies that are active are in it',
      columns: [
        ...of,
        { columnId: T.what, label: 'What it is', value: choice(TOGETHER_WHAT) },
        currency,
        money(T.own, 'In the companies'),
        money(T.out, 'Taken out between them'),
        money(T.together, 'Together'),
      ],
      ownStep: true,
      order: [
        { columnId: T.group, direction: 'ascending' },
        { columnId: T.line, direction: 'ascending' },
      ],
      limits: { rows: 25_000 },
    },
    {
      ...shared,
      sourceId: TOGETHER_LINES_SOURCE,
      label: 'Posted lines of several companies',
      row: 'one line of a posted entry of one company, as it stands in its books; nothing is taken out. These are the entries of the time shown: a line of a balance sheet holds those before it too, and what is not closed yet has no entry of its own',
      columns: [
        { columnId: T.day, label: 'Day', value: { kind: 'date' } },
        text(T.entry, 'Journal entry'),
        ...of,
        currency,
        money(T.amount, 'Amount'),
      ],
      ownStep: true,
      order: [
        { columnId: T.day, direction: 'ascending' },
        { columnId: T.entry, direction: 'ascending' },
      ],
      limits: { rows: 1_000_000 },
    },
    {
      ...shared,
      sourceId: TOGETHER_DIFFERS_SOURCE,
      label: 'What does not match between the companies',
      row: 'what two companies do not say the same of at the end of the last day, or what could not be taken out between them',
      columns: [
        text(T.first, 'Company'),
        text(T.second, 'Other company'),
        { columnId: T.why, label: 'Why', value: choice(TOGETHER_WHY) },
        text(T.firstPaper, 'Its paper', true),
        text(T.secondPaper, 'Paper of the other', true),
        currency,
        money(T.firstSays, 'The company says', true),
        money(T.secondSays, 'The other says', true),
        money(T.difference, 'Difference', true),
        money(T.twice, 'Still counted on both sides', true),
      ],
      ownStep: true,
      order: [
        { columnId: T.first, direction: 'ascending' },
        { columnId: T.second, direction: 'ascending' },
      ],
      limits: { rows: 25_000 },
    },
  ];
}

registerEngineSourceProvider({
  provider: TOGETHER_PROVIDER,
  sources: togetherSources,
});
