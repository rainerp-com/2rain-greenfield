/**
 * EXT-FIELDS-1: a customer's own hourly rate, kept as money on the built-in
 * customer record, on the application of `time-billing-fixture.ts`. Every
 * change is one the Customize form or the assistant drafts.
 *
 * - Customers get "Own hourly rate" (money, always CAD), empty by default.
 * - "Price lists" (owner-built, one company's) hold "Hourly price" in CAD.
 * - A call links to its customer and to a price list. "Customer rate" and
 *   "List rate" copy the two; "Hour sold at" is the customer's own rate, else
 *   the list's. The button bills clocked time at "Hour sold at".
 */
import assert from 'node:assert/strict';

import {
  draftTimeBilling,
  timeBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  BEFORE_BUTTONS,
  BILL,
  CALL,
  releaseOf,
  timeBillingAuthored,
} from './time-billing-fixture.js';

const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const relation = (local: string) => `${NS}:relation.${local}`;
const field = (local: string) => `${NS}:field.${local}`;
export const PRICE_LIST = 'custom_price_lists';
export const OWN_RATE = field('custom_party_own_hourly_rate');
export const LIST_PRICE = field(`${PRICE_LIST}_hourly_price`);
export const CUSTOMER_RATE = field(`${CALL}_customer_rate`);
export const LIST_RATE = field(`${CALL}_list_rate`);
export const SOLD_AT = field(`${CALL}_hour_sold_at`);

const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
const calculated = (
  fieldId: string,
  expression: unknown,
  rest = {},
  on = CALL,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(on),
  value: { kind: 'derived', fieldId, expression, ...rest },
});
const linked = (link: string, fieldId: string) => ({
  kind: 'path',
  relationIds: [relation(`${CALL}_${link}`)],
  fieldId,
});
const read = (fieldId: string) => ({ kind: 'field', fieldId });

export const OWN_RATE_FIELD = {
  kind: 'addField',
  entity: entity('party'),
  field: cad('Own hourly rate'),
};
const BEFORE_BUTTON = [
  () => OWN_RATE_FIELD,
  () =>
    set([
      {
        kind: 'addRecordType',
        label: 'Price lists',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          cad('Hourly price'),
        ],
      },
      {
        kind: 'addLink',
        entity: entity(CALL),
        label: 'Price list',
        target: entity(PRICE_LIST),
      },
      ...['Customer rate', 'List rate', 'Hour sold at'].map((label) => ({
        kind: 'addField',
        entity: entity(CALL),
        field: cad(label),
      })),
    ]),
  () =>
    set([
      calculated(CUSTOMER_RATE, linked('customer', OWN_RATE)),
      calculated(LIST_RATE, linked('price_list', LIST_PRICE)),
      // No rate of their own reads as -1, so an agreed 0.00 stays 0.00.
      calculated(
        SOLD_AT,
        {
          kind: 'conditional',
          when: {
            kind: 'compare',
            operator: 'greaterThanOrEqual',
            left: read(CUSTOMER_RATE),
            right: { kind: 'decimalLiteral', value: '0' },
          },
          then: read(CUSTOMER_RATE),
          else: read(LIST_RATE),
        },
        { absentAs: [{ fieldId: CUSTOMER_RATE, value: '-1' }] },
      ),
    ]),
];

export const SHEET = 'custom_day_sheets';
export const HOURS = `${SHEET}_lines`;
export const STATEMENT = 'custom_statements';
export const SHEET_TOTAL = field(`${SHEET}_sheet_total`);
export const SHEET_RATE = field(`${SHEET}_rate`);
export const RATE_NUMBER = field(`${SHEET}_rate_number`);
export const HOUR_AMOUNT = field(`${HOURS}_amount`);
export const TOTAL_DUE = field(`${STATEMENT}_total_due`);
/**
 * Review round 1, B1: the rate reaches a day sheet, its lines, a stored total
 * of the lines, and a statement through a button. The binder refuses the two
 * short ways (lines that read a customer of their own cannot be totalled, and
 * a line reads no money of its sheet), so the sheet makes a number of it: the
 * rate divided by one dollar.
 */
