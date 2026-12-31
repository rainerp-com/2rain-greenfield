/**
 * YEAR-SLIPS-1: the papers that reports made for their rows, as rows of any
 * list: one row for each figure of a paper, with its currency or unit. It is
 * there for a company with a layout for the rows of a report. Every set of
 * papers rests on rights of its own, so the reader asks them in a step of its
 * own and leaves out what this person may not open, without a word of it.
 */
import type { Condition } from './condition.js';
import { designRows } from './engine-listed-types.js';
import {
  MOST_DAYS_BACK,
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import {
  isRowPaper,
  makesRowPapers,
  PAPER_COMPANY_QUERY,
} from './row-papers.js';

const P = 'northstar.rowpapers';
export const ROW_PAPERS_PROVIDER = P;
export const ROW_PAPERS_SOURCE = `${P}:source.made`;
export const ROW_PAPERS_PART = `${P}:part.papers`;
export const ROW_PAPERS_LIMIT = 200_000;
export const ROW_PAPERS = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  report: `${P}:column.report`,
  from: `${P}:column.first_day`,
  through: `${P}:column.last_day`,
  within: `${P}:column.within_days`,
  version: `${P}:column.version`,
  state: `${P}:column.state`,
  figure: `${P}:column.figure`,
  money: `${P}:column.amount`,
  currency: `${P}:column.currency`,
  quantity: `${P}:column.quantity`,
  unit: `${P}:column.unit`,
  made: `${P}:column.made_at`,
  by: `${P}:column.made_by`,
  open: `${P}:column.open`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const ROW_PAPER_STATES = {
  newest: `${P}:state.s1_newest`,
  replaced: `${P}:state.s2_replaced`,
} as const;
/** To see and to open files: whoever is told of a paper may open it. */
export const ROW_PAPER_RIGHTS = [
  'northstar.documents:permission.view',
  'northstar.documents:permission.download',
] as const;

const text = (
  columnId: string,
  label: string,
  empty = true,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  ...(empty && { empty: true as const }),
});
const columnsOf = (
  typeIds: readonly string[],
): readonly EngineColumnDeclaration[] => [
  {
    columnId: ROW_PAPERS.record,
    label: 'Opens',
    value: { kind: 'record', typeIds, title: { columnId: ROW_PAPERS.title } },
  },
  text(ROW_PAPERS.title, 'Paper of', false),
  text(ROW_PAPERS.report, 'Report', false),
  {
    columnId: ROW_PAPERS.from,
    label: 'First day',
    value: { kind: 'date' },
    empty: true,
  },
  {
    columnId: ROW_PAPERS.through,
    label: 'Last day',
    value: { kind: 'date' },
    empty: true,
  },
  {
    columnId: ROW_PAPERS.within,
    label: 'Within days',
    value: { kind: 'count', unit: 'days' },
    empty: true,
  },
  {
    columnId: ROW_PAPERS.version,
    label: 'Version',
    value: { kind: 'count', unit: '' },
  },
  {
    columnId: ROW_PAPERS.state,
    label: 'Stands',
    value: {
      kind: 'choice',
      options: [
        { optionId: ROW_PAPER_STATES.newest, label: 'Newest' },
        { optionId: ROW_PAPER_STATES.replaced, label: 'Replaced' },
      ],
    },
  },
  text(ROW_PAPERS.figure, 'Figure'),
  {
    columnId: ROW_PAPERS.money,
    label: 'Amount',
    value: { kind: 'money', currency: { columnId: ROW_PAPERS.currency } },
    empty: true,
  },
  text(ROW_PAPERS.currency, 'Currency'),
  {
    columnId: ROW_PAPERS.quantity,
    label: 'Quantity',
    value: { kind: 'quantity', unit: { columnId: ROW_PAPERS.unit } },
    empty: true,
  },
  text(ROW_PAPERS.unit, 'Unit'),
  {
    columnId: ROW_PAPERS.made,
    label: 'Made on',
    value: { kind: 'instant' },
  },
  text(ROW_PAPERS.by, 'Made by'),
  {
    columnId: ROW_PAPERS.open,
    label: 'Paper',
    value: { kind: 'page', label: 'Open the paper', here: true },
  },
];
const newest: Condition = {
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId: ROW_PAPERS.state },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value: ROW_PAPER_STATES.newest },
  },
};

