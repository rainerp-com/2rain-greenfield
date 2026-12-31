// postgres-suite: postgres-930 (estimate 200 s)
/**
 * TIME-PRICE-1 on PostgreSQL: goods that came back are credited with their part
 * of a line that was worked out from them. 7 are billed at 252.00, and 5 % for
 * packing is 12.60: 2 back are 72.00 and 3.60, 1 more is 36.00 and 1.80, and
 * the 4 that are left 144.00 and 7.20, so that nothing is owed.
 */
// First: a company that keeps its books here, also for a file run by itself.
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billRuleButtons,
  draftBillRules,
} from '../../packages/customization/src/bill-rules-draft.js';
import {
  LINES,
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const packing = {
  name: 'Packing is worked out from the goods',
  draft: (authored: unknown) => {
    const buttons = billRuleButtons(authored);
    const relationId = `northstar.app:relation.${LINES}_parent`;
    const button = buttons.find(({ worked }) =>
      worked?.lists.some(({ id }) => id === relationId),
    );
    assert.ok(button?.worked, JSON.stringify(buttons.map((b) => b.label)));
    return draftBillRules(buttons, {
      button: button.button,
      rules: {
        workedOut: [
          {
            id: 'packing',
            name: 'Packing',
            amount: { kind: 'percent', value: { number: '5' } },
            of: [{ kind: 'lines', relationId }],
            describeFieldId: button.worked.texts[0]!.id,
          },
        ],
      },
    });
  },
};

test('goods back are credited with what was worked out from them', async () => {
  await withStaffBrowser(
    async (f) => {
      const w = await returnCreditBench(f, await passkeyPlanningSession(f));
      const kit = await w.item('KIT-1', '100');
      const order = await w.order('Order 1', [kit, '7', '252']);
      const [line] = order.lines as [string];
      const slip = await w.ship(order.id);
      const invoice = await w.billed(order.id);
      assert.equal(invoice.lines.length, 2);
      assert.equal((await w.b.header(BILL, invoice.id)).balance, '264.6');
      const [goods, worked] = invoice.lines;
      for (const [back, amount, part, left] of [
        ['2', '72', '3.6', '189'],
        ['1', '36', '1.8', '151.2'],
        ['4', '144', '7.2', '0'],
      ] as const) {
        await w.back(order.id, slip, [[line, back]]);
        await w.done(w.draftCredit(order.id));
        const [draft, ...more] = (await w.credits()).filter(
          ({ state }) => state === 'draft',
        );
        assert.equal(more.length, 0);
        assert.deepEqual(
          draft!.lines.map((l) => [l.line, l.quantity, l.amount]),
          [
            [goods, back, amount],
            // It is no goods, so it says no quantity.
            [worked, null, part],
          ],
        );
        await w.b.issue(CREDIT, draft!.id);
        assert.equal((await w.b.header(BILL, invoice.id)).balance, left);
      }
      await w.refusedCredit(
        order.id,
        /nothing left to credit/iu,
        'the same goods were credited again',
      );
    },
    {
      drafts: true,
      initial: returnCreditInitial({}, false, [], false, [packing]),
    },
  );
});
