/**
 * App 1 (rental business) authored as a tenant on main. rent_soft is the test
 * case only; every block named here is a general one (charter rule 17).
 * Layer A = Customize patches; layer B = definition-only edits.
 */
import {
  BILLING_QUOTE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
} from '../../../packages/canonical-model/src/billing.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../../packages/canonical-model/src/index.js';
import { NS, ref, type Json, type Step } from './lib.js';

const E = (l: string) => `${NS}:entity.custom_${l}`;
const F = (l: string) => `${NS}:field.custom_${l}`;
const R = (l: string) => `${NS}:relation.custom_${l}`;
const O = (l: string) => `${NS}:operation.custom_${l}`;
const Q = (l: string) => `${NS}:query.custom_${l}`;
const P = (l: string) => `${NS}:permission.custom_${l}`;
const S = (l: string) => `${NS}:state.custom_${l}`;
const PARTY = `${NS}:entity.party`;
const ITEM = `${NS}:entity.item`;
const LOCATION = `${NS}:entity.location`;
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const qty = (label: string, unit: string, scale = 2) => ({ label, type: 'quantity', unit, scale });

const CONTRACT = E('rental_contract');
const LINES = E('rental_contract_lines');
const UNIT = E('equipment_unit');
const SITE = E('job_site');
const INVOICE = E('rental_invoice');
const RECEIPT = E('customer_receipt');
const APPLICATION = E('receipt_application');
const WORK_ORDER = E('work_order');

const capabilityRequirement = (capabilityId: string, effects = ['recordMutation']) => ({
  capabilityId,
  capabilityVersion: 1,
  declaredEffects: effects,
  kind: 'capabilityRequirement',
  requiredProjections: ['storage', 'policy', 'query', 'operation', 'surface', 'agent', 'reporting', 'verification'],
  schemaVersion: 'v6',
  supportStatus: 'supported',
});
const find = (a: Json, key: string, idKey: string, id: string) => {
  const hit = a[key].find((x: Json) => x[idKey] === id);
  if (!hit) throw new Error(`missing ${key} ${id}`);
  return hit;
};

