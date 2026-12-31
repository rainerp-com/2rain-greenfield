/**
 * STANDING-YES-1A: a made-up type that no code names. A florble is stopped, and
 * the act asks whoever does it for a reason, a day, a cause, a yes or no and a
 * number. A workflow of the company prepares that act for a person.
 */
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  entity,
  field,
  operation,
  state,
  type FlowMade,
} from './workflow-flow-world.js';

export const STOP = operation('florble_action_stop');
export const STOP_SAYS = 'It rattled.';
export const FLORBLES: readonly unknown[] = [
  {
    kind: 'addRecordType',
    label: 'Florble',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Reason', type: 'text', required: true },
      { label: 'Stopped on', type: 'date' },
      { label: 'Cause', type: 'choice', options: ['Worn', 'Dropped'] },
      { label: 'Safe', type: 'yesNo' },
      { label: 'Loss', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity('florble'),
    initial: 'Running',
    states: [{ label: 'Running' }, { label: 'Resting' }],
    transitions: [{ label: 'Rest', from: 'Running', to: 'Resting' }],
  },
  {
    kind: 'extendLifecycle',
    entity: entity('florble'),
    states: [{ label: 'Stopped' }],
    transitions: [
      {
        label: 'Stop',
        from: 'Running',
        to: 'Stopped',
        asks: ['reason', 'stopped_on', 'cause', 'safe', 'loss'].map((one) =>
          field(`florble_${one}`),
        ),
      },
    ],
  },
];

const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const recordId = randomUUID();
/** For each new florble it prepares the stop, and never says a value of it. */
export const stopFlorbles: FlowMade = {
  workflowId: 'stop-florbles',
  trigger: {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: entity('florble'),
  },
  grants: { operations: [], queries: [], proposes: [STOP] },
  body: `
  const ticket = sdk.propose(${JSON.stringify(STOP)}, { recordId: event.recordId }, ${JSON.stringify(STOP_SAYS)});
  sdk.waitFor([{ ticket }]);
`,
  fixtures: [
    {
      event: {
        type: 'recordCreated',
        eventId: randomUUID(),
        recordTypeId: entity('florble'),
        recordId,
        legalEntityId: COMPANY,
      },
      effects: [
        {
          call: {
            kind: 'propose',
            act: STOP,
            input: { recordId },
            says: STOP_SAYS,
          },
          result: 0,
        },
        {
          call: { kind: 'waitFor', branches: [{ ticket: 0 }] },
          result: {
            branch: 0,
            tickets: [{ ticket: 0, answer: 'done', recordId }],
          },
        },
      ],
    },
  ],
};
export const STOPPED = state('florble_stopped');
