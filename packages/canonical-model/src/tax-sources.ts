/**
 * TAX-BOXES-1: what the tax engine lists: the tax of the books row by row, the
 * returns that were filed with their boxes, and the table of wear for tax. A
 * report whose named lines add these rows up IS a tax form, of any country: its
 * boxes are the company's own words and conditions. It knows no form, no box and
 * no page.
 */
import {
  BOOKS_COLUMNS,
  listsOf,
  paperColumns,
  statementOf,
} from './books-sources.js';
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows } from './record-fact.js';

export const TAX_PROVIDER = 'northstar.taxbooks';
export const TAX_ROWS_SOURCE = `${TAX_PROVIDER}:source.tax_rows`;
export const TAX_RETURNS_SOURCE = `${TAX_PROVIDER}:source.returns`;
export const TAX_RETURN_BOXES_SOURCE = `${TAX_PROVIDER}:source.return_boxes`;
export const TAX_WEAR_SOURCE = `${TAX_PROVIDER}:source.wear_table`;
const NS = `${TAX_PROVIDER}:column.`;
/** The columns of all four, by a short name. */
export const TAX_COLUMNS = {
  day: `${NS}counts_on`,
  entryDay: `${NS}day_of_entry`,
  late: `${NS}late_for`,
  held: `${NS}in_which_return`,
  what: `${NS}what_it_is`,
  tax: `${NS}tax`,
  office: `${NS}tax_office`,
  code: `${NS}code_of_the_tax`,
  rate: `${NS}rate`,
  account: `${NS}account`,
  amount: `${NS}amount`,
  currency: `${NS}currency`,
  entry: `${NS}entry`,
  // A return.
  form: `${NS}form`,
  since: `${NS}first_day`,
  through: `${NS}last_day`,
  owed: `${NS}owed`,
  standing: `${NS}standing`,
  filedOn: `${NS}filed_on`,
  filedBy: `${NS}filed_by`,
  undoneOn: `${NS}taken_back_on`,
  mayUndo: `${NS}may_be_taken_back`,
  place: `${NS}place_on_form`,
  box: `${NS}box`,
  // The wear table.
  law: `${NS}whose_law`,
  wearClass: `${NS}class`,
  words: `${NS}words`,
  acquiredFrom: `${NS}acquired_from`,
  acquiredBefore: `${NS}acquired_before`,
  usedFrom: `${NS}used_from`,
  usedBefore: `${NS}used_before`,
  firstYear: `${NS}first_year`,
  leftOut: `${NS}first_year_left_out`,
  version: `${NS}version`,
  confirmed: `${NS}confirmed`,
  address: `${NS}where_it_says_so`,
  lookedUp: `${NS}looked_up_on`,
} as const;
/** What a row is. A tax to pay stands above zero and what is claimed below it;
 * what was sold and bought stands as it is, a void or a credit as a minus. */
export const TAX_WHAT = {
  soldWith: 'Sales with this tax',
  soldWithout: 'Sales without this tax',
  taxSold: 'Tax on sales',
  boughtWith: 'Purchases with this tax',
  boughtWithout: 'Purchases without this tax',
  claimed: 'Tax claimed back',
  notClaimed: 'Tax not claimed back',
  boughtOwing: 'Purchases on which the company owes the tax itself',
  owing: 'Tax the company owes itself',
  owingClaimed: 'Claimed back of the tax it owes itself',
  claimedByHand: 'Claimed back by hand',
  byHand: 'Paid or moved by hand',
  broughtOver: 'Brought over at the start',
} as const;
/** What a return holds and its entry moves. */
export const TAX_OWED_WHAT: readonly (keyof typeof TAX_WHAT)[] = [
  'taxSold',
  'owing',
  'claimed',
  'owingClaimed',
  'claimedByHand',
];
/** The return a row belongs to. */
export const TAX_HELD = {
  filed: 'In a return that was filed',
  late: 'Late: it counts in the next return',
  open: 'Not filed yet',
  before: 'Older than the first return, in none',
} as const;
export const TAX_RETURN_STANDING = {
  filed: 'Filed',
  undone: 'Taken back',
} as const;

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const col = (
  columnId: string,
  label: string,
  kind: 'text' | 'date' | 'yesNo' = 'text',
  empty = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind },
  ...(empty && { empty: true as const }),
});
const percent = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  empty: true,
  value: { kind: 'quantity', unit: '%' },
});
const money = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'money', currency: { columnId: TAX_COLUMNS.currency } },
  adds: true,
});

