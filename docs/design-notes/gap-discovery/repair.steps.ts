/**
 * App 3 (the repair shop of an equipment rental company, also serving outside
 * customers) authored as a tenant on main. Every block named is a general one
 * (charter rule 17). Layer A = Customize patches; layer B = definition edits.
 */
import {
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../../packages/canonical-model/src/index.js';
import { NS, ref, type Json, type Step } from './lib.js';

const E = (l: string) => `${NS}:entity.custom_${l}`;
const F = (l: string) => `${NS}:field.custom_${l}`;
const R = (l: string) => `${NS}:relation.custom_${l}`;
const O = (l: string) => `${NS}:operation.custom_${l}`;
const Q = (l: string) => `${NS}:query.custom_${l}`;
const S = (l: string) => `${NS}:state.custom_${l}`;
const PARTY = `${NS}:entity.party`;
const ITEM = `${NS}:entity.item`;
const LOCATION = `${NS}:entity.location`;
const PO_LINE = `${NS}:entity.purchase_order_line`;
const INV_TXN = `${NS}:entity.inventory_transaction`;
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const qty = (label: string, unit: string, scale = 2) => ({ label, type: 'quantity', unit, scale });
const dt = (entity: string, local: string, label: string) => ({
  kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity }, fieldId: F(local), label, required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});

