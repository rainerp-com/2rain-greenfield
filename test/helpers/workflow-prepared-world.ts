/**
 * STANDING-YES-1, slice 1: a company's own workflow over the fee notes of the
 * open-item fixture, a made-up type that is issued into the books. A nudge names
 * a fee note and what should be prepared on it.
 */
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { emailTypes, noteEmail } from './document-email-fixture.js';
import {
  applicationFromFixture,
  ISSUE_NOTE,
  NOTE,
  openItemCustomized,
} from './open-item-fixture.js';
import { flowPage, pageOf } from './workflow-flow-pages.js';
import {
  companyOf,
  entity,
  query,
  relation,
  type FlowMade,
} from './workflow-flow-world.js';

export const J = JSON.stringify;
export const ISSUE = ISSUE_NOTE;
export const MARK = 'northstar.steps:act.mark_sent';
export const EMAIL = 'northstar.steps:act.email_paper';
const LINKED = relation('nudge_fee_note');
const NUDGES = [
  {
    kind: 'addRecordType',
    label: 'Nudge',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'addLink',
    entity: entity('nudge'),
    label: 'Fee note',
    target: NOTE,
  },
];
export function nudgeDesign(more: readonly unknown[] = []) {
  const made = openItemCustomized([
    ...emailTypes(),
    noteEmail(),
    ...NUDGES,
    ...more,
  ]);
  return { authored: made.authored, compiled: applicationFromFixture(made) };
}

const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const GET = query('nudge_get');
const SAYS = 'It is time.';
const body = `
  const nudge = sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('nudge_get'))}: event.legalEntityId, relationTargets: [${J(LINKED)}] }).records[0];
  const note = nudge?.relationLabels?.[${J(LINKED)}]?.recordId;
  if (!nudge || !note) return;
  const what = Object.values(nudge.values).join(' ');
  if (what.includes('issue')) sdk.waitFor([{ ticket: sdk.propose(${J(ISSUE)}, { recordId: note }, ${J(SAYS)}) }]);
  if (what.includes('mark')) sdk.waitFor([{ ticket: sdk.propose(${J(MARK)}, { recordTypeId: ${J(NOTE)}, recordId: note, answers: { way: 'email', sentTo: 'ona@harbour.test' } }, ${J(SAYS)}) }]);
  if (what.includes('mail')) sdk.waitFor([{ ticket: sdk.propose(${J(EMAIL)}, { recordTypeId: ${J(NOTE)}, recordId: note, answers: {} }, ${J(SAYS)}) }]);
`;
const [recordId, noteId] = [randomUUID(), randomUUID()];
export const nudges: FlowMade = {
  workflowId: 'nudges',
  trigger: {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: entity('nudge'),
  },
  grants: {
    operations: [],
    queries: [GET],
    proposes: [ISSUE, MARK, EMAIL],
  },
  body,
  fixtures: [
    {
      event: {
        type: 'recordCreated',
        eventId: randomUUID(),
        recordTypeId: entity('nudge'),
        recordId,
        legalEntityId: COMPANY,
      },
      effects: [
        {
          call: {
            kind: 'query',
            id: GET,
            input: {
              recordId,
              [companyOf('nudge_get')]: COMPANY,
              relationTargets: [LINKED],
            },
          },
          result: {
            outcome: 'exact',
            records: [
              {
                recordId,
                revision: 1,
                values: { 'northstar.app:field.custom_nudge_name': 'issue' },
                relationLabels: { [LINKED]: { recordId: noteId, label: null } },
              },
            ],
          },
        },
        {
          call: {
            kind: 'propose',
            act: ISSUE,
            input: { recordId: noteId },
            says: SAYS,
          },
          result: 1,
        },
        {
          call: { kind: 'waitFor', branches: [{ ticket: 1 }] },
          result: {
            branch: 0,
            tickets: [{ ticket: 1, answer: 'done', recordId: noteId }],
          },
        },
      ],
    },
  ],
};
/** The list "Waits for you" with its yes, on the page of a type. */
export function sayYesOn(type: string) {
  const changes = flowPage(
    {
      kind: 'saveWorkflow',
      workflow: {
        schemaVersion: 'v6',
        workflowId: nudges.workflowId,
        trigger: nudges.trigger,
        bodyDigest: 'a'.repeat(64),
        grants: nudges.grants,
      },
    },
    type,
    ['open'],
    { sayYes: 'Do it' },
    [],
    nudgeDesign,
  );
  const { actionId } = changes.at(-1) as { actionId: string };
  return { changes, actionId, page: pageOf(type) };
}
