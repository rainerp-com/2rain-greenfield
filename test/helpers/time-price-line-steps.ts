/**
 * TIME-PRICE-1: the changes of `time-price-lines.ts`, apart from the shop they
 * run in: a bill with two lines that are worked out from its others. Each is
 * drafted by the function the assistant calls; no code knows these words.
 */
import assert from 'node:assert/strict';

import type { WorkedLine } from '../../packages/canonical-model/src/worked-line.js';
import {
  billRuleButtons,
  draftBillRules,
} from '../../packages/customization/src/bill-rules-draft.js';
import { relation } from './proof-names.js';
import { COST } from './proof2-repair-stock-steps.js';
import { KIND, kind, SHOP, SHOP_RULES } from './stage-bills-steps.js';
import type { Step } from './three-in-one-setup.js';

export const COST_LINES = relation(`${COST}_parent`);
export const materials = (
  describeFieldId: string,
  code?: string,
): WorkedLine => ({
  id: 'materials',
  name: 'Small materials',
  amount: { kind: 'percent', value: { number: '6' } },
  of: [
    {
      kind: 'lines',
      relationId: COST_LINES,
      only: { fieldId: KIND, optionIds: [kind('ordinary')] },
    },
  ],
  unless: {
    relationId: COST_LINES,
    fieldId: KIND,
    optionIds: [kind('extra')],
  },
  describeFieldId,
  ...(code && { taxCode: { code } }),
});
export const van = (describeFieldId: string, code?: string): WorkedLine => ({
  id: 'van',
  name: 'Van',
  amount: { kind: 'perHour', value: { number: '2.5' } },
  of: [{ kind: 'time' }],
  describeFieldId,
  ...(code && { taxCode: { code } }),
});
/** Both lines, said on the button of the costs and on that of the time. */
export const workedOut = (code?: string): readonly Step[] =>
  (
    [
      ['Bill costs', materials, SHOP_RULES],
      ['Bill time', van, {}],
    ] as const
  ).map(([label, line, rules]) => ({
    name: `${label} works a line out from the others`,
    draft: (authored) => {
      const buttons = billRuleButtons(authored);
      const button = buttons.find((one) => one.label === label);
      assert.ok(button?.worked, JSON.stringify(buttons.map((b) => b.label)));
      const text = button.worked.texts[0]!.id;
      return draftBillRules(buttons, {
        button: button.button,
        rules: { ...rules, workedOut: [line(text, code)] },
      });
    },
  }));
export const WORKED_SHOP: readonly Step[] = [...SHOP, ...workedOut()];
