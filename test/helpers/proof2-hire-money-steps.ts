/**
 * PROOF-2, SCENARIOS-HIRE.md: the hires whose price differs by kind of pump, by
 * customer and by hire, with fees beside the rent, hours that are included,
 * credits, payments and security. Drafts only, by the functions of Customize's
 * forms; no database.
 *
 * Hires, pumps and their kinds are a test case only (rule 17).
 */
import {
  PREPARED_DRAFTS_SOURCE,
  PREPARED_LEFT_SOURCE,
} from '../../packages/canonical-model/src/prepared-source.js';
import { readyList } from './source-lists.js';
import assert from 'node:assert/strict';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import {
  draftLineBilling,
  draftPriceRule,
  draftSettlement,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  CALENDAR,
  INVOICE,
  PUMP,
  hireSteps,
  hireType,
  planned,
  type HireType,
} from './proof-hire-designs.js';
import { required, rule } from './proof-hire-stock-steps.js';
import { N, ZONE, entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export * from './proof-hire-designs.js';

/** Priced by the kind of the pump; fees and hours stand on it. */
export const KINDED = hireType('Hires');
export const EVERY28 = hireType('Long hires', { schedule: 'days28' });
export const REACHED = hireType('Reached hires', { schedule: 'days28Reached' });
export const MONTHLY = planned('Month hires', { schedule: CALENDAR });
export const KIND = 'custom_kinds';
export const FEES = `${KINDED.local}_lines`;
export const CREDIT = 'custom_hire_credits';
export const PAYMENT = 'custom_hire_payments';
export const HELD = 'custom_deposits_held';
export const REFUND = 'custom_money_given_back';
export const BILL_FEES = 'Bill fees';

const drafted = <T>(value: T | null, what: string): T => {
  assert.ok(value, `${what}: the form refused these choices`);
  return value;
};
const kinds: Step = {
  name: 'Kinds of pumps',
  draft: () =>
    set([
      recordType('Kinds', [{ label: 'Name', type: 'text', required: true }]),
      link(entity(PUMP), 'Kind', entity(KIND), false),
    ]),
};
const price = (
  type: HireType,
  more: Partial<Parameters<typeof draftPriceRule>[1]>,
): Step => ({
  name: `${type.label}: price rule`,
  draft: (authored) =>
    draftPriceRule(authored, {
      record: entity(type.local),
      name: type.rule,
      unit: 'day',
      also: ['week', 'fourWeek'],
      schedule: type.schedule ?? 'end',
      currency: 'CAD',
      customer: relation(`${type.local}_customer`),
      currencyField: field(`${type.local}_currency`),
      start: field(`${type.local}_starts_at`),
      end: field(`${type.local}_ends_at`),
      zone: ZONE,
      slot: `${N}slot.${type.local}_pumps`,
      early: 'actualEnd',
      invoice: { target: entity(INVOICE) },
      ...more,
    }),
});

type Term = Json;
const f = (name: string): Term => ({
  kind: 'field',
  fieldId: field(`${KINDED.local}_${name}`),
});
const literal = (value: string): Term => ({ kind: 'decimalLiteral', value });
const math = (operator: string, left: Term, right: Term): Term => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const whole = (operand: Term): Term => ({
  kind: 'round',
  operand,
  scale: 0,
  rounding: 'floor',
});
/** A number of the hire that is worked out from its other numbers. */
const figure = (name: string, expression: Term) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(KINDED.local),
  value: {
    kind: 'derived',
    fieldId: field(`${KINDED.local}_${name}`),
    expression,
  },
});
/** S33: a month is 30 days; the days are typed as the invoice counts them. */
const hours: Step = {
  name: 'Hours that are included, and hours used',
  draft: () =>
    set([
      ...(
        [
          ['Days charged', 0],
          ['Hours a day', 0],
          ['Hours a week', 0],
          ['Hours a month', 0],
          ['Meter out', 1],
          ['Meter in', 1],
          ['Fuel out', 0],
          ['Fuel in', 0],
          ['Months charged', 0],
          ['Days in months', 0],
          ['Days after months', 0],
          ['Weeks charged', 0],
          ['Days left', 0],
          ['Month hours', 0],
          ['Week hours', 0],
          ['Day hours', 0],
          ['Hours included', 0],
          ['Hours used', 1],
          ['Hours over', 1],
          ['Fuel missing', 0],
        ] as const
      ).map(([label, scale]) => ({
        kind: 'addField',
        entity: entity(KINDED.local),
        field: { label, type: 'decimal', scale },
      })),
      figure(
        'months_charged',
        whole(math('divide', f('days_charged'), literal('30'))),
      ),
      figure(
        'days_in_months',
        math('multiply', f('months_charged'), literal('30')),
      ),
      figure(
        'days_after_months',
        math('subtract', f('days_charged'), f('days_in_months')),
      ),
      figure(
        'weeks_charged',
        whole(math('divide', f('days_after_months'), literal('7'))),
      ),
      figure(
        'days_left',
        math(
          'subtract',
          f('days_after_months'),
          math('multiply', f('weeks_charged'), literal('7')),
        ),
      ),
      ...(
        [
          ['month_hours', 'months_charged', 'hours_a_month'],
          ['week_hours', 'weeks_charged', 'hours_a_week'],
          ['day_hours', 'days_left', 'hours_a_day'],
        ] as const
      ).map(([name, count, each]) =>
        figure(name, math('multiply', f(count), f(each))),
      ),
      figure(
        'hours_included',
        math(
          'add',
          f('month_hours'),
          math('add', f('week_hours'), f('day_hours')),
        ),
      ),
      figure('hours_used', math('subtract', f('meter_in'), f('meter_out'))),
      figure(
        'hours_over',
        math('subtract', f('hours_used'), f('hours_included')),
      ),
      figure('fuel_missing', math('subtract', f('fuel_out'), f('fuel_in'))),
    ]),
};
/** S32: fees are lines of the hire. A person
 * types the amount: it cannot be worked out while a hire's currency can change
 * ("must be declared create-only and required"). */
