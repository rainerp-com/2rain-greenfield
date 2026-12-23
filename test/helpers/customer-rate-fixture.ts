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
const calculated = (fieldId: string, expression: unknown, rest = {}) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(CALL),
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
        ]
      : []),
  ]).authored;

export const customerRateRelease = () => releaseOf(customerRateAuthored());
