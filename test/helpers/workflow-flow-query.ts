/**
 * CODE-FLOW-1: a workflow that reads a company's own query. The quillons that
 * weigh more than ten are heavy; whoever makes a zibbet sets a day for each.
 */
import { randomUUID } from 'node:crypto';

import {
  companyQueryColumnId,
  companyQuerySourceId,
} from '../../packages/canonical-model/src/company-query.js';
import { COMPANY } from '../agent/agent-world.js';
import { compiledQuery } from './company-query-fixture.js';
import { dayOfCompany } from './one-day.js';
import { J } from './workflow-flow-levy.js';
import { entity, field, operation, query } from './workflow-flow-world.js';

const UPDATE = operation('quillon_update');
const DAY = { [field('quillon_promised')]: '2027-01-04' };

/** A day still to come, whenever this runs: what waits for it is waiting. */
const LATER = dayOfCompany(40);

/** Every record of a type whose number is over ten. */
const over = (id: string, label: string, type: string, of: string) =>
  compiledQuery({
    logicBlockId: id,
    label,
    description: 'What is over ten.',
    inputs: [
      {
        key: 'all',
        label: 'All',
        type: 'rows',
        columns: [
          { key: 'id', label: 'Which', type: 'text' },
          { key: 'much', label: 'How much', type: 'integer', optional: true },
        ],
      },
    ],
    outputs: [
      {
        key: 'found',
        label: 'Found',
        type: 'rows',
        columns: [{ key: 'which', label: 'Which', type: 'text' }],
      },
    ],
    body: 'return { found: input.all.filter(({ much }) => much !== null && much > 1000).map(({ id }) => ({ which: id })) };',
    examples: [
      {
        label: 'One of two',
        input: {
          all: [
            { id: 'a', much: 1250 },
            { id: 'b', much: null },
          ],
        },
        output: { found: [{ which: 'a' }] },
      },
    ],
    looksUp: {
      reads: [
        {
          port: 'all',
          from: { kind: 'records', queryId: query(`${type}_list`) },
          columns: [
            { key: 'id', itself: true },
            { key: 'much', of: field(of), decimals: 2 },
          ],
          most: 200,
        },
      ],
      gives: {
        kind: 'rows',
        port: 'found',
        row: `One ${type}`,
        columns: [
          { key: 'which', value: { kind: 'record', typeId: entity(type) } },
        ],
        standsFor: 'which',
      },
    },
  });
export const heavyQuillons = () =>
  over('heavy-quillons', 'Heavy quillons', 'quillon', 'quillon_weight');
/** Over a type that neither the robot nor its approver may read. */
export const dearLevies = () =>
  over('dear-levies', 'Dear levies', 'levy', 'levy_price');

/** A new zibbet: a day is proposed for each quillon the query gives. */
export const dayForEach = (queryId: string, workflowId: string) => {
  const source = companyQuerySourceId(queryId);
  const which = companyQueryColumnId(queryId, 'which');
  const says = 'It is heavy, and nobody set a day.';
  const quillon = randomUUID();
  return {
    workflowId,
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('zibbet'),
    },
    grants: {
      operations: [],
      queries: [],
      proposes: [UPDATE],
      reads: [source],
    },
    body: `
  const heavy = sdk.query(${J(source)}, {});
  if (heavy.outcome !== 'exact') return;
  const asked = heavy.records.map(({ values }) =>
    sdk.propose(${J(UPDATE)}, { recordId: String(values[${J(which)}]).split(' ')[1]!, patch: ${J(DAY)} }, ${J(says)}));
  if (!asked.length) return;
  sdk.waitFor([{ day: '${LATER}' }]);
  for (const ticket of asked) sdk.withdraw(ticket);
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('zibbet'),
          recordId: randomUUID(),
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: { kind: 'query', id: source, input: {} },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId: quillon,
                  values: { [which]: `${entity('quillon')} ${quillon}` },
                },
              ],
            },
          },
          {
            call: {
              kind: 'propose',
              act: UPDATE,
              input: { recordId: quillon, patch: DAY },
              says,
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
