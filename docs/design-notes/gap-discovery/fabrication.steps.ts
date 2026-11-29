/**
 * App 3 (metal / cabinet fabrication shop) authored as a tenant on main.
 * The shop is a test case only (rule 17): every block named is a general one.
 * Layer A = Customize patches; layer B = definition-only edits.
 */
import {
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../../packages/canonical-model/src/index.js';
import { NS, ref, type Json, type Step } from './lib.js';

const E = (l: string) => `${NS}:entity.custom_${l}`;
const F = (l: string) => `${NS}:field.custom_${l}`;
const R = (l: string) => `${NS}:relation.custom_${l}`;
const O = (l: string) => `${NS}:operation.custom_${l}`;
const Q = (l: string) => `${NS}:query.custom_${l}`;
const S = (l: string) => `${NS}:state.custom_${l}`;
const fp = (kind: string, l: string) => `${NS}:${kind}.${l}`;
const PARTY = fp('entity', 'party');
const ITEM = fp('entity', 'item');
const LOCATION = fp('entity', 'location');
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const qty = (label: string, unit: string, scale = 2) => ({ label, type: 'quantity', unit, scale });
const dec = (value: string) => ({ kind: 'literal', schemaVersion: 'v6', scalar: { kind: 'decimal', value, precision: 18, scale: 2, currency: null, unit: null } });

const QUOTE = E('job_quote');
const JOB = E('fab_job');
const MATERIAL = E('job_material');
const REMNANT = E('remnant');
const OPERATION = E('job_operation');
const TIME = E('time_entry');
const QC = E('qc_inspection');
const INVOICE = E('job_invoice');
const RECEIPT = E('job_receipt');
const APPLICATION = E('job_receipt_application');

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
const docLifecycle = (entity: string) => ({
  kind: 'declareLifecycle', entity, initial: 'Draft',
  states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
  transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }],
});

