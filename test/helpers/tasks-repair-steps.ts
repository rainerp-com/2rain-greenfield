/**
 * TASKS-REPAIR: the repair shop of the forty everyday tasks. Buying comes from
 * the ready-made company's own steps; jobs, estimates, machines and cases are
 * drafted by the functions of Customize's forms. Drafts only, no database.
 * Every word and figure is a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { composeMoveApproval } from '../../packages/customization/src/move-approval-draft.js';
import { BILL, CREDIT, JOB, JOB_STEPS, RATE } from './proof-jobs.js';
import { N, entity, field, relation } from './proof-names.js';
import { ordered } from './proof2-repair-stock-steps.js';
import {
  link,
  normalized,
  recordType,
  role,
  set,
  STEPS,
  type Step,
} from './three-in-one-setup.js';

export const MACHINE = 'custom_machines';
export const READING = 'custom_readings';
export const SERVICE = 'custom_services';
export const ESTIMATE = 'custom_estimates';
export const CASE = 'custom_cases';
export const BACK = 'custom_credit_refunds';
export const PAYMENT = 'custom_job_payments';
export const ORDER = 'custom_purchase_orders';
export const ARRIVAL = 'custom_goods_receipts';
export const SENT = 'custom_returned_to_supplier';
export const SUPPLIER_BILL = 'custom_supplier_bills';
export const SUPPLIER_PAYMENT = 'custom_supplier_payments';
/** 1,000.00 or more needs Nora: the form's limit is what is still free. */
export const FREE_UP_TO = '999.99';

const named = { label: 'Name', type: 'text', required: true };
const text = (label: string) => ({ label, type: 'text' });
const day = (label: string) => ({ label, type: 'date' });
const hours = { label: 'Hours', type: 'decimal', scale: 1 };
const step = (name: string) => {
  const found = JOB_STEPS.find((one) => one.name === name);
  assert.ok(found, name);
  return found;
};
const reading = (type: string, on: string) => ({
  kind: 'addMeterReading',
  entity: entity(type),
  meter: 'Hours',
  link: relation(`${type}_machine`),
  dayField: field(`${type}_${on}`),
  readingField: field(`${type}_hours`),
  reasonField: field(`${type}_reason`),
});

/** Task 2, the short way: the ready-made company's own buying steps, there
 * when the company opens. Orders and arrivals, bills and payments. */
