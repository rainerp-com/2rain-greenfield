/**
 * SMART-LIST-1: the months of the journals that repeat (BOOKS-MONTH-1), as rows
 * a company lists: which stands ready, which waits and for what, which month is
 * closed and which was made. It only shows; the press that makes the drafts
 * stays where it is.
 */
import type { Condition } from './condition.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import { JOURNAL_ENGINE, monthlyBooksOf } from './monthly-books.js';
import { active, rows, target } from './record-fact.js';

const P = 'northstar.repeats';
export const REPEATS_PROVIDER = P;
export const REPEATS_SOURCE = `${P}:source.months`;
export const REPEATS_PART = `${P}:part.journals`;
export const REPEATS_LIMIT = 20_000;
export const REPEATS = {
  draft: `${P}:column.draft`,
  name: `${P}:column.name`,
  month: `${P}:column.month`,
  day: `${P}:column.day`,
  amount: `${P}:column.amount`,
  currency: `${P}:column.currency`,
  lines: `${P}:column.lines`,
  state: `${P}:column.state`,
  byRun: `${P}:column.by_daily_run`,
  note: `${P}:column.note`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const REPEAT_STATES = {
  ready: `${P}:state.s1_ready`,
  waits: `${P}:state.s2_waits`,
  closed: `${P}:state.s3_closed`,
  before: `${P}:state.s4_before`,
  made: `${P}:state.s5_made`,
  removed: `${P}:state.s6_removed`,
} as const;

/** The journal draft the part stands beside, with all its page reads. */
function repeatedDraft(revision: unknown) {
  const entityId = monthlyBooksOf(revision).find(
    ({ part }) => part === 'repeatingJournal',
  )?.entityId;
  const posting = rows(revision, 'operations')
    .filter(active)
    .map(({ documentPosting }) => documentPosting as Posting | undefined)
    .find(
      (one) => one?.engine === JOURNAL_ENGINE && one.header.entity === entityId,
    );
  const line = rows(revision, 'relations').find(
    ({ relationId }) => relationId === posting?.lines.relation,
  );
  return entityId && posting && line
    ? { entityId, posting, lineEntityId: target(line.sourceEntity) }
    : null;
}
interface Posting {
  readonly engine: string;
  readonly header: { readonly entity: string };
  readonly lines: { readonly relation: string };
  readonly state: { readonly field: string };
  readonly roles: Readonly<Record<string, string>>;
}
const listOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;

const columnsOf = (entityId: string): EngineColumnDeclaration[] => [
  {
    columnId: REPEATS.draft,
    label: 'Opens',
    value: {
      kind: 'record',
      typeIds: [entityId],
      title: { columnId: REPEATS.name },
    },
    empty: true,
  },
  { columnId: REPEATS.name, label: 'Journal', value: { kind: 'text' } },
  { columnId: REPEATS.month, label: 'Month', value: { kind: 'text' } },
  { columnId: REPEATS.day, label: 'Date', value: { kind: 'date' } },
  {
    columnId: REPEATS.amount,
    label: 'Amount',
    value: { kind: 'money', currency: { columnId: REPEATS.currency } },
    adds: true,
  },
  { columnId: REPEATS.currency, label: 'Currency', value: { kind: 'text' } },
  { columnId: REPEATS.lines, label: 'Lines', value: { kind: 'text' } },
  {
    columnId: REPEATS.state,
    label: 'State',
    value: {
      kind: 'choice',
      options: [
        { optionId: REPEAT_STATES.ready, label: 'Ready now' },
        { optionId: REPEAT_STATES.waits, label: 'Waits' },
        { optionId: REPEAT_STATES.closed, label: 'Its month is closed' },
        { optionId: REPEAT_STATES.before, label: 'Before the books start' },
        { optionId: REPEAT_STATES.made, label: 'Made' },
        {
          optionId: REPEAT_STATES.removed,
          label: 'Made, and the draft was archived',
        },
      ],
    },
  },
  {
    columnId: REPEATS.byRun,
    label: 'Prepared by the daily run',
    value: { kind: 'yesNo' },
  },
  {
    columnId: REPEATS.note,
    label: 'Note',
    value: { kind: 'text' },
    empty: true,
  },
];

const inState = (...states: (keyof typeof REPEAT_STATES)[]): Condition => {
  const terms = states.map((state): Condition => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: { kind: 'engine', schemaVersion: 'v6', valueId: REPEATS.state },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value: REPEAT_STATES[state] },
    },
  }));
  return terms.length === 1
    ? terms[0]!
    : { kind: 'any', schemaVersion: 'v6', terms };
};

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const draft = repeatedDraft(revision);
    if (!draft) return [];
    const { entityId, lineEntityId, posting } = draft;
    const queryIds = [listOf(entityId)];
    const view = (
      label: string,
      conditions: Condition | undefined,
      direction: 'ascending' | 'descending' = 'ascending',
    ) => ({
      label,
      columns: [
        REPEATS.name,
        REPEATS.month,
        REPEATS.day,
        REPEATS.amount,
        REPEATS.state,
        REPEATS.byRun,
        REPEATS.note,
      ],
      sort: [
        { column: REPEATS.day, direction },
        { column: REPEATS.name, direction: 'ascending' as const },
      ],
      ...(conditions && { conditions }),
    });
    return [
      {
        sourceId: REPEATS_SOURCE,
        label: 'Journals that repeat',
        row: 'One month of a journal that repeats, from its first month to today.',
        columns: columnsOf(entityId),
        standsFor: { columnId: REPEATS.draft },
        parts: [
          {
            partId: REPEATS_PART,
            label: 'Journals that repeat',
            rests: {
              // Every journal and its lines, whole: a part of them would leave
              // a month that is wrong.
              queryIds,
              wholeQueryIds: queryIds,
              readQueryIds: [listOf(lineEntityId)],
              fieldIds: [posting.state.field, ...Object.values(posting.roles)],
            },
          },
        ],
        speaksOf: 'now',
        companies: 'one',
        ownStep: true,
        order: [
          { columnId: REPEATS.day, direction: 'ascending' },
          { columnId: REPEATS.name, direction: 'ascending' },
        ],
        limits: { rows: REPEATS_LIMIT },
        ready: [
          {
            label: 'Journals that repeat',
            views: [
              view('Ready now', inState('ready')),
              view('Not possible now', inState('waits', 'closed', 'before')),
              view('Made', inState('made', 'removed'), 'descending'),
              view('Every month', undefined),
            ],
          },
        ],
      },
    ];
  },
});