/** Whether a design has tax on any paper, or on its journal; `part` gives a
 * part of it by its name. */
export const taxedDesign = (
  part: (name: string) => readonly Readonly<Record<string, unknown>>[],
): boolean =>
  part('documentTaxes').length > 0 ||
  part('operations').some(
    ({ documentPosting }) =>
      (documentPosting as { handTax?: unknown } | undefined)?.handTax !==
      undefined,
  );

export const taxSources = (
  definition: unknown,
): readonly EngineSourceDeclaration[] => {
  const statement = statementOf(definition);
  if (statement === undefined) return [];
  const C = TAX_COLUMNS;
  const parts = (queryIds: readonly string[]) => [
    {
      partId: `${TAX_PROVIDER}:part.tax`,
      label: 'The tax of the books',
      rests: wholeLists(queryIds),
    },
  ];
  const common = { parts: parts([statement]), companies: 'one' as const };
  // A list stands over one of the company's own lists: that of its journals.
  const journals = listsOf(
    definition,
    rows(definition, 'operations').flatMap((one) => {
      const post = one.documentPosting as
        { engine?: unknown; header?: { entity?: unknown } } | undefined;
      return active(one) && post?.engine === JOURNAL_ENGINE
        ? [String(post.header?.entity)]
        : [];
    }),
  ).slice(0, 1);
  const listed = { ...common, parts: parts([...journals, statement]) };
  const wear: EngineSourceDeclaration = {
    ...listed,
    sourceId: TAX_WEAR_SOURCE,
    label: 'Wear for tax: classes and first year',
    row: 'one class, for things acquired and first used in these days',
    explains:
      'Every row waits for your accountant. A proposal is what published guidance says, with its address; nothing is claimed or booked by it. A year already worked out keeps the version it was worked out by.',
    speaksOf: 'now',
    columns: [
      col(C.law, 'Whose tax law'),
      col(C.wearClass, 'Class'),
      col(C.words, 'What is in it'),
      percent(C.rate, 'Rate a year'),
      col(C.acquiredFrom, 'Acquired from', 'date', true),
      col(C.acquiredBefore, 'Acquired before', 'date', true),
      col(C.usedFrom, 'First used from', 'date', true),
      col(C.usedBefore, 'First used before', 'date', true),
      percent(C.firstYear, 'Share of the cost in the first full year'),
      percent(C.leftOut, 'The same for what is left out of the higher share'),
      col(C.version, 'Version'),
      col(C.confirmed, 'Confirmed'),
      col(C.address, 'Where it says so', 'text', true),
      col(C.lookedUp, 'Looked up on', 'date', true),
    ],
    order: [
      { columnId: C.version, direction: 'descending' },
      { columnId: C.wearClass, direction: 'ascending' },
    ],
    limits: { rows: 2_000 },
    ready: [
      {
        label: 'Wear for tax: classes and first year',
        views: [
          {
            label: 'All classes',
            columns: [
              C.law,
              C.wearClass,
              C.words,
              C.rate,
              C.acquiredFrom,
              C.acquiredBefore,
              C.usedFrom,
              C.usedBefore,
              C.firstYear,
              C.leftOut,
              C.version,
              C.confirmed,
              C.address,
            ],
          },
        ],
      },
    ],
  };
  if (!taxedDesign((name) => rows(definition, name))) return [wear];
  const { cameFrom, party, settles } = paperColumns(definition);
  const ofReturn = [
    col(C.form, 'Form'),
    col(C.office, 'Tax office'),
    col(C.since, 'First day', 'date'),
    col(C.through, 'Last day', 'date'),
  ];
  const stands: EngineColumnDeclaration = {
    columnId: C.standing,
    label: 'Where it stands',
    value: choice(TAX_RETURN_STANDING),
  };
  return [
    {
      ...common,
      sourceId: TAX_ROWS_SOURCE,
      label: 'Tax in the books',
      row: 'one tax of one entry, for one tax code of its paper; tax to pay above zero, tax claimed back below',
      explains:
        'A paper counts on the day of its entry. One that comes late, with a day in a return that was filed, counts on the first day after it, and says for which days it is late. The entry of a return itself is not here: it stands in the posted lines of the books.',
      speaksOf: 'period',
      columns: [
        col(C.day, 'Counts on', 'date'),
        col(C.entryDay, 'Day of the entry', 'date'),
        col(C.late, 'Late, for the return of', 'text', true),
        {
          columnId: C.held,
          label: 'In which return',
          value: choice(TAX_HELD),
        },
        {
          columnId: C.what,
          label: 'What it is',
          value: choice(TAX_WHAT),
        },
        col(C.tax, 'Tax'),
        col(C.office, 'Tax office'),
        col(C.code, 'Tax code', 'text', true),
        percent(C.rate, 'Rate'),
        col(C.account, 'Account', 'text', true),
        money(C.amount, 'Amount'),
        col(C.currency, 'Currency'),
        col(C.entry, 'Journal entry'),
        cameFrom,
        ...settles(BOOKS_COLUMNS.paper, 'Paper'),
        ...party,
      ],
      order: [
        { columnId: C.day, direction: 'ascending' },
        { columnId: C.entry, direction: 'ascending' },
      ],
      limits: { rows: 1_000_000 },
    },
    {
      ...listed,
      sourceId: TAX_RETURNS_SOURCE,
      label: 'Tax returns filed',
      row: 'one return as it was filed',
      explains:
        'The figures are those of the moment it was filed; nothing that comes later changes them.',
      speaksOf: 'now',
      columns: [
        ...ofReturn,
        money(C.owed, 'Owed'),
        col(C.currency, 'Currency'),
        stands,
        col(C.entry, 'Journal entry', 'text', true),
        col(C.filedOn, 'Filed on', 'date'),
        col(C.filedBy, 'Filed by', 'text', true),
        col(C.undoneOn, 'Taken back on', 'date', true),
        col(C.mayUndo, 'Can be taken back', 'yesNo'),
      ],
      order: [
        { columnId: C.since, direction: 'descending' },
        { columnId: C.office, direction: 'ascending' },
      ],
      limits: { rows: 5_000 },
      ready: [
        {
          label: 'Tax returns filed',
          views: [
            {
              label: 'All returns',
              columns: [
                C.form,
                C.office,
                C.since,
                C.through,
                C.owed,
                C.currency,
                C.standing,
                C.entry,
                C.filedOn,
                C.filedBy,
              ],
            },
          ],
          buttons: [
            { label: 'File a tax return', does: 'fileTaxReturn' },
            { label: 'Take it back', does: 'undoTaxReturn' },
          ],
        },
      ],
    },
    {
      ...listed,
      sourceId: TAX_RETURN_BOXES_SOURCE,
      label: 'Boxes of the tax returns filed',
      row: 'one box of one return, as it was filed',
      speaksOf: 'now',
      columns: [
        ...ofReturn,
        {
          columnId: C.place,
          label: 'Place on the form',
          value: { kind: 'count', unit: '' },
        },
        col(C.box, 'Box'),
        money(C.amount, 'Amount'),
        col(C.currency, 'Currency'),
        stands,
      ],
      order: [
        { columnId: C.since, direction: 'descending' },
        { columnId: C.office, direction: 'ascending' },
        { columnId: C.place, direction: 'ascending' },
      ],
      limits: { rows: 100_000 },
    },
    wear,
  ];
};

registerEngineSourceProvider({ provider: TAX_PROVIDER, sources: taxSources });
