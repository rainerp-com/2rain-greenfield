/**
 * App 3 (handyman / appliance-repair field service) authored as a tenant on
 * main. Every block named here is a general one (charter rule 17).
 * Layer A = Customize patches; layer B = definition-only edits.
 * Step ids: F<loop step><probe letter>; B-ids are layer B.
 */
import {
  BILLING_QUOTE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
} from '../../../packages/canonical-model/src/billing.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_COMMITMENT_STATE_FACT,
  BOOKING_COMMITMENT_VALUES,
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../../packages/canonical-model/src/index.js';
import * as customization from '../../../packages/customization/src/index.js';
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
const PO = `${NS}:entity.purchase_order`;
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const qty = (label: string, unit: string, scale = 2) => ({ label, type: 'quantity', unit, scale });
const dt = (recordTypeId: string, local: string, label: string) => ({
  kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId }, fieldId: F(local), label, required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const wf = (workflowId: string, trigger: unknown, operations: string[], queries: string[], c = 'e') => ({
  kind: 'saveWorkflow',
  workflow: { schemaVersion: 'v6', workflowId, trigger, bodyDigest: c.repeat(64), grants: { operations, queries } },
});

const SITE = E('service_location');
const APPLIANCE = E('appliance');
const JOB = E('service_job');
const TECH = E('technician');
const QUOTE_LINES = E('service_job_lines');
const PARTS = E('part_usage');
const TIME = E('labour_entry');
const CHECK = E('checklist_item');
const INVOICE = E('service_invoice');
const PAYMENT = E('service_payment');
const APPLICATION = E('payment_application');
const PLAN = E('maintenance_plan');
const VAN_LEVEL = E('van_stock_level');

const capabilityRequirement = (capabilityId: string, effects = ['recordMutation']) => ({
  capabilityId, capabilityVersion: 1, declaredEffects: effects, kind: 'capabilityRequirement',
  requiredProjections: ['storage', 'policy', 'query', 'operation', 'surface', 'agent', 'reporting', 'verification'],
  schemaVersion: 'v6', supportStatus: 'supported',
});
const find = (a: Json, key: string, idKey: string, id: string) => {
  const hit = a[key].find((x: Json) => x[idKey] === id);
  if (!hit) throw new Error(`missing ${key} ${id}`);
  return hit;
};
const listSurfaceOf = (_a: Json, entity: string) => entity.replace(':entity.', ':surface.') + '_list';

// ---------------------------------------------------------------- layer A
export const fieldRepairSteps: Step[] = [
  // 1. Intake: customer, service address, appliance with serial and warranty.
  {
    id: 'F1a',
    title: 'Service location (address, access notes) and appliance (brand, model, serial, warranty end)',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Service location', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Access notes', type: 'longText' }, { label: 'Service zone', type: 'choice', options: ['North', 'South', 'East', 'West'] }] },
        { kind: 'addLink', entity: SITE, label: 'Customer', target: PARTY, required: true },
        { kind: 'addAddressField', schemaVersion: 'v6', entity: SITE, fieldId: F('service_location_address'), label: 'Address', required: true },
      ] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Appliance', companyOwnership: 'tenantShared', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Brand', type: 'text' }, { label: 'Model number', type: 'text' },
          { label: 'Serial number', type: 'text' }, { label: 'Installed on', type: 'date' }, { label: 'Warranty ends', type: 'date' },
          { label: 'Kind', type: 'choice', options: ['Fridge', 'Washer', 'Dryer', 'Dishwasher', 'Range', 'HVAC', 'Other'] },
        ] },
        { kind: 'addLink', entity: APPLIANCE, label: 'Service location', target: SITE, required: true },
      ] },
    ],
  },
  {
    id: 'F1b',
    title: 'Appliance model as a catalog item (link to the built-in item)',
    patches: [{ kind: 'addLink', entity: APPLIANCE, label: 'Model', target: ITEM }],
  },
  {
    id: 'F1c',
    title: 'Serial number unique per tenant (a uniqueness rule on a tenant field)',
    patches: [{ kind: 'addField', entity: APPLIANCE, field: { label: 'Serial key', type: 'text', required: true, unique: true }, screens: 'record' }],
  },
  // 2. The job: lifecycle, problem, priority, arrival window.
  {
    id: 'F2a',
    title: 'Service job: customer, location, appliance, problem, 8-state lifecycle, arrival window',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Service job', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
          { label: 'Problem', type: 'longText' }, { label: 'Diagnosis', type: 'longText' },
          { label: 'Priority', type: 'choice', options: ['Emergency', 'Urgent', 'Normal'] },
          { label: 'Required skill', type: 'choice', options: ['Refrigeration', 'Laundry', 'Cooking', 'HVAC', 'General'] },
          { label: 'Channel', type: 'choice', options: ['Phone', 'Online', 'Plan'] },
          { label: 'Under warranty', type: 'yesNo' }, { label: 'Scheduled day', type: 'date' },
          { label: 'Total', ...money },
        ] },
        { kind: 'addLink', entity: JOB, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: JOB, label: 'Service location', target: SITE, required: true },
        { kind: 'addLink', entity: JOB, label: 'Appliance', target: APPLIANCE },
        { kind: 'declareLifecycle', entity: JOB, initial: 'Requested',
          states: [{ label: 'Requested' }, { label: 'Scheduled', role: 'inProgress' }, { label: 'On site', role: 'inProgress' },
            { label: 'Awaiting approval', role: 'attention' }, { label: 'Awaiting parts', role: 'blocked' }, { label: 'Completed', role: 'success' },
            { label: 'Invoiced', role: 'success' }, { label: 'Cancelled', role: 'blocked' }],
          transitions: [
            { label: 'Schedule', from: 'Requested', to: 'Scheduled' }, { label: 'Arrive', from: 'Scheduled', to: 'On site' },
            { label: 'Send quote', from: 'On site', to: 'Awaiting approval' }, { label: 'Order parts', from: 'Awaiting approval', to: 'Awaiting parts' },
            { label: 'Approve and repair', from: 'Awaiting approval', to: 'On site' }, { label: 'Parts in', from: 'Awaiting parts', to: 'Scheduled' },
            { label: 'Complete', from: 'On site', to: 'Completed' }, { label: 'Invoice', from: 'Completed', to: 'Invoiced' },
            { label: 'Cancel', from: 'Requested', to: 'Cancelled' },
          ] },
      ] },
      dt(JOB, 'service_job_window_start', 'Arrival window start'),
      dt(JOB, 'service_job_window_end', 'Arrival window end'),
    ],
  },
  {
    id: 'F2b',
    title: 'Job lifecycle with the states a shop actually needs (10: + En route, Callback)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Job ten state probe', fields: [{ label: 'Name', type: 'text' }] },
      { kind: 'declareLifecycle', entity: E('job_ten_state_probe'), initial: 'Requested',
        states: ['Requested', 'Scheduled', 'En route', 'On site', 'Awaiting approval', 'Awaiting parts', 'Completed', 'Invoiced', 'Cancelled', 'Callback'].map((label) => ({ label })),
        transitions: [{ label: 'Schedule', from: 'Requested', to: 'Scheduled' }] },
    ] }],
  },
  {
    id: 'F2c',
    title: 'Job: own job address (copied from the location, editable)',
    patches: [{ kind: 'addAddressField', schemaVersion: 'v6', entity: JOB, fieldId: F('service_job_address'), label: 'Job address', required: false }],
  },
  // 3. Technicians, skills, areas; dispatch board and map.
  {
    id: 'F3a',
    title: 'Technician (zone, van location link) and technician skill (join record)',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Technician', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Home zone', type: 'choice', options: ['North', 'South', 'East', 'West'] }, { label: 'Mobile', type: 'text' }] },
        { kind: 'addLink', entity: TECH, label: 'Van', target: LOCATION },
      ] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Technician skill', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, { label: 'Skill', type: 'choice', options: ['Refrigeration', 'Laundry', 'Cooking', 'HVAC', 'General'] }, { label: 'Certified until', type: 'date' }] },
        { kind: 'addLink', entity: E('technician_skill'), label: 'Technician', target: TECH, required: true },
      ] },
    ],
  },
  { id: 'F3d', title: 'Job: a fourth link (assigned technician)', patches: [{ kind: 'addLink', entity: JOB, label: 'Technician', target: TECH }] },
  { id: 'F3e', title: 'Job: assigned technician as a text code (workaround for F3d)', patches: [{ kind: 'addField', entity: JOB, field: { label: 'Technician code', type: 'text' }, screens: 'record' }] },
  {
    id: 'F3b',
    title: 'Dispatch board: jobs grouped by lifecycle stage (Customize board view)',
    patchesFrom: (a) => {
      const surface = listSurfaceOf(a, JOB);
      const target = customization.boardTargets(a as never).find((t) => t.frame.listSurfaceId === surface);
      if (!target) throw new Error('board: no target offered for the job list');
      return [customization.draftBoardRevision(target, 'Dispatch board', customization.defaultBoardChoices(target))];
    },
  },
  {
    id: 'F3c',
    title: 'Route map: jobs by address, grouped by zone, ordered by priority, by scheduled day',
    patchesFrom: (a) => {
      const surface = listSurfaceOf(a, JOB);
      const target = customization.mapTargets(a as never).find((t: Json) => t.frame.listSurfaceId === surface);
      if (!target) throw new Error(`map: job list not offered (${customization.mapTargets(a as never).length} targets)`);
      return [customization.draftMapRevision(target as never, { kind: 'addMapViewRevision', surface, label: 'Today\'s routes', addressFieldId: F('service_job_address'), orderFieldId: F('service_job_scheduled_day'), direction: 'asc', dayFieldId: F('service_job_scheduled_day'), timeZone: 'America/Edmonton' })];
    },
  },
  // 4. Travel and on-site visit.
  {
    id: 'F4a',
    title: 'Visit times (left, arrived, departed) and a workflow: job Scheduled -> text the customer',
    patches: [
      dt(JOB, 'service_job_arrived_at', 'Arrived at'),
      dt(JOB, 'service_job_departed_at', 'Departed at'),
      wf('notify-customer-scheduled', { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: JOB, toStateId: S('service_job_scheduled') }, [], [Q('service_job_get')], 'a'),
    ],
  },
  // 5. Diagnosis, quote on site, customer signs.
  {
    id: 'F5a',
    title: 'Quote lines on the job (part/labour, qty, price, amount) and a signature image field',
    patches: [
      { kind: 'addLineTable', entity: JOB, label: 'Quote lines', fields: [
        { label: 'Description', type: 'text' }, { label: 'Kind', type: 'choice', options: ['Part', 'Labour', 'Call-out fee'] },
        { label: 'Quantity', type: 'decimal', scale: 2 }, { label: 'Unit price', ...money }, { label: 'Amount', ...money },
      ] },
      { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: JOB, fieldId: F('service_job_customer_signature'), label: 'Customer signature', maxCount: 1, required: false, allowedCategoryIds: [`${NS}:category.custom_signature`] },
      { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${NS}:category.custom_signature`, entityId: JOB, fieldId: F('service_job_customer_signature'), label: 'Signature', contentTypes: ['image/png'], maxBytes: 1048576, maxCount: 1, required: false, retentionClass: `${NS}:retention.custom_standard`, visibility: 'internal', documentExpiryDate: null },
    ],
  },
  {
    id: 'F5b',
    title: 'Quote line links to the part (item) it quotes',
    patches: [{ kind: 'addLink', entity: QUOTE_LINES, label: 'Part', target: ITEM }],
  },
  // 6. Parts from van stock or ordered.
  {
    id: 'F6a',
    title: 'Parts used lines (qty) and a "Van" location type on the built-in location',
    patches: [
      { kind: 'addLineTable', entity: JOB, label: 'Parts used', fields: [{ label: 'Part number', type: 'text' }, qty('Quantity', 'each', 0), { label: 'From', type: 'choice', options: ['Van', 'Ordered'] }] },
    ],
  },
  {
    id: 'F6a2',
    title: 'Part usage as its own record: job, part (item), from location (van), qty',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Part usage', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, qty('Quantity', 'each', 0), { label: 'Source', type: 'choice', options: ['Van', 'Ordered', 'Customer supplied'] }] },
      { kind: 'addLink', entity: PARTS, label: 'Service job', target: JOB, required: true },
      { kind: 'addLink', entity: PARTS, label: 'Part', target: ITEM, required: true },
      { kind: 'addLink', entity: PARTS, label: 'From location', target: LOCATION },
    ] }],
  },
  { id: 'F6b', title: 'Add a "Van" option to the built-in location type', patches: [{ kind: 'addChoice', enumField: `${NS}:field.location_type`, option: 'Van' }] },
  {
    id: 'F6c',
    title: 'Workflow: job -> Awaiting parts creates a purchase order for the part',
    patches: [wf('order-parts', { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: JOB, toStateId: S('service_job_awaiting_parts') }, [`${NS}:operation.purchase_order_create`], [Q('service_job_get')], 'b')],
  },
  {
    id: 'F6e',
    title: 'Workflow: part usage created -> post a stock adjustment out of the van (inventory transaction create + post)',
    patches: [wf('issue-from-van', { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: PARTS }, [`${NS}:operation.inventory_transaction_create`, `${NS}:operation.inventory_transaction_post`], [Q('part_usage_get')], '7')],
  },
  {
    id: 'F6f',
    title: 'Workflow: part usage created -> draft only (inventory transaction create, a person posts)',
    patches: [wf('draft-van-issue', { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: PARTS }, [`${NS}:operation.inventory_transaction_create`], [Q('part_usage_get')], '8')],
  },
  { id: 'F6d', title: 'Link from the built-in purchase order back to the job', patches: [{ kind: 'addLink', entity: PO, label: 'Service job', target: JOB }] },
  // 7. Labour clocked.
  {
    id: 'F7a',
    title: 'Labour entry: technician, job, clock-in/out date-times, hours, rate',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Labour entry', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, { label: 'Currency', type: 'currency', required: true }, qty('Hours', 'h', 2), { label: 'Rate', ...money }, { label: 'Amount', ...money }, { label: 'Billable', type: 'yesNo' }] },
        { kind: 'addLink', entity: TIME, label: 'Service job', target: JOB, required: true },
        { kind: 'addLink', entity: TIME, label: 'Technician', target: TECH, required: true },
      ] },
      dt(TIME, 'labour_entry_clock_in', 'Clock in'),
      dt(TIME, 'labour_entry_clock_out', 'Clock out'),
    ],
  },
  { id: 'F7b', title: 'Labour as job lines with per-line start/end date-times', patches: [{ kind: 'changeSet', patches: [
    { kind: 'addLineTable', entity: JOB, label: 'Labour', fields: [{ label: 'Note', type: 'text' }, qty('Hours', 'h', 2)] },
    dt(E('service_job_labour'), 'service_job_labour_start', 'Start'),
  ] }] },
  // 8. Photos and checklist.
  {
    id: 'F8a',
    title: 'Before/after photos field and a checklist line table',
    patches: [
      { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: JOB, fieldId: F('service_job_photos'), label: 'Photos', maxCount: 20, required: false, allowedCategoryIds: [`${NS}:category.custom_job_photo`] },
      { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${NS}:category.custom_job_photo`, entityId: JOB, fieldId: F('service_job_photos'), label: 'Job photo', contentTypes: ['image/jpeg', 'image/png'], maxBytes: 10485760, maxCount: 20, required: false, retentionClass: `${NS}:retention.custom_standard`, visibility: 'internal', documentExpiryDate: null },
    ],
  },
  { id: 'F8a2', title: 'Checklist as a second line table on the job', patches: [{ kind: 'addLineTable', entity: JOB, label: 'Checklist', fields: [{ label: 'Step', type: 'text' }, { label: 'Done', type: 'yesNo' }] }] },
  {
    id: 'F8c',
    title: 'Checklist item as its own record linked to the job (workaround for F8a2)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Checklist item', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Done', type: 'yesNo' }, { label: 'Reading', type: 'text' }] },
      { kind: 'addLink', entity: CHECK, label: 'Service job', target: JOB, required: true },
    ] }],
  },
  {
    id: 'F8b',
    title: 'Workflow: job created -> copy the checklist for its required skill',
    patches: [wf('seed-checklist', { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: JOB }, [O('checklist_item_create')], [Q('service_job_get')], 'c')],
  },
  // 9. Invoice on site, card payment.
  {
    id: 'F9a',
    title: 'Service invoice (debit open item with lines), payment (credit) and application',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Service invoice', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' },
          { label: 'Document date', type: 'date' }, ...['Subtotal', 'Tax', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money })),
        ] },
        { kind: 'declareLifecycle', entity: INVOICE, initial: 'Draft', states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })), transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }] },
        { kind: 'addLineTable', entity: INVOICE, label: 'Lines', fields: [{ label: 'Description', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 }, { label: 'Unit price', ...money }, { label: 'Tax code', type: 'text' }, { label: 'Amount', ...money }] },
        { kind: 'addLink', entity: INVOICE, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: INVOICE, label: 'Service job', target: JOB },
      ] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Service payment', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Amount', ...money },
          { label: 'Method', type: 'choice', options: ['Card', 'Cash', 'Cheque', 'E-transfer'] }, { label: 'Card reference', type: 'text' },
          ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money })),
        ] },
        { kind: 'declareLifecycle', entity: PAYMENT, initial: 'Draft', states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })), transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }] },
        { kind: 'addLink', entity: PAYMENT, label: 'Customer', target: PARTY, required: true },
      ] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Payment application', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, { label: 'Amount', type: 'decimal', scale: 2 }] },
        { kind: 'addLink', entity: APPLICATION, label: 'Payment', target: PAYMENT, required: true },
        { kind: 'addLink', entity: APPLICATION, label: 'Invoice', target: INVOICE, required: true },
      ] },
    ],
  },
  {
    id: 'F9b',
    title: 'Workflow: job Completed -> draft the invoice from quote, parts and labour',
    patches: [wf('draft-invoice', { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: JOB, toStateId: S('service_job_completed') }, [O('service_invoice_create'), O('service_invoice_lines_create')], [Q('service_job_get'), Q('labour_entry_list')], 'd')],
  },
  // 10. Warranty and callbacks.
  {
    id: 'F10a',
    title: 'Callback: a job links to its original job (self link) with a callback reason',
    patches: [
      { kind: 'addLink', entity: JOB, label: 'Original job', target: JOB },
      { kind: 'addField', entity: JOB, field: { label: 'Callback reason', type: 'choice', options: ['Same fault', 'New fault', 'Part failed', 'Workmanship'] }, screens: 'record' },
    ],
  },
  { id: 'F10b', title: 'Self link on a type with room (appliance replaced by appliance)', patches: [{ kind: 'addLink', entity: APPLIANCE, label: 'Replaced by', target: APPLIANCE }] },
  // 11. Recurring maintenance plans.
  {
    id: 'F11a',
    title: 'Maintenance plan (customer, appliance, interval, next due) and a yearly fee rate plan',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Maintenance plan', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' },
          { label: 'Visit interval', type: 'choice', options: ['Quarterly', 'Half-yearly', 'Yearly'] }, { label: 'Next visit due', type: 'date' }, { label: 'Notes', type: 'longText' },
        ] },
        { kind: 'addLink', entity: PLAN, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: PLAN, label: 'Appliance', target: APPLIANCE },
        { kind: 'declareLifecycle', entity: PLAN, initial: 'Draft', states: [{ label: 'Draft' }, { label: 'Active', role: 'inProgress' }, { label: 'Lapsed', role: 'attention' }, { label: 'Cancelled', role: 'blocked' }], transitions: [{ label: 'Activate', from: 'Draft', to: 'Active' }, { label: 'Lapse', from: 'Active', to: 'Lapsed' }, { label: 'Renew', from: 'Lapsed', to: 'Active' }, { label: 'Cancel', from: 'Active', to: 'Cancelled' }] },
      ] },
      dt(PLAN, 'maintenance_plan_starts_at', 'Starts at'),
      dt(PLAN, 'maintenance_plan_ends_at', 'Ends at'),
      { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: {
        schemaVersion: 'v6', id: 'maintenance_plan_fee', version: '1', currency: 'CAD', serviceUnit: 'each',
        schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
        slots: [{ kind: 'money', id: 'yearly_fee', currency: 'CAD', scale: 2 }],
        components: [{ id: 'fee', kind: 'fixed', base: 'enrollment', stage: 'afterCapBeforeTax', taxClassification: 'standard', amount: 'yearly_fee', occurrence: { kind: 'recurring', cadence: { kind: 'anniversary', months: 12 } } }],
      } },
    ],
  },
  {
    id: 'F11c',
    title: 'The same yearly fee billed in advance (declared in Customize before any binding)',
    patches: [{ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: {
      schemaVersion: 'v6', id: 'maintenance_plan_fee_advance', version: '1', currency: 'CAD', serviceUnit: 'each', schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
      slots: [{ kind: 'money', id: 'yearly_fee', currency: 'CAD', scale: 2 }],
      components: [{ id: 'fee', kind: 'fixed', base: 'enrollment', stage: 'afterCapBeforeTax', taxClassification: 'standard', amount: 'yearly_fee', timing: { when: 'advance' }, occurrence: { kind: 'recurring', cadence: { kind: 'anniversary', months: 12 }, fixedFeeDuringPause: 'continue' } }],
    } }],
  },
  {
    id: 'F11b',
    title: 'Workflow on a date: plan Next visit due reached -> create the maintenance job',
    patches: [wf('plan-visit-due', { kind: 'dateReached', triggerVersion: 'v1', recordTypeId: PLAN, fieldId: F('maintenance_plan_next_visit_due') }, [O('service_job_create')], [Q('maintenance_plan_get')], 'f')],
  },
  // 12. Van stock replenishment.
  {
    id: 'F12a',
    title: 'Van stock level (van location, part, min, max) as a tenant record',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Van stock level', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, qty('Minimum', 'each', 0), qty('Maximum', 'each', 0)] },
      { kind: 'addLink', entity: VAN_LEVEL, label: 'Van', target: LOCATION, required: true },
      { kind: 'addLink', entity: VAN_LEVEL, label: 'Part', target: ITEM, required: true },
    ] }],
  },
  { id: 'F12b', title: 'Reorder point (decimal) on the built-in item', patches: [{ kind: 'addField', entity: ITEM, field: { label: 'Van minimum', type: 'decimal', scale: 0 }, screens: 'record' }] },
];

