/**
 * PAIRS-1: the small neutral company every pair of parts is tried on. Orders
 * with lines, Jobs with tasks, Units that are stock, Bills with lines; the
 * customer is the built-in party. It holds records, fields, links and plain
 * stages only: each block an owner adds is a part (`part-pairs-parts.ts`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

import { takesAtCost } from '../../packages/customization/src/line-stock.js';
import { deliveriesChange, purchasesChange } from './cost-home-designs.js';
import { changed } from './part-for-record-designs.js';

export type Row = Record<string, unknown>;
export const NS = 'northstar.app';
export const entity = (local: string) => `${NS}:entity.${local}`;
export const field = (local: string) => `${NS}:field.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
export const state = (local: string) => `${NS}:state.${local}`;
export const operation = (local: string) => `${NS}:operation.${local}`;
export const transition = (local: string) => `${NS}:transition.${local}`;
export const listOf = (local: string) => `${NS}:surface.${local}_list`;

export const PARTY = entity('party');
export const ITEM = entity('item');
export const PLACE = entity('location');
export const ORDER = 'custom_orders';
export const JOB = 'custom_jobs';
export const UNIT = 'custom_units';
export const BILL = 'custom_bills';

export const stored = { kind: 'stored', fieldLabel: 'Currency' } as const;
export const money = (label: string, required = false) => ({
  label,
  type: 'money',
  currency: stored,
  ...(required && { required }),
});
export const recordType = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
export const link = (
  from: string,
  label: string,
  target: string,
  required = false,
) => ({ kind: 'addLink', entity: entity(from), label, target, required });
/** A link to a customer that a customer link may use later. */
export const customer = (from: string) => ({
  ...link(from, 'Customer', PARTY, true),
  recipientScope: 'tenantShared',
});
export const moment = (type: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(type) },
  fieldId: field(`${type}_${label.toLowerCase().replaceAll(' ', '_')}`),
  label,
  required: true,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
export const set = (patches: readonly unknown[]) => ({
  kind: 'changeSet',
  patches,
});
const stages = (
  type: string,
  labels: readonly string[],
  moves: readonly (readonly [string, string, string])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: labels[0],
  states: labels.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});

const units = set([
  recordType('Units', [
    { label: 'Built on', type: 'date' },
    { label: 'Places', type: 'number', required: true },
  ]),
  link(UNIT, 'Stock item', ITEM, true),
  link(UNIT, 'Kept at', PLACE, true),
  link(UNIT, 'Out at', PLACE, true),
  stages(
    UNIT,
    ['Available', 'In repair'],
    [
      ['Send to repair', 'Available', 'In repair'],
      ['Back in service', 'In repair', 'Available'],
    ],
  ),
]);

const orders = set([
  recordType('Orders', [
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Day', type: 'date', required: true },
    money('Fee', true),
    { label: 'Note', type: 'text' },
    {
      label: 'Priority',
      type: 'choice',
      options: ['Normal', 'High'],
      required: true,
    },
  ]),
  customer(ORDER),
  moment(ORDER, 'Starts at'),
  moment(ORDER, 'Ends at'),
  {
    kind: 'addLineTable',
    entity: entity(ORDER),
    label: 'Lines',
    fields: [
      { label: 'Description', type: 'text' },
      {
        label: 'Quantity',
        type: 'exactDecimal',
        precision: 29,
        scale: 9,
        required: true,
      },
      { label: 'Unit', type: 'text', required: true },
      money('Price', true),
      money('Amount'),
    ],
  },
  // An amount is worked out only in a currency nobody changes afterwards.
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(ORDER),
    value: { kind: 'createOnly', fieldId: field(`${ORDER}_currency`) },
  },
  link(`${ORDER}_lines`, 'Product', ITEM, true),
  link(`${ORDER}_lines`, 'Take from', PLACE, true),
]);

