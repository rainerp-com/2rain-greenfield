/**
 * STAGE-BILLS-1: a hire whose "Close" prepares the last bill. The company of
 * the lost units, at 90.00 a day, with a list of extras on the order: some wait
 * until the pump is back, some until another job is done, and one is an agreed
 * total. Every change is drafted by the function of its Customize form.
 */
import assert from 'node:assert/strict';

import type { BillRules } from '../../packages/canonical-model/src/bill-rules.js';
import {
  draftLineBilling,
  draftPriceRule,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  draftReadyStages,
  readyButtons,
} from '../../packages/customization/src/ready-to-bill-draft.js';
import { LOST_BASE, LOST_SLOT } from './lost-unit-design.js';
import { rulesOf, whenReached } from './stage-bills-steps.js';
import {
  entity,
  field,
  link,
  relation,
  set,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

const NS = 'northstar.app';
export const HIRE = TYPES.rental;
/** The first line table of a type is called its lines, whatever its label. */
export const EXTRAS = `${HIRE}_lines`;
export const is = (label: string) => `${NS}:option.${EXTRAS}_kind_${label}`;
const order = entity(HIRE);
export const HIRE_RULES: BillRules = {
  marks: {
    fieldId: field(`${EXTRAS}_kind`),
    agreed: [is('agreed_total')],
    extra: [is('extra'), is('freight_on_top')],
    waits: [
      { optionId: is('freight_back'), until: { kind: 'back' } },
      { optionId: is('freight_on_top'), until: { kind: 'back' } },
      {
        optionId: is('after_the_job'),
        until: {
          kind: 'linked',
          relationId: relation(`${HIRE}_cleaning_job`),
          stateIds: [`${NS}:state.${TYPES.job}_closed`],
        },
      },
    ],
  },
};
export const HIRE_STEPS: readonly Step[] = [
  ...LOST_BASE.flatMap((step): readonly Step[] =>
    ['Hand over and Return move the unit in stock', 'Delivery fee'].includes(
      step.name,
    )
      ? []
      : step.name === 'Time rates'
        ? [
            {
              name: step.name,
              draft: (authored) =>
                draftPriceRule(authored, {
                  record: order,
                  name: 'Time rates',
                  unit: 'day',
                  also: ['week'],
                  schedule: 'end',
                  currency: 'CAD',
                  customer: relation(`${HIRE}_customer`),
                  currencyField: field(`${HIRE}_currency`),
                  start: field(`${HIRE}_starts_at`),
                  end: field(`${HIRE}_ends_at`),
                  zone: 'America/Edmonton',
                  slot: LOST_SLOT,
                  early: 'actualEnd',
                  invoice: { target: entity(TYPES.invoice) },
                }),
            },
          ]
        : [step],
  ),
  {
    name: 'What is charged beside the rent',
    draft: () =>
      set([
        {
          kind: 'addLineTable',
          entity: order,
          label: 'Extras',
          fields: [
            { label: 'What', type: 'text', required: true },
            {
              label: 'Kind',
              type: 'choice',
              options: [
                'Ordinary',
                'Freight back',
                'Freight on top',
                'After the job',
                'Extra',
                'Agreed total',
              ],
            },
            {
              label: 'Charge',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
              required: true,
            },
          ],
        },
        link(order, 'Cleaning job', entity(TYPES.job), false),
        {
          kind: 'extendLifecycle',
          entity: order,
          states: [],
          transitions: [{ label: 'Undo close', from: 'Closed', to: 'Agreed' }],
        },
      ]),
  },
  {
    name: 'Extras are billed onto the customer invoice',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.source === order &&
          one.document === entity(TYPES.invoice) &&
          lineBillingKey(one).includes(`${EXTRAS}_charge`),
      );
      assert.equal(offers.length, 1, 'one way to bill an extra');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill extras')
        .member;
    },
  },
  rulesOf('Bill extras', HIRE_RULES),
  {
    name: 'A closed order is ready to bill',
    draft: (authored) => {
      const buttons = readyButtons(authored);
      const button = buttons.find((one) => one.label === 'Bill extras')!;
      return draftReadyStages(buttons, {
        button: button.button,
        states: [`${NS}:state.${HIRE}_closed`],
      });
    },
  },
  whenReached(HIRE, 'Close', 'Undo close'),
];
/** The same, where the daily run prepares the rent. */
export const RENT_STEPS: readonly Step[] = [
  ...HIRE_STEPS,
  {
    name: 'The daily run prepares what is due',
    draft: () => ({
      kind: 'declarePreparedBills',
      entity: order,
      prepare: 'whenDue',
    }),
  },
];
