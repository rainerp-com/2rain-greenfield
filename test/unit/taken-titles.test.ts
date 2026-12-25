/**
 * BATCH-270, READ-SCOPE-1: a part of the application that chooses the text it
 * shows by itself counts as one that shows it, whichever came last.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { takenTitles } from '../../packages/canonical-model/src/taken-titles.js';
import {
  entity,
  field,
  hide,
  relation,
  shopOf,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';

type Row = Record<string, unknown>;
const WORK = 'custom_works';
const TASK = `${WORK}_lines`;
const DOING = 'custom_doings';
const CLIENT = 'custom_clients';
const CUSTOMER_NAME = field(`${WORK}_customer_name`);
const FULL_NAME = field(`${CLIENT}_full_name`);
const WHAT = field(`${TASK}_what`);
const text = (label: string) => ({ label, type: 'text', required: true });
const type = (label: string, more: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: more,
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const stages = (on: string) => ({
  kind: 'declareLifecycle',
  entity: entity(on),
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Done' }],
  transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
});

/**
 * Work is called by its number, and a client by a code; the names came later,
 * so no link and no search shows them.
 */
const WORKS: readonly unknown[] = [
  {
    kind: 'changeSet',
    patches: [
      type('Works', [text('Job number')]),
      type('Clients', [text('Code'), { label: 'Email', type: 'text' }]),
      type('Doings', [text('Title'), { label: 'Done on', type: 'date' }]),
      link(DOING, 'Work', WORK),
      link(WORK, 'Client', CLIENT),
      {
        kind: 'addLineTable',
        entity: entity(WORK),
        label: 'Tasks',
        fields: [
          { label: 'Note', type: 'text' },
          { label: 'Result', type: 'choice', options: ['Good', 'Bad'] },
        ],
      },
      stages(DOING),
      stages(WORK),
    ],
  },
  { kind: 'addField', entity: entity(WORK), field: text('Customer name') },
  { kind: 'addField', entity: entity(CLIENT), field: text('Full name') },
  { kind: 'addField', entity: entity(TASK), field: text('What') },
];
/** A role that may do everything with them but add a record. */
const role = (authored: Row) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: TECHNICIAN,
    label: 'Technician',
    applicationPermissions: (authored.permissions as Row[])
      .map((one) => String(one.permissionId))
      .filter(
        (id) => id.includes(':permission.custom_') && !id.endsWith('_create'),
      ),
  },
});
const works = (...changes: readonly unknown[]) =>
  shopOf(WORKS, role, ...changes);
/** Refused in the same words, whichever came first. */
const bothWays = (hiding: unknown, part: unknown, said: RegExp) => {
  assert.equal(works(hiding).said, null);
  assert.equal(works(part).said, null);
  const first = works(hiding, part);
  assert.match(first.said ?? 'nothing was refused', said);
  assert.equal(works(part, hiding).said, first.said);
};

const due = {
  kind: 'declareDue',
  entity: entity(WORK),
  followUp: relation(`${DOING}_work`),
  label: 'Service',
  every: '30',
  unit: 'day',
  soonDays: '5',
  doneStates: [`northstar.app:state.${DOING}_done`],
  doneDay: field(`${DOING}_done_on`),
};

test('a name that what is due again takes by itself cannot be hidden, whichever came last', () => {
  bothWays(
    hide(WORK, CUSTOMER_NAME),
    due,
    /^“Customer name” cannot be hidden from “Technician”: a rule for what is due again \(“Service”\) would still show it/u,
  );
  // Another name beside the rule, and the same name without one, stay hidden.
  assert.equal(works(due, hide(CLIENT, FULL_NAME)).said, null);
});

test('a line that a stage waits for is told by its text, so that text is not hidden beside it', () => {
  bothWays(
    hide(TASK, WHAT),
    {
      kind: 'guardMove',
      entity: entity(WORK),
      action: 'Finish',
      requires: {
        kind: 'linesIn',
        lines: relation(`${TASK}_parent`),
        field: field(`${TASK}_result`),
        answers: ['Good'],
      },
    },
    /^“What” cannot be hidden from “Technician”: an action, its condition or its approval .*would still show it/u,
  );
});

test('every part that chooses a name by itself is counted, in the order of the compiled application', () => {
  const { authored, said } = works(due);
  assert.equal(said, null);
  const told = (more: Row) =>
    takenTitles({ ...authored, ...more }).map(({ section, fieldId }) => [
      section,
      fieldId,
    ]);
  const ofDue = [
    ['dueRules', CUSTOMER_NAME],
    ['dueRules', field(`${DOING}_title`)],
  ];
  assert.deepEqual(told({}), ofDue);
  // The same fields in another order are the same application.
  assert.deepEqual(
    told({ fields: [...(authored.fields as Row[])].reverse() }),
    ofDue,
  );
  const documentEmails = [{ customerRelationId: relation(`${WORK}_client`) }];
  assert.deepEqual(told({ dueRules: [], documentEmails }), [
    ['documentEmails', FULL_NAME],
  ]);
  const bills = (target: Row) => ({
    dueRules: [],
    documentGenerations: [{ sourceEntityId: entity(WORK), target }],
  });
  const billed = [
    ['documentGenerations', field(`${WORK}_job_number`)],
    // The first text that is stored, not the one that must be filled.
    ['documentGenerations', field(`${TASK}_note`)],
  ];
  assert.deepEqual(told(bills({ kind: 'bill' })), billed);
  assert.deepEqual(
    told(bills({ kind: 'collect', sources: [{ entityId: entity(CLIENT) }] })),
    [...billed, ['documentGenerations', field(`${CLIENT}_code`)]],
  );
  assert.deepEqual(told(bills({ kind: 'create' })), []);
  const machines = (authored.stateMachines as Row[]).map((machine) =>
    (machine.entity as Row).targetId === entity(WORK)
      ? {
          ...machine,
          transitions: (machine.transitions as Row[]).map((move) => ({
            ...move,
            conditions: [
              { kind: 'creditLimit', relationId: relation(`${WORK}_client`) },
            ],
          })),
        }
      : machine,
  );
  assert.deepEqual(told({ dueRules: [], stateMachines: machines }), [
    ['stateMachines', FULL_NAME],
  ]);
});