const fees: Step = {
  name: 'Fees of a hire',
  draft: () => ({
    kind: 'addLineTable',
    entity: entity(KINDED.local),
    label: 'Fees',
    fields: [
      { label: 'Fee', type: 'text', required: true },
      { label: 'Quantity', type: 'exactDecimal', precision: 20, scale: 2 },
      {
        label: 'Price',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  }),
};
/** A hire that is agreed still takes a fee; its other fields too. */
export const openForFees: Step = {
  name: 'An agreed hire is still written on',
  draft: () => ({
    kind: 'extendLifecycle',
    entity: entity(KINDED.local),
    states: [],
    transitions: [],
    editableIn: ['Agreed'],
  }),
};
const billFees: Step = {
  name: BILL_FEES,
  draft: (authored) => {
    const offers = lineBillingTargets(authored).filter(
      (t) =>
        t.source === entity(KINDED.local) &&
        t.document === entity(INVOICE) &&
        t.amount === field(`${FEES}_amount`),
    );
    assert.equal(offers.length, 1, 'one way to bill the fees of a hire');
    return draftLineBilling(offers, lineBillingKey(offers[0]!), BILL_FEES)
      .member;
  },
};
const settled = (
  label: string,
  applicationLabel: string,
  prefix: string,
  more: Json = {},
): Step => ({
  name: label,
  draft: (authored) =>
    drafted(
      draftSettlement(authored, label, {
        target: entity(INVOICE),
        applicationLabel,
        prefix,
        ...more,
      }),
      label,
    ),
});
const moneyOut = (
  label: string,
  applicationLabel: string,
  prefix: string,
  heldFor?: string,
): Step => ({
  name: label,
  draft: (authored) => {
    const made = draftCustomerCreditRefund(authored, label, {
      credit: entity(PAYMENT),
      applicationLabel,
      prefix,
      ...(heldFor && { heldFor }),
    });
    assert.equal(made.status, 'drafted', label);
    return (made as { change: unknown }).change;
  },
});

/** Fees beside the rent, and a credit that takes back lines of an invoice. */
export const FEE_STEPS: readonly Step[] = [
  fees,
  openForFees,
  billFees,
  settled('Hire credits', 'Credit uses', 'HC', {
    creditRole: CREDIT_INVOICE_LINES,
  }),
];
/** `hireSteps` with these price rules in the place of the plain ones. */
const withRules = (
  types: readonly HireType[],
  rules: readonly Step[],
  after: Readonly<Record<string, readonly Step[]>> = {},
) =>
  hireSteps(types).flatMap((step) => [
    rules.find(({ name }) => name === step.name) ?? step,
    ...(after[step.name] ?? []),
  ]);
const FIRST_INVOICE = { newLabel: 'Hire invoice', prefix: 'HI' } as const;
export const MONEY_STEPS: readonly Step[] = [
  ...withRules(
    [KINDED],
    [
      price(KINDED, {
        pricedBy: {
          item: { slotId: `${N}slot.${KINDED.local}_pumps` },
          group: relation(`${PUMP}_kind`),
        },
        invoice: FIRST_INVOICE,
      }),
    ],
    { [KINDED.label]: [kinds] },
  ),
  hours,
  ...FEE_STEPS,
  settled('Hire payments', 'Payment uses', 'HP'),
  moneyOut('Deposits held', 'Deposit uses', 'HD', entity(KINDED.local)),
  moneyOut('Money given back', 'Refund uses', 'RF'),
];
/** Bills along the way: drafts prepared when due, 28 days at the price
 * reached with percentages, and the calendar month. */
export const RHYTHM_STEPS: readonly Step[] = [
  ...withRules(
    [EVERY28, REACHED, MONTHLY],
    [
      price(EVERY28, { prepared: true, invoice: FIRST_INVOICE }),
      price(REACHED, { percentages: ['Protection', 'Environment'] }),
    ],
  ),
  // TICK-ACT-1: the drafts are read, and prepared by hand, on a list.
  { name: 'Ready to check', draft: readyList(PREPARED_DRAFTS_SOURCE) },
  { name: 'Not prepared', draft: readyList(PREPARED_LEFT_SOURCE) },
  // S43: two boxes on the customer, and a rule of the owner for each.
  {
    name: 'A customer can have ended, and may buy without hiring',
    draft: () =>
      set(
        ['No longer active', 'Buys only'].map((label) => ({
          kind: 'addField',
          entity: entity('party'),
          field: { label, type: 'yesNo' },
        })),
      ),
  },
  ...(
    [
      ['ended', 'no_longer_active', 'This customer is no longer active.'],
      ['buys_only', 'buys_only', 'This customer may buy but not hire.'],
    ] as const
  ).map(([name, box, message]) =>
    rule(
      `long_hire_${name}`,
      EVERY28.local,
      ['action_agree'],
      'name',
      message,
      {
        schemaVersion: 'v6',
        kind: 'all',
        terms: [
          required(field(`${EVERY28.local}_name`)),
          {
            schemaVersion: 'v6',
            kind: 'comparison',
            operator: 'equal',
            left: {
              schemaVersion: 'v6',
              kind: 'path',
              relationIds: [relation(`${EVERY28.local}_customer`)],
              fieldId: field(`custom_party_${box}`),
            },
            right: {
              schemaVersion: 'v6',
              kind: 'literal',
              scalar: { kind: 'boolean', value: false },
            },
          },
        ],
      },
    ),
  ),
];
