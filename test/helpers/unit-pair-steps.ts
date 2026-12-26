/**
 * RECORD-FOLLOWS-2 beside SEVERAL-UNITS-1 (BATCH-275): each unit of an order
 * has a delivery on the day it starts and a collection on the day it ends, both
 * in ONE list of jobs, told apart by a choice their buttons write. Drafts only,
 * no database (trade words: rule 17).
 */
import { N, entity, field, relation } from './proof-names.js';
import { UNIT } from './several-units-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const JOBS = 'custom_jobs';
const DIRECTION = field(`${JOBS}_direction`);
const option = (name: string) => `${N}option.${JOBS}_direction_${name}`;
const made = (as = '') => `${N}operation.${UNIT}_jobs${as}_generate`;
const BACK = `_as_${JOBS}_direction_back`;
const action = (name: string) => `${N}operation.${JOBS}_action_${name}`;

const button = (label: string, from: string, more: object = {}) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(UNIT),
  target: {
    kind: 'create',
    entity: entity(JOBS),
    backLink: relation(`${JOBS}_unit`),
    header: [{ from: field(`${UNIT}_what`), to: field(`${JOBS}_name`) }],
    moments: [{ from: field(`${UNIT}_${from}`), to: field(`${JOBS}_day`) }],
    repeat: 'once',
    ...more,
  },
});
const follows = (madeBy: string, from: string): Step => ({
  name: `The jobs of ${madeBy} follow the unit`,
  draft: () => ({
    kind: 'declareFollower',
    entity: entity(UNIT),
    madeBy,
    dateFrom: field(`${UNIT}_${from}`),
    dateTo: field(`${JOBS}_day`),
    callOff: [action('call_off')],
  }),
});

export const unitPairSteps: readonly Step[] = [
  {
    name: 'One list of jobs',
    draft: () =>
      set([
        recordType('Jobs', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
          { label: 'Day', type: 'date', required: false },
        ]),
        link(entity(JOBS), 'Unit', entity(UNIT), false),
      ]),
  },
  {
    name: 'Its stages',
    draft: () => ({
      kind: 'declareLifecycle',
      entity: entity(JOBS),
      initial: 'Planned',
      states: [
        { label: 'Planned' },
        { label: 'Under way' },
        { label: 'Not needed' },
      ],
      transitions: [
        { label: 'Leave', from: 'Planned', to: 'Under way' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
      ],
    }),
  },
  {
    name: 'The delivery of a unit',
    draft: () => button('Plan delivery', 'starts_at'),
  },
  {
    name: 'The collection of a unit, beside it',
    draft: () => ({
      ...button('Plan collection', 'ends_at', {
        mark: {
          field: DIRECTION,
          option: option('back'),
          first: option('out'),
        },
      }),
      // Where a design is compiled; saved, the service gives them.
      ids: {
        stem: `orders_lines_jobs${BACK}`,
        operationId: made(BACK),
        permissionId: made(BACK).replace(':operation.', ':permission.'),
      },
    }),
  },
  follows(made(), 'starts_at'),
  follows(made(BACK), 'ends_at'),
];
