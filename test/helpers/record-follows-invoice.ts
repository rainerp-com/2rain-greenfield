/** RECORD-FOLLOWS-1 test case: an invoice that is owed has a reminder. */
import { STANDS_STEPS } from './billed-stands-fixture.js';
import { entity, field, N, relation } from './proof-names.js';
import { BILL } from './proof2-make-contract.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

const step = (name: string, patch: object): Step => ({
  name,
  draft: () => patch,
});
export const REMINDERS: readonly Step[] = [
  // An invoice that is owed has a reminder.
  step(
    'Reminders',
    set([
      recordType('Reminder', [{ label: 'Name', type: 'text', required: true }]),
      link(entity('custom_reminder'), 'Invoice', entity(BILL), false),
    ]),
  ),
  step('The button of an invoice', {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Plan reminder',
    source: entity(BILL),
    target: {
      kind: 'create',
      entity: entity('custom_reminder'),
      backLink: relation('custom_reminder_invoice'),
      header: [
        { from: field(`${BILL}_name`), to: field('custom_reminder_name') },
      ],
      repeat: 'once',
    },
  }),
  step('A reminder follows', {
    kind: 'declareFollower',
    entity: entity(BILL),
    madeBy: `${N}operation.${BILL}_reminder_generate`,
    stages: ['open', 'partially_settled', 'settled'].map(
      (one) => `${N}state.${BILL}_${one}`,
    ),
  }),
];
export const REMINDER_STEPS: readonly Step[] = [...STANDS_STEPS, ...REMINDERS];