// ---------------------------------------------------------------- layer A
export const rentalSteps: Step[] = [
  {
    id: 'R1a',
    title: 'Customer: tax exemption, billing preferences on the shared party',
    patches: [
      { kind: 'addField', entity: PARTY, field: { label: 'Tax exempt', type: 'yesNo' }, screens: 'record' },
      { kind: 'addField', entity: PARTY, field: { label: 'Tax exemption number', type: 'text' }, screens: 'record' },
      { kind: 'addField', entity: PARTY, field: { label: 'Billing timing', type: 'choice', options: ['Arrears', 'Advance'] }, screens: 'record' },
    ],
  },
  {
    id: 'R1a2',
    title: 'Customer: a decimal (damage waiver percent) on the built-in party',
    patches: [
      { kind: 'addField', entity: PARTY, field: { label: 'Damage waiver percent', type: 'decimal', scale: 2 }, screens: 'record' },
    ],
  },
  {
    id: 'R1b',
    title: 'Job site: own record with address, linked to the customer',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Job site', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Access notes', type: 'longText' }] },
          { kind: 'addLink', entity: SITE, label: 'Customer', target: PARTY, required: true },
          { kind: 'addAddressField', schemaVersion: 'v6', entity: SITE, fieldId: F('job_site_address'), label: 'Site address', required: true },
        ],
      },
    ],
  },
  {
    id: 'R2a',
    title: 'Equipment type = catalog item, plus rental attributes',
    patches: [
      { kind: 'addField', entity: ITEM, field: { label: 'Rentable', type: 'yesNo' }, screens: 'record' },
      { kind: 'addField', entity: ITEM, field: { label: 'Damage waiver percent', type: 'decimal', scale: 2 }, screens: 'record' },
    ],
  },
  {
    id: 'R2b',
    title: 'Equipment unit: serial, meter, condition, home yard, status lifecycle',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType', label: 'Equipment unit', companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Serial number', type: 'text' },
              qty('Hour meter', 'h', 1),
              { label: 'Condition', type: 'choice', options: ['Good', 'Damaged', 'Lost'] },
            ],
          },
          { kind: 'addLink', entity: UNIT, label: 'Equipment type', target: ITEM, required: true },
          { kind: 'addLink', entity: UNIT, label: 'Home yard', target: LOCATION },
          {
            kind: 'declareLifecycle', entity: UNIT, initial: 'Available',
            states: [{ label: 'Available', role: 'success' }, { label: 'On rent', role: 'inProgress' }, { label: 'Awaiting inspection', role: 'attention' }, { label: 'In repair', role: 'blocked' }, { label: 'Retired' }],
            transitions: [
              { label: 'Send out', from: 'Available', to: 'On rent' },
              { label: 'Receive back', from: 'On rent', to: 'Awaiting inspection' },
              { label: 'Pass inspection', from: 'Awaiting inspection', to: 'Available' },
              { label: 'Send to repair', from: 'Awaiting inspection', to: 'In repair' },
              { label: 'Finish repair', from: 'In repair', to: 'Available' },
              { label: 'Retire', from: 'Available', to: 'Retired' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'R3a',
    title: 'Rental contract: header, customer, site, 8-state lifecycle, lines with unit links',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType', label: 'Rental contract', companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
              { label: 'Number', type: 'text' },
              { label: 'Customer PO', type: 'text' },
              { label: 'Fulfilment', type: 'choice', options: ['Delivery', 'Pickup'] },
              { label: 'Agreed start', type: 'date' },
              { label: 'Agreed end', type: 'date' },
            ],
          },
          { kind: 'addLink', entity: CONTRACT, label: 'Customer', target: PARTY, required: true },
          { kind: 'addLink', entity: CONTRACT, label: 'Job site', target: SITE },
          {
            kind: 'declareLifecycle', entity: CONTRACT, initial: 'Quote',
            states: [
              { label: 'Quote' }, { label: 'Reservation', role: 'inProgress' }, { label: 'On rent', role: 'inProgress' },
              { label: 'Off rent', role: 'attention' }, { label: 'Back in yard' }, { label: 'Closed', role: 'success' },
              { label: 'Cancelled', role: 'blocked' }, { label: 'Rejected', role: 'blocked' },
            ],
            transitions: [
              { label: 'Reserve', from: 'Quote', to: 'Reservation' },
              { label: 'Reject quote', from: 'Quote', to: 'Rejected' },
              { label: 'Send out', from: 'Reservation', to: 'On rent' },
              { label: 'Cancel reservation', from: 'Reservation', to: 'Cancelled' },
              { label: 'Call off', from: 'On rent', to: 'Off rent' },
              { label: 'Receive in yard', from: 'Off rent', to: 'Back in yard' },
              { label: 'Close', from: 'Back in yard', to: 'Closed' },
              { label: 'Reopen', from: 'Closed', to: 'Back in yard' },
            ],
          },
          {
            kind: 'addLineTable', entity: CONTRACT, label: 'Lines',
            fields: [
              { label: 'Description', type: 'text' },
              qty('Quantity', 'each', 0),
              { label: 'Rate basis', type: 'choice', options: ['Day', 'Week', 'Four weeks', 'Month'] },
              { label: 'Rate', ...money },
              { label: 'Discount', type: 'decimal', scale: 2 },
              qty('Hours out', 'h', 1),
              qty('Hours in', 'h', 1),
              { label: 'Fuel out eighths', type: 'number' },
              { label: 'Fuel in eighths', type: 'number' },
              { label: 'Start', type: 'date' },
              { label: 'End', type: 'date' },
              { label: 'Amount', ...money },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'R3b',
    title: 'Contract line links to equipment type and assigned unit (links FROM a line table)',
    patches: [
      { kind: 'addLink', entity: LINES, label: 'Equipment type', target: ITEM, required: true },
    ],
  },
  {
    id: 'R3c',
    title: 'Contract line link to the assigned unit, in the same change set as a new record type',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Unit assignment', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
          { kind: 'addLink', entity: E('unit_assignment'), label: 'Unit', target: UNIT, required: true },
          { kind: 'addLink', entity: E('unit_assignment'), label: 'Contract', target: CONTRACT, required: true },
        ],
      },
    ],
  },
  {
    id: 'R3d',
    title: 'A ninth contract status (portal request / request rejected)',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Nine state probe', fields: [{ label: 'Name', type: 'text' }] },
          {
            kind: 'declareLifecycle', entity: E('nine_state_probe'), initial: 'Requested',
            states: ['Requested', 'Request rejected', 'Quote', 'Rejected', 'Reservation', 'On rent', 'Off rent', 'Back in yard', 'Closed'].map((label) => ({ label })),
            transitions: [{ label: 'Accept request', from: 'Requested', to: 'Quote' }],
          },
        ],
      },
    ],
  },
  {
    id: 'R3e',
    title: 'Per-line lifecycle (each line goes out and comes back on its own)',
    patches: [
      {
        kind: 'declareLifecycle', entity: LINES, initial: 'Booked',
        states: [{ label: 'Booked' }, { label: 'Out' }, { label: 'Returned' }],
        transitions: [{ label: 'Deliver', from: 'Booked', to: 'Out' }, { label: 'Return', from: 'Out', to: 'Returned' }],
      },
    ],
  },
  {
    id: 'R3f',
    title: 'Contract date-times (agreed start/end with time of day, company calendar zone)',
    patches: [
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: CONTRACT }, fieldId: F('rental_contract_starts_at'), label: 'Starts at', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: CONTRACT }, fieldId: F('rental_contract_ends_at'), label: 'Ends at', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'addField', entity: CONTRACT, field: { label: 'Customer code', type: 'text', required: true }, screens: 'record' },
    ],
  },
  {
    id: 'R3g',
    title: 'Per-line date-times (each line its own start/end instant)',
    patches: [
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: LINES }, fieldId: F('rental_contract_lines_starts_at'), label: 'Line starts at', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
    ],
  },
  {
    id: 'R3h',
    title: 'A later fifth unit status (lifecycle edited after publish)',
    patches: [
      {
        kind: 'declareLifecycle', entity: UNIT, initial: 'Available',
        states: [{ label: 'Available' }, { label: 'Soft down' }],
        transitions: [{ label: 'Flag soft down', from: 'Available', to: 'Soft down' }],
      },
    ],
  },
  {
    id: 'R4a',
    title: 'Rate plan (day/week/4-week/month, 28-day ladder cap, delivery fee, hour-meter overrun)',
    patches: [
      {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: {
          schemaVersion: 'v6', id: 'equipment_rental', version: '1', currency: 'CAD', serviceUnit: 'each',
          schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
          pricingWindow: 'fourWeek',
          slots: [
            ...['daily', 'weekly', 'four_weekly', 'delivery_fee', 'overrun_rate'].map((id) => ({ kind: 'money', id, currency: 'CAD', scale: 2 })),
            ...['allow_day', 'allow_week', 'allow_four_week'].map((id) => ({ kind: 'quantity', id, unit: 'h', scale: 1 })),
          ],
          components: [
            { id: 'rent', kind: 'time', base: 'serviceInterval', stage: 'beforeMinimum', taxClassification: 'standard', rates: { day: 'daily', week: 'weekly', fourWeek: 'four_weekly' }, minimumDuration: { period: 'day', count: 1 }, combination: { rule: 'ladder', capAtNextTier: true } },
            { id: 'delivery', kind: 'fixed', base: 'enrollment', stage: 'afterCapBeforeTax', taxClassification: 'standard', amount: 'delivery_fee', occurrence: { kind: 'oneOff', at: 'serviceStart' } },
            { id: 'overrun', kind: 'meter', stage: 'afterCapBeforeTax', taxClassification: 'standard', streamId: 'hour_meter', unit: 'h', overageRate: 'overrun_rate', allowanceBasis: { kind: 'perBilledPeriod', timeComponent: 'rent', quantities: { day: 'allow_day', week: 'allow_week', fourWeek: 'allow_four_week' } } },
          ],
        },
      },
    ],
  },
  {
    id: 'R4b',
    title: 'Rent billed in advance (time component with advance timing)',
    patches: [
      {
        kind: 'addRatePlanVersion', schemaVersion: 'v6',
        ratePlan: {
          schemaVersion: 'v6', id: 'equipment_rental_advance', version: '1', currency: 'CAD', serviceUnit: 'each',
          schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
          slots: [{ kind: 'money', id: 'monthly', currency: 'CAD', scale: 2 }],
          components: [{ id: 'rent', kind: 'time', base: 'serviceInterval', stage: 'beforeMinimum', taxClassification: 'standard', rates: { month: 'monthly' }, timing: { when: 'advance' } }],
        },
      },
    ],
  },
  {
    id: 'R4c',
    title: 'Damage waiver / environmental fee as a percent of billed rent',
    patches: [
      {
        kind: 'addRatePlanVersion', schemaVersion: 'v6',
        ratePlan: {
          schemaVersion: 'v6', id: 'equipment_rental_waiver', version: '1', currency: 'CAD', serviceUnit: 'each',
          schedule: { kind: 'onServiceEnd' },
          slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }, { kind: 'quantity', id: 'waiver_pct', unit: 'percent', scale: 2 }],
          components: [
            { id: 'rent', kind: 'time', base: 'serviceInterval', stage: 'beforeMinimum', taxClassification: 'standard', rates: { day: 'daily' } },
            { id: 'waiver', kind: 'percentage', of: ['rent'], stage: 'afterCapBeforeTax', taxClassification: 'standard', percent: 'waiver_pct' },
          ],
        },
      },
    ],
  },
  {
    id: 'R5a',
    title: 'Rental invoice (debit open item with lines), receipt (credit), application',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType', label: 'Rental invoice', companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
              { label: 'Number', type: 'text' },
              { label: 'Document date', type: 'date' },
              { label: 'Period start', type: 'date' },
              { label: 'Period end', type: 'date' },
              ...['Subtotal', 'Tax', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money })),
            ],
          },
          {
            kind: 'declareLifecycle', entity: INVOICE, initial: 'Draft',
            states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
            transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }],
          },
          {
            kind: 'addLineTable', entity: INVOICE, label: 'Lines',
            fields: [
              { label: 'Description', type: 'text' },
              { label: 'Quantity', type: 'decimal', scale: 4 },
              { label: 'Unit price', ...money },
              { label: 'Tax code', type: 'text' },
              { label: 'Tax', ...money },
              { label: 'Amount', ...money },
            ],
          },
          { kind: 'addLink', entity: INVOICE, label: 'Customer', target: PARTY, required: true },
          { kind: 'addLink', entity: INVOICE, label: 'Contract', target: CONTRACT },
        ],
      },
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType', label: 'Customer receipt', companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
              { label: 'Number', type: 'text' },
              { label: 'Amount', ...money },
              ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money })),
            ],
          },
          {
            kind: 'declareLifecycle', entity: RECEIPT, initial: 'Draft',
            states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
            transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }],
          },
          { kind: 'addLink', entity: RECEIPT, label: 'Customer', target: PARTY, required: true },
        ],
      },
      {
        kind: 'changeSet',
        patches: [
          { kind: 'addRecordType', label: 'Receipt application', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, { label: 'Amount', type: 'decimal', scale: 2 }] },
          { kind: 'addLink', entity: APPLICATION, label: 'Receipt', target: RECEIPT, required: true },
          { kind: 'addLink', entity: APPLICATION, label: 'Invoice', target: INVOICE, required: true },
        ],
      },
    ],
  },
  {
    id: 'R5b',
    title: 'Line validation: discount 0..100 (Customize addValidation)',
    patches: [
      {
        kind: 'addValidation',
        rule: {
          kind: 'validationRule', schemaVersion: 'v6',
          ruleId: `${NS}:rule.custom_rental_contract_lines_discount_range`,
          targetId: LINES,
          boundOperationIds: [O('rental_contract_lines_create'), O('rental_contract_lines_update')],
          trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
          absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
          effect: 'refuse', existingRecords: 'grandfather',
          message: 'Use a discount from 0 to 100.',
          fieldAnchors: [F('rental_contract_lines_discount')],
          predicate: {
            kind: 'all', schemaVersion: 'v6',
            terms: [
              { kind: 'comparison', schemaVersion: 'v6', operator: 'greaterThanOrEqual', left: { kind: 'field', schemaVersion: 'v6', fieldId: F('rental_contract_lines_discount'), select: 'value' }, right: { kind: 'literal', schemaVersion: 'v6', scalar: { kind: 'decimal', value: '0', precision: 18, scale: 2, currency: null, unit: null } } },
              { kind: 'comparison', schemaVersion: 'v6', operator: 'lessThanOrEqual', left: { kind: 'field', schemaVersion: 'v6', fieldId: F('rental_contract_lines_discount'), select: 'value' }, right: { kind: 'literal', schemaVersion: 'v6', scalar: { kind: 'decimal', value: '100', precision: 18, scale: 2, currency: null, unit: null } } },
            ],
          },
        },
      },
    ],
  },
  {
    id: 'R6a',
    title: 'Repair work order after return: lifecycle, parts/labour lines, unit link',
    patches: [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType', label: 'Work order', companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
              { label: 'Problem', type: 'longText' },
              { label: 'Bill to customer', type: 'yesNo' },
              { label: 'Total', ...money },
            ],
          },
          {
            kind: 'declareLifecycle', entity: WORK_ORDER, initial: 'Open',
            states: [{ label: 'Open' }, { label: 'In progress', role: 'inProgress' }, { label: 'Completed', role: 'success' }, { label: 'Cancelled', role: 'blocked' }],
            transitions: [
              { label: 'Start work', from: 'Open', to: 'In progress' },
              { label: 'Complete', from: 'In progress', to: 'Completed' },
              { label: 'Cancel', from: 'Open', to: 'Cancelled' },
            ],
          },
          {
            kind: 'addLineTable', entity: WORK_ORDER, label: 'Parts and labour',
            fields: [
              { label: 'Description', type: 'text' },
              { label: 'Kind', type: 'choice', options: ['Part', 'Labour'] },
              { label: 'Quantity', type: 'decimal', scale: 2 },
              { label: 'Unit cost', ...money },
              { label: 'Amount', ...money },
            ],
          },
          { kind: 'addLink', entity: WORK_ORDER, label: 'Unit', target: UNIT, required: true },
          { kind: 'addLink', entity: WORK_ORDER, label: 'Contract', target: CONTRACT },
        ],
      },
    ],
  },
  {
    id: 'R6b',
    title: 'Workflow: contract reaches Back in yard -> open a work order per returned unit',
    patches: [
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6', workflowId: 'open-return-inspection',
          trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: CONTRACT, toStateId: S('rental_contract_back_in_yard') },
          bodyDigest: 'a'.repeat(64),
          grants: { operations: [O('work_order_create')], queries: [Q('rental_contract_get'), Q('unit_assignment_list')] },
        },
      },
    ],
  },
  {
    id: 'R6c',
    title: 'Workflow: work order Completed -> unit back to Available',
    patches: [
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6', workflowId: 'release-unit-after-repair',
          trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: WORK_ORDER, toStateId: S('work_order_completed') },
          bodyDigest: 'b'.repeat(64),
          grants: { operations: [O('equipment_unit_action_finish_repair')], queries: [Q('work_order_get')] },
        },
      },
    ],
  },
  {
    id: 'R6d',
    title: 'Workflow on an engine fact: a unit is returned (booking return) -> unit Awaiting inspection',
    patches: [
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6', workflowId: 'unit-returned',
          trigger: { kind: 'engineFact', triggerVersion: 'v1', fact: 'booking.returned', recordTypeId: LINES },
          bodyDigest: 'c'.repeat(64),
          grants: { operations: [O('equipment_unit_action_receive_back')], queries: [Q('rental_contract_lines_get')] },
        },
      },
    ],
  },
  {
    id: 'R6e',
    title: 'Workflow on a date: each billing period end -> run the period billing',
    patches: [
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6', workflowId: 'period-billing-run',
          trigger: { kind: 'dateReached', triggerVersion: 'v1', recordTypeId: CONTRACT, fieldId: F('rental_contract_agreed_end') },
          bodyDigest: 'd'.repeat(64),
          grants: { operations: [O('rental_invoice_create')], queries: [Q('rental_contract_get')] },
        },
      },
    ],
  },
];