/** The types a layout for rows was ever made for: a paper stays when its
 * layout or its report is taken away. */
const paperTypes = (revision: unknown): readonly string[] =>
  [
    ...new Set(
      designRows(revision, 'documentTemplateRevisions').flatMap((one) =>
        isRowPaper(one as unknown as Parameters<typeof isRowPaper>[0])
          ? [String(one.entityId)]
          : [],
      ),
    ),
  ].sort();

/** A list by which a page says its company: the one a report with papers stands
 * beside, or the first there is. */
const companyList = (revision: unknown): string | undefined => {
  const lists = designRows(revision, 'queries')
    .filter(
      (one) =>
        one.queryType === 'list' &&
        one.lifecycle !== 'retired' &&
        (one.legalEntityScope as { cardinality?: unknown } | undefined)
          ?.cardinality === 'exactlyOne',
    )
    .map((one) => String(one.queryId))
    .sort();
  const beside = designRows(revision, 'surfaces').flatMap(({ report }) => {
    const body = (report as { body?: unknown } | undefined)?.body;
    return makesRowPapers(body)
      ? [String((body as { source?: { queryId?: unknown } }).source?.queryId)]
      : [];
  });
  return lists.find((id) => beside.includes(id)) ?? lists[0];
};

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const types = paperTypes(revision);
    if (!types.length) return [];
    const companyBy = companyList(revision);
    const shown = [
      ROW_PAPERS.title,
      ROW_PAPERS.report,
      ROW_PAPERS.from,
      ROW_PAPERS.through,
      ROW_PAPERS.figure,
      ROW_PAPERS.money,
      ROW_PAPERS.quantity,
      ROW_PAPERS.version,
      ROW_PAPERS.made,
      ROW_PAPERS.open,
    ];
    const sort = [
      { column: ROW_PAPERS.made, direction: 'descending' as const },
      { column: ROW_PAPERS.title, direction: 'ascending' as const },
    ];
    return [
      {
        sourceId: ROW_PAPERS_SOURCE,
        label: 'Papers made by reports',
        row: 'One figure of a paper that a report made for one of its rows. A paper that says nothing is reported any more has one row without a figure.',
        columns: columnsOf(types),
        standsFor: { columnId: ROW_PAPERS.record },
        // Every paper names its company. What more a paper rests on is its own,
        // and is asked by the reader.
        parts: [
          {
            partId: ROW_PAPERS_PART,
            label: 'Papers made by reports',
            rests: {
              queryIds: [PAPER_COMPANY_QUERY],
              fieldIds: [],
              permissionIds: ROW_PAPER_RIGHTS,
            },
          },
        ],
        speaksOf: 'now',
        reaches: {
          column: { columnId: ROW_PAPERS.made },
          days: 400,
          most: MOST_DAYS_BACK,
        },
        companies: 'one',
        ...(companyBy !== undefined && { companyBy: [companyBy] }),
        judged: true,
        ownStep: true,
        narrowedBy: [ROW_PAPERS.record],
        order: [
          ...sort.map(({ column, direction }) => ({
            columnId: column,
            direction,
          })),
          { columnId: ROW_PAPERS.version, direction: 'descending' },
        ],
        limits: { rows: ROW_PAPERS_LIMIT },
        ready: [
          {
            label: 'Papers made by reports',
            views: [
              { label: 'Newest', columns: shown, sort, conditions: newest },
              {
                label: 'All versions',
                columns: [...shown, ROW_PAPERS.state, ROW_PAPERS.by],
                sort,
              },
            ],
          },
        ],
      },
    ];
  },
});
