/**
 * BOOKS-START-1: what a company that begins its books can begin with, as lists any
 * block can read: the accounts this program publishes for a place, whether the
 * books have begun, and the papers that were issued before they did. They are told
 * to whoever may set the first day. No ready-made set is known here.
 */
import { ACCOUNT_KINDS, listsOf } from './books-sources.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows, type Json } from './record-fact.js';

export const START_PROVIDER = 'northstar.start';
export const START_ACCOUNTS_SOURCE = `${START_PROVIDER}:source.accounts`;
export const BOOKS_BEGUN_SOURCE = `${START_PROVIDER}:source.begun`;
export const ISSUED_BEFORE_SOURCE = `${START_PROVIDER}:source.issued_before`;
const column = (name: string) => `${START_PROVIDER}:column.${name}`;
export const START_COLUMNS = {
  code: column('code'),
  kind: column('kind'),
  name: column('name'),
  place: column('place'),
  day: column('first_day'),
  type: column('type'),
} as const;

const text = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
});

registerEngineSourceProvider({
  provider: START_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const start = rows(definition, 'operations').find(
      (one) =>
        active(one) &&
        ((one.effect as Json | undefined)?.capability as Json | undefined)
          ?.targetId === 'northstar.ledger:capability.ledger_books_start',
    );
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
    const same = {
      parts: [
        {
          partId: `${START_PROVIDER}:part.books`,
          label: 'The beginning of the books',
          rests: {
            queryIds: journals,
            // Whoever is kept to their own journals is told nothing of it.
            wholeQueryIds: journals,
            fieldIds: [],
            operationIds: [String(start.operationId)],
          },
        },
      ],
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
        columns: [text(START_COLUMNS.type, 'Kind of paper')],
        order: [{ columnId: START_COLUMNS.type, direction: 'ascending' }],
      },
    ];
  },
});
