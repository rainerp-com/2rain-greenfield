/**
 * PROOF-2, SCENARIOS-REPAIR.md: jobs whose hours are sold at the job's own
 * price: what is typed on the job, else the customer's own, else the general
 * one. Beside it an agreed price stands on the list of other costs. Every
 * change is drafted by the function of its Customize form (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftTimeBilling,
  timeBillingTargets,
} from '../../packages/customization/src/index.js';
import { JOB, JOB_STEPS } from './proof-jobs.js';
import { entity, field, relation, type Json } from './proof-names.js';
import {
  costList,
  due,
  hours,
  ordered,
  otherCosts,
  taxed,
  withTax,
} from './proof2-repair-stock-steps.js';
import { OWN_STEPS } from './proof2-repair-own-steps.js';
import { recordType, set, type Step } from './three-in-one-setup.js';

export const LIST = 'custom_price_lists';
const step = (name: string) => {
  const found = JOB_STEPS.find((one) => one.name === name);
  assert.ok(found, name);
  return found;
};
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const own = (one: string) => field(`${JOB}_${one}`);
const read = (fieldId: string): Json => ({ kind: 'field', fieldId });
const derived = (to: string, expression: Json, absent: string[] = []) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(JOB),
  value: {
    kind: 'derived',
    fieldId: own(to),
    expression,
    ...(absent.length && {
      absentAs: absent.map((one) => ({ fieldId: own(one), value: '-1' })),
    }),
  },
});
const linked = (link: string, fieldId: string): Json => ({
  kind: 'path',
  relationIds: [relation(`${JOB}_${link}`)],
  fieldId,
});
const else_ = (first: string, second: Json): Json => ({
  kind: 'conditional',
  when: {
    kind: 'compare',
    operator: 'greaterThanOrEqual',
    left: read(own(first)),
    right: { kind: 'decimalLiteral', value: '0' },
  },
  then: read(own(first)),
  else: second,
});
const prices: readonly Step[] = [
  {
    name: 'The price of an hour: general, a customer’s own, typed on the job',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity('party'),
          field: cad('Own hourly rate'),
        },
        recordType('Price lists', [
          { label: 'Name', type: 'text', required: true },
          cad('Hourly price'),
        ]),
        {
          kind: 'addLink',
          entity: entity(JOB),
          label: 'Price list',
          target: entity(LIST),
          required: false,
        },
        ...['Typed rate', 'Customer rate', 'List rate', 'Hour sold at'].map(
          (label) => ({
            kind: 'addField',
            entity: entity(JOB),
            field: cad(label),
          }),
        ),
      ]),
  },
  {
    name: 'What an hour of the job is sold at',
    draft: () =>
      set([
        derived(
          'customer_rate',
          linked('customer', field('custom_party_own_hourly_rate')),
        ),
        derived(
          'list_rate',
          linked('price_list', field(`${LIST}_hourly_price`)),
        ),
        derived(
          'hour_sold_at',
          else_('typed_rate', else_('customer_rate', read(own('list_rate')))),
          ['typed_rate', 'customer_rate'],
        ),
      ]),
  },
];
const billTime: Step = {
  name: 'Bill time at the job’s own price',
  draft: (authored) => {
    const offers = timeBillingTargets(authored);
    const offer = offers.find(({ rates }) =>
      rates.some(({ label }) => /Hour sold at/u.test(label)),
    );
    assert.ok(
      offer,
      JSON.stringify(offers.map((o) => o.rates.map((r) => r.label))),
    );
    return draftTimeBilling([offer], 'Bill time', {
      mapping: offer.mapping,
      rate: offer.rates.find(({ label }) => /Hour sold at/u.test(label))!.id,
      rounding: 'exact',
      detail: 'entry',
    } as never);
  },
};
export const HOURS_STEPS: readonly Step[] = [
  ...JOB_STEPS.slice(0, 2),
  step('Jobs'),
  step('Pay rates'),
  step('A job is completed, reopened, and changed while it is open'),
  costList,
  otherCosts,
  ...prices,
  billTime,
  step('Credit notes, line by line'),
  step('A filled-in credit for billed goods that came back'),
  ordered,
  hours,
  due,
  taxed,
  withTax,
  ...OWN_STEPS,
];