// ---------------------------------------------------------------- layer B
const bookingBinding = (operation: string, extra: Json = {}) => ({
  bindingVersion: 'booking.commitment/v1',
  declarationRevision: `${NS}:revision.rental_line`,
  slotRevision: `${NS}:revision.equipment_unit`,
  slotId: `${NS}:slot.equipment_time`,
  ownerEntity: LINES,
  resourceEntity: UNIT,
  ownerReadPermission: P('rental_contract_lines_read'),
  resourceReadPermission: P('equipment_unit_read'),
  operation,
  kind: 'unit',
  fulfilmentMode: 'tracked',
  unit: 'each',
  scale: 0,
  maxBackdateDays: 1,
  holdSeconds: 900,
  ...extra,
});

function addBooking(a: Json) {
  const template = find(a, 'operations', 'operationId', O('rental_contract_lines_update'));
  const steward = P('rental_line_booking_steward');
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P('rental_contract_lines_update')), permissionId: steward, action: 'transition' });
  const op = (verb: string, booking: Json) => ({
    ...template,
    operationId: O(`rental_contract_lines_${verb}`),
    label: undefined,
    confirmation: verb === 'hold' ? template.confirmation : 'humanRequired',
    precondition: { kind: 'booleanPredicate', schemaVersion: 'v6', value: true },
    effect: { kind: 'registeredCapabilityEffect', schemaVersion: 'v6', capability: ref('capabilityReference', BOOKING_CAPABILITY) },
    booking,
  });
  for (const verb of ['hold', 'confirm', 'cancel']) a.operations.push(op(verb, bookingBinding(verb)));
  for (const verb of ['start', 'return'])
    a.operations.push(op(verb, bookingBinding(verb, { bindingVersion: 'booking.fulfilment/v1', stewardPermission: steward, maxCorrectionAgeDays: 90 })));
  for (const o of a.operations) if (o.label === undefined) delete o.label;
  a.capabilityRequirements.push(capabilityRequirement(BOOKING_CAPABILITY, ['appendFact']));
}