// ---------------------------------------------------------------- layer B
const bookingBinding = (operation: string, extra: Json = {}) => ({
  bindingVersion: 'booking.commitment/v1',
  declarationRevision: `${NS}:revision.service_job`, slotRevision: `${NS}:revision.technician`, slotId: `${NS}:slot.technician_time`,
  ownerEntity: JOB, resourceEntity: TECH,
  ownerReadPermission: P('service_job_read'), resourceReadPermission: P('technician_read'),
  operation, kind: 'unit', fulfilmentMode: 'tracked', unit: 'each', scale: 0, maxBackdateDays: 1, holdSeconds: 900,
  ...extra,
});

function addBooking(a: Json) {
  const template = find(a, 'operations', 'operationId', O('service_job_update'));
  const steward = P('service_job_booking_steward');
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P('service_job_update')), permissionId: steward, action: 'transition' });
  const op = (verb: string, booking: Json) => ({
    ...template, operationId: O(`service_job_${verb}`), label: undefined,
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

const workflowRow = (workflowId: string, trigger: unknown, operations: string[], queries: string[]) => ({
  schemaVersion: 'v6', workflowId, trigger, bodyDigest: '9'.repeat(64), grants: { operations, queries },
});

function addOpenItems(a: Json) {
  const draftOnly = (local: string) => ({
    field: ref('fieldReference', `${NS}:derived_state_field.machine.custom_${local}`), kind: 'fieldComparisonPredicate', operator: 'equals', schemaVersion: 'v6',
    value: { kind: 'textValue', schemaVersion: 'v6', value: S(`${local}_draft`) },
  });
  const prefix: Json = { service_invoice: 'INV', service_payment: 'PAY' };
  for (const local of ['service_invoice', 'service_payment']) {
    find(a, 'fields', 'fieldId', F(`${local}_number`)).numbering = { kind: 'documentSequence', sequenceId: `${NS}:sequence.custom_${local}_number`, prefix: prefix[local], minimumDigits: 6, start: 1, assignOn: { transitionId: `${NS}:transition.custom_${local}_issue` }, scope: 'legalEntity' };
    for (const verb of ['update', 'archive', 'restore']) find(a, 'operations', 'operationId', O(`${local}_${verb}`)).precondition = draftOnly(local);
    const issue = find(a, 'operations', 'operationId', O(`${local}_action_issue`));
    issue.effect = { capability: ref('capabilityReference', OPEN_ITEM_ISSUE_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
    issue.tier = 'o1'; issue.confirmation = 'humanRequired'; delete issue.precondition;
  }
  const written = new Set(['service_invoice', 'service_payment'].flatMap((l) => ['number', 'subtotal', 'total', 'applied', 'balance'].map((r) => F(`${l}_${r}`))));
  for (const s of a.surfaces) {
    const ed = s.documentEditor;
    if (!ed) continue;
    for (const k of ['headerFields', 'lineFields', 'createValues']) if (Array.isArray(ed[k])) ed[k] = ed[k].filter((e: Json) => !written.has(e.fieldId));
  }
  find(a, 'fields', 'fieldId', F('payment_application_name')).presence = 'optional';
  const generic = ['update', 'archive', 'restore'].map((v) => O(`payment_application_${v}`));
  a.operations = a.operations.filter((o: Json) => !generic.includes(o.operationId));
  const apply = find(a, 'operations', 'operationId', O('payment_application_create'));
  apply.effect = { capability: ref('capabilityReference', OPEN_ITEM_APPLY_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
  apply.tier = 'o1'; apply.confirmation = 'humanRequired'; delete apply.precondition;
  a.capabilityRequirements.push(capabilityRequirement(OPEN_ITEM_ISSUE_CAPABILITY), capabilityRequirement(OPEN_ITEM_APPLY_CAPABILITY));
  a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('service_invoice_currency'), entityId: INVOICE }, { schemaVersion: 'v6', fieldId: F('service_payment_currency'), entityId: PAYMENT }];
  const item = (local: string, side: string, amount: Json) => ({
    schemaVersion: 'v6', entityId: E(local), direction: 'receivable', side, counterpartyRelationId: R(`${local}_customer`), currencyFieldId: F(`${local}_currency`),
    numberFieldId: F(`${local}_number`), subtotalFieldId: F(`${local}_subtotal`), totalFieldId: F(`${local}_total`), appliedFieldId: F(`${local}_applied`), balanceFieldId: F(`${local}_balance`),
    ...amount,
    states: { machineId: `${NS}:machine.custom_${local}`, draft: S(`${local}_draft`), open: S(`${local}_open`), partiallySettled: S(`${local}_partially_settled`), settled: S(`${local}_settled`), void: S(`${local}_void`) },
    issue: { operationId: O(`${local}_action_issue`), transitionId: `${NS}:transition.custom_${local}_issue` },
  });
  a.openItems = [...(a.openItems ?? []),
    item('service_invoice', 'debit', { lines: { relationId: R('service_invoice_lines_parent'), amountFieldId: F('service_invoice_lines_amount') } }),
    item('service_payment', 'credit', { amountFieldId: F('service_payment_amount') })];
  a.openItemApplications = [...(a.openItemApplications ?? []), { schemaVersion: 'v6', entityId: APPLICATION, sourceRelationId: R('payment_application_payment'), targetRelationId: R('payment_application_invoice'), amountFieldId: F('payment_application_amount'), applyOperationId: O('payment_application_create') }];
}

/** Billing on the maintenance plan header: customer link, logical date-times (G1 shape). */
function bindPlanBilling(a: Json) {
  const plan = a.billingPlans.find((p: Json) => p.id === 'maintenance_plan_fee');
  const get = find(a, 'queries', 'queryId', Q('maintenance_plan_get'));
  const update = find(a, 'operations', 'operationId', O('maintenance_plan_update'));
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P('maintenance_plan_read')), permissionId: P('plan_billing_quote') });
  a.permissions.push({ ...find(a, 'permissions', 'permissionId', P('maintenance_plan_update')), permissionId: P('plan_billing_publish') });
  a.fields.push({ ...find(a, 'fields', 'fieldId', F('maintenance_plan_number')), fieldId: F('maintenance_plan_billing_proposal'), label: 'Billing proposal', orderKey: 9000 });
  get.selections.push({ ...get.selections[0], field: ref('fieldReference', F('maintenance_plan_billing_proposal')), selectionId: `${NS}:selection.custom_maintenance_plan_get_billing_proposal`, orderKey: 9000 });
  a.queries.push({ ...get, queryId: Q('plan_billing_quote'), permission: ref('permissionReference', P('plan_billing_quote')),
    selections: get.selections.map((s: Json, i: number) => ({ ...s, selectionId: `${NS}:selection.custom_plan_billing_quote_${i}` })),
    readModel: { capability: ref('capabilityReference', BILLING_QUOTE_CAPABILITY), binding: 'northstar.billing:read_model.quote', queries: { evidence: ref('queryReference', Q('maintenance_plan_get')) }, resultFields: { explanation: `${NS}:metric.plan_billing_explanation` } } });
  for (const verb of ['publish', 'override', 'assign'])
    a.operations.push({ ...update, operationId: O(`plan_billing_${verb}`), permission: ref('permissionReference', P('plan_billing_publish')), readBack: ref('queryReference', Q('maintenance_plan_get')),
      effect: { kind: 'registeredCapabilityEffect', schemaVersion: 'v6', capability: ref('capabilityReference', BILLING_TERMS_CAPABILITY) } });
  plan.bindings = {
    quoteQueryId: Q('plan_billing_quote'), evidenceQueryId: Q('maintenance_plan_get'),
    agreedInterval: { customerFieldId: R('maintenance_plan_customer'), currencyFieldId: F('maintenance_plan_currency'), startFieldId: F('maintenance_plan_starts_at'), endFieldId: F('maintenance_plan_ends_at'), zone: 'America/Edmonton' },
    arrearsSource: { kind: 'agreedInterval' }, termsQueryId: Q('maintenance_plan_get'), termsFieldId: F('maintenance_plan_billing_proposal'),
    publishOperationId: O('plan_billing_publish'), overrideOperationId: O('plan_billing_override'), assignmentOperationId: O('plan_billing_assign'),
  };
  a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('maintenance_plan_currency'), entityId: PLAN }];
  a.capabilityRequirements.push(capabilityRequirement(BILLING_TERMS_CAPABILITY), capabilityRequirement(BILLING_QUOTE_CAPABILITY, ['read']));
}

