/**
 * ROLE-SEND-1: the application of its email tests. A fee note with an Issue
 * and reminders, and a job sheet that prints a total made of a rate; both go
 * to a customer whose email address stands in a field the company added, so no
 * role is shown it. Names and amounts are test data only.
 */
import { noteEmail, NOTE_PDF } from './document-email-fixture.js';
import { pdfLayout } from './document-email-changes.js';
import {
  note,
  NOTE,
  openItemAuthored,
  type Authored,
} from './open-item-fixture.js';

export const N = 'northstar.app:';
export const PARTY = `${N}entity.party`;
export const ADDRESS = `${N}field.custom_party_email`;
export const WORK = `${N}entity.custom_work`;
export const work = (local: string) => `${N}field.custom_work_${local}`;
export const WORK_PDF = `${N}template.custom_work_pdf`;
export const VISIT = `${N}entity.custom_visit`;
export const DUE = note('due_date');

const role = (roleKey: string, label: string, of: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: [`${N}permission.custom_${of}_read`],
  },
});
/** The counter does not see the rate; a technician sees only own visits. */
const sendingRoles: readonly unknown[] = [
  role('counter', 'Counter', 'work'),
  role('technician', 'Technician', 'visit'),
  {
    kind: 'declareRoleReads',
    roleKey: 'counter',
    entity: WORK,
    hiddenFields: [work('rate')],
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'technician',
    entity: VISIT,
    hiddenFields: [],
    ownBy: `${N}relation.custom_visit_technician`,
  },
];

export function sendingApplication() {
  const fixture = openItemAuthored({
    counterparty: PARTY,
    extraPatches: [
      {
        kind: 'addField',
        entity: NOTE,
        field: { label: 'Due date', type: 'date' },
      },
      {
        kind: 'addField',
        entity: PARTY,
        field: { label: 'Email', type: 'text' },
      },
      {
        kind: 'addRecordType',
        label: 'Work',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Rate', type: 'decimal', scale: 2 },
          { label: 'Total', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLink',
        entity: WORK,
        label: 'Customer',
        target: PARTY,
        required: false,
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: WORK,
        value: {
          kind: 'derived',
          fieldId: work('total'),
          expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: work('rate') },
            right: { kind: 'decimalLiteral', value: '3' },
          },
        },
      },
      {
        kind: 'declareLifecycle',
        entity: WORK,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      },
      {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      ...['Customer', 'Technician'].map((label) => ({
        kind: 'addLink',
        entity: VISIT,
        label,
        target: PARTY,
        required: false,
      })),
      {
        kind: 'declareLifecycle',
        entity: VISIT,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      },
      ...sendingRoles,
    ],
  });
  const def = fixture.authored;
  const charge = def.openItems.find((i: Authored) => i.entityId === NOTE);
  charge.documentDateFieldId = note('document_date');
  charge.dueDateFieldId = DUE;
  return fixture;
}

export const sendingChange = {
  kind: 'changeSet',
  patches: [
    pdfLayout(
      'custom_fee_note',
      'custom_fee_note_pdf',
      'Fee note PDF',
      'invoice',
      [
        { fieldId: note('name'), label: 'For' },
        { fieldId: note('total'), label: 'Total' },
      ],
      'custom_fee_note_number',
    ),
    // Prints the total and not the rate it is made of.
    pdfLayout(
      'custom_work',
      'custom_work_pdf',
      'Work sheet',
      'quote',
      [{ fieldId: work('total'), label: 'Total' }],
      'custom_work_name',
    ),
    noteEmail({
      address: ADDRESS,
      template: NOTE_PDF,
      remindDays: '7, 14',
      remindSubject: 'Reminder: {number}',
      remindWords:
        'Hello {customer},\n\n{owed} of {number} is still open. It was due on {due}.',
    }),
    pdfLayout(
      'custom_visit',
      'custom_visit_pdf',
      'Visit sheet',
      'quote',
      [{ fieldId: `${N}field.custom_visit_name`, label: 'Visit' }],
      'custom_visit_name',
    ),
    {
      kind: 'declareDocumentEmail',
      entity: VISIT,
      template: `${N}template.custom_visit_pdf`,
      customer: `${N}relation.custom_visit_customer`,
      address: ADDRESS,
      finalAction: `${N}operation.custom_visit_action_finish`,
      stages: [`${N}state.custom_visit_done`],
      subject: 'Visit {number}',
      words: 'Hello {customer},\n\nThe sheet of {number} is attached.',
    },
    {
      kind: 'declareDocumentEmail',
      entity: WORK,
      template: WORK_PDF,
      customer: `${N}relation.custom_work_customer`,
      address: ADDRESS,
      finalAction: `${N}operation.custom_work_action_finish`,
      stages: [`${N}state.custom_work_done`],
      subject: 'Work {number}',
      words: 'Hello {customer},\n\nThe sheet of {number} is attached.',
    },
  ],
};