export const READY_MADE: readonly Step[] = [
  ...STEPS.slice(0, 4),
  {
    name: 'Goods can go back to the supplier, as the ready-made company says',
    draft: (authored) => {
      const made = draftRecordAdditions(authored, entity(ARRIVAL), {
        goodsBack: {
          label: 'Returned to supplier',
          againLabel: 'Return taken back',
        },
      });
      assert.ok(made, 'goods back is not offered');
      return made;
    },
  },
];
/** What the owner drafts, saves, has approved and makes live, as one change. */
export const SHOP_STEPS: readonly Step[] = [
  step('Jobs'),
  {
    name: 'A job is changed while it is open',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [],
      editableIn: ['Open'],
    }),
  },
  ordered,
  step('What an hour of each person is sold at'),
  step('Bill time'),
  step('Payments'),
  step('Credit notes, line by line'),
  {
    name: 'Money given back from a credit',
    draft: (authored) => {
      const made = draftCustomerCreditRefund(authored, 'Credit refunds', {
        credit: entity(CREDIT),
        applicationLabel: 'Credit refund uses',
        prefix: 'CR',
      });
      assert.equal(made.status, 'drafted', JSON.stringify(made));
      return (made as { change: unknown }).change;
    },
  },
  {
    name: 'Time entered or corrected by hand, with a credit for it',
    draft: () => ({
      kind: 'declareTimeCorrections',
      entity: entity(JOB),
      credit: entity(CREDIT),
    }),
  },
  {
    name: 'Machines, their meter and their service each 250 hours',
    draft: () =>
      set([
        recordType('Machines', [
          named,
          day('Last service'),
          { ...hours, label: 'Hours at last service' },
        ]),
        link(entity(MACHINE), 'Customer', entity('party'), false),
        recordType('Readings', [named, day('Read on'), hours, text('Reason')]),
        link(entity(READING), 'Machine', entity(MACHINE)),
        recordType('Services', [named, day('Done on'), hours, text('Reason')]),
        link(entity(SERVICE), 'Machine', entity(MACHINE)),
        {
          kind: 'declareLifecycle',
          entity: entity(SERVICE),
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
          transitions: [
            { label: 'Finish', from: 'Open', to: 'Done' },
            { label: 'Reopen', from: 'Done', to: 'Open' },
          ],
        },
        reading(READING, 'read_on'),
        reading(SERVICE, 'done_on'),
        {
          kind: 'declareDue',
          entity: entity(MACHINE),
          followUp: relation(`${SERVICE}_machine`),
          label: 'Service',
          meter: 'Hours',
          useAmount: '250',
          useSoon: '10',
          doneStates: [`${N}state.${SERVICE}_done`],
          doneDay: field(`${SERVICE}_done_on`),
          startDay: field(`${MACHINE}_last_service`),
          startReading: field(`${MACHINE}_hours_at_last_service`),
        },
      ]),
  },
  {
    name: 'A job tells its story, names the unit and has photos',
    draft: () =>
      set([
        { kind: 'addField', entity: entity(JOB), field: text('Story') },
        link(entity(JOB), 'Unit', entity(MACHINE), false),
        ...documentFieldMembers(entity(JOB), 'Photos', {
          maxCount: 4,
          accepted: 'images',
        }),
      ]),
  },
  {
    name: 'Estimates',
    draft: () =>
      set([
        recordType('Estimates', [named]),
        // With lines, an estimate is edited in its first stage only.
        {
          kind: 'addLineTable',
          entity: entity(ESTIMATE),
          label: 'Lines',
          fields: [
            { label: 'Work', type: 'text', required: true },
            {
              label: 'Amount',
              type: 'money',
              currency: { kind: 'fixed', code: 'CAD' },
              required: true,
            },
          ],
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(ESTIMATE),
          value: {
            kind: 'total',
            label: 'Total',
            relationId: relation(`${ESTIMATE}_lines_parent`),
            operator: 'sum',
            aggregandFieldId: field(`${ESTIMATE}_lines_amount`),
          },
        },
        link(entity(ESTIMATE), 'Customer', entity('party')),
        {
          kind: 'declareLifecycle',
          entity: entity(ESTIMATE),
          initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Approved', role: 'success' }],
          transitions: [
            { label: 'Approve', from: 'Draft', to: 'Approved' },
            { label: 'Take back', from: 'Approved', to: 'Draft' },
          ],
        },
      ]),
  },
  {
    name: 'Cases',
    draft: () =>
      set([
        recordType('Cases', [named, text('Story')]),
        link(entity(CASE), 'Customer', entity('party')),
        link(entity(CASE), 'Job', entity(JOB), false),
        {
          kind: 'declareLifecycle',
          entity: entity(CASE),
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Closed', role: 'success' }],
          transitions: [
            { label: 'Close', from: 'Open', to: 'Closed' },
            { label: 'Open again', from: 'Closed', to: 'Open' },
          ],
        },
      ]),
  },
  {
    name: 'From 1,000.00 an estimate needs the owner',
    draft: (authored) => {
      const made = composeMoveApproval(
        normalized(authored) as never,
        authored,
        {
          entity: entity(ESTIMATE),
          action: 'Approve',
          required: true,
          requesterMayDecide: false,
          byAmount: {
            of: entity(ESTIMATE),
            fieldId: field(`${ESTIMATE}_total`),
            steps: [{ above: FREE_UP_TO, approver: { kind: 'owner' } }],
          },
        } as never,
      );
      assert.equal(made.status, 'proposed', JSON.stringify(made));
      return (made as { change: unknown }).change;
    },
  },
];

