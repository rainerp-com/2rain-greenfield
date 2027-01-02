/**
 * BOOKS-START-1: what a company that begins its books can begin with, as lists any
 * block can read: the accounts this program publishes for a place, whether the
 * books have begun, and the papers that were issued before they did. They are told
 * to whoever may set the first day. No ready-made set is known here.
 * ADOPT-1: each such paper that this person may see, with why it stays out where it
 * does; the others are a number. A paper of 0.00, and papers on which all is paid,
 * come to nothing in the books and are no row.
 */
import { ACCOUNT_KINDS, listsOf } from './books-sources.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { companyListOf } from './company-lists.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { customersOf } from './ready-source.js';
import {
  booksStartOperation,
  ISSUED_BEFORE_SOURCE,
  START_PROVIDER,
} from './older-papers-place.js';
import { active, rows, type Json } from './record-fact.js';

export { ISSUED_BEFORE_SOURCE, START_PROVIDER };

export const START_ACCOUNTS_SOURCE = `${START_PROVIDER}:source.accounts`;
export const BOOKS_BEGUN_SOURCE = `${START_PROVIDER}:source.begun`;
const column = (name: string) => `${START_PROVIDER}:column.${name}`;
export const START_COLUMNS = {
  code: column('code'),
  kind: column('kind'),
  name: column('name'),
  place: column('place'),
  day: column('first_day'),
  type: column('type'),
} as const;
export const OLDER_PAPERS = {
  paper: column('paper'),
  number: column('number'),
  kind: column('paper_kind'),
  who: column('who'),
  day: column('dated'),
  total: column('total'),
  left: column('left'),
  currency: column('currency'),
  stays: column('why_not'),
} as const;
const PART = `${START_PROVIDER}:part.`;
/** The part of a source that holds the papers of one record type. */
export const olderPaperPart = (entityId: string) =>
  `${PART}${entityId.split(':')[1]!.replaceAll('.', '_')}`;

interface OlderType {
  readonly entityId: string;
  readonly label: string;
  readonly listQueryId: string;
  readonly fieldIds: readonly string[];
  readonly party: string;
}
/** The types whose papers customers or suppliers are held to, by what they are
 * made of: each with its own list of one company. */
const olderTypes = (definition: unknown): readonly OlderType[] =>
  rows(definition, 'openItems').flatMap((item): OlderType[] => {
    const entityId = String(item.entityId);
    const listQueryId = companyListOf(definition, entityId, true);
    return listQueryId
      ? [
          {
            entityId,
            label: String(
              rows(definition, 'entities').find(
                (one) => one.entityId === entityId,
              )?.label ?? entityId,
            ),
            listQueryId,
            fieldIds: [
              item.numberFieldId,
              item.totalFieldId,
              item.balanceFieldId,
              item.currencyFieldId,
              item.documentDateFieldId,
            ].flatMap((id) => (typeof id === 'string' ? [id] : [])),
            party: String(item.counterpartyRelationId),
          },
        ]
      : [];
  });

const text = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
});

/** What a release or a design declares of the types on that list: the record type,
 * what it is called, its part, and the list by which a person sees its records. */
export const olderPaperTypes = (
  source: Pick<EngineSourceDeclaration, 'columns' | 'parts'>,
): readonly {
  readonly entityId: string;
  readonly label: string;
  readonly partId: string;
  readonly listQueryId: string;
}[] => {
  const kinds = source.columns.find(
    ({ columnId }) => columnId === OLDER_PAPERS.kind,
  )?.value;
  return kinds?.kind === 'choice'
    ? kinds.options.flatMap(({ optionId, label }) => {
        const partId = olderPaperPart(optionId);
        const part = source.parts.find((one) => one.partId === partId);
        return part
          ? [
              {
                entityId: optionId,
                label,
                partId,
                listQueryId: part.rests.queryIds.at(-1)!,
              },
            ]
          : [];
      })
    : [];
};
export const BOOKS_PART = `${PART}books`;

const columnsOf = (
  definition: unknown,
  types: readonly OlderType[],
): readonly EngineColumnDeclaration[] => [
  {
    columnId: OLDER_PAPERS.paper,
    label: 'Opens',
    value: {
      kind: 'record',
      typeIds: types.map(({ entityId }) => entityId),
      title: { columnId: OLDER_PAPERS.number },
    },
  },
  { ...text(OLDER_PAPERS.number, 'Number'), empty: true },
  {
    columnId: OLDER_PAPERS.kind,
    label: 'Kind',
    value: {
      kind: 'choice',
      options: types.map(({ entityId, label }) => ({
        optionId: entityId,
        label,
      })),
    },
  },
  {
    ...text(OLDER_PAPERS.who, 'Who'),
    empty: true,
    rests: {
      queryIds: [],
      fieldIds: [],
      names: customersOf(
        definition,
        types.map(({ party }) => party),
      ),
    },
  },
  {
    columnId: OLDER_PAPERS.day,
    label: 'Dated',
    value: { kind: 'date' },
    empty: true,
  },
  ...(
    [
      [OLDER_PAPERS.total, 'Total'],
      [OLDER_PAPERS.left, 'Left'],
    ] as const
  ).map(([columnId, label]): EngineColumnDeclaration => ({
    columnId,
    label,
    value: {
      kind: 'money',
      currency: { columnId: OLDER_PAPERS.currency },
    },
    adds: true,
  })),
  text(OLDER_PAPERS.currency, 'Currency'),
  { ...text(OLDER_PAPERS.stays, 'Why it stays out'), empty: true },
];