const CARRIERS = [
  () =>
    set([
      {
        kind: 'addRecordType',
        label: 'Day sheets',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          cad('Rate'),
          cad('Dollar'),
          { label: 'Rate number', type: 'decimal', scale: 2 },
          { label: 'Sheet total', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLineTable',
        entity: entity(SHEET),
        label: 'Hours',
        fields: [
          { label: 'Note', type: 'text' },
          { label: 'Quantity', type: 'decimal', scale: 2 },
          { label: 'Amount', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLink',
        entity: entity(SHEET),
        label: 'Customer',
        target: entity('party'),
      },
      {
        kind: 'addRecordType',
        label: 'Statements',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Total due', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLink',
        entity: entity(STATEMENT),
        label: 'Sheet',
        target: entity(SHEET),
      },
    ]),
  () =>
    set([
      calculated(
        SHEET_RATE,
        {
          kind: 'path',
          relationIds: [relation(`${SHEET}_customer`)],
          fieldId: OWN_RATE,
        },
        {},
        SHEET,
      ),
      calculated(
        RATE_NUMBER,
        {
          kind: 'arithmetic',
          operator: 'divide',
          left: read(SHEET_RATE),
          right: read(field(`${SHEET}_dollar`)),
        },
        {},
        SHEET,
      ),
      calculated(
        HOUR_AMOUNT,
        {
          kind: 'arithmetic',
          operator: 'multiply',
          left: read(field(`${HOURS}_quantity`)),
          right: {
            kind: 'path',
            relationIds: [relation(`${HOURS}_parent`)],
            fieldId: RATE_NUMBER,
          },
        },
        {},
        HOURS,
      ),
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(SHEET),
        value: {
          kind: 'total',
          label: 'Hours total',
          relationId: relation(`${HOURS}_parent`),
          aggregandFieldId: HOUR_AMOUNT,
        },
      },
      calculated(
        SHEET_TOTAL,
        { kind: 'value', label: 'Hours total' },
        {},
        SHEET,
      ),
    ]),
  () => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make statement',
    source: entity(SHEET),
    target: {
      kind: 'create',
      entity: entity(STATEMENT),
      backLink: relation(`${STATEMENT}_sheet`),
      header: [
        { from: field(`${SHEET}_name`), to: field(`${STATEMENT}_name`) },
        { from: SHEET_TOTAL, to: TOTAL_DUE },
      ],
      repeat: 'once',
    },
  }),
];

/** The button that bills the calls' time, always in CAD, at `rate`. */
export function customerRateButton(authored: unknown, rate: string) {
  const targets = timeBillingTargets(authored).filter(
    (t) =>
      t.mapping.startsWith(`["${entity(CALL)}","${entity(BILL)}"`) &&
      t.description.endsWith('always CAD'),
  );
  assert.equal(targets.length, 1, 'one way to bill a rate kept in CAD');
  const choice = targets[0]!.rates.find((r) => r.label === rate);
  assert.ok(choice, `${rate} is not offered as a selling rate`);
  return draftTimeBilling(targets, 'Bill time', {
    mapping: targets[0]!.mapping,
    rate: choice.id,
    rounding: 'exact',
    detail: 'total',
  });
}

export const customerRateAuthored = (withButton = true) =>
  timeBillingAuthored(BEFORE_BUTTONS, [
    ...BEFORE_BUTTON,
    ...(withButton
      ? [
          (authored: Record<string, unknown>) =>
            customerRateButton(authored, 'Hour sold at of the Calls'),
          ...CARRIERS,
        ]
      : []),
  ]).authored;

export const customerRateRelease = () => releaseOf(customerRateAuthored());
