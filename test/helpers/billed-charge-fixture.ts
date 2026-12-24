import {
  BILLABLE,
  billableTypes,
  collectBillable,
} from './billable-fixture.js';

/**
 * BILLED-CHARGE-1 test fixture (rule 17: a test case only, no business word in
 * runtime code). A Job raises one Charge (Qty x Rate, billable once Approved)
 * and its customer's Invoice collects it, beside the Time entries of
 * BILLABLE-SOURCES-1. A Charge can also be moved with values asked at the
 * move ("Adjust"), and by finishing a Visit that links to it. Charge has no
 * rule and no calculation: either would lock its row a second time and hide
 * what the control `bc1-write-does-not-wait-for-issue` takes away.
 */
const NS = 'northstar.app:';
const f = BILLABLE.field;
export const CHARGE = {
  job: `${NS}entity.custom_job`,
  jobClient: `${NS}relation.custom_job_client`,
  charge: `${NS}entity.custom_charge`,
  chargeClient: `${NS}relation.custom_charge_client`,
  chargeJob: `${NS}relation.custom_charge_job`,
  visit: `${NS}entity.custom_visit`,
  visitCharge: `${NS}relation.custom_visit_charge`,
  jobLines: `${NS}entity.custom_job_lines`,
  jobLinesParent: `${NS}relation.custom_job_lines_parent`,
} as const;

const shared = [
  { label: 'Name', type: 'text', required: true },
  { label: 'Currency', type: 'currency', required: true },
  { label: 'Qty', type: 'decimal', scale: 2 },
  { label: 'Rate', type: 'decimal', scale: 2 },
  { label: 'Charged on', type: 'date' },
];

export function chargeTypes() {
  return [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Job',
          companyOwnership: 'entityOwned',
          fields: shared,
        },
        {
          kind: 'addLink',
          entity: CHARGE.job,
          label: 'Client',
          target: BILLABLE.client,
          required: true,
        },
        {
          kind: 'addRecordType',
          label: 'Charge',
          companyOwnership: 'entityOwned',
          fields: [...shared, { label: 'Note', type: 'text' }],
        },
        {
          kind: 'addLink',
          entity: CHARGE.charge,
          label: 'Client',
          target: BILLABLE.client,
          required: true,
        },
        {
          kind: 'addLink',
          entity: CHARGE.charge,
          label: 'Job',
          target: CHARGE.job,
        },
        {
          kind: 'declareLifecycle',
          entity: CHARGE.charge,
          initial: 'Open',
          states: [
            { label: 'Open' },
            { label: 'Approved' },
            { label: 'Checked' },
            { label: 'Filed' },
            { label: 'Stored' },
          ],
          transitions: [
            { label: 'Approve', from: 'Open', to: 'Approved' },
            { label: 'Take back', from: 'Approved', to: 'Open' },
            { label: 'Check', from: 'Approved', to: 'Checked' },
            { label: 'Adjust', from: 'Checked', to: 'Approved' },
            { label: 'File', from: 'Checked', to: 'Filed' },
            { label: 'Store', from: 'Filed', to: 'Stored' },
          ],
        },
        {
          kind: 'requireApproval',
          entity: CHARGE.charge,
          action: 'Adjust',
          argumentFields: [f('charge_rate'), f('charge_note')],
        },
        {
          kind: 'requireApproval',
          entity: CHARGE.charge,
          action: 'Adjust',
          required: false,
        },
        {
          kind: 'addRecordType',
          label: 'Visit',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: CHARGE.visit,
          label: 'Charge',
          target: CHARGE.charge,
        },
        {
          kind: 'declareLifecycle',
          entity: CHARGE.visit,
          initial: 'Planned',
          states: [{ label: 'Planned' }, { label: 'Done' }],
          transitions: [{ label: 'Finish', from: 'Planned', to: 'Done' }],
        },
      ],
    },
    {
      kind: 'addLinkedStep',
      entity: CHARGE.visit,
      action: 'Finish',
      link: CHARGE.visitCharge,
      operation: `${NS}operation.custom_charge_action_take_back`,
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Raise charge',
      source: CHARGE.job,
      target: {
        kind: 'create',
        entity: CHARGE.charge,
        backLink: CHARGE.chargeJob,
        header: [
          ...['name', 'currency', 'qty', 'rate', 'charged_on'].map((name) => ({
            from: f(`job_${name}`),
            to: f(`charge_${name}`),
          })),
          { from: CHARGE.jobClient, to: CHARGE.chargeClient },
        ],
        repeat: 'once',
      },
    },
  ] as const;
}

/** "Collect billable" on the invoice: Time entries and Charges. */
export function collectCharges(): Record<string, unknown> {
  const base = collectBillable() as {
    target: { sources: readonly unknown[] };
  };
  return {
    ...base,
    target: {
      ...base.target,
      sources: [
        base.target.sources[0],
        {
          entity: CHARGE.charge,
          counterparty: CHARGE.chargeClient,
          currency: { fieldId: f('charge_currency') },
          states: [
            BILLABLE.state('charge_approved'),
            BILLABLE.state('charge_checked'),
          ],
          earned: f('charge_charged_on'),
          quantity: { fieldId: f('charge_qty') },
          price: { fieldId: f('charge_rate') },
          roleId: 'northstar.ledger:role.revenue',
          copy: [{ from: f('charge_name'), to: f('invoice_lines_item') }],
        },
      ],
    },
  };
}

/** "Bill lines" on the Job, as Customize's form writes it: without a lock. */
const jobLines = () => [
  {
    kind: 'addLineTable',
    entity: CHARGE.job,
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      { label: 'Done on', type: 'date' },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill lines',
    source: CHARGE.job,
    target: {
      kind: 'bill',
      document: BILLABLE.invoice,
      counterparty: CHARGE.jobClient,
      currency: { fieldId: f('job_currency') },
      lines: {
        kind: 'relation',
        relation: CHARGE.jobLinesParent,
        amount: f('job_lines_amount'),
        role: { roleId: 'northstar.ledger:role.revenue' },
        copy: [{ from: f('job_lines_item'), to: f('invoice_lines_item') }],
      },
      earned: { kind: 'field', fieldId: f('job_lines_done_on') },
    },
  },
];

export const chargeChanges = () => [
  ...billableTypes(),
  ...chargeTypes(),
  ...jobLines(),
  collectCharges(),
];