const arith = (operator: string, left: Json, right: Json) => ({ kind: 'arithmetic', operator, left, right });
const fld = (fieldId: string) => ({ kind: 'field', fieldId });
const lineAmount = (lines: string, q: string, p: string) => ({ schemaVersion: 'v6', fieldId: F(`${lines}_amount`), entityId: E(lines), expression: arith('multiply', fld(F(`${lines}_${q}`)), fld(F(`${lines}_${p}`))), rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F(`${lines}_${q}`), value: '1' }] });

export const fieldRepairEdits: Step[] = [
  { id: 'B1', title: 'Booking: hold/confirm/cancel/start/return a technician time slot for a job', edit: addBooking },
  {
    id: 'B2', title: 'Workflow on the booking fact: visit In use -> job On site',
    edit: (a) => { a.workflows = [...(a.workflows ?? []), workflowRow('visit-started', { kind: 'engineFactChanged', triggerVersion: 'v1', factId: BOOKING_COMMITMENT_STATE_FACT, recordTypeId: JOB, toValueId: BOOKING_COMMITMENT_VALUES.inUse }, [O('service_job_action_arrive')], [Q('service_job_get')])]; },
  },
  {
    id: 'B3', title: 'Quote line amount = qty x price; job total = sum of quote lines',
    edit: (a) => {
      a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('service_job_currency'), entityId: JOB }];
      a.derivedDecimals = [...(a.derivedDecimals ?? []), lineAmount('service_job_lines', 'quantity', 'unit_price')];
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('service_job_quote_total'), entityId: JOB, label: 'Quote total', relationId: R('service_job_lines_parent'), operator: 'sum', aggregandFieldId: F('service_job_lines_amount'), maximumLines: 200, materialize: 'onRead' }];
    },
  },
  {
    id: 'B4', title: 'Labour hours derived from clock-out minus clock-in', probeOnly: true,
    edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('labour_entry_hours'), entityId: TIME, expression: arith('subtract', fld(F('labour_entry_clock_out')), fld(F('labour_entry_clock_in'))), rounding: 'halfAwayFromZero', }]; },
  },
  { id: 'B5', title: 'Labour amount = hours x rate', edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), (({ absentAs, ...x }) => (void absentAs, x))(lineAmount('labour_entry', 'hours', 'rate'))]; } },
  { id: 'B6', title: 'Service invoice + payment as open items (issue numbering per company, apply)', edit: addOpenItems },
  { id: 'B7', title: 'Invoice line amount = qty x unit price', edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), lineAmount('service_invoice_lines', 'quantity', 'unit_price')]; } },
  { id: 'B8', title: 'Maintenance plan yearly fee bound to the plan (customer link, logical date-times)', edit: bindPlanBilling },
  {
    id: 'B9', title: 'Rollup: count of checklist lines not done (filtered count) on the job', probeOnly: true,
    edit: (a) => { a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('service_job_open_checks'), entityId: JOB, label: 'Open checks', relationId: R('checklist_item_service_job'), operator: 'count', where: { fieldId: F('checklist_item_done'), equals: false }, maximumLines: 100, materialize: 'onRead' }]; },
  },
];