const UNIT = E('equipment_unit');
const INSPECTION = E('inspection');
const CHECKLIST = E('inspection_lines');
const TEMPLATE = E('checklist_template');
const WO = E('work_order');
const TASKS = E('work_order_task');
const CHARGES = E('work_order_lines');
const TIME = E('time_entry');
const PARTS = E('parts_request');
const PM_PLAN = E('pm_plan');
const PM = E('pm_schedule');
const HOLD = E('rental_hold');
const INVOICE = E('repair_invoice');
const CLAIM = E('warranty_claim');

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
const lit = (scalar: Json) => ({ kind: 'literal', schemaVersion: 'v6', scalar });
const validation = (local: string, targetId: string, ops: string[], message: string, predicate: Json, anchors: string[]) => ({
  kind: 'addValidation',
  rule: {
    kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_${local}`, targetId,
    boundOperationIds: ops, trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
    message, fieldAnchors: anchors, predicate,
  },
});
const workflow = (workflowId: string, trigger: Json, operations: string[], queries: string[], c: string) => ({
  kind: 'saveWorkflow',
  workflow: { schemaVersion: 'v6', workflowId, trigger: { triggerVersion: 'v1', ...trigger }, bodyDigest: c.repeat(64), grants: { operations, queries } },
});

// ---------------------------------------------------------------- layer A
export const repairSteps: Step[] = [
  {
    id: 'S1a',
    title: 'Unit: fleet or customer-owned, owner link, meter, type, 7-state status incl. soft/hard down',
    patches: [{
      kind: 'changeSet',
      patches: [
        { kind: 'addRecordType', label: 'Equipment unit', companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Serial number', type: 'text' }, qty('Hour meter', 'h', 1),
            { label: 'Ownership', type: 'choice', options: ['Fleet', 'Customer'] }, { label: 'Warranty until', type: 'date' }] },
        { kind: 'addLink', entity: UNIT, label: 'Equipment type', target: ITEM, required: true },
        { kind: 'addLink', entity: UNIT, label: 'Owner', target: PARTY },
        { kind: 'addLink', entity: UNIT, label: 'Home yard', target: LOCATION },
        { kind: 'declareLifecycle', entity: UNIT, initial: 'Available',
          states: [{ label: 'Available', role: 'success' }, { label: 'On rent', role: 'inProgress' }, { label: 'Awaiting inspection', role: 'attention' },
            { label: 'Soft down', role: 'attention' }, { label: 'Hard down', role: 'blocked' }, { label: 'In repair', role: 'blocked' }, { label: 'Retired' }],
          transitions: [
            { label: 'Send out', from: 'Available', to: 'On rent' }, { label: 'Receive back', from: 'On rent', to: 'Awaiting inspection' },
            { label: 'Pass', from: 'Awaiting inspection', to: 'Available' }, { label: 'Flag soft down', from: 'Awaiting inspection', to: 'Soft down' },
            { label: 'Flag hard down', from: 'Awaiting inspection', to: 'Hard down' }, { label: 'Start repair', from: 'Hard down', to: 'In repair' },
            { label: 'Release', from: 'In repair', to: 'Available' }, { label: 'Release soft', from: 'Soft down', to: 'Available' },
          ] },
      ],
    }],
  },
  { id: 'S1b', title: 'PM interval hours on the equipment type (= built-in item)',
    patches: [{ kind: 'addField', entity: ITEM, field: qty('PM interval hours', 'h', 1), screens: 'record' }] },
  {
    id: 'S2a',
    title: 'Inspection: unit link, checklist lines (item, Pass/Soft down/Hard down, note), photo, outcome lifecycle',
    patches: [{
      kind: 'changeSet',
      patches: [
        { kind: 'addRecordType', label: 'Inspection', companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }, qty('Meter reading', 'h', 1), { label: 'Source', type: 'choice', options: ['Rental return', 'Walk-in', 'PM'] }] },
        { kind: 'addLink', entity: INSPECTION, label: 'Unit', target: UNIT, required: true },
        { kind: 'addLineTable', entity: INSPECTION, label: 'Checklist',
          fields: [{ label: 'Check', type: 'text' }, { label: 'Result', type: 'choice', options: ['Pass', 'Soft down', 'Hard down'] }, { label: 'Note', type: 'text' }] },
        { kind: 'declareLifecycle', entity: INSPECTION, initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Passed', role: 'success' }, { label: 'Soft down', role: 'attention' }, { label: 'Hard down', role: 'blocked' }],
          transitions: [{ label: 'Pass', from: 'Open', to: 'Passed' }, { label: 'Soft down', from: 'Open', to: 'Soft down' }, { label: 'Hard down', from: 'Open', to: 'Hard down' }] },
      ],
    }],
  },
  { id: 'S2b', title: 'Checklist template per equipment type (record + lines + type link)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Checklist template', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }] },
      { kind: 'addLink', entity: TEMPLATE, label: 'Equipment type', target: ITEM },
      { kind: 'addLineTable', entity: TEMPLATE, label: 'Items', fields: [{ label: 'Check', type: 'text' }] },
    ] }] },
  { id: 'S2c', title: 'Workflow: inspection created -> copy the type template lines into its checklist',
    patches: [workflow('inspection-checklist-from-template', { kind: 'recordCreated', recordTypeId: INSPECTION },
      [O('inspection_lines_create')], [Q('inspection_get'), Q('checklist_template_list'), Q('checklist_template_lines_list')], 'a')] },
  { id: 'S2d', title: 'Workflow: inspection -> Hard down moves the unit to Hard down',
    patches: [workflow('inspection-hard-down', { kind: 'recordTransitioned', recordTypeId: INSPECTION, toStateId: S('inspection_hard_down') },
      [O('equipment_unit_action_flag_hard_down')], [Q('inspection_get')], 'b')] },
  { id: 'S2e', title: 'Checklist line links to a component item (link FROM a line row)',
    patches: [{ kind: 'addLink', entity: CHECKLIST, label: 'Equipment type', target: ITEM }] },
  {
    id: 'S3a',
    title: 'Work order: unit, customer, inspection, bill-to, 8 states, task lines, charge lines',
    patches: [{
      kind: 'changeSet',
      patches: [
        { kind: 'addRecordType', label: 'Work order', companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Complaint', type: 'longText' },
            { label: 'Bill to', type: 'choice', options: ['Internal fleet', 'Customer', 'Warranty'] }, ] },
        { kind: 'addLink', entity: WO, label: 'Unit', target: UNIT, required: true },
        { kind: 'addLink', entity: WO, label: 'Customer', target: PARTY },
        { kind: 'addLink', entity: WO, label: 'Inspection', target: INSPECTION },
        { kind: 'declareLifecycle', entity: WO, initial: 'Open',
          states: ['Open', 'Scheduled', 'In progress', 'Waiting parts', 'Waiting vendor', 'Completed', 'Invoiced', 'Cancelled'].map((label) => ({ label })),
          transitions: [
            { label: 'Schedule', from: 'Open', to: 'Scheduled' }, { label: 'Start', from: 'Scheduled', to: 'In progress' },
            { label: 'Wait for parts', from: 'In progress', to: 'Waiting parts' }, { label: 'Parts in', from: 'Waiting parts', to: 'In progress' },
            { label: 'Wait for vendor', from: 'In progress', to: 'Waiting vendor' }, { label: 'Vendor done', from: 'Waiting vendor', to: 'In progress' },
            { label: 'Complete', from: 'In progress', to: 'Completed' }, { label: 'Invoice', from: 'Completed', to: 'Invoiced' }, { label: 'Cancel', from: 'Open', to: 'Cancelled' },
          ] },
        { kind: 'addLineTable', entity: WO, label: 'Charges',
          fields: [{ label: 'Description', type: 'text' }, { label: 'Kind', type: 'choice', options: ['Labour', 'Part', 'Outside work'] },
            { label: 'Quantity', type: 'decimal', scale: 2 }, { label: 'Unit cost', ...money }, { label: 'Markup percent', type: 'decimal', scale: 2 },
            { label: 'Cost', ...money }, { label: 'Sell', ...money }, { label: 'Warranty covered', type: 'yesNo' }] },
      ],
    }],
  },
  { id: 'S3a2', title: 'A second line table (Tasks) on the work order',
    patches: [{ kind: 'addLineTable', entity: WO, label: 'Tasks', fields: [{ label: 'Task', type: 'text' }] }] },
  { id: 'S3a3', title: 'Workaround: Work order task as its own record type linked to the work order',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Work order task', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, qty('Estimated hours', 'h', 2)] },
      { kind: 'addLink', entity: TASKS, label: 'Work order', target: WO, required: true },
      { kind: 'addLink', entity: TASKS, label: 'Mechanic', target: PARTY },
      { kind: 'declareLifecycle', entity: TASKS, initial: 'To do', states: [{ label: 'To do' }, { label: 'Doing', role: 'inProgress' }, { label: 'Done', role: 'success' }],
        transitions: [{ label: 'Begin', from: 'To do', to: 'Doing' }, { label: 'Finish', from: 'Doing', to: 'Done' }] },
    ] }] },
  { id: 'S3b', title: 'Per-row lifecycle on a line table (the charge lines: Planned/Done)',
    patches: [{ kind: 'declareLifecycle', entity: CHARGES, initial: 'Planned', states: [{ label: 'Planned' }, { label: 'Done' }], transitions: [{ label: 'Finish', from: 'Planned', to: 'Done' }] }] },
  { id: 'S3c', title: 'Workflow: inspection -> Hard down opens a work order',
    patches: [workflow('hard-down-opens-work-order', { kind: 'recordTransitioned', recordTypeId: INSPECTION, toStateId: S('inspection_hard_down') },
      [O('work_order_create')], [Q('inspection_get')], 'c')] },
  { id: 'S4a', title: 'Time entry: work order, mechanic (party), start/end date-times, hours',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Time entry', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, qty('Hours', 'h', 2), { label: 'Task', type: 'text' }] },
      { kind: 'addLink', entity: TIME, label: 'Work order', target: WO, required: true },
      { kind: 'addLink', entity: TIME, label: 'Mechanic', target: PARTY, required: true },
      dt(TIME, 'time_entry_clock_in', 'Clock in'), dt(TIME, 'time_entry_clock_out', 'Clock out'),
    ] }] },
  { id: 'S4b', title: 'Time entry links to the task it was clocked against (task = own record type)',
    patches: [{ kind: 'addLink', entity: TIME, label: 'Task', target: TASKS }] },
  { id: 'S4b2', title: 'A link TO a line row (time entry -> work order charge line)',
    patches: [{ kind: 'addLink', entity: TIME, label: 'Charge line', target: CHARGES }] },
  { id: 'S4c', title: 'Mechanic labour rate (money) on the built-in party',
    patches: [{ kind: 'addField', entity: PARTY, field: { label: 'Labour rate', type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } }, screens: 'record' }] },
  { id: 'S4d', title: 'Mechanic on a charge line (link FROM a line row)',
    patches: [{ kind: 'addLink', entity: CHARGES, label: 'Mechanic', target: PARTY }] },
  { id: 'S5a', title: 'Parts request: work order + item links, qty, status',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Parts request', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, qty('Quantity', 'each', 2)] },
      { kind: 'addLink', entity: PARTS, label: 'Work order', target: WO, required: true },
      { kind: 'addLink', entity: PARTS, label: 'Part', target: ITEM, required: true },
      { kind: 'addLink', entity: PARTS, label: 'From location', target: LOCATION },
      { kind: 'declareLifecycle', entity: PARTS, initial: 'Requested', states: [{ label: 'Requested' }, { label: 'Issued', role: 'success' }, { label: 'Ordered', role: 'inProgress' }],
        transitions: [{ label: 'Issue', from: 'Requested', to: 'Issued' }, { label: 'Order', from: 'Requested', to: 'Ordered' }, { label: 'Issue ordered', from: 'Ordered', to: 'Issued' }] },
    ] }] },
  { id: 'S5b', title: 'Stock issue (built-in inventory transaction) links to the work order',
    patches: [{ kind: 'addLink', entity: INV_TXN, label: 'Work order', target: WO }] },
  { id: 'S5c', title: 'Workflow on the stock-posted fact -> parts request Issued',
    patches: [workflow('stock-issued', { kind: 'engineFactChanged', factId: 'northstar.inventory:fact.transaction_state', recordTypeId: PARTS, toValueId: 'northstar.inventory:value.posted' },
      [O('parts_request_action_issue')], [Q('parts_request_get')], 'd')] },
  { id: 'S6a', title: 'Outside work: purchase order line links to the work order',
    patches: [{ kind: 'addLink', entity: PO_LINE, label: 'Work order', target: WO }] },
  { id: 'S6b', title: 'Outside work: a text work-order reference on the built-in purchase order',
    patches: [{ kind: 'addField', entity: `${NS}:entity.purchase_order`, field: { label: 'Work order ref', type: 'text' }, screens: 'record' }] },
  { id: 'S7a', title: 'Rental hold record: unit link (the rental side that must be blocked)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Rental hold', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
      { kind: 'addLink', entity: HOLD, label: 'Unit', target: UNIT, required: true },
    ] }] },
  { id: 'S7b', title: 'Validation: a hold refuses a unit whose status (through the link) is not Available',
    patches: [validation('rental_hold_unit_available', HOLD, [O('rental_hold_create'), O('rental_hold_update')], 'This unit is down for repair.',
      { kind: 'comparison', schemaVersion: 'v6', operator: 'equal',
        left: { kind: 'path', schemaVersion: 'v6', relationIds: [R('rental_hold_unit')], fieldId: `${NS}:derived_state_field.machine.custom_equipment_unit` },
        right: lit({ kind: 'text', value: S('equipment_unit_available') }) }, [F('rental_hold_name')])] },
  { id: 'S8a', title: 'PM plan (type, interval hours/days, template) and per-unit PM schedule',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'PM plan', companyOwnership: 'tenantShared', fields: [{ label: 'Name', type: 'text', required: true }, qty('Interval hours', 'h', 1), { label: 'Interval days', type: 'number' }] },
      { kind: 'addLink', entity: PM_PLAN, label: 'Equipment type', target: ITEM, required: true },
      { kind: 'addLink', entity: PM_PLAN, label: 'Checklist', target: TEMPLATE },
      { kind: 'addRecordType', label: 'PM schedule', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, qty('Last done hours', 'h', 1), { label: 'Last done', type: 'date' }, qty('Next due hours', 'h', 1), { label: 'Next due', type: 'date' }] },
      { kind: 'addLink', entity: PM, label: 'Unit', target: UNIT, required: true },
      { kind: 'addLink', entity: PM, label: 'Plan', target: PM_PLAN, required: true },
    ] }] },
  { id: 'S8b', title: 'Workflow on a date: PM Next due reached -> open a PM work order',
    patches: [workflow('pm-due-by-date', { kind: 'dateReached', recordTypeId: PM, fieldId: F('pm_schedule_next_due') }, [O('work_order_create')], [Q('pm_schedule_get')], 'e')] },
  { id: 'S8c', title: 'Workflow on a condition: unit hour meter >= PM next due hours',
    patches: [workflow('pm-due-by-hours', { kind: 'conditionBecameTrue', recordTypeId: UNIT }, [O('work_order_create')], [Q('equipment_unit_get')], 'f')] },
  {
    id: 'S9a',
    title: 'Repair invoice (customer) with lines and a customer link; warranty claim to the manufacturer',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Repair invoice', companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' },
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))] },
        { kind: 'declareLifecycle', entity: INVOICE, initial: 'Draft', states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })), transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }] },
        { kind: 'addLineTable', entity: INVOICE, label: 'Lines', fields: [{ label: 'Description', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 2 }, { label: 'Unit price', ...money }, { label: 'Amount', ...money }] },
        { kind: 'addLink', entity: INVOICE, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: INVOICE, label: 'Work order', target: WO },
      ] },
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Warranty claim', companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Claim reference', type: 'text' },
            ...['Claimed', 'Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))] },
        { kind: 'declareLifecycle', entity: CLAIM, initial: 'Draft', states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void', 'Rejected'].map((label) => ({ label })),
          transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }, { label: 'Reject', from: 'Open', to: 'Rejected' }] },
        { kind: 'addLink', entity: CLAIM, label: 'Customer', target: PARTY, required: true },
        { kind: 'addLink', entity: CLAIM, label: 'Work order', target: WO, required: true },
      ] },
    ],
  },
  { id: 'S9b', title: 'Workflow: work order Completed -> draft the repair invoice from the charge lines',
    patches: [workflow('wo-to-invoice', { kind: 'recordTransitioned', recordTypeId: WO, toStateId: S('work_order_completed') },
      [O('repair_invoice_create'), O('repair_invoice_lines_create')], [Q('work_order_get'), Q('work_order_lines_list')], '1')] },
  { id: 'S9c', title: 'Workflow: work order Completed -> unit Release (blocks lifted)',
    patches: [workflow('wo-releases-unit', { kind: 'recordTransitioned', recordTypeId: WO, toStateId: S('work_order_completed') },
      [O('equipment_unit_action_release')], [Q('work_order_get')], '2')] },
];

// ---------------------------------------------------------------- layer B
const arith = (operator: string, left: Json, right: Json) => ({ kind: 'arithmetic', operator, left, right });
const fld = (fieldId: string) => ({ kind: 'field', fieldId });
const one = { kind: 'decimalLiteral', value: '1' };
const rollup = (fieldId: string, entityId: string, relationId: string, aggregand: string, extra: Json = {}) =>
  ({ schemaVersion: 'v6', fieldId, entityId, label: 'Total', relationId, operator: 'sum', aggregandFieldId: aggregand, maximumLines: 1000, materialize: 'onRead', ...extra });

function openItem(a: Json, local: string) {
  const issue = find(a, 'operations', 'operationId', O(`${local}_action_issue`));
  issue.effect = { capability: ref('capabilityReference', OPEN_ITEM_ISSUE_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' };
  issue.tier = 'o1'; issue.confirmation = 'humanRequired'; delete issue.precondition;
  find(a, 'fields', 'fieldId', F(`${local}_number`)).numbering = {
    kind: 'documentSequence', sequenceId: `${NS}:sequence.custom_${local}_number`, prefix: local === 'repair_invoice' ? 'RI' : 'WC',
    minimumDigits: 6, start: 1, assignOn: { transitionId: `${NS}:transition.custom_${local}_issue` }, scope: 'legalEntity',
  };
  const draftOnly = { field: ref('fieldReference', `${NS}:derived_state_field.machine.custom_${local}`), kind: 'fieldComparisonPredicate', operator: 'equals', schemaVersion: 'v6', value: { kind: 'textValue', schemaVersion: 'v6', value: S(`${local}_draft`) } };
  for (const verb of ['update', 'archive', 'restore']) find(a, 'operations', 'operationId', O(`${local}_${verb}`)).precondition = draftOnly;
  const written = new Set(['number', 'subtotal', 'total', 'applied', 'balance'].map((r) => F(`${local}_${r}`)));
  for (const s of a.surfaces) { const ed = s.documentEditor; if (!ed) continue; for (const k of ['headerFields', 'lineFields', 'createValues']) if (Array.isArray(ed[k])) ed[k] = ed[k].filter((e: Json) => !written.has(e.fieldId)); }
  if (!a.capabilityRequirements.some((c: Json) => c.capabilityId === OPEN_ITEM_ISSUE_CAPABILITY)) a.capabilityRequirements.push(capabilityRequirement(OPEN_ITEM_ISSUE_CAPABILITY));
  a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F(`${local}_currency`), entityId: E(local) }];
  const states = { machineId: `${NS}:machine.custom_${local}`, draft: S(`${local}_draft`), open: S(`${local}_open`), partiallySettled: S(`${local}_partially_settled`), settled: S(`${local}_settled`), void: S(`${local}_void`) };
  a.openItems = [...(a.openItems ?? []), {
    schemaVersion: 'v6', entityId: E(local), direction: 'receivable', side: 'debit', counterpartyRelationId: R(`${local}_customer`),
    currencyFieldId: F(`${local}_currency`), numberFieldId: F(`${local}_number`), subtotalFieldId: F(`${local}_subtotal`), totalFieldId: F(`${local}_total`),
    appliedFieldId: F(`${local}_applied`), balanceFieldId: F(`${local}_balance`),
    ...(local === 'repair_invoice' ? { lines: { relationId: R('repair_invoice_lines_parent'), amountFieldId: F('repair_invoice_lines_amount') } } : { amountFieldId: F('warranty_claim_claimed') }),
    states, issue: { operationId: O(`${local}_action_issue`), transitionId: `${NS}:transition.custom_${local}_issue` },
  }];
}

export const repairEdits: Step[] = [
  { id: 'B1', title: 'Charge line cost = qty x unit cost; sell = cost x (1 + markup%); header total cost/sell rollups',
    edit: (a) => {
      a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('work_order_currency'), entityId: WO }];
      a.derivedDecimals = [...(a.derivedDecimals ?? []),
        { schemaVersion: 'v6', fieldId: F('work_order_lines_cost'), entityId: CHARGES, expression: arith('multiply', fld(F('work_order_lines_quantity')), fld(F('work_order_lines_unit_cost'))), rounding: 'halfAwayFromZero' },
        { schemaVersion: 'v6', fieldId: F('work_order_lines_sell'), entityId: CHARGES,
          expression: arith('multiply', arith('multiply', fld(F('work_order_lines_quantity')), fld(F('work_order_lines_unit_cost'))), arith('add', one, arith('multiply', fld(F('work_order_lines_markup_percent')), { kind: 'decimalLiteral', value: '0.01' }))),
          rounding: 'halfAwayFromZero', absentAs: [{ fieldId: F('work_order_lines_markup_percent'), value: '0' }] }];
      a.rollups = [...(a.rollups ?? []),
        rollup(F('work_order_cost_total'), WO, R('work_order_lines_parent'), F('work_order_lines_cost')),
        { ...rollup(F('work_order_sell_total'), WO, R('work_order_lines_parent'), F('work_order_lines_sell')), label: 'Total sell' }];
    } },
  { id: 'B2', title: 'Labour-only subtotal: a rollup filtered by Kind = Labour', probeOnly: true,
    edit: (a) => {
      a.rollups.push({ ...rollup(F('work_order_labour_total'), WO, R('work_order_lines_parent'), F('work_order_lines_sell')), label: 'Labour total',
        where: { kind: 'fieldComparisonPredicate', schemaVersion: 'v6', operator: 'equals', field: ref('fieldReference', F('work_order_lines_kind')), value: { kind: 'textValue', schemaVersion: 'v6', value: `${NS}:option.custom_work_order_lines_kind_labour` } } });
    } },
  { id: 'B3', title: 'Time entry hours derived = clock out - clock in', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('time_entry_hours'), entityId: TIME,
        expression: arith('subtract', fld(F('time_entry_clock_out')), fld(F('time_entry_clock_in'))), rounding: 'halfAwayFromZero' }];
    } },
  { id: 'B4', title: 'Actual labour hours on the work order = sum of linked time entries (rollup over a to-many reference link)', probeOnly: true,
    edit: (a) => {
      a.rollups = [...(a.rollups ?? []), { ...rollup(F('work_order_actual_hours'), WO, R('time_entry_work_order'), F('time_entry_hours')), label: 'Actual hours' }];
    } },
  { id: 'B5', title: 'PM next due hours derived = last done + plan interval (through the plan link)', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('pm_schedule_next_due_hours'), entityId: PM,
        expression: arith('add', fld(F('pm_schedule_last_done_hours')), { kind: 'path', relationIds: [R('pm_schedule_plan')], fieldId: F('pm_plan_interval_hours') }), rounding: 'halfAwayFromZero' }];
    } },
  { id: 'B6w', title: 'Warranty claim (with a Rejected state) as a receivable open item against the manufacturer', probeOnly: true, edit: (a) => openItem(a, 'warranty_claim') },
  { id: 'B6', title: 'Repair invoice as a receivable open item (per-company numbering, issue, line amount)',
    edit: (a) => { openItem(a, 'repair_invoice'); a.derivedDecimals = [...(a.derivedDecimals ?? []), { schemaVersion: 'v6', fieldId: F('repair_invoice_lines_amount'), entityId: E('repair_invoice_lines'), expression: arith('multiply', fld(F('repair_invoice_lines_quantity')), fld(F('repair_invoice_lines_unit_price'))), rounding: 'halfAwayFromZero' }]; } },
  { id: 'B7', title: 'Internal fleet cost posts to the ledger: documentPosting on Complete with the ledger engine', probeOnly: true,
    edit: (a) => {
      const complete = find(a, 'operations', 'operationId', O('work_order_action_complete'));
      complete.effect = { kind: 'registeredCapabilityEffect', schemaVersion: 'v6', capability: ref('capabilityReference', 'northstar.ledger:capability.general_ledger') };
      complete.tier = 'o1'; complete.confirmation = 'humanRequired';
      complete.documentPosting = { bindingVersion: 'documentPosting/v1', engine: 'northstar.ledger:capability.general_ledger', header: { entity: WO }, lines: { relation: R('work_order_lines_parent') },
        state: { field: `${NS}:derived_state_field.machine.custom_work_order`, from: S('work_order_in_progress'), to: S('work_order_completed') },
        roles: { kind: F('work_order_bill_to'), currency: F('work_order_currency'), date: F('work_order_name'), number: F('work_order_lines_quantity'), account: F('work_order_lines_description'), side: F('work_order_lines_kind'), amount: F('work_order_lines_cost') }, options: {} };
    } },
  { id: 'B7b', title: 'As B7, with the two work-order Completed workflows removed', probeOnly: true,
    edit: (a) => { repairEdits.find((x) => x.id === 'B7')!.edit!(a); a.workflows = (a.workflows ?? []).filter((w: Json) => w.trigger?.recordTypeId !== WO); if (!a.workflows.length) delete a.workflows; } },
  { id: 'B8', title: 'Parts issue posts stock out to the work order: documentPosting with an inventory engine', probeOnly: true,
    edit: (a) => {
      const issue = find(a, 'operations', 'operationId', O('parts_request_action_issue'));
      issue.documentPosting = { bindingVersion: 'documentPosting/v1', engine: 'northstar.inventory:capability.stock_issue', header: { entity: PARTS }, lines: { relation: R('parts_request_work_order') },
        state: { field: `${NS}:derived_state_field.machine.custom_parts_request`, from: S('parts_request_requested'), to: S('parts_request_issued') },
        roles: { item: R('parts_request_part'), quantity: F('parts_request_quantity') }, options: {} };
    } },
];
