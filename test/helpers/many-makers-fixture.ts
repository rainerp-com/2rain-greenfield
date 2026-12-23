/**
 * MANY-MAKERS-1 test fixture: a work order with a second table of costs
 * beside its Lines, both billed onto one invoice type by two buttons. Test
 * cases only (rule 17).
 */
import { DOCGEN_BILL, docgenBillTypes } from './docgen-fixture.js';

const NS = 'northstar.app:';
const b = DOCGEN_BILL;
const f = b.field;

export const COSTS = {
  table: `${NS}entity.custom_work_order_costs`,
  parent: `${NS}relation.custom_work_order_costs_parent`,
  operation: `${NS}operation.custom_work_order_invoice_from_work_order_costs_generate`,
  press: 'custom_work_order_invoice_from_work_order_costs_generate',
} as const;

/** The work order's second table: what was spent on it, each with an amount. */
export const costsTable = () => ({
  kind: 'addLineTable',
  entity: b.order,
  label: 'Costs',
  fields: [
    { label: 'What', type: 'text' },
    {
      label: 'Amount',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  ],
});

/** "Bill costs": the second button, onto the same type of invoice. */
export const billCosts = (
  overrides: Record<string, unknown> = {},
  lines: Record<string, unknown> = {},
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Bill costs',
  source: b.order,
  target: {
    kind: 'bill',
    document: b.invoice,
    counterparty: b.orderClient,
    currency: { fieldId: f('work_order_currency') },
    lines: {
      kind: 'relation',
      relation: COSTS.parent,
      amount: f('work_order_costs_amount'),
      role: { roleId: 'northstar.ledger:role.revenue' },
      taxCode: { code: 'TEST-GST' },
      copy: [{ from: f('work_order_costs_what'), to: f('invoice_lines_item') }],
      lock: 'notIssued',
      ...lines,
    },
    earned: { kind: 'pressDay' },
  },
  ...overrides,
});

/** The hours of a work order: 3 at 90.00 is 270.00, worked out by the line. */
export const HOURS = {
  table: `${NS}entity.custom_work_order_hours`,
  parent: `${NS}relation.custom_work_order_hours_parent`,
} as const;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const hoursTable = () => [
  // An amount a line works out reads a currency nobody changes afterwards.
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: b.order,
    value: { kind: 'createOnly', fieldId: f('work_order_currency') },
  },
  {
    kind: 'addLineTable',
    entity: b.order,
    label: 'Hours',
    fields: [
      { label: 'Work', type: 'text' },
      { label: 'Worked', type: 'decimal', scale: 2 },
      { label: 'Rate', ...money },
      { label: 'Amount', ...money },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: HOURS.table,
    value: {
      kind: 'derived',
      fieldId: f('work_order_hours_amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: f('work_order_hours_worked') },
        right: { kind: 'field', fieldId: f('work_order_hours_rate') },
      },
    },
  },
];

const bill = (
  label: string,
  table: string,
  words: string,
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: b.order,
  target: {
    kind: 'bill',
    document: b.invoice,
    counterparty: b.orderClient,
    currency: { fieldId: f('work_order_currency') },
    lines: {
      kind: 'relation',
      relation: `${NS}relation.custom_work_order_${table}_parent`,
      amount: f(`work_order_${table}_amount`),
      copy: [
        {
          from: f(`work_order_${table}_${words}`),
          to: f('invoice_lines_item'),
        },
      ],
    },
    earned: { kind: 'pressDay' },
  },
});

/** The request a work order raises, twice: from its hours and its costs. */
export const REQUEST = {
  entity: `${NS}entity.custom_supply_request`,
  lines: `${NS}entity.custom_supply_request_lines`,
  backLink: `${NS}relation.custom_supply_request_work_order`,
} as const;
const requestTypes = () => [
  {
    kind: 'addRecordType',
    label: 'Supply request',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: REQUEST.entity,
    label: 'Work order',
    target: b.order,
    required: false,
  },
  {
    kind: 'addLineTable',
    entity: REQUEST.entity,
    label: 'Lines',
    fields: [{ label: 'What', type: 'text' }],
  },
];
export const raiseRequest = (
  label: string,
  table: 'hours' | 'costs',
  words: string,
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: b.order,
  target: {
    kind: 'create',
    entity: REQUEST.entity,
    backLink: REQUEST.backLink,
    header: [{ from: f('work_order_name'), to: f('supply_request_name') }],
    lines: {
      from: `${NS}relation.custom_work_order_${table}_parent`,
      to: `${NS}relation.custom_supply_request_lines_parent`,
      map: [
        {
          from: f(`work_order_${table}_${words}`),
          to: f('supply_request_lines_what'),
        },
      ],
    },
    repeat: 'once',
  },
});

/** The IDs in the order the buttons are added: the second carries its table. */
export const PRESS = {
  hours: 'custom_work_order_invoice_generate',
  costs: COSTS.press,
  requestHours: 'custom_work_order_supply_request_generate',
  requestCosts:
    'custom_work_order_supply_request_from_work_order_costs_generate',
} as const;

/** Everything `many-makers.test.ts` presses, in the order it is designed. */
export const manyMakersDesign = (): Record<string, unknown>[] => [
  {
    kind: 'changeSet',
    patches: [
      ...docgenBillTypes().patches,
      {
        kind: 'declareOpenItemPosting',
        entity: b.invoice,
        defaultRoleId: 'northstar.ledger:role.revenue',
        allowedRoleIds: ['northstar.ledger:role.revenue'],
      },
    ],
  },
  { kind: 'changeSet', patches: [...hoursTable(), costsTable()] },
  { kind: 'changeSet', patches: requestTypes() },
  bill('Bill hours', 'hours', 'work'),
  bill('Bill costs', 'costs', 'what'),
  raiseRequest('Request help', 'hours', 'work'),
  raiseRequest('Request goods', 'costs', 'what'),
];