export const fabricationSteps: Step[] = [
  // 1. Quote
  {
    id: 'F1a',
    title: 'Job quote: header, customer, 5-state lifecycle, cost lines (material/labour/outside/install)',
    patches: [{
      kind: 'changeSet',
      patches: [
        { kind: 'addRecordType', label: 'Job quote', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
          { label: 'Number', type: 'text' }, { label: 'Valid until', type: 'date' },
          { label: 'Quoted cost', ...money }, { label: 'Quoted price', ...money }, qty('Quoted labour', 'h', 1)] },
        { kind: 'addLink', entity: QUOTE, label: 'Customer', target: PARTY, required: true },
        { kind: 'declareLifecycle', entity: QUOTE, initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Sent', role: 'inProgress' }, { label: 'Accepted', role: 'success' }, { label: 'Declined', role: 'blocked' }, { label: 'Expired' }],
          transitions: [{ label: 'Send', from: 'Draft', to: 'Sent' }, { label: 'Accept', from: 'Sent', to: 'Accepted' }, { label: 'Decline', from: 'Sent', to: 'Declined' }, { label: 'Expire', from: 'Sent', to: 'Expired' }, { label: 'Revise', from: 'Sent', to: 'Draft' }] },
        { kind: 'addLineTable', entity: QUOTE, label: 'Lines', fields: [
          { label: 'Description', type: 'text' }, { label: 'Kind', type: 'choice', options: ['Material', 'Labour', 'Outside service', 'Install'] },
          { label: 'Quantity', type: 'decimal', scale: 3 }, { label: 'Unit cost', ...money }, { label: 'Markup', type: 'decimal', scale: 2 },
          { label: 'Cost', ...money }, { label: 'Amount', ...money }] },
      ],
    }],
  },
  { id: 'F1b', title: 'Quote line links to the material item (link FROM a line row)', patches: [{ kind: 'addLink', entity: E('job_quote_lines'), label: 'Item', target: ITEM }] },
  // 2. Approved job
  {
    id: 'F2a',
    title: 'Job: customer, quote link, install address, deposit %, contract value, 8-state lifecycle',
    patches: [{
      kind: 'changeSet',
      patches: [
        { kind: 'addRecordType', label: 'Fab job', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
          { label: 'Number', type: 'text' }, { label: 'Promised date', type: 'date' }, { label: 'Contract value', ...money },
          { label: 'Deposit percent', type: 'decimal', scale: 2 }, { label: 'Quoted cost', ...money },
          { label: 'Actual material cost', ...money }, { label: 'Actual labour cost', ...money }, { label: 'Percent complete', type: 'decimal', scale: 2 }] },
        { kind: 'addLink', entity: JOB, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: JOB, label: 'Quote', target: QUOTE },
        { kind: 'addAddressField', schemaVersion: 'v6', entity: JOB, fieldId: F('fab_job_install_address'), label: 'Install address', required: false },
        { kind: 'declareLifecycle', entity: JOB, initial: 'Approved',
          states: [{ label: 'Approved' }, { label: 'Engineering', role: 'inProgress' }, { label: 'Awaiting material', role: 'attention' }, { label: 'In production', role: 'inProgress' },
            { label: 'Quality check', role: 'attention' }, { label: 'Ready', role: 'success' }, { label: 'Delivered', role: 'success' }, { label: 'Cancelled', role: 'blocked' }],
          transitions: [{ label: 'Release to engineering', from: 'Approved', to: 'Engineering' }, { label: 'Order material', from: 'Engineering', to: 'Awaiting material' },
            { label: 'Start production', from: 'Awaiting material', to: 'In production' }, { label: 'Send to QC', from: 'In production', to: 'Quality check' },
            { label: 'Mark ready', from: 'Quality check', to: 'Ready' }, { label: 'Rework', from: 'Quality check', to: 'In production' },
            { label: 'Deliver', from: 'Ready', to: 'Delivered' }, { label: 'Cancel', from: 'Approved', to: 'Cancelled' }] },
      ],
    }],
  },
  {
    id: 'F2b',
    title: 'Full job status list: + Installed, Invoiced, On hold, Closed (12 states)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Twelve state job probe', fields: [{ label: 'Name', type: 'text' }] },
      { kind: 'declareLifecycle', entity: E('twelve_state_job_probe'), initial: 'Approved',
        states: ['Approved', 'Engineering', 'Awaiting material', 'In production', 'Quality check', 'Ready', 'Delivered', 'Installed', 'Invoiced', 'Closed', 'On hold', 'Cancelled'].map((label) => ({ label })),
        transitions: [{ label: 'Go', from: 'Approved', to: 'Engineering' }] }] }],
  },
  // 3. Design -> BOM and cut list
  {
    id: 'F3a',
    title: 'Design drawings (files) on the job',
    patches: [{ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: JOB, fieldId: F('fab_job_drawings'), label: 'Drawings', maxCount: 20, required: false, allowedCategoryIds: [] }],
  },
  {
    id: 'F3b',
    title: 'Bill of materials as a line table on the job (dimensions, qty, unit cost)',
    patches: [{ kind: 'addLineTable', entity: JOB, label: 'Materials', fields: [
      { label: 'Description', type: 'text' }, qty('Length', 'mm', 1), qty('Width', 'mm', 1), { label: 'Pieces', type: 'number' },
      { label: 'Quantity', type: 'decimal', scale: 3 }, { label: 'Unit cost', ...money }, { label: 'Cost', ...money }] }],
  },
  { id: 'F3c', title: 'BOM line links to the stock item (link FROM a line row)', patches: [{ kind: 'addLink', entity: E('fab_job_lines'), label: 'Item', target: ITEM, required: true }] },
  {
    id: 'F3d',
    title: 'Workaround: Job material as its own record (job, item, optional remnant), cut pieces under it',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Remnant', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, qty('Length', 'mm', 1), qty('Width', 'mm', 1), qty('Thickness', 'mm', 2), { label: 'Currency', type: 'currency', required: true }, { label: 'Book value', ...money }] },
        { kind: 'addLink', entity: REMNANT, label: 'Item', target: ITEM, required: true },
        { kind: 'addLink', entity: REMNANT, label: 'Location', target: LOCATION },
        { kind: 'declareLifecycle', entity: REMNANT, initial: 'Available',
          states: [{ label: 'Available', role: 'success' }, { label: 'Reserved', role: 'inProgress' }, { label: 'Consumed' }, { label: 'Scrapped', role: 'blocked' }],
          transitions: [{ label: 'Reserve', from: 'Available', to: 'Reserved' }, { label: 'Release', from: 'Reserved', to: 'Available' }, { label: 'Consume', from: 'Reserved', to: 'Consumed' }, { label: 'Scrap', from: 'Available', to: 'Scrapped' }] }] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Job material', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Quantity', type: 'decimal', scale: 3 },
          { label: 'Unit cost', ...money }, { label: 'Cost', ...money }, { label: 'Source', type: 'choice', options: ['Stock', 'Remnant', 'Purchase'] }] },
        { kind: 'addLink', entity: MATERIAL, label: 'Job', target: JOB, required: true },
        { kind: 'addLink', entity: MATERIAL, label: 'Item', target: ITEM, required: true },
        { kind: 'addLink', entity: MATERIAL, label: 'Remnant', target: REMNANT },
        { kind: 'addLineTable', entity: MATERIAL, label: 'Cut pieces', fields: [{ label: 'Part mark', type: 'text' }, qty('Length', 'mm', 1), qty('Width', 'mm', 1), { label: 'Pieces', type: 'number' }] }] },
    ],
  },
  {
    id: 'F2c',
    title: 'Workflow: quote Accepted -> create the job and copy quote lines into the BOM (guest code)',
    patches: [{ kind: 'saveWorkflow', workflow: { schemaVersion: 'v6', workflowId: 'quote-to-job',
      trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: QUOTE, toStateId: S('job_quote_accepted') },
      bodyDigest: '1'.repeat(64), grants: { operations: [O('fab_job_create'), O('job_material_create')], queries: [Q('job_quote_get'), Q('job_quote_lines_list')] } } }],
  },
  // 4. Stock attributes on the built-in item
  { id: 'F4a', title: 'Material grade (choice) on the built-in item', patches: [{ kind: 'addField', entity: ITEM, field: { label: 'Material grade', type: 'choice', options: ['Mild steel', 'Stainless 304', 'Aluminium 5052', 'Birch ply', 'MDF'] }, screens: 'record' }] },
  { id: 'F4b', title: 'Thickness / sheet size (quantity) on the built-in item', patches: [{ kind: 'addField', entity: ITEM, field: qty('Thickness', 'mm', 2), screens: 'record' }] },
  // 5-7. Reserve, purchase, issue
  { id: 'F5a', title: 'Link the built-in stock reservation to the job (reserve bulk stock for a job)', patches: [{ kind: 'addLink', entity: fp('entity', 'reservation'), label: 'Job', target: JOB }] },
  { id: 'F6a', title: 'Link the built-in purchase order to the job (buy-to-job)', patches: [{ kind: 'addLink', entity: fp('entity', 'purchase_order'), label: 'Job', target: JOB }] },
  { id: 'F6b', title: 'Link a built-in PO line to the job material it covers', patches: [{ kind: 'addLink', entity: fp('entity', 'purchase_order_line'), label: 'Job material', target: MATERIAL }] },
  {
    id: 'F6c',
    title: 'Workaround: Job purchase record (job + built-in PO)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Job purchase', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
      { kind: 'addLink', entity: E('job_purchase'), label: 'Job', target: JOB, required: true },
      { kind: 'addLink', entity: E('job_purchase'), label: 'Purchase order', target: fp('entity', 'purchase_order'), required: true }] }],
  },
  { id: 'F7a', title: 'Link a built-in inventory transaction (adjustment) to the job (issue-to-job by hand)', patches: [{ kind: 'addLink', entity: fp('entity', 'inventory_transaction'), label: 'Job', target: JOB }] },
  // 8. Production steps per station, time clocked
  {
    id: 'F8a',
    title: 'Work centre + job operation (routing step, station, planned/actual hours, lifecycle)',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Work centre', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Hourly cost', ...money }] },
        { kind: 'addField', entity: E('work_centre'), field: { label: 'Kind', type: 'choice', options: ['Laser', 'Brake', 'Saw', 'Weld', 'CNC router', 'Edge bander', 'Finish', 'Assembly'] }, screens: 'record' }] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Job operation', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Sequence', type: 'number' }, qty('Planned hours', 'h', 2), qty('Actual hours', 'h', 2)] },
        { kind: 'addLink', entity: OPERATION, label: 'Job', target: JOB, required: true },
        { kind: 'addLink', entity: OPERATION, label: 'Work centre', target: E('work_centre'), required: true },
        { kind: 'declareLifecycle', entity: OPERATION, initial: 'Queued',
          states: [{ label: 'Queued' }, { label: 'Running', role: 'inProgress' }, { label: 'Paused', role: 'attention' }, { label: 'Done', role: 'success' }],
          transitions: [{ label: 'Start', from: 'Queued', to: 'Running' }, { label: 'Pause', from: 'Running', to: 'Paused' }, { label: 'Resume', from: 'Paused', to: 'Running' }, { label: 'Finish', from: 'Running', to: 'Done' }] }] },
    ],
  },
  { id: 'F8b', title: 'Lifecycle on cut-piece line rows (each piece cut / bent / welded)', patches: [{ kind: 'declareLifecycle', entity: E('job_material_lines'), initial: 'To cut', states: [{ label: 'To cut' }, { label: 'Cut' }], transitions: [{ label: 'Cut', from: 'To cut', to: 'Cut' }] }] },
  {
    id: 'F8c',
    title: 'Worker + time entry (clock in / out date-times, hours, job operation, worker)',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Worker', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Labour rate', ...money }] },
        { kind: 'addField', entity: E('worker'), field: { label: 'Trade', type: 'choice', options: ['Fabricator', 'Welder', 'Cabinetmaker', 'Installer'] }, screens: 'record' }] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Time entry', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, qty('Hours', 'h', 2), { label: 'Currency', type: 'currency', required: true }, { label: 'Rate', ...money }, { label: 'Cost', ...money }] },
        { kind: 'addLink', entity: TIME, label: 'Job operation', target: OPERATION, required: true },
        { kind: 'addLink', entity: TIME, label: 'Worker', target: E('worker'), required: true },
        { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: TIME }, fieldId: F('time_entry_clock_in'), label: 'Clock in', required: true, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
        { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: TIME }, fieldId: F('time_entry_clock_out'), label: 'Clock out', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } }] },
    ],
  },
  {
    id: 'F8d',
    title: 'Workflow: last job operation Done -> job to Quality check (guest code)',
    patches: [{ kind: 'saveWorkflow', workflow: { schemaVersion: 'v6', workflowId: 'ops-done-to-qc',
      trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: OPERATION, toStateId: S('job_operation_done') },
      bodyDigest: '2'.repeat(64), grants: { operations: [O('fab_job_action_send_to_qc')], queries: [Q('job_operation_list'), Q('fab_job_get')] } } }],
  },
  // 9. QC
  {
    id: 'F9a',
    title: 'QC inspection: checklist lines (check, pass/fail, measured), lifecycle, defects count; job -> final QC link',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'QC inspection', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Defects', type: 'decimal', scale: 0 }] },
      { kind: 'addLink', entity: QC, label: 'Job', target: JOB, required: true },
      { kind: 'declareLifecycle', entity: QC, initial: 'Pending', states: [{ label: 'Pending' }, { label: 'Passed', role: 'success' }, { label: 'Failed', role: 'blocked' }],
        transitions: [{ label: 'Pass', from: 'Pending', to: 'Passed' }, { label: 'Fail', from: 'Pending', to: 'Failed' }] },
      { kind: 'addLineTable', entity: QC, label: 'Checks', fields: [{ label: 'Check', type: 'text' }, { label: 'Result', type: 'choice', options: ['Pass', 'Fail', 'N/A'] }, { label: 'Measured', type: 'decimal', scale: 3 }] },
      { kind: 'addLink', entity: JOB, label: 'Final QC', target: QC }] }],
  },
  {
    id: 'F9b',
    title: 'Guard: job "Mark ready" refused unless its final QC has 0 defects (validation reads through a tenant link)',
    patches: [{ kind: 'addValidation', rule: {
      kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_fab_job_qc_gate`, targetId: JOB,
      boundOperationIds: [O('fab_job_action_mark_ready')], trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
      message: 'Pass QC first.', fieldAnchors: [F('fab_job_name')],
      predicate: { kind: 'comparison', schemaVersion: 'v6', operator: 'lessThanOrEqual', left: { kind: 'path', schemaVersion: 'v6', fieldId: F('qc_inspection_defects'), relationIds: [R('fab_job_final_qc')] }, right: dec('0') } } }],
  },
  {
    id: 'F9c',
    title: 'Same guard on the job update operation (isolates the transition binding)',
    patches: [{ kind: 'addValidation', rule: {
      kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_fab_job_qc_gate_update`, targetId: JOB,
      boundOperationIds: [O('fab_job_update')], trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
      message: 'Pass QC first.', fieldAnchors: [F('fab_job_name')],
      predicate: { kind: 'comparison', schemaVersion: 'v6', operator: 'lessThanOrEqual', left: { kind: 'path', schemaVersion: 'v6', fieldId: F('qc_inspection_defects'), relationIds: [R('fab_job_final_qc')] }, right: dec('0') } } }],
  },
  // 10. Deliver / install
  {
    id: 'F10a',
    title: 'Delivery / install visit: scheduled date-time, address, crew, lifecycle',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Install visit', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Crew', type: 'text' }, { label: 'Sign-off name', type: 'text' }] },
      { kind: 'addLink', entity: E('install_visit'), label: 'Job', target: JOB, required: true },
      { kind: 'addAddressField', schemaVersion: 'v6', entity: E('install_visit'), fieldId: F('install_visit_address'), label: 'Address', required: true },
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: E('install_visit') }, fieldId: F('install_visit_scheduled_at'), label: 'Scheduled at', required: true, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'declareLifecycle', entity: E('install_visit'), initial: 'Scheduled', states: [{ label: 'Scheduled' }, { label: 'On site', role: 'inProgress' }, { label: 'Signed off', role: 'success' }],
        transitions: [{ label: 'Arrive', from: 'Scheduled', to: 'On site' }, { label: 'Sign off', from: 'On site', to: 'Signed off' }] }] }],
  },
  // 11. Invoice: deposit, progress, final
  {
    id: 'F11a',
    title: 'Job invoice (kind deposit/progress/final), receipt, application',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Job invoice', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' },
          { label: 'Kind', type: 'choice', options: ['Deposit', 'Progress', 'Final'] }, { label: 'Percent billed', type: 'decimal', scale: 2 },
          ...['Subtotal', 'Tax', 'Total', 'Applied', 'Balance', 'Retainage'].map((label) => ({ label, ...money }))] },
        docLifecycle(INVOICE),
        { kind: 'addLineTable', entity: INVOICE, label: 'Lines', fields: [{ label: 'Description', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 }, { label: 'Unit price', ...money }, { label: 'Amount', ...money }] },
        { kind: 'addLink', entity: INVOICE, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: INVOICE, label: 'Job', target: JOB }] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Job receipt', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' },
          { label: 'Amount', ...money }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))] },
        docLifecycle(RECEIPT),
        { kind: 'addLink', entity: RECEIPT, label: 'Customer', target: PARTY, required: true }] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Job receipt application', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text' }, { label: 'Amount', type: 'decimal', scale: 2 }] },
        { kind: 'addLink', entity: APPLICATION, label: 'Receipt', target: RECEIPT, required: true },
        { kind: 'addLink', entity: APPLICATION, label: 'Invoice', target: INVOICE, required: true }] },
    ],
  },
  {
    id: 'F11b',
    title: 'Billing plan: a one-off fixed charge on a milestone (job reaches a state)',
    patches: [{ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: {
      schemaVersion: 'v6', id: 'fab_milestones', version: '1', currency: 'CAD', serviceUnit: 'each', schedule: { kind: 'onServiceEnd' },
      slots: [{ kind: 'money', id: 'deposit', currency: 'CAD', scale: 2 }],
      components: [{ id: 'deposit', kind: 'fixed', base: 'enrollment', stage: 'afterCapBeforeTax', taxClassification: 'standard', amount: 'deposit', occurrence: { kind: 'oneOff', at: 'milestone', stateId: S('fab_job_approved') } }] } }],
  },
  {
    id: 'F11c',
    title: 'Billing plan: progress = percent complete x contract value (percentage of a record amount)',
    patches: [{ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: {
      schemaVersion: 'v6', id: 'fab_progress', version: '1', currency: 'CAD', serviceUnit: 'each', schedule: { kind: 'onServiceEnd' },
      slots: [{ kind: 'percentage', id: 'pct', scale: 2 }],
      components: [{ id: 'progress', kind: 'percentage', stage: 'afterCapBeforeTax', taxClassification: 'standard', rate: 'pct', base: { componentId: 'contract_value', stage: 'net' } }] } }],
  },
  // 12. Job costing
  {
    id: 'F12a',
    title: 'Job costing report card: quoted vs actual cost (metric card sums)',
    patches: [{ kind: 'addMetricCard', surface: `${NS}:surface.custom_fab_job_list`, label: 'Actual material cost', sumField: F('fab_job_actual_material_cost') }],
  },
];

