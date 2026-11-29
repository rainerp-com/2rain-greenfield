/**
 * App 3 (logistics / trucking) authored as a tenant on main. A generic carrier
 * is the test case only; every block named here is a general one (rule 17).
 * Layer A = Customize patches; layer B = definition-only edits.
 */
import { BOOKING_CAPABILITY, OPEN_ITEM_APPLY_CAPABILITY, OPEN_ITEM_ISSUE_CAPABILITY } from '../../../packages/canonical-model/src/index.js';
import { draftMapRevision, mapTargets } from '../../../packages/customization/src/map-revision.js';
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
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const qty = (label: string, unit: string, scale = 0) => ({ label, type: 'quantity', unit, scale });
const dt = (entity: string, local: string, label: string) => ({
  kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity }, fieldId: F(local), label, required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const LOC = E('location');
const SHIP = E('shipment_order');
const PIECES = E('shipment_order_lines');
const ACC = E('rate_quote_lines');
const QUOTE = E('rate_quote');
const TRUCK = E('truck');
const TRAILER = E('trailer');
const LOAD = E('load');
const DRIVER = E('driver');
const DUTY = E('duty_log');
const STOP = E('stop');
const INV = E('freight_invoice');
const BILL = E('carrier_bill');
const MAINT = E('maintenance_plan');
const lit = (value: string) => ({ kind: 'literal', schemaVersion: 'v6', scalar: { kind: 'decimal', value, precision: 38, scale: 18, currency: null, unit: null } });
const cmp = (operator: string, left: Json, right: Json) => ({ kind: 'comparison', schemaVersion: 'v6', operator, left, right });
const fv = (fieldId: string) => ({ kind: 'field', schemaVersion: 'v6', fieldId, select: 'value' });
const rule = (local: string, target: string, ops: string[], anchor: string, predicate: Json) => ({
  kind: 'addValidation',
  rule: {
    kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_${local}`, targetId: target,
    boundOperationIds: ops, trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
    message: 'Not allowed.', fieldAnchors: [anchor], predicate,
  },
});
const wf = (workflowId: string, trigger: Json, operations: string[], queries: string[], d: string) => ({
  kind: 'saveWorkflow', workflow: { schemaVersion: 'v6', workflowId, trigger, bodyDigest: d.repeat(64), grants: { operations, queries } },
});
const lifecycle = (entity: string, initial: string, states: string[], transitions: [string, string, string][]) => ({
  kind: 'declareLifecycle', entity, initial, states: states.map((label) => ({ label })),
  transitions: transitions.map(([label, from, to]) => ({ label, from, to })),
});
const openItemDoc = (label: string, counterparty: string) => ({
  kind: 'changeSet',
  patches: [
    { kind: 'addRecordType', label, companyOwnership: 'entityOwned', fields: [
      { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
      { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' },
      ...['Subtotal', 'Tax', 'Total', 'Applied', 'Balance'].map((l) => ({ label: l, ...money }))] },
    lifecycle(E(label.toLowerCase().replace(/ /g, '_')), 'Draft', ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open']]),
    { kind: 'addLineTable', entity: E(label.toLowerCase().replace(/ /g, '_')), label: 'Lines', fields: [
      { label: 'Description', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 },
      { label: 'Unit price', ...money }, { label: 'Tax code', type: 'text' }, { label: 'Amount', ...money }] },
    { kind: 'addLink', entity: E(label.toLowerCase().replace(/ /g, '_')), label: counterparty, target: PARTY, required: true },
  ],
});

// ---------------------------------------------------------------- layer A
export const logisticsSteps: Step[] = [
  { id: 'L1a', title: 'Shipper/consignee location: address, zone, dock hours, linked to the customer',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Location', companyOwnership: 'tenantShared', fields: [
        { label: 'Name', type: 'text', required: true }, { label: 'Dock hours', type: 'text' },
        { label: 'Appointment required', type: 'yesNo' }, { label: 'Zone', type: 'choice', options: ['Zone A', 'Zone B', 'Zone C', 'Zone D'] }] },
      { kind: 'addAddressField', schemaVersion: 'v6', entity: LOC, fieldId: F('location_address'), label: 'Address', required: true },
      { kind: 'addLink', entity: LOC, label: 'Customer', target: PARTY }] }] },
  { id: 'L1b', title: 'Contracted fuel surcharge percent on the built-in customer (decimal on party)',
    patches: [{ kind: 'addField', entity: PARTY, field: { label: 'Fuel surcharge percent', type: 'decimal', scale: 2 }, screens: 'record' }] },
  { id: 'L2a', title: 'Shipment order: header, customer, origin, destination, 8-state lifecycle, piece lines',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Shipment order', companyOwnership: 'entityOwned', fields: [
        { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' }, { label: 'Service level', type: 'choice', options: ['LTL', 'FTL', 'Expedited'] },
        { label: 'Pickup date', type: 'date' }, { label: 'Delivery date', type: 'date' },
        qty('Distance', 'km'), qty('Total weight', 'kg'), { label: 'Pallets', type: 'number' },
        { label: 'Rate per km', ...money }, { label: 'Fuel surcharge percent', type: 'decimal', scale: 2 },
        { label: 'Linehaul', ...money }, { label: 'Fuel surcharge', ...money }, { label: 'Accessorial total', ...money }, { label: 'Total', ...money }] },
      { kind: 'addLink', entity: SHIP, label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: SHIP, label: 'Origin', target: LOC, required: true },
      { kind: 'addLink', entity: SHIP, label: 'Destination', target: LOC, required: true },
      lifecycle(SHIP, 'Ordered', ['Ordered', 'Quoted', 'Booked', 'Planned', 'In transit', 'Delivered', 'Invoiced', 'Cancelled'], [
        ['Quote', 'Ordered', 'Quoted'], ['Book', 'Quoted', 'Booked'], ['Plan', 'Booked', 'Planned'], ['Depart', 'Planned', 'In transit'],
        ['Deliver', 'In transit', 'Delivered'], ['Invoice', 'Delivered', 'Invoiced'], ['Cancel', 'Ordered', 'Cancelled']]),
      { kind: 'addLineTable', entity: SHIP, label: 'Pieces', fields: [
        { label: 'Description', type: 'text' }, { label: 'Pieces', type: 'number' }, qty('Weight', 'kg'),
        qty('Length', 'cm'), qty('Width', 'cm'), qty('Height', 'cm'),
        { label: 'Freight class', type: 'choice', options: ['50', '70', '100', '150', '250'] }, { label: 'Hazmat', type: 'yesNo' }] }] }] },
  { id: 'L2w', title: 'Workaround: shipment order with 7 header fields and 3 links; pricing moves to a rate quote record',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Shipment order', companyOwnership: 'entityOwned', fields: [
        { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' }, { label: 'Service level', type: 'choice', options: ['LTL', 'FTL', 'Expedited'] },
        { label: 'Pickup date', type: 'date' }, qty('Distance', 'km'), qty('Total weight', 'kg')] },
      { kind: 'addLink', entity: SHIP, label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: SHIP, label: 'Origin', target: LOC, required: true },
      { kind: 'addLink', entity: SHIP, label: 'Destination', target: LOC, required: true },
      lifecycle(SHIP, 'Ordered', ['Ordered', 'Quoted', 'Booked', 'Planned', 'In transit', 'Delivered', 'Invoiced', 'Cancelled'], [
        ['Quote', 'Ordered', 'Quoted'], ['Book', 'Quoted', 'Booked'], ['Plan', 'Booked', 'Planned'], ['Depart', 'Planned', 'In transit'],
        ['Deliver', 'In transit', 'Delivered'], ['Invoice', 'Delivered', 'Invoiced'], ['Cancel', 'Ordered', 'Cancelled']]),
      { kind: 'addLineTable', entity: SHIP, label: 'Pieces', fields: [
        { label: 'Description', type: 'text' }, { label: 'Pieces', type: 'number' }, qty('Weight', 'kg'),
        qty('Length', 'cm'), qty('Width', 'cm'), qty('Height', 'cm'),
        { label: 'Freight class', type: 'choice', options: ['50', '70', '100', '150', '250'] }, { label: 'Hazmat', type: 'yesNo' }] }] }] },
  { id: 'L2b', title: 'Piece line links to the commodity (catalog item)',
    patches: [{ kind: 'addLink', entity: PIECES, label: 'Commodity', target: ITEM }] },
  { id: 'L2c', title: 'A ninth shipment status (On hold)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Nine state shipment probe', fields: [{ label: 'Name', type: 'text' }] },
      lifecycle(E('nine_state_shipment_probe'), 'Ordered', ['Ordered', 'Quoted', 'Booked', 'Planned', 'In transit', 'Delivered', 'Invoiced', 'Cancelled', 'On hold'], [['Quote', 'Ordered', 'Quoted']])] }] },
  { id: 'L3a', title: 'Freight rate plan: pickup charge, per-km meter, fuel surcharge as % of linehaul',
    patches: [{ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: {
      schemaVersion: 'v6', id: 'freight', version: '1', currency: 'CAD', serviceUnit: 'each', schedule: { kind: 'onServiceEnd' },
      slots: [{ kind: 'money', id: 'pickup_fee', currency: 'CAD', scale: 2 }, { kind: 'money', id: 'per_km', currency: 'CAD', scale: 4 },
        { kind: 'quantity', id: 'free_km', unit: 'km', scale: 0 }, { kind: 'percentage', id: 'fuel_pct', scale: 2 }],
      components: [
        { id: 'pickup', kind: 'fixed', base: 'enrollment', stage: 'afterCapBeforeTax', taxClassification: 'standard', amount: 'pickup_fee', occurrence: { kind: 'oneOff', at: 'serviceStart' } },
        { id: 'linehaul', kind: 'meter', stage: 'afterCapBeforeTax', taxClassification: 'standard', streamId: 'odometer', unit: 'km', overageRate: 'per_km', allowanceBasis: { kind: 'perCycle', quantity: 'free_km' } },
        { id: 'fuel', kind: 'percentage', stage: 'afterCapBeforeTax', taxClassification: 'standard', rate: 'fuel_pct', base: { componentId: 'linehaul', stage: 'net' } }] } }] },
  { id: 'L3b', title: 'Lane rate table as data: origin zone, destination zone, weight break, rate per 100 kg',
    patches: [{ kind: 'addRecordType', label: 'Lane rate', companyOwnership: 'tenantShared', fields: [
      { label: 'Name', type: 'text', required: true }, { label: 'Origin zone', type: 'choice', options: ['Zone A', 'Zone B', 'Zone C', 'Zone D'] },
      { label: 'Destination zone', type: 'choice', options: ['Zone A', 'Zone B', 'Zone C', 'Zone D'] }, qty('Minimum weight', 'kg'),
      { label: 'Currency', type: 'currency', required: true }, { label: 'Rate per hundred kg', ...money }, { label: 'Valid from', type: 'date' }] }] },
  { id: 'L3w', title: 'Rate quote record (copies distance/weight) linked to shipment and lane rate; header pricing fields',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Rate quote', companyOwnership: 'entityOwned', fields: [
        { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
        qty('Distance', 'km'), qty('Total weight', 'kg'), { label: 'Rate per km', ...money }, { label: 'Fuel surcharge percent', type: 'decimal', scale: 2 },
        { label: 'Linehaul', ...money }, { label: 'Fuel surcharge', ...money }, { label: 'Total', ...money }] },
      { kind: 'addLink', entity: QUOTE, label: 'Shipment', target: SHIP, required: true },
      { kind: 'addLink', entity: QUOTE, label: 'Lane rate', target: E('lane_rate') },
      lifecycle(QUOTE, 'Draft', ['Draft', 'Sent', 'Accepted', 'Rejected'], [['Send', 'Draft', 'Sent'], ['Accept', 'Sent', 'Accepted'], ['Reject', 'Sent', 'Rejected']])] }] },
  { id: 'L4a', title: 'Equipment: truck (odometer) and trailer (max weight, pallets, type) with lifecycles; load (trip)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Truck', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Plate', type: 'text' }, qty('Odometer', 'km')] },
      lifecycle(TRUCK, 'Available', ['Available', 'Dispatched', 'In shop', 'Retired'], [['Dispatch', 'Available', 'Dispatched'], ['Release', 'Dispatched', 'Available'], ['Send to shop', 'Available', 'In shop'], ['Return from shop', 'In shop', 'Available']]),
      { kind: 'addRecordType', label: 'Trailer', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, qty('Max weight', 'kg'), { label: 'Max pallets', type: 'number' }, { label: 'Trailer type', type: 'choice', options: ['Dry van', 'Reefer', 'Flatbed'] }] },
      { kind: 'addRecordType', label: 'Load', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Number', type: 'text' }, { label: 'Planned date', type: 'date' }, qty('Planned weight', 'kg')] },
      lifecycle(LOAD, 'Planning', ['Planning', 'Dispatched', 'In transit', 'Completed', 'Cancelled'], [['Dispatch', 'Planning', 'Dispatched'], ['Depart', 'Dispatched', 'In transit'], ['Complete', 'In transit', 'Completed'], ['Cancel', 'Planning', 'Cancelled']]),
      { kind: 'addLink', entity: LOAD, label: 'Truck', target: TRUCK },
      { kind: 'addLink', entity: LOAD, label: 'Trailer', target: TRAILER }] },
      { kind: 'addLink', entity: SHIP, label: 'Load', target: LOAD }] },
  { id: 'L4d', title: 'Capacity rule: load planned weight <= its trailer max weight (path through the trailer link)',
    patches: [rule('load_capacity', LOAD, [O('load_create'), O('load_update')], F('load_planned_weight'),
      cmp('lessThanOrEqual', fv(F('load_planned_weight')), { kind: 'path', schemaVersion: 'v6', fieldId: F('trailer_max_weight'), relationIds: [R('load_trailer')] }))] },
  { id: 'L5a', title: 'Driver (licence and medical expiry) linked from the load; duty log with date-time intervals',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Driver', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Licence class', type: 'choice', options: ['Class 1', 'Class 3', 'Class 5'] }, { label: 'Licence expiry', type: 'date' }, { label: 'Medical expiry', type: 'date' }] },
      { kind: 'addLink', entity: LOAD, label: 'Driver', target: DRIVER },
      { kind: 'addRecordType', label: 'Duty log', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Duty status', type: 'choice', options: ['Off duty', 'Sleeper', 'Driving', 'On duty'] }, { label: 'Hours', type: 'decimal', scale: 2 }] },
      { kind: 'addLink', entity: DUTY, label: 'Driver', target: DRIVER, required: true },
      dt(DUTY, 'duty_log_started_at', 'Started at'), dt(DUTY, 'duty_log_ended_at', 'Ended at')] }] },
  { id: 'L5c', title: 'Rule: the driver licence must not expire before the load date (date through the driver link)',
    patches: [rule('load_driver_licence', LOAD, [O('load_create'), O('load_update')], F('load_planned_date'),
      cmp('lessThanOrEqual', fv(F('load_planned_date')), { kind: 'path', schemaVersion: 'v6', fieldId: F('driver_licence_expiry'), relationIds: [R('load_driver')] }))] },
  { id: 'L6a', title: 'Stop: kind, sequence, day, address, load and shipment links, window and actual date-times, lifecycle',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Stop', companyOwnership: 'entityOwned', fields: [
        { label: 'Name', type: 'text', required: true }, { label: 'Kind', type: 'choice', options: ['Pickup', 'Delivery'] },
        { label: 'Sequence', type: 'number' }, { label: 'Day', type: 'date' }, { label: 'Received by', type: 'text' },
        { label: 'Route', type: 'choice', options: ['North', 'South', 'City'] }] },
      { kind: 'addAddressField', schemaVersion: 'v6', entity: STOP, fieldId: F('stop_address'), label: 'Address', required: false },
      { kind: 'addLink', entity: STOP, label: 'Load', target: LOAD, required: true },
      { kind: 'addLink', entity: STOP, label: 'Shipment', target: SHIP },
      dt(STOP, 'stop_window_opens', 'Window opens'), dt(STOP, 'stop_window_closes', 'Window closes'),
      dt(STOP, 'stop_arrived_at', 'Arrived at'), dt(STOP, 'stop_departed_at', 'Departed at'),
      lifecycle(STOP, 'Planned', ['Planned', 'Arrived', 'Completed', 'Skipped'], [['Arrive', 'Planned', 'Arrived'], ['Complete', 'Arrived', 'Completed'], ['Skip', 'Planned', 'Skipped']])] }] },
  { id: 'L6b', title: 'Stops as a line table on the load with per-line window date-times',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addLineTable', entity: LOAD, label: 'Stop lines', fields: [{ label: 'Description', type: 'text' }, { label: 'Sequence', type: 'number' }] },
      dt(E('load_lines'), 'load_lines_window_opens', 'Line window opens')] }] },
  { id: 'L6b2', title: 'An address on a line row (stop lines without date-times)',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addLineTable', entity: LOAD, label: 'Drops', fields: [{ label: 'Description', type: 'text' }] },
      { kind: 'addAddressField', schemaVersion: 'v6', entity: E('load_lines'), fieldId: F('load_lines_address'), label: 'Drop address', required: false }] }] },
  { id: 'L6c', title: 'Dispatch map of stops: route order by sequence, grouped by route, day picker',
    patchesFrom: (a) => {
      const target = mapTargets(a as never).find((t) => t.frame.entityId === STOP);
      if (!target) throw new Error('no map target for Stop');
      return [draftMapRevision(target, { kind: 'addMapViewRevision', label: 'Dispatch map', surface: target.frame.listSurfaceId, addressFieldId: F('stop_address'), orderFieldId: F('stop_sequence'), groupFieldId: F('stop_route'), dayFieldId: F('stop_day'), timeZone: 'America/Edmonton', direction: 'asc' })];
    } },
  { id: 'L6c2', title: 'Dispatch map grouped by the load (a to-one link), not a choice',
    patchesFrom: (a) => {
      const target = mapTargets(a as never).find((t) => t.frame.entityId === STOP);
      if (!target) throw new Error('no map target for Stop');
      return [draftMapRevision(target, { kind: 'addMapViewRevision', label: 'Loads map', surface: target.frame.listSurfaceId, addressFieldId: F('stop_address'), orderFieldId: F('stop_sequence'), groupFieldId: R('stop_load'), direction: 'asc' })];
    } },
  { id: 'L6d', title: 'Rule: window closes after window opens (two date-times in a validation)',
    patches: [rule('stop_window_order', STOP, [O('stop_create'), O('stop_update')], F('stop_window_closes'),
      cmp('greaterThanOrEqual', fv(F('stop_window_closes')), fv(F('stop_window_opens'))))] },
  { id: 'L6e', title: 'Workflow: last delivery stop Completed -> shipment Deliver (guest code, no money)',
    patches: [wf('stop-completed-deliver', { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: STOP, toStateId: S('stop_completed') },
      [O('shipment_order_action_deliver')], [Q('stop_get'), Q('shipment_order_get')], 'a')] },
  { id: 'L7a', title: 'Proof of delivery: photo/signature-image/PDF files on the stop',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', entityId: STOP, fieldId: F('stop_pod'), categoryId: `${NS}:category.custom_stop_pod`,
        label: 'Proof of delivery', contentTypes: ['image/jpeg', 'image/png', 'application/pdf'], maxBytes: 10 * 1024 * 1024, maxCount: 5, required: false,
        retentionClass: 'northstar.documents:retention.manual', visibility: 'internal', documentExpiryDate: null },
      { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: STOP, fieldId: F('stop_pod'), label: 'Proof of delivery', maxCount: 5, required: false, allowedCategoryIds: [`${NS}:category.custom_stop_pod`] }] }] },
  { id: 'L7b', title: 'Rule: Complete needs a POD file (validation on a files field, bound to the transition)',
    patches: [rule('stop_pod_required', STOP, [O('stop_action_complete')], F('stop_pod'),
      { kind: 'required', schemaVersion: 'v6', operand: fv(F('stop_pod')) })] },
  { id: 'L8a', title: 'Accessorial lines on the shipment (detention, liftgate, layover, lumper...)',
    patches: [{ kind: 'addLineTable', entity: SHIP, label: 'Accessorials', fields: [
      { label: 'Charge type', type: 'choice', options: ['Detention', 'Liftgate', 'Layover', 'Lumper', 'Inside delivery', 'Redelivery'] },
      { label: 'Quantity', type: 'decimal', scale: 2 }, { label: 'Rate', ...money }, { label: 'Amount', ...money }] }] },
  { id: 'L8w', title: 'Workaround: accessorial lines on the rate quote instead',
    patches: [{ kind: 'addLineTable', entity: QUOTE, label: 'Accessorials', fields: [
      { label: 'Description', type: 'text' }, { label: 'Charge type', type: 'choice', options: ['Detention', 'Liftgate', 'Layover', 'Lumper', 'Inside delivery', 'Redelivery'] },
      { label: 'Quantity', type: 'decimal', scale: 2 }, { label: 'Rate', ...money }, { label: 'Amount', ...money }] }] },
  { id: 'L9a', title: 'Freight invoice (open-item shape) and customer receipt',
    patches: [openItemDoc('Freight invoice', 'Customer')] },
  { id: 'L9b', title: 'Invoice line links to the shipment it bills (consolidated invoice)',
    patches: [{ kind: 'addLink', entity: E('freight_invoice_lines'), label: 'Shipment', target: SHIP }] },
  { id: 'L9c', title: 'Workaround: shipment header links to its invoice (many shipments, one invoice)',
    patches: [{ kind: 'addLink', entity: SHIP, label: 'Invoice', target: INV }] },
  { id: 'L9w', title: 'Workaround: the rate quote links to its invoice (many quotes, one invoice)',
    patches: [{ kind: 'addLink', entity: QUOTE, label: 'Invoice', target: INV }] },
  { id: 'L9d', title: 'Workflow: shipment Delivered -> draft invoice lines from its charges (guest code copying money)',
    patches: [wf('invoice-on-delivery', { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: SHIP, toStateId: S('shipment_order_delivered') },
      [O('freight_invoice_create'), O('freight_invoice_lines_create')], [Q('shipment_order_get')], 'b')] },
  { id: 'L10a', title: 'Carrier bill (payable open-item shape) linked to the load; brokered load names its carrier',
    patches: [openItemDoc('Carrier bill', 'Carrier'),
      { kind: 'changeSet', patches: [{ kind: 'addLink', entity: BILL, label: 'Load', target: LOAD }, { kind: 'addLink', entity: LOAD, label: 'Carrier', target: PARTY }] }] },
  { id: 'L11a', title: 'Maintenance plan per truck (every N km or N days) and a work order',
    patches: [{ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Maintenance plan', companyOwnership: 'entityOwned', fields: [
        { label: 'Name', type: 'text', required: true }, { label: 'Service', type: 'choice', options: ['Oil', 'Brakes', 'Annual inspection'] },
        qty('Interval km', 'km'), { label: 'Interval days', type: 'number' }, qty('Last service odometer', 'km'), { label: 'Last service date', type: 'date' }, qty('Next due odometer', 'km'), { label: 'Next due date', type: 'date' }] },
      { kind: 'addLink', entity: MAINT, label: 'Truck', target: TRUCK, required: true },
      { kind: 'addRecordType', label: 'Shop order', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Problem', type: 'longText' }] },
      { kind: 'addLink', entity: E('shop_order'), label: 'Truck', target: TRUCK, required: true },
      lifecycle(E('shop_order'), 'Open', ['Open', 'In progress', 'Completed'], [['Start', 'Open', 'In progress'], ['Complete', 'In progress', 'Completed']])] }] },
  { id: 'L11b', title: 'Workflow: a maintenance plan comes due by date -> open a shop order',
    patches: [wf('maintenance-due', { kind: 'dateReached', triggerVersion: 'v1', recordTypeId: MAINT, fieldId: F('maintenance_plan_next_due_date') }, [O('shop_order_create')], [Q('maintenance_plan_get')], 'c')] },
  { id: 'L11c', title: 'Workflow: shop order Completed -> truck back to Available (guest code)',
    patches: [wf('truck-back-from-shop', { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: E('shop_order'), toStateId: S('shop_order_completed') }, [O('truck_action_return_from_shop')], [Q('shop_order_get')], 'd')] },
];

// ---------------------------------------------------------------- layer B
const arith = (operator: string, left: Json, right: Json) => ({ kind: 'arithmetic', operator, left, right });
const fld = (fieldId: string) => ({ kind: 'field', fieldId });
const derived = (entity: string, field: string, expression: Json, absent: string[] = []) => ({
  schemaVersion: 'v6', fieldId: F(field), entityId: entity, expression, rounding: 'halfAwayFromZero',
  ...(absent.length ? { absentAs: absent.map((f) => ({ fieldId: F(f), value: '0' })) } : {}),
});
const find = (a: Json, key: string, idKey: string, id: string) => {
  const hit = a[key].find((x: Json) => x[idKey] === id);
  if (!hit) throw new Error(`missing ${key} ${id}`);
  return hit;
};
const capabilityRequirement = (capabilityId: string, effects = ['recordMutation']) => ({
  capabilityId, capabilityVersion: 1, declaredEffects: effects, kind: 'capabilityRequirement',
  requiredProjections: ['storage', 'policy', 'query', 'operation', 'surface', 'agent', 'reporting', 'verification'],
  schemaVersion: 'v6', supportStatus: 'supported',
});

/** Booking bindings owned by `owner` against `resource` (pool = capacity in `unit`). */
function addBooking(a: Json, owner: string, resource: string, slot: string, kind: 'unit' | 'pool', unit: string, scale: number) {
  const template = find(a, 'operations', 'operationId', O(`${owner}_update`));
  for (const verb of ['hold', 'confirm', 'cancel'])
    a.operations.push({
      ...template, operationId: O(`${owner}_${slot}_${verb}`), label: undefined,
      confirmation: verb === 'hold' ? template.confirmation : 'humanRequired',
      precondition: { kind: 'booleanPredicate', schemaVersion: 'v6', value: true },
      effect: { kind: 'registeredCapabilityEffect', schemaVersion: 'v6', capability: ref('capabilityReference', BOOKING_CAPABILITY) },
      booking: {
        bindingVersion: 'booking.commitment/v1', declarationRevision: `${NS}:revision.${owner}_${slot}`, slotRevision: `${NS}:revision.${resource}`,
        slotId: `${NS}:slot.${slot}`, ownerEntity: E(owner), resourceEntity: E(resource), ownerReadPermission: P(`${owner}_read`),
        resourceReadPermission: P(`${resource}_read`), operation: verb, kind, fulfilmentMode: 'scheduled', unit, scale, maxBackdateDays: 1, holdSeconds: 900,
      },
    });
  for (const o of a.operations) if (o.label === undefined) delete o.label;
  if (!a.capabilityRequirements.some((c: Json) => c.capabilityId === BOOKING_CAPABILITY))
    a.capabilityRequirements.push(capabilityRequirement(BOOKING_CAPABILITY, ['appendFact']));
}

function addOpenItem(a: Json, local: string, direction: 'receivable' | 'payable', side: 'debit' | 'credit', counterparty: string, prefix: string) {
  const draftOnly = { field: ref('fieldReference', `${NS}:derived_state_field.machine.custom_${local}`), kind: 'fieldComparisonPredicate', operator: 'equals', schemaVersion: 'v6', value: { kind: 'textValue', schemaVersion: 'v6', value: S(`${local}_draft`) } };
  find(a, 'fields', 'fieldId', F(`${local}_number`)).numbering = { kind: 'documentSequence', sequenceId: `${NS}:sequence.custom_${local}_number`, prefix, minimumDigits: 6, start: 1, assignOn: { transitionId: `${NS}:transition.custom_${local}_issue` }, scope: 'legalEntity' };
  for (const verb of ['update', 'archive', 'restore']) find(a, 'operations', 'operationId', O(`${local}_${verb}`)).precondition = draftOnly;
  const issue = find(a, 'operations', 'operationId', O(`${local}_action_issue`));
  Object.assign(issue, { effect: { capability: ref('capabilityReference', OPEN_ITEM_ISSUE_CAPABILITY), kind: 'registeredCapabilityEffect', schemaVersion: 'v6' }, tier: 'o1', confirmation: 'humanRequired' });
  delete issue.precondition;
  const written = new Set(['number', 'subtotal', 'total', 'applied', 'balance'].map((r) => F(`${local}_${r}`)));
  for (const s of a.surfaces) { const ed = s.documentEditor; if (!ed) continue; for (const k of ['headerFields', 'lineFields', 'createValues']) if (Array.isArray(ed[k])) ed[k] = ed[k].filter((e: Json) => !written.has(e.fieldId)); }
  if (!a.capabilityRequirements.some((c: Json) => c.capabilityId === OPEN_ITEM_ISSUE_CAPABILITY)) a.capabilityRequirements.push(capabilityRequirement(OPEN_ITEM_ISSUE_CAPABILITY));
  a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F(`${local}_currency`), entityId: E(local) }];
  a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(E(`${local}_lines`), `${local}_lines_amount`, arith('multiply', fld(F(`${local}_lines_quantity`)), fld(F(`${local}_lines_unit_price`))))];
  a.openItems = [...(a.openItems ?? []), {
    schemaVersion: 'v6', entityId: E(local), direction, side, counterpartyRelationId: R(`${local}_${counterparty}`),
    currencyFieldId: F(`${local}_currency`), numberFieldId: F(`${local}_number`), subtotalFieldId: F(`${local}_subtotal`), totalFieldId: F(`${local}_total`),
    appliedFieldId: F(`${local}_applied`), balanceFieldId: F(`${local}_balance`),
    lines: { relationId: R(`${local}_lines_parent`), amountFieldId: F(`${local}_lines_amount`) },
    states: { machineId: `${NS}:machine.custom_${local}`, draft: S(`${local}_draft`), open: S(`${local}_open`), partiallySettled: S(`${local}_partially_settled`), settled: S(`${local}_settled`), void: S(`${local}_void`) },
    issue: { operationId: O(`${local}_action_issue`), transitionId: `${NS}:transition.custom_${local}_issue` },
  }];
}

export const logisticsEdits: Step[] = [
  { id: 'LB1', title: 'Rate: linehaul = distance x rate per km; fuel = linehaul x fuel% x 0.01 (header derived decimals)',
    edit: (a) => {
      a.createOnlyFields = [...(a.createOnlyFields ?? []), { schemaVersion: 'v6', fieldId: F('rate_quote_currency'), entityId: QUOTE }];
      a.derivedDecimals = [...(a.derivedDecimals ?? []),
        derived(QUOTE, 'rate_quote_linehaul', arith('multiply', fld(F('rate_quote_distance')), fld(F('rate_quote_rate_per_km')))),
        derived(QUOTE, 'rate_quote_fuel_surcharge', arith('multiply', arith('multiply', fld(F('rate_quote_distance')), fld(F('rate_quote_rate_per_km'))), arith('multiply', fld(F('rate_quote_fuel_surcharge_percent')), { kind: 'decimalLiteral', value: '0.01' })), ['rate_quote_fuel_surcharge_percent'])];
    } },
  { id: 'LB2', title: 'Accessorial amount = qty x rate; header accessorial total = sum of lines',
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(ACC, 'rate_quote_lines_amount', arith('multiply', fld(F('rate_quote_lines_quantity')), fld(F('rate_quote_lines_rate'))))];
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('rate_quote_accessorial_total'), entityId: QUOTE, label: 'Accessorial total', relationId: R('rate_quote_lines_parent'), operator: 'sum', aggregandFieldId: F('rate_quote_lines_amount'), maximumLines: 100, materialize: 'onRead' }];
    } },
  { id: 'LB3', title: 'Shipment total = linehaul + fuel + accessorial rollup (a derived value reading a rollup)', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(QUOTE, 'rate_quote_total', arith('add', arith('add', fld(F('rate_quote_linehaul')), fld(F('rate_quote_fuel_surcharge'))), fld(F('rate_quote_accessorial_total'))))];
    } },
  { id: 'LB3a', title: 'Isolate: quote total = linehaul + fuel only (derived reading two derived values, no rollup)', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(QUOTE, 'rate_quote_total', arith('add', fld(F('rate_quote_linehaul')), fld(F('rate_quote_fuel_surcharge'))))];
    } },
  { id: 'LB3b', title: 'Isolate: quote total = rate per km + accessorial rollup (a typed field plus a rollup)', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(QUOTE, 'rate_quote_total', arith('add', fld(F('rate_quote_rate_per_km')), fld(F('rate_quote_accessorial_total'))))];
    } },
  { id: 'LB4', title: 'Rate looked up through a link: linehaul = weight x lane rate (path operand in a derived value)', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(QUOTE, 'rate_quote_linehaul', arith('multiply', fld(F('rate_quote_total_weight')), { kind: 'path', fieldId: F('lane_rate_rate_per_hundred_kg'), relationIds: [R('rate_quote_lane_rate')] }))];
    } },
  { id: 'LB5', title: 'Detention hours = departed - arrived (date-time arithmetic in a derived value)', probeOnly: true,
    edit: (a) => {
      a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(STOP, 'stop_detention_hours', arith('subtract', fld(F('stop_departed_at')), fld(F('stop_arrived_at'))))];
    } },
  { id: 'LB6', title: 'Load weight = sum of its shipments (rollup over a reference link)', probeOnly: true,
    edit: (a) => {
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('load_shipment_weight'), entityId: LOAD, label: 'Shipment weight', relationId: R('shipment_order_load'), operator: 'sum', aggregandFieldId: F('shipment_order_total_weight'), maximumLines: 100, materialize: 'onRead' }];
    } },
  { id: 'LB7', title: 'Trailer capacity as a booking pool in kg: a shipment holds/confirms kg on a trailer', probeOnly: true,
    edit: (a) => addBooking(a, 'shipment_order', 'trailer', 'trailer_kg', 'pool', 'kg', 0) },
  { id: 'LB8', title: 'Truck AND driver both booked by the load (two unit bindings on one owner)', probeOnly: true,
    edit: (a) => { addBooking(a, 'load', 'truck', 'truck_time', 'unit', 'each', 0); addBooking(a, 'load', 'driver', 'driver_time', 'unit', 'each', 0); } },
  { id: 'LB8t', title: 'Truck alone booked by the load (one unit binding)', probeOnly: true,
    edit: (a) => addBooking(a, 'load', 'truck', 'truck_time', 'unit', 'each', 0) },
  { id: 'LB9', title: 'Hours of service: driver driving hours = sum of duty logs where status = Driving (filtered rollup)', probeOnly: true,
    edit: (a) => {
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('driver_driving_hours'), entityId: DRIVER, label: 'Driving hours', relationId: R('duty_log_driver'), operator: 'sum', aggregandFieldId: F('duty_log_hours'), maximumLines: 1000, materialize: 'onRead', where: { fieldId: F('duty_log_duty_status'), equals: 'Driving' } }];
    } },
  { id: 'LB10', title: 'Freight invoice as a receivable debit open item (number per company, line amounts)', probeOnly: true,
    edit: (a) => addOpenItem(a, 'freight_invoice', 'receivable', 'debit', 'customer', 'INV') },
  { id: 'LB11', title: 'Carrier bill as a payable credit open item', probeOnly: true,
    edit: (a) => addOpenItem(a, 'carrier_bill', 'payable', 'credit', 'carrier', 'BILL') },
  { id: 'LB12', title: 'Next due odometer = last service odometer + interval km', probeOnly: true,
    edit: (a) => { a.derivedDecimals = [...(a.derivedDecimals ?? []), derived(MAINT, 'maintenance_plan_next_due_odometer', arith('add', fld(F('maintenance_plan_last_service_odometer')), fld(F('maintenance_plan_interval_km'))))]; } },
];
