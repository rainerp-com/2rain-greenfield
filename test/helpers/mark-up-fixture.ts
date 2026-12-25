/**
 * MARKUP-1: a price made of a cost that stands on the line itself, in two
 * trades. A workshop bills outside work, travel and freight on a job; a hire
 * yard bills what a carrier asks for a delivery. Test words only: no runtime
 * code knows them. All numbers are invented.
 */
import {
  BANDS,
  changeSet,
  entity,
  field,
  relation,
} from './starting-values-fixture.js';

export { BANDS, changeSet, entity, field, relation };
export const JOBS = 'custom_repairs';
export const COSTS = `${JOBS}_lines`;
export const HIRES = 'custom_hires';
export const DELIVERIES = `${HIRES}_lines`;
export const ORDERS = 'custom_work_orders';
export const ORDERED = `${ORDERS}_lines`;

const named = { label: 'Name', type: 'text', required: true };
const decimal = (label: string) => ({ label, type: 'decimal', scale: 2 });
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
/** In the currency its own job, hire or order names. */
const money = (label: string, of: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldId: field(`${of}_currency`) },
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [named, ...fields],
});
const lines = (of: string, label: string, fields: readonly unknown[]) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label,
  fields: [{ label: 'What', type: 'text', required: true }, ...fields],
});
const currency = { label: 'Currency', type: 'currency', required: true };

const TYPES = [
  changeSet([
    type('Repairs', [currency]),
    type('Hires', [currency]),
    type('Work orders', [currency]),
    type('Markups', [cad('Cost up to'), decimal('Percent')]),
  ]),
  changeSet([
    lines(ORDERS, 'Lines', [money('Amount', ORDERS)]),
    lines(JOBS, 'Other costs', [
      decimal('Distance'),
      cad('Rate'),
      cad('Worked out'),
      money('Cost', JOBS),
      money('Price', JOBS),
      money('Banded price', JOBS),
      money('Travel price', JOBS),
    ]),
    lines(HIRES, 'Deliveries', [
      money('Carrier asks', HIRES),
      money('Charge', HIRES),
    ]),
  ]),
  {
    kind: 'addLink',
    entity: entity(COSTS),
    target: entity(ORDERED),
    label: 'Ordered as',
    required: false,
  },
];
export const TABLE = [
  entity(BANDS),
  field(`${BANDS}_cost_up_to`),
  field(`${BANDS}_percent`),
].join(' ');
const starts = (on: string, name: string, from: string, more: object = {}) => ({
  kind: 'declareStartingValue',
  entity: entity(on),
  fieldId: field(`${on}_${name}`),
  from,
  ...more,
});
export const beside = (on: string, name: string) =>
  `this ${field(`${on}_${name}`)}`;

/** What the cost is, where it was ordered. */
export const orderedCost = starts(
  COSTS,
  'cost',
  `${relation(`${COSTS}_ordered_as`)} ${field(`${ORDERED}_amount`)}`,
);
export const plus25 = starts(COSTS, 'price', beside(COSTS, 'cost'), {
  percent: '25',
});
export const banded = starts(COSTS, 'banded_price', beside(COSTS, 'cost'), {
  markUp: TABLE,
});
/** 48 km x 0.65: a cost the line works out itself. */
const WORKED_OUT = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(COSTS),
  value: {
    kind: 'derived',
    fieldId: field(`${COSTS}_worked_out`),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: field(`${COSTS}_distance`) },
      right: { kind: 'field', fieldId: field(`${COSTS}_rate`) },
    },
  },
};
export const travel = starts(
  COSTS,
  'travel_price',
  beside(COSTS, 'worked_out'),
  { percent: '30' },
);
export const delivery = starts(
  DELIVERIES,
  'charge',
  beside(DELIVERIES, 'carrier_asks'),
  { percent: '10' },
);

const step = (name: string, one: unknown) => ({ name, draft: () => one });
export const MARK_UP_TYPES = TYPES.map((one, at) =>
  step(`Types ${String(at + 1)}`, one),
);
export const MARK_UP_RULES = [
  step('What the distance costs', WORKED_OUT),
  step('Outside work costs what was ordered', orderedCost),
  step('Outside work sells at its cost plus 25 %', plus25),
  step('or at the mark-up of the table', banded),
  step('Travel sells at its cost plus 30 %', travel),
  step('A delivery is charged at 10 % more than the carrier asks', delivery),
];