// ---------------------------------------------------------------- layer B
const arith = (operator: string, left: Json, right: Json) => ({ kind: 'arithmetic', operator, left, right });
const fld = (fieldId: string) => ({ kind: 'field', fieldId });
const lit = (value: string) => ({ kind: 'decimalLiteral', value });
const rollup = (entity: string, field: string, relation: string, aggregand: string) => ({ schemaVersion: 'v6', fieldId: F(field), entityId: entity, label: field, relationId: R(relation), operator: 'sum', aggregandFieldId: F(aggregand), maximumLines: 1000, materialize: 'onRead' });

const openItem = (local: string, side: 'debit' | 'credit', amount: Json) => ({
  schemaVersion: 'v6', entityId: E(local), direction: 'receivable', side,
  counterpartyRelationId: R(`${local}_customer`), currencyFieldId: F(`${local}_currency`), numberFieldId: F(`${local}_number`),
  subtotalFieldId: F(`${local}_subtotal`), totalFieldId: F(`${local}_total`), appliedFieldId: F(`${local}_applied`), balanceFieldId: F(`${local}_balance`),
  ...amount,
  states: { machineId: `${NS}:machine.custom_${local}`, draft: S(`${local}_draft`), open: S(`${local}_open`), partiallySettled: S(`${local}_partially_settled`), settled: S(`${local}_settled`), void: S(`${local}_void`) },
  issue: { operationId: O(`${local}_action_issue`), transitionId: `${NS}:transition.custom_${local}_issue` },
});