registerEngineSourceProvider({
  provider: START_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const start = booksStartOperation(rows(definition, 'operations'));
    // As every list of the books does, it rests on the journals of the company.
    const journals = listsOf(
      definition,
      rows(definition, 'operations').flatMap((one) => {
        const binding = one.documentPosting as Json | undefined;
        return active(one) && binding?.engine === JOURNAL_ENGINE
          ? [String((binding.header as Json).entity)]
          : [];
      }),
    );
    if (!start || !journals.length) return [];
    const books = {
      partId: BOOKS_PART,
      label: 'The beginning of the books',
      rests: {
        queryIds: journals,
        // Whoever is kept to their own journals is told nothing of it.
        wholeQueryIds: journals,
        fieldIds: [],
        operationIds: [start],
      },
    };
    const types = olderTypes(definition);
    const same = {
      parts: [books],
      speaksOf: 'now',
      companies: 'one',
      // The gate of the books asks the person who is signed in.
      judged: true,
      limits: { rows: 20_000 },
    } as const;
    return [
      {
        ...same,
        sourceId: START_ACCOUNTS_SOURCE,
        label: 'Accounts to begin with',
        row: 'One account this program proposes for a place.',
        explains:
          'The accounts are a proposal, the same for every company of that place. None of them is there until somebody adds it.',
        columns: [
          text(START_COLUMNS.code, 'Number'),
          text(START_COLUMNS.name, 'Name'),
          {
            columnId: START_COLUMNS.kind,
            label: 'Kind of account',
            value: {
              kind: 'choice',
              options: Object.entries(ACCOUNT_KINDS).map(
                ([optionId, label]) => ({ optionId, label }),
              ),
            },
          },
          text(START_COLUMNS.place, 'Place'),
        ],
        order: [
          { columnId: START_COLUMNS.place, direction: 'ascending' },
          { columnId: START_COLUMNS.code, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Accounts to begin with',
            views: [
              {
                label: 'All',
                columns: [
                  START_COLUMNS.place,
                  START_COLUMNS.code,
                  START_COLUMNS.name,
                  START_COLUMNS.kind,
                ],
              },
            ],
          },
        ],
      },
      {
        ...same,
        sourceId: BOOKS_BEGUN_SOURCE,
        label: 'Whether the books have begun',
        row: 'The first day of the books, once there is one.',
        columns: [
          {
            columnId: START_COLUMNS.day,
            label: 'First day',
            value: { kind: 'date' },
          },
        ],
        order: [{ columnId: START_COLUMNS.day, direction: 'ascending' }],
      },
      {
        ...same,
        sourceId: ISSUED_BEFORE_SOURCE,
        label: 'Papers issued before the books began',
        row: 'One paper that was issued while the company kept no books here, and that is in no books.',
        explains:
          'A paper is here while something is open on it, or on a paper that holds its money. One of 0.00, and papers on which all is paid, come to nothing in the books and are not here.',
        untold: {
          one: 'more that you may not see; ask whoever may see it',
          many: 'more that you may not see; ask whoever may see them',
        },
        parts: [
          books,
          // Of a type this person reads their own of, only those are rows.
          ...types.map((one) => ({
            partId: olderPaperPart(one.entityId),
            label: one.label,
            rests: {
              ...books.rests,
              queryIds: [...journals, one.listQueryId],
              fieldIds: one.fieldIds,
            },
          })),
        ],
        // A design with no such type has no such paper either.
        columns: [
          ...(types.length ? columnsOf(definition, types) : []),
          text(START_COLUMNS.type, 'Record type'),
        ],
        ...(types.length && { standsFor: { columnId: OLDER_PAPERS.paper } }),
        order: types.length
          ? [
              { columnId: OLDER_PAPERS.day, direction: 'ascending' },
              { columnId: OLDER_PAPERS.number, direction: 'ascending' },
            ]
          : [{ columnId: START_COLUMNS.type, direction: 'ascending' }],
        ready: !types.length
          ? []
          : [
              {
                label: 'Papers issued before the books began',
                views: [
                  {
                    label: 'All',
                    columns: [
                      OLDER_PAPERS.number,
                      OLDER_PAPERS.kind,
                      OLDER_PAPERS.who,
                      OLDER_PAPERS.day,
                      OLDER_PAPERS.total,
                      OLDER_PAPERS.left,
                      OLDER_PAPERS.stays,
                    ],
                  },
                ],
                buttons: [
                  {
                    label: 'Bring them into the books',
                    does: 'bringOlderPapersIn',
                  },
                ],
              },
            ],
      },
    ];
  },
});
