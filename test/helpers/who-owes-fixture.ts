/**
 * BATCH-284: "Who owes us", a company's own query over the open documents of an
 * engine, which names customers that every company shares; and a workflow that
 * reads it, or the same rows of the engine itself, and proposes a day.
 */
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  companyQuerySourceId,
  OPEN_DOCUMENT,
  OPEN_DOCUMENTS_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import { compiledQuery } from './company-query-fixture.js';
import { dayOfCompany } from './one-day.js';
import { entity, field, operation, query } from './workflow-flow-world.js';

/** A day still to come, whenever this runs: what waits for it is waiting. */
const LATER = dayOfCompany(40);

export const WHO_OWES = 'who-owes';
const columns = [
  { key: 'who', label: 'Who', type: 'text', optional: true },
  { key: 'bill', label: 'Document', type: 'text' },
];
/** Every open document with whom it is with, and how many there are. `narrowed`:
 * saved again under its own name, over nothing but the company's quillons. */
export const whoOwes = (narrowed = false) =>
  compiledQuery({
    logicBlockId: WHO_OWES,
    label: 'Who owes us',
    description: 'The open documents, each with whom it is with.',
    inputs: [{ key: 'open', label: 'Open', type: 'rows', columns }],
    outputs: [{ key: 'found', label: 'Found', type: 'rows', columns }],
    // The last line counts them, so that there is one also when none is open.
    body: 'return { found: [...input.open.map(({ who, bill }) => ({ who, bill })), { who: null, bill: `Open in all: ${input.open.length}` }] };',
    examples: [
      {
        label: 'One',
        input: { open: [{ who: 'Tidewater', bill: 'A' }] },
        output: {
          found: [
            { who: 'Tidewater', bill: 'A' },
            { who: null, bill: 'Open in all: 1' },
          ],
        },
      },
    ],
    looksUp: {
      reads: [
        {
          port: 'open',
          ...(narrowed
            ? {
                from: { kind: 'records', queryId: query('quillon_list') },
                columns: [
                  { key: 'who', of: field('quillon_name') },
                  { key: 'bill', itself: true },
                ],
              }
            : {
                from: { kind: 'source', sourceId: OPEN_DOCUMENTS_SOURCE },
                columns: [
                  { key: 'who', of: OPEN_DOCUMENT.partyName },
                  { key: 'bill', of: OPEN_DOCUMENT.title },
                ],
              }),
          most: 500,
        },
      ],
      gives: {
        kind: 'rows',
        port: 'found',
        row: 'One open document',
        sameBy: ['bill'],
        columns: [
          { key: 'who', value: { kind: 'text' } },
          { key: 'bill', value: { kind: 'text' } },
        ],
      },
    },
  });
export const WHO_OWES_SOURCE = companyQuerySourceId(WHO_OWES);

const UPDATE = operation('quillon_update');
const DAY = { [field('quillon_promised')]: '2027-01-04' };
export const CALLS = 'Tidewater owes for two months; call them on that day.';
/** A new quillon: a day to call is proposed on it, by what these rows say; or by
 * a sum of ours, where `sums` says what it is asked. */
export const callThem = (
  workflowId: string,
  source: string,
  sums?: Readonly<Record<string, string>>,
) => {
  const quillon = randomUUID();
  const input = sums ?? {};
  return {
    workflowId,
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('quillon'),
    },
    grants: {
      operations: [],
      queries: sums ? [source] : [],
      proposes: [UPDATE],
      ...(!sums && { reads: [source] }),
    },
    body: `
  const open = sdk.query(${JSON.stringify(source)}, ${JSON.stringify(input)});
  if (open.outcome !== 'exact') return;
  const ticket = sdk.propose(${JSON.stringify(UPDATE)}, { recordId: event.recordId, patch: ${JSON.stringify(DAY)} }, ${JSON.stringify(CALLS)});
  sdk.waitFor([{ day: '${LATER}' }]);
  sdk.withdraw(ticket);
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('quillon'),
          recordId: quillon,
          legalEntityId: COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
        },
        effects: [
          {
            call: { kind: 'query', id: source, input },
            result: {
              outcome: 'exact',
              ...(sums ? { value: '0' } : { records: [] }),
            },
          },
          {
            call: {
              kind: 'propose',
              act: UPDATE,
              input: { recordId: quillon, patch: DAY },
              says: CALLS,
            },
            result: 1,
          },
          {
            call: { kind: 'waitFor', branches: [{ day: LATER }] },
            result: { branch: 0, tickets: [] },
          },
          { call: { kind: 'withdraw', ticket: 1 }, result: 'withdrawn' },
        ],
      },
    ],
  };
};
