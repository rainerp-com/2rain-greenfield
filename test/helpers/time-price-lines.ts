/**
 * TIME-PRICE-1: the repair shop of `stage-bills-steps.ts` whose bill has two
 * lines that are worked out from its others: 6 % small materials on the
 * ordinary costs, and 2.50 for each hour billed. A person may type the first
 * themself, as an extra. Every change is drafted by the function the assistant
 * calls; no code knows these words.
 */
import assert from 'node:assert/strict';

import type { WorkedLine } from '../../packages/canonical-model/src/worked-line.js';
import {
  billRuleButtons,
  draftBillRules,
} from '../../packages/customization/src/bill-rules-draft.js';
import { BILL, CREDIT } from './proof-jobs.js';
import { field, N, relation } from './proof-names.js';
import type { Workshop } from './proof2-repair-shop.js';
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

/** What a bill says, largest first, and a credit of some of its lines. */
export function workedBills(w: Workshop) {
  const said = async (bill: string) =>
    (await w.linesOf(`${BILL}_lines`, bill))
      .map(({ values }) => [
        Number(values[field(`${BILL}_lines_amount`)]).toFixed(2),
        String(values[field(`${BILL}_lines_item`)]),
      ])
      .sort(([a], [b]) => Number(b) - Number(a));
  const lineOf = async (bill: string, amount: string) => {
    const found = (await w.linesOf(`${BILL}_lines`, bill)).filter(
      ({ values }) =>
        Number(values[field(`${BILL}_lines_amount`)]).toFixed(2) === amount,
    );
    assert.equal(found.length, 1, amount);
    return found[0]!.recordId;
  };
  let notes = 0;
  const credit = async (
    bill: string,
    lines: readonly (readonly [line: string, amount: string])[],
  ) => {
    const id = await w.create(
      CREDIT,
      { name: `Credit ${String((notes += 1))}`, currency: 'CAD' },
      { customer: w.customer, invoice: bill },
    );
    const add = async (line: string, amount: string) =>
      w.create(
        `${CREDIT}_lines`,
        { line_number: String((notes += 1)), amount: String(Number(amount)) },
        { parent: id, invoice_line: line },
      );
    for (const [line, amount] of lines) await add(line, amount);
    return { id, add, issue: () => w.issue(CREDIT, id) };
  };
  /** What a person who may not issue it is told. */
  const refused = (run: Promise<unknown>) =>
    run.then(
      () => 'done',
      (error: Error & { sentence?: string }) => error.sentence ?? error.message,
    );
  /** The same, where nobody may read the bills of the shop. */
  const unread = async <T>(run: () => Promise<T>): Promise<T> => {
    const right = [`${N}permission.${BILL}_read`];
    const taken = await w.pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE revoked_at IS NULL AND permission_id = ANY($1)`,
      [right],
    );
    assert.ok(taken.rowCount, right[0]);
    try {
      return await run();
    } finally {
      await w.pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id = ANY($1)',
        [right],
      );
    }
  };
  return { said, lineOf, credit, refused, unread };
}