function addUsageQuery(a: Json) {
  const get = find(a, 'queries', 'queryId', Q('rental_contract_lines_get'));
  const usagePermission = P('rental_line_usage');
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P('rental_contract_lines_read')), permissionId: usagePermission });
  a.queries.push({
    ...get,
    queryId: Q('rental_contract_lines_usage'),
    tier: 'q2',
    permission: ref('permissionReference', usagePermission),
    selections: get.selections.map((s: Json, i: number) => ({ ...s, selectionId: `${NS}:selection.custom_rental_line_usage_${i}` })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_USAGE_CAPABILITY),
      binding: BOOKING_USAGE_BINDING,
      queries: { owner: ref('queryReference', Q('rental_contract_lines_get')) },
      resultFields: { usage: `${NS}:metric.rental_line_usage` },
    },
  });
  a.capabilityRequirements.push(capabilityRequirement(BOOKING_USAGE_CAPABILITY, ['read']));
}

/** Billing bound to the contract LINE (one enrollment per rented unit). */
function bindBilling(a: Json, billedOn: 'line' | 'header' | 'workaround' | 'raw' | 'lineAll' | 'rawLink') {
  if (billedOn === 'rawLink') {
    bindBilling(a, 'raw');
    a.billingPlans.find((p: Json) => p.id === 'equipment_rental').bindings.agreedInterval.customerFieldId = R('rental_contract_customer');
    return;
  }
  if (billedOn === 'lineAll') {
    // Every workaround on the LINE itself: a required text customer code, a
    // currency and two raw instants copied onto the line, no meter.
    bindBilling(a, 'line');
    const plan = a.billingPlans.find((p: Json) => p.id === 'equipment_rental');
    plan.components = plan.components.filter((c: Json) => c.kind !== 'meter');
    plan.slots = plan.slots.filter((s: Json) => !['overrun_rate', 'allow_day', 'allow_week', 'allow_four_week'].includes(s.id));
    const get = find(a, 'queries', 'queryId', Q('rental_contract_lines_get'));
    const copies: [string, string][] = [['rental_contract_customer_code', 'rental_contract_lines_customer_code'], ['rental_contract_currency', 'rental_contract_lines_currency'], ['rental_contract_starts_at', 'rental_contract_lines_starts_at'], ['rental_contract_ends_at', 'rental_contract_lines_ends_at']];
    copies.forEach(([from, to], i) => {
      a.fields.push({ ...find(a, 'fields', 'fieldId', F(from)), fieldId: F(to), entity: ref('entityReference', LINES), orderKey: 9100 + i, label: `Line ${to.split('_').slice(-2).join(' ')}` });
      get.selections.push({ ...get.selections[0], field: ref('fieldReference', F(to)), selectionId: `${NS}:selection.custom_rental_line_get_${i}`, orderKey: 9100 + i });
      find(a, 'queries', 'queryId', Q('rental_billing_quote')).selections.push({ ...get.selections[0], field: ref('fieldReference', F(to)), selectionId: `${NS}:selection.custom_rental_line_quote_${i}`, orderKey: 9100 + i });
    });
    Object.assign(plan.bindings.agreedInterval, { customerFieldId: F('rental_contract_lines_customer_code'), currencyFieldId: F('rental_contract_lines_currency'), startFieldId: F('rental_contract_lines_starts_at'), endFieldId: F('rental_contract_lines_ends_at') });
    return;
  }
  if (billedOn === 'raw') {
    bindBilling(a, 'workaround');
    // Definition-only: make the two instants raw (not ADR-0087 logical fields).
    a.dateTimeFields = (a.dateTimeFields ?? []).filter((d: Json) => ![F('rental_contract_starts_at'), F('rental_contract_ends_at')].includes(d.fieldId));
    if (!a.dateTimeFields.length) delete a.dateTimeFields;
    return;
  }
  if (billedOn === 'workaround') {
    bindBilling(a, 'header');
    const plan = a.billingPlans.find((p: Json) => p.id === 'equipment_rental');
    plan.components = plan.components.filter((c: Json) => c.kind !== 'meter');
    plan.slots = plan.slots.filter((s: Json) => !['overrun_rate', 'allow_day', 'allow_week', 'allow_four_week'].includes(s.id));
    Object.assign(plan.bindings.agreedInterval, { customerFieldId: F('rental_contract_customer_code'), startFieldId: F('rental_contract_starts_at'), endFieldId: F('rental_contract_ends_at') });
    return;
  }
  const owner = billedOn === 'line' ? 'rental_contract_lines' : 'rental_contract';
  const ownerEntity = billedOn === 'line' ? LINES : CONTRACT;
  const plan = a.billingPlans.find((p: Json) => p.id === 'equipment_rental');
  const get = find(a, 'queries', 'queryId', Q(`${owner}_get`));
  const update = find(a, 'operations', 'operationId', O(`${owner}_update`));
  const readP = P('rental_billing_quote');
  const publishP = P('rental_billing_publish');
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P(`${owner}_read`)), permissionId: readP });
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P(`${owner}_update`)), permissionId: publishP });
  a.fields.push({ ...find(a, 'fields', 'fieldId', F(`${owner === 'rental_contract' ? 'rental_contract_customer_po' : 'rental_contract_lines_description'}`)), fieldId: F(`${owner}_billing_proposal`), label: 'Billing proposal', orderKey: 9000 });
  get.selections.push({ ...get.selections[0], field: ref('fieldReference', F(`${owner}_billing_proposal`)), selectionId: `${NS}:selection.custom_${owner}_get_billing_proposal`, orderKey: 9000 });
  a.queries.push({
    ...get,
    queryId: Q('rental_billing_quote'),
    permission: ref('permissionReference', readP),
    selections: get.selections.map((s: Json, i: number) => ({ ...s, selectionId: `${NS}:selection.custom_rental_billing_quote_${i}` })),
    readModel: {
      capability: ref('capabilityReference', BILLING_QUOTE_CAPABILITY),
      binding: 'northstar.billing:read_model.quote',
      queries: { evidence: ref('queryReference', Q(`${owner}_get`)) },
      resultFields: { explanation: `${NS}:metric.rental_billing_explanation` },
    },
  });
  for (const verb of ['publish', 'override', 'assign'])
    a.operations.push({
      ...update,
      operationId: O(`rental_billing_${verb}`),
      permission: ref('permissionReference', publishP),
      readBack: ref('queryReference', Q(`${owner}_get`)),
      effect: { kind: 'registeredCapabilityEffect', schemaVersion: 'v6', capability: ref('capabilityReference', BILLING_TERMS_CAPABILITY) },
    });
  // A custom record's customer is a LINK (relation), and the line's
  // currency/customer live on the header; billing's agreedInterval names FIELDS
  // on the billed record.
  plan.bindings = {
    quoteQueryId: Q('rental_billing_quote'),
    evidenceQueryId: Q(`${owner}_get`),
    agreedInterval: {
      customerFieldId: billedOn === 'line' ? R('rental_contract_customer') : R('rental_contract_customer'),
      currencyFieldId: F('rental_contract_currency'),
      startFieldId: billedOn === 'line' ? F('rental_contract_lines_start') : F('rental_contract_agreed_start'),
      endFieldId: billedOn === 'line' ? F('rental_contract_lines_end') : F('rental_contract_agreed_end'),
      zone: 'America/Edmonton',
    },
    arrearsSource: { kind: 'agreedInterval' },
    termsQueryId: Q(`${owner}_get`),
    termsFieldId: F(`${owner}_billing_proposal`),
    publishOperationId: O('rental_billing_publish'),
    overrideOperationId: O('rental_billing_override'),
    assignmentOperationId: O('rental_billing_assign'),
  };
  void ownerEntity;
  a.capabilityRequirements.push(capabilityRequirement(BILLING_TERMS_CAPABILITY));
  a.capabilityRequirements.push(capabilityRequirement(BILLING_QUOTE_CAPABILITY, ['read']));
}