const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `${N}permission.${type}_${one}`);
const writes = (...types: readonly string[]) =>
  types.flatMap((type) => may(type, 'read', 'create', 'update'));
const issues = (...types: readonly string[]) =>
  types.flatMap((type) => may(type, 'action_issue', 'action_void'));
const SLIP = `${JOB}_lines_stock_slip`;
const RETURN = `${JOB}_lines_stock_return`;
/** Ilse: jobs, their time, parts and photos; no invoice (task 3). */
export const TECHNICIAN = {
  name: 'Technician',
  permissions: [
    ...may('legal_entity', 'read'),
    ...may('inventory_movement', 'read'),
    ...writes(JOB, READING, SERVICE),
    ...may(JOB, 'action_open', 'action_cancel', 'clock', 'time_entries'),
    ...may(`${JOB}_lines`, 'read', 'stock_draft'),
    ...may(SLIP, 'read', 'take'),
    ...may(`${SLIP}_lines`, 'read'),
    ...may(RETURN, 'read', 'put_back'),
    ...may(`${RETURN}_lines`, 'read'),
    ...may(MACHINE, 'read'),
    ...may(SERVICE, 'action_finish'),
  ],
  ticks: [
    'customers',
    'items',
    'locations',
    'takeStock',
    'openFiles',
    'addFiles',
  ],
} as const;
/** Priya: buying, billing, estimates and cases. */
export const OFFICE = {
  name: 'Office',
  permissions: [
    ...may('legal_entity', 'read'),
    ...may('inventory_movement', 'read'),
    ...writes(JOB, `${JOB}_lines`, ESTIMATE, `${ESTIMATE}_lines`, CASE),
    ...may(JOB, 'action_open', 'time_entries', 'correct_time'),
    ...may(JOB, 'job_invoice_generate', 'job_invoice_time_generate'),
    ...may(JOB, 'time_back_generate'),
    ...[SLIP, `${SLIP}_lines`, RETURN, `${RETURN}_lines`].flatMap((type) =>
      may(type, 'read'),
    ),
    ...may(ESTIMATE, 'action_approve', 'action_take_back'),
    ...may(CASE, 'action_close', 'action_open_again'),
    ...may(RATE, 'read'),
    ...writes(ORDER, `${ORDER}_lines`, ARRIVAL, `${ARRIVAL}_lines`),
    ...may(ORDER, 'action_open', 'action_close'),
    ...may(ARRIVAL, 'action_mark_ready', 'action_receive_stock'),
    ...writes(SENT, `${SENT}_lines`),
    ...may(SENT, 'action_mark_ready', 'action_move_goods'),
    ...may(ARRIVAL, 'returned_to_supplier_generate'),
    // Who receives at cost reads what a cost can come from, the built-in
    // orders, receipts and bills too.
    ...['purchase_order', 'goods_receipt', 'vendor_bill'].flatMap((type) => [
      ...may(type, 'read'),
      ...may(`${type}_line`, 'read'),
    ]),
    ...writes(SUPPLIER_BILL, `${SUPPLIER_BILL}_lines`, SUPPLIER_PAYMENT),
    ...writes('custom_supplier_payment_uses'),
    ...writes(BILL, `${BILL}_lines`, PAYMENT, 'custom_job_payment_uses'),
    ...writes(CREDIT, `${CREDIT}_lines`, 'custom_credit_uses'),
    ...writes(BACK, 'custom_credit_refund_uses'),
    // To take money or a credit off a bill again.
    ...['supplier_payment', 'job_payment', 'credit', 'credit_refund'].flatMap(
      (one) => may(`custom_${one}_uses`, 'archive'),
    ),
    ...issues(SUPPLIER_BILL, SUPPLIER_PAYMENT, BILL, PAYMENT, CREDIT, BACK),
  ],
  ticks: ['customers', 'items', 'locations', 'openFiles'],
} as const;
export const ROLES: readonly Step[] = [role(TECHNICIAN), role(OFFICE)];
export { BILL, CREDIT, JOB, RATE };