const jobs = set([
  recordType('Jobs', [
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Day', type: 'date' },
    { label: 'Note', type: 'text' },
    { label: 'Rate', type: 'decimal', scale: 2 },
    { label: 'Reading', type: 'decimal', scale: 2 },
    { label: 'Reason', type: 'text' },
    { label: 'Count', type: 'decimal', scale: 2 },
  ]),
  customer(JOB),
  link(JOB, 'Order', entity(ORDER)),
  link(JOB, 'Unit', entity(UNIT)),
  link(JOB, 'Worker', PARTY),
  {
    kind: 'addLineTable',
    entity: entity(JOB),
    label: 'Tasks',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Hours', type: 'decimal', scale: 2 },
      money('Amount'),
      { label: 'Result', type: 'choice', options: ['Good', 'Not good'] },
    ],
  },
  stages(
    JOB,
    ['Open', 'Under way', 'Finished'],
    [
      ['Start', 'Open', 'Under way'],
      ['Finish', 'Under way', 'Finished'],
      ['Put back', 'Under way', 'Open'],
    ],
  ),
]);

const bills = set([
  recordType('Bills', [
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Number', type: 'text' },
    { label: 'Document date', type: 'date' },
    { label: 'Due date', type: 'date' },
    { label: 'Period from', type: 'date' },
    { label: 'Period to', type: 'date' },
    ...['Subtotal', 'Total', 'Applied', 'Balance'].map((one) => money(one)),
  ]),
  customer(BILL),
  {
    kind: 'addLineTable',
    entity: entity(BILL),
    label: 'Lines',
    fields: [{ label: 'What', type: 'text' }, money('Amount')],
  },
  link(`${BILL}_lines`, 'Job', entity(JOB)),
  {
    kind: 'declareLifecycle',
    entity: entity(BILL),
    initial: 'Draft',
    states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
      (label) => ({ label }),
    ),
    transitions: [
      { label: 'Issue', from: 'Draft', to: 'Open' },
      { label: 'Void', from: 'Open', to: 'Void' },
    ],
  },
  {
    kind: 'declareOpenItem',
    entity: entity(BILL),
    direction: 'receivable',
    side: 'debit',
    counterparty: relation(`${BILL}_customer`),
    currencyField: field(`${BILL}_currency`),
    numberField: field(`${BILL}_number`),
    documentDateField: field(`${BILL}_document_date`),
    dueDateField: field(`${BILL}_due_date`),
    subtotalField: field(`${BILL}_subtotal`),
    totalField: field(`${BILL}_total`),
    appliedField: field(`${BILL}_applied`),
    balanceField: field(`${BILL}_balance`),
    lines: {
      relation: relation(`${BILL}_lines_parent`),
      amountField: field(`${BILL}_lines_amount`),
    },
    states: {
      draft: state(`${BILL}_draft`),
      open: state(`${BILL}_open`),
      partiallySettled: state(`${BILL}_partially_settled`),
      settled: state(`${BILL}_settled`),
      void: state(`${BILL}_void`),
    },
    issue: transition(`${BILL}_issue`),
    void: transition(`${BILL}_void`),
    numbering: { prefix: 'BL' },
  },
]);

/** Goods come in at a cost first; lines can then take stock at that cost. */
const arrivals: readonly unknown[] = (() => {
  const base = shipped();
  // The frozen design has a built-in receipt that does this (use-orders-design).
  if (takesAtCost(base)) return [];
  // Names no part uses: some parts make purchases and deliveries of their own.
  const ordered = purchasesChange(base, 'Restock orders');
  return [
    ordered,
    deliveriesChange(
      changed(base, ordered),
      'Restock arrivals',
      'custom_restock_orders',
    ),
  ];
})();

export const COMPANY_CHANGES: readonly unknown[] = [
  ...arrivals,
  units,
  orders,
  jobs,
  bills,
];

/** Parsed and recorded as Save does. */
export function recorded(change: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(change);
  if (parsed.status !== 'parsed') {
    // The parser's own words; a schema path is no sentence for an owner.
    const said =
      parsed.status === 'invalid' ? parsed.issues.join(' | ') : parsed.message;
    throw new Error(`NOT PARSED: ${said}`);
  }
  return preparePatchForRecording(parsed.patch);
}

export function shipped(): Row {
  return JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
}

export const companyChain = (): CustomizationPatch[] =>
  COMPANY_CHANGES.map((change) =>
    preparePatchForRecording(CustomizationPatchSchema.parse(change)),
  );

let company: Row | undefined;
/** The authored company, once per process. */
export function companyAuthored(): Row {
  if (company) return company;
  const result = applyCustomizationPatches(shipped(), companyChain());
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  return (company = (result as { authored: Row }).authored);
}