function addOpenItems(a: Json) {
  const draftOnly = (local: string) => ({ field: ref('fieldReference', `${NS}:derived_state_field.machine.custom_${local}`), kind: 'fieldComparisonPredicate', operator: 'equals', schemaVersion: 'v6', value: { kind: 'textValue', schemaVersion: 'v6', value: S(`${local}_draft`) } });
  const prefix: Json = { job_invoice: 'INV', job_receipt: 'PAY' };
  for (const local of ['job_invoice', 'job_receipt']) {
    find(a, 'fields', 'fieldId', F(`${local}_number`)).numbering = { kind: 'documentSequence', sequenceId: `${NS}:sequence.custom_${local}_number`, prefix: prefix[local], minimumDigits: 6, start: 1, assignOn: { transitionId: `${NS}:transition.custom_${local}_issue` }, scope: 'legalEntity' };
    for (const verb of ['update', 'archive', 'restore']) find(a, 'operations', 'operationId', O(`${local}_${verb}`)).precondition = draftOnly(local);
    const issue = find(a, 'operations', 'operationId', O(`${local}_action_issue`));
    issue.effect = { capability: ref('capabilityReference', OPEN_ITEM_ISSUE_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
    issue.tier = 'o1'; issue.confirmation = 'humanRequired'; delete issue.precondition;
  }
  const written = new Set(['job_invoice', 'job_receipt'].flatMap((l) => ['number', 'subtotal', 'total', 'applied', 'balance'].map((r) => F(`${l}_${r}`))));
  for (const s of a.surfaces) { const ed = s.documentEditor; if (!ed) continue; for (const k of ['headerFields', 'lineFields', 'createValues']) if (Array.isArray(ed[k])) ed[k] = ed[k].filter((e: Json) => !written.has(e.fieldId)); }
  find(a, 'fields', 'fieldId', F('job_receipt_application_name')).presence = 'optional';
  const generic = ['update', 'archive', 'restore'].map((v) => O(`job_receipt_application_${v}`));
  a.operations = a.operations.filter((o: Json) => !generic.includes(o.operationId));
  const apply = find(a, 'operations', 'operationId', O('job_receipt_application_create'));
  apply.effect = { capability: ref('capabilityReference', OPEN_ITEM_APPLY_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
  apply.tier = 'o1'; apply.confirmation = 'humanRequired'; delete apply.precondition;
  a.capabilityRequirements.push(capabilityRequirement(OPEN_ITEM_ISSUE_CAPABILITY), capabilityRequirement(OPEN_ITEM_APPLY_CAPABILITY));
  a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('job_invoice_currency'), entityId: INVOICE }, { schemaVersion: 'v6', fieldId: F('job_receipt_currency'), entityId: RECEIPT }];
  a.openItems = [...(a.openItems ?? []),
    openItem('job_invoice', 'debit', { lines: { relationId: R('job_invoice_lines_parent'), amountFieldId: F('job_invoice_lines_amount') } }),
    openItem('job_receipt', 'credit', { amountFieldId: F('job_receipt_amount') })];
  a.openItemApplications = [...(a.openItemApplications ?? []), { schemaVersion: 'v6', entityId: APPLICATION, sourceRelationId: R('job_receipt_application_receipt'), targetRelationId: R('job_receipt_application_invoice'), amountFieldId: F('job_receipt_application_amount'), applyOperationId: O('job_receipt_application_create') }];
}

export const fabricationEdits: Step[] = [
  {
    id: 'FB1',
    title: 'Quote line cost = qty x unit cost; amount = cost x (1 + markup%); quote totals rolled up',
    edit: (a) => {
      a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('job_quote_currency'), entityId: QUOTE }];
      a.derivedDecimals = [...(a.derivedDecimals ?? []),
        { schemaVersion: 'v6', fieldId: F('job_quote_lines_cost'), entityId: E('job_quote_lines'), expression: arith('multiply', fld(F('job_quote_lines_quantity')), fld(F('job_quote_lines_unit_cost'))), rounding: 'halfAwayFromZero' },
        { schemaVersion: 'v6', fieldId: F('job_quote_lines_amount'), entityId: E('job_quote_lines'), expression: arith('multiply', arith('multiply', fld(F('job_quote_lines_quantity')), fld(F('job_quote_lines_unit_cost'))), arith('add', lit('1'), arith('multiply', fld(F('job_quote_lines_markup')), lit('0.01')))), rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F('job_quote_lines_markup'), value: '0' }] }];
      a.rollups = [...(a.rollups ?? []), rollup(QUOTE, 'job_quote_cost_total', 'job_quote_lines_parent', 'job_quote_lines_cost'), rollup(QUOTE, 'job_quote_price_total', 'job_quote_lines_parent', 'job_quote_lines_amount')];
    },
  },
  { id: 'FB2', title: 'Job invoice + receipt as open items; a deposit receipt applied to the final invoice', edit: addOpenItems },
  { id: 'FB2b', title: 'Job invoice line amount = qty x unit price', edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('job_invoice_lines_amount'), entityId: E('job_invoice_lines'), expression: arith('multiply', fld(F('job_invoice_lines_quantity')), fld(F('job_invoice_lines_unit_price'))), rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F('job_invoice_lines_quantity'), value: '1' }] }]; } },
  { id: 'FB3', title: 'Time entry cost = hours x a rate typed on the entry itself', edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('time_entry_cost'), entityId: TIME, expression: arith('multiply', fld(F('time_entry_hours')), fld(F('time_entry_rate'))), rounding: 'halfAwayFromZero' }]; } },
  { id: 'FB3b', title: 'Time entry hours = clock out - clock in (duration of two date-times)', edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('time_entry_hours'), entityId: TIME, expression: arith('subtract', fld(F('time_entry_clock_out')), fld(F('time_entry_clock_in'))), rounding: 'halfAwayFromZero' }]; }, probeOnly: true },
  { id: 'FB3c', title: 'Time entry cost = hours x the worker\'s labour rate (a factor read through a link)', edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('time_entry_cost'), entityId: TIME, expression: arith('multiply', fld(F('time_entry_hours')), fld(F('worker_labour_rate'))), rounding: 'halfAwayFromZero' }]; }, probeOnly: true },
  { id: 'FB4', title: 'Operation actual hours = sum of its time entries (rollup over a reference link)', edit: (a) => { a.rollups = [...(a.rollups ?? []), rollup(OPERATION, 'job_operation_logged_hours', 'time_entry_job_operation', 'time_entry_hours')]; }, probeOnly: true },
  { id: 'FB5', title: 'Job actual material cost = sum of job materials (rollup over a reference link)', edit: (a) => { a.rollups = [...(a.rollups ?? []), rollup(JOB, 'fab_job_material_cost_total', 'job_material_job', 'job_material_cost')]; }, probeOnly: true },
  {
    id: 'FB6',
    title: 'Issue stock to a job: job material posts through the document-posting block to the inventory engine',
    probeOnly: true,
    edit: (a) => {
      const template = find(a, 'operations', 'operationId', fp('operation', 'bookkeeping_draft_post'));
      const update = find(a, 'operations', 'operationId', O('job_material_update'));
      a.operations.push({ ...update, operationId: O('job_material_issue'), effect: template.effect, documentPosting: {
        bindingVersion: 'documentPosting/v1', engine: 'northstar.inventory:capability.posting',
        header: { entity: MATERIAL }, lines: { relation: R('job_material_lines_parent') },
        state: { field: `${NS}:derived_state_field.machine.custom_remnant`, from: S('remnant_reserved'), to: S('remnant_consumed') },
        roles: { item: R('job_material_item'), quantity: F('job_material_quantity') }, options: {} } });
    },
  },
  {
    id: 'FB7',
    title: 'Job value: variance = quoted cost - (actual material + actual labour) (derived on the job)',
    edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('fab_job_contract_value'), entityId: JOB, expression: arith('subtract', fld(F('fab_job_quoted_cost')), arith('add', fld(F('fab_job_actual_material_cost')), fld(F('fab_job_actual_labour_cost')))), rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F('fab_job_actual_material_cost'), value: '0' }, { fieldId: F('fab_job_actual_labour_cost'), value: '0' }] }]; },
    probeOnly: true,
  },
];
