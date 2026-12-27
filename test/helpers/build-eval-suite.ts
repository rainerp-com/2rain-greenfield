import { randomUUID } from 'node:crypto';
import { DRAFT_CUSTOMIZATION_TOOL } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { BUILD_CASES, type BuildCase } from '../agent/build-eval-cases.js';

export const NS = 'northstar.app';
export const byId = (id: string): BuildCase => {
  const found = BUILD_CASES.find((c) => c.id === id);
  if (!found) throw new Error(`no case ${id}`);
  return found;
};
export const draft = (input: unknown) => () => ({
  toolCalls: [{ name: DRAFT_CUSTOMIZATION_TOOL, input }],
});

export const leaveFields = [
  { label: 'Employee name', type: 'text' },
  {
    label: 'Leave type',
    type: 'choice',
    options: ['Vacation', 'Sick', 'Unpaid'],
  },
  { label: 'Start date', type: 'date' },
  { label: 'End date', type: 'date' },
  { label: 'Number of days', type: 'number' },
];
export const leave = {
  kind: 'changeSet',
  patches: [
    { kind: 'addRecordType', label: 'Leave request', fields: leaveFields },
    {
      kind: 'declareLifecycle',
      entity: `${NS}:entity.custom_leave_request`,
      initial: 'Requested',
      states: [
        { label: 'Requested', role: 'inProgress' },
        { label: 'Approved', role: 'success' },
        { label: 'Rejected', role: 'blocked' },
      ],
      transitions: [
        { from: 'Requested', to: 'Approved', label: 'Approve' },
        { from: 'Requested', to: 'Rejected', label: 'Reject' },
      ],
    },
  ],
};
export // Deliberately wrong: drops the end date and the lifecycle the request asked
// for. It is a valid change, so it drafts, verifies and activates.
const wrongLeave = {
  kind: 'addRecordType',
  label: 'Leave request',
  fields: leaveFields.filter((field) => field.label !== 'End date'),
};

export const opportunity = (lostLabels: readonly string[]) => {
  const entity = `${NS}:entity.custom_opportunity`;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Opportunity',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text' },
          { label: 'Estimated value', type: 'number' },
          { label: 'Expected close date', type: 'date' },
        ],
      },
      {
        kind: 'addLink',
        entity,
        label: 'Customer',
        target: `${NS}:entity.party`,
      },
      {
        kind: 'declareLifecycle',
        entity,
        initial: 'Lead',
        states: [
          { label: 'Lead', role: 'inProgress' },
          { label: 'Qualified', role: 'inProgress' },
          { label: 'Proposal', role: 'inProgress' },
          { label: 'Won', role: 'success' },
          { label: 'Lost', role: 'blocked' },
        ],
        transitions: [
          { from: 'Lead', to: 'Qualified', label: 'Qualify' },
          { from: 'Qualified', to: 'Proposal', label: 'Send proposal' },
          { from: 'Proposal', to: 'Won', label: 'Mark won' },
          ...['Lead', 'Qualified', 'Proposal'].map((from, index) => ({
            from,
            to: 'Lost',
            label: lostLabels[index]!,
          })),
        ],
      },
    ],
  };
};

export const rentalEntity = `${NS}:entity.custom_rental_contract`;
export const rentalWithBoard = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Rental contract',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Contract number', type: 'text' },
        { label: 'Start date', type: 'date' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: rentalEntity,
      label: 'Contract lines',
      fields: [
        { label: 'Equipment', type: 'text' },
        { label: 'Daily rate', type: 'number' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: rentalEntity,
      initial: 'Quote',
      states: [
        { label: 'Quote', role: 'inProgress' },
        { label: 'On rent', role: 'inProgress' },
        { label: 'Closed', role: 'success' },
      ],
      transitions: [
        { from: 'Quote', to: 'On rent', label: 'Start rental' },
        { from: 'On rent', to: 'Closed', label: 'Close' },
      ],
    },
    {
      kind: 'addBoardViewRevision',
      entity: rentalEntity,
      label: 'Contracts board',
    },
  ],
};

export const createCheck = `${NS}:operation.custom_receipt_check_create`;
const GOODS_RECEIPT = `${NS}:entity.custom_goods_receipt`;
/** Starts when one of the company's own goods receipts is received. */
export function receiptWorkflow() {
  const event = {
    type: 'recordTransitioned',
    eventId: randomUUID(),
    recordTypeId: GOODS_RECEIPT,
    recordId: randomUUID(),
    fromStateId: `${NS}:state.custom_goods_receipt_expected`,
    toStateId: `${NS}:state.custom_goods_receipt_received`,
    legalEntityId: COMPANY,
  };
  const input = {
    recordId: event.eventId,
    legalEntityId: event.legalEntityId,
    values: { [`${NS}:field.custom_receipt_check_name`]: 'Receipt check' },
    relations: {
      [`${NS}:relation.custom_receipt_check_goods_receipt`]: event.recordId,
    },
  };
  return {
    kind: 'saveWorkflow',
    workflow: {
      schemaVersion: 'v6',
      workflowId: 'receipt-check',
      trigger: {
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId: GOODS_RECEIPT,
        toStateId: event.toStateId,
      },
      grants: { operations: [createCheck], queries: [] },
    },
    body: `sdk.operation('${createCheck}', { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { '${NS}:field.custom_receipt_check_name': 'Receipt check' }, relations: { '${NS}:relation.custom_receipt_check_goods_receipt': event.recordId } });`,
    fixtures: [
      {
        event,
        effects: [
          {
            call: { kind: 'operation', id: createCheck, input },
            result: {
              outcome: 'succeeded',
              readBack: { recordId: event.eventId, revision: 1, values: {} },
            },
          },
        ],
      },
    ],
  };
}
