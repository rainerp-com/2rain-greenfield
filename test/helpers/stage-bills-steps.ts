/**
 * STAGE-BILLS-1: a repair shop whose "Complete" prepares the bill. The jobs of
 * the proofs, with parts, clocked hours and a list of other costs, and on that
 * list one choice that says what a line is. Every change is drafted by the
 * function of its Customize form; no code knows these words.
 */
import assert from 'node:assert/strict';

import {
  billRuleButtons,
  draftBillRules,
  draftStageBill,
  stageBillTargets,
} from '../../packages/customization/src/bill-rules-draft.js';
import type { BillRules } from '../../packages/canonical-model/src/bill-rules.js';
import { JOB, JOB_STEPS } from './proof-jobs.js';
import { entity, field, N } from './proof-names.js';
import { HOURS_STEPS } from './proof2-repair-hours-steps.js';
import { COST, costList, otherCosts } from './proof2-repair-stock-steps.js';
import { set, type Step } from './three-in-one-setup.js';

export const KIND = field(`${COST}_kind`);
export const kind = (label: string) => `${N}option.${COST}_kind_${label}`;
const inJobs = (label: string) => ({
  kind: 'addField',
  entity: entity(COST),
  field: {
    label,
    type: 'money',
    currency: { kind: 'stored', fieldId: field(`${JOB}_currency`) },
  },
});
const named = (name: string | RegExp) => {
  const found = HOURS_STEPS.find((one) =>
    typeof name === 'string' ? one.name === name : name.test(one.name),
  );
  assert.ok(found, String(name));
  return found;
};
/** The rules of a live bill button, as the form sends them. */
export const rulesOf = (label: string, rules: BillRules | null): Step => ({
  name: `What the lines of ${label} are`,
  draft: (authored) => {
    const buttons = billRuleButtons(authored);
    const button = buttons.find((one) => one.label === label);
    assert.ok(button, buttons.map((one) => one.label).join(', '));
    return draftBillRules(buttons, { button: button.button, rules });
  },
});
export const whenReached = (
  type: string,
  action: string,
  back?: string,
): Step => ({
  name: `${action} prepares the bill`,
  draft: (authored) =>
    draftStageBill(stageBillTargets(authored), {
      entity: entity(type),
      action,
      ...(back && { back }),
    }).member as never,
});
export const SHOP_RULES: BillRules = {
  marks: {
    fieldId: KIND,
    agreed: [kind('agreed_total')],
    extra: [kind('extra')],
    never: [kind('ours')],
  },
  difference: {
    expectedFieldId: field(`${COST}_expected`),
    actualFieldId: field(`${COST}_came_in_at`),
    percent: '20',
  },
};
/** The shop as it was: the agreed price is one more line of the other costs. */
export const SHOP_BEFORE: readonly Step[] = [
  ...JOB_STEPS.slice(0, 2),
  named('Jobs'),
  named('Pay rates'),
  named('A job is completed, reopened, and changed while it is open'),
  {
    ...costList,
    // A price may be filled in later here.
    draft: (authored) => {
      const table = structuredClone(costList.draft(authored)) as {
        fields: { label: string; required?: boolean }[];
      };
      delete table.fields.find(({ label }) => label === 'Sold at')!.required;
      return table;
    },
  },
  {
    name: 'A cost says what it is, what it was to cost and what it did cost',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(COST),
          field: {
            label: 'Kind',
            type: 'choice',
            options: ['Agreed total', 'Extra', 'Ours', 'Ordinary'],
          },
        },
        inJobs('Expected'),
        inJobs('Came in at'),
      ]),
  },
  {
    // Reopen stays what it was: a job that is billed is opened again by it.
    name: 'A way back that also takes the draft back',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [{ label: 'Undo complete', from: 'Completed', to: 'Open' }],
    }),
  },
  otherCosts,
  named('The price of an hour: general, a customer’s own, typed on the job'),
  named('What an hour of the job is sold at'),
  named('Bill time at the job’s own price'),
  named('Credit notes, line by line'),
];
export const SHOP: readonly Step[] = [
  ...SHOP_BEFORE,
  rulesOf('Bill costs', SHOP_RULES),
  whenReached(JOB, 'Complete', 'Undo complete'),
];