const openItem = (local: string, side: 'debit' | 'credit', amount: Json) => ({
  schemaVersion: 'v6',
  entityId: E(local),
  direction: 'receivable',
  side,
  counterpartyRelationId: R(`${local}_customer`),
  currencyFieldId: F(`${local}_currency`),
  numberFieldId: F(`${local}_number`),
  subtotalFieldId: F(`${local}_subtotal`),
  totalFieldId: F(`${local}_total`),
  appliedFieldId: F(`${local}_applied`),
  balanceFieldId: F(`${local}_balance`),
  ...amount,
  states: {
    machineId: `${NS}:machine.custom_${local}`,
    draft: S(`${local}_draft`),
    open: S(`${local}_open`),
    partiallySettled: S(`${local}_partially_settled`),
    settled: S(`${local}_settled`),
    void: S(`${local}_void`),
  },
  issue: { operationId: O(`${local}_action_issue`), transitionId: `${NS}:transition.custom_${local}_issue` },
});

function addOpenItems(a: Json) {
  const draftOnly = (local: string) => ({
    field: ref('fieldReference', `${NS}:derived_state_field.machine.custom_${local}`),
    kind: 'fieldComparisonPredicate', operator: 'equals', schemaVersion: 'v6',
    value: { kind: 'textValue', schemaVersion: 'v6', value: S(`${local}_draft`) },
  });
  const prefix: Json = { rental_invoice: 'INV', customer_receipt: 'PAY' };
  for (const local of ['rental_invoice', 'customer_receipt']) {
    find(a, 'fields', 'fieldId', F(`${local}_number`)).numbering = {
      kind: 'documentSequence', sequenceId: `${NS}:sequence.custom_${local}_number`, prefix: prefix[local],
      minimumDigits: 6, start: 1, assignOn: { transitionId: `${NS}:transition.custom_${local}_issue` }, scope: 'legalEntity',
    };
    for (const verb of ['update', 'archive', 'restore']) find(a, 'operations', 'operationId', O(`${local}_${verb}`)).precondition = draftOnly(local);
    const issue = find(a, 'operations', 'operationId', O(`${local}_action_issue`));
    issue.effect = { capability: ref('capabilityReference', OPEN_ITEM_ISSUE_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
    issue.tier = 'o1';
    issue.confirmation = 'humanRequired';
    delete issue.precondition;
  }
  const written = new Set(['rental_invoice', 'customer_receipt'].flatMap((l) => ['number', 'subtotal', 'total', 'applied', 'balance'].map((r) => F(`${l}_${r}`))));
  for (const s of a.surfaces) {
    const ed = s.documentEditor;
    if (!ed) continue;
    for (const k of ['headerFields', 'lineFields', 'createValues']) if (Array.isArray(ed[k])) ed[k] = ed[k].filter((e: Json) => !written.has(e.fieldId));
  }
  find(a, 'fields', 'fieldId', F('receipt_application_name')).presence = 'optional';
  const generic = ['update', 'archive', 'restore'].map((v) => O(`receipt_application_${v}`));
  a.operations = a.operations.filter((o: Json) => !generic.includes(o.operationId));
  const apply = find(a, 'operations', 'operationId', O('receipt_application_create'));
  apply.effect = { capability: ref('capabilityReference', OPEN_ITEM_APPLY_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
  apply.tier = 'o1';
  apply.confirmation = 'humanRequired';
  delete apply.precondition;
  a.capabilityRequirements.push(capabilityRequirement(OPEN_ITEM_ISSUE_CAPABILITY), capabilityRequirement(OPEN_ITEM_APPLY_CAPABILITY));
  a.createOnlyFields = [...(a.createOnlyFields ?? []),
    { schemaVersion: 'v6', fieldId: F('rental_invoice_currency'), entityId: INVOICE },
    { schemaVersion: 'v6', fieldId: F('customer_receipt_currency'), entityId: RECEIPT }];
  a.openItems = [
    openItem('rental_invoice', 'debit', { lines: { relationId: R('rental_invoice_lines_parent'), amountFieldId: F('rental_invoice_lines_amount') } }),
    openItem('customer_receipt', 'credit', { amountFieldId: F('customer_receipt_amount') }),
  ];
  a.openItemApplications = [{ schemaVersion: 'v6', entityId: APPLICATION, sourceRelationId: R('receipt_application_receipt'), targetRelationId: R('receipt_application_invoice'), amountFieldId: F('receipt_application_amount'), applyOperationId: O('receipt_application_create') }];
}

const arith = (operator: string, left: Json, right: Json) => ({ kind: 'arithmetic', operator, left, right });
const fld = (fieldId: string) => ({ kind: 'field', fieldId });

export const rentalEdits: Step[] = [
  {
    id: 'B1',
    title: 'Contract line amount derived (qty x rate x (1 - discount%)) and header total rolled up',
    edit: (a) => {
      a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('rental_contract_currency'), entityId: CONTRACT }];
      a.derivedDecimals = [...(a.derivedDecimals ?? []), {
        schemaVersion: 'v6', fieldId: F('rental_contract_lines_amount'), entityId: LINES,
        expression: arith('multiply', arith('multiply', fld(F('rental_contract_lines_quantity')), fld(F('rental_contract_lines_rate'))),
          arith('subtract', { kind: 'decimalLiteral', value: '1' }, arith('multiply', fld(F('rental_contract_lines_discount')), { kind: 'decimalLiteral', value: '0.01' }))),
        rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F('rental_contract_lines_discount'), value: '0' }],
      }];
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('rental_contract_total'), entityId: CONTRACT, label: 'Total', relationId: R('rental_contract_lines_parent'), operator: 'sum', aggregandFieldId: F('rental_contract_lines_amount'), maximumLines: 1000, materialize: 'onRead' }];
    },
  },
  { id: 'B2', title: 'Booking: hold/confirm/cancel/start/return a unit for a contract line', edit: addBooking },
  { id: 'B3', title: 'Booking usage read model on the contract line', edit: addUsageQuery },
  { id: 'B4', title: 'Billing plan bound to the contract LINE (agreed interval)', edit: (a) => bindBilling(a, 'line') },
  { id: 'B4h', title: 'Billing plan bound to the contract HEADER (agreed interval)', edit: (a) => bindBilling(a, 'header') },
  { id: 'B4w', title: 'Billing on the header with a TEXT customer code, date-time start/end, no meter', edit: (a) => bindBilling(a, 'workaround') },
  { id: 'B4r', title: 'As B4w, but the instants are raw (not logical dateTime) fields', edit: (a) => bindBilling(a, 'raw'), probeOnly: true },
  { id: 'B4k', title: 'As B4r, but the customer is the Customer LINK (isolates the link clause)', edit: (a) => bindBilling(a, 'rawLink'), probeOnly: true },
  { id: 'B4l', title: 'Billing on the LINE with every workaround on the line itself', edit: (a) => bindBilling(a, 'lineAll'), probeOnly: true },
  { id: 'B5', title: 'Invoice + receipt as open items (issue numbering per company, apply)', edit: addOpenItems },
  {
    id: 'B6',
    title: 'Invoice line amount = qty x unit price (the open-item core writes subtotal/total)',
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('rental_invoice_lines_amount'), entityId: E('rental_invoice_lines'), expression: arith('multiply', fld(F('rental_invoice_lines_quantity')), fld(F('rental_invoice_lines_unit_price'))), rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F('rental_invoice_lines_quantity'), value: '1' }] }];
    },
  },
];
