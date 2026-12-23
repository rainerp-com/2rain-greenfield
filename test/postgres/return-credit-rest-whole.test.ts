// postgres-suite: postgres-270 (estimate 90 s)
/**
 * RETURN-CREDIT-1, review round 2: one order line on two invoices that each
 * bill 5 for 100.00, and 30.00 given on the older one without a quantity. It
 * was taken off the goods of the newest, so the older cannot give all of its
 * own: 5 come back on it for 100.00, and it has 70.00 left.
 *
 * | order      | older         | newest             | given | goods  |
 * |------------|---------------|--------------------|-------|--------|
 * | rest last  | 30, 5 for 70  | 5 for 70, then 30  |   200 | 200.00 |
 * | rest first | 30, 5 for 70  | 5 for 70, then 30  |   200 | 200.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

test('two whole invoices of a line: the rest of one is given on the other', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const kit = await w.item('KIT-9', '500');
      for (const restFirst of [false, true])
        await t.test(
          restFirst ? 'the rest given first' : 'the rest given last',
          async () => {
            const order = await w.order(`Whole ${String(restFirst)}`, [
              kit,
              '5',
              '100',
            ]);
            const line = order.lines[0]!;
            const numbered = async (bill: { id: string; lines: string[] }) => ({
              ...bill,
              number: (await b.header(BILL, bill.id)).number!,
            });
            const slip = await w.ship(order.id);
            const older = await numbered(await w.billed(order.id));
            // Fixture state: the first bill's claim is another button's, so
            // the same line can be billed a second time.
            await w.tamper(
              `UPDATE platform.open_item_supplied_lines SET supply_key = 'fixture ' || supply_key WHERE item_id=$1`,
              [older.id],
            );
            const newest = await numbered(await w.billed(order.id));
            const given = async (bill: typeof older, amount: string) =>
              (
                await b.issue(
                  CREDIT,
                  await w.credit(bill, [[bill.lines[0]!, amount]]),
                )
              ).number!;
            const credited = async (bill: typeof older) => {
              await w.done(w.draftCredit(order.id));
              const [draft, ...more] = (await w.credits()).filter(
                (c) => c.state === 'draft',
              );
              assert.ok(draft && !more.length);
              assert.deepEqual(
                [draft.invoice, draft.lines.map((l) => [l.quantity, l.amount])],
                [bill.id, [['5', '70']]],
              );
              const { summary } = (await w.review(draft.id)).review;
              await b.issue(CREDIT, draft.id);
              return summary;
            };
            const one = await given(older, '30');
            await w.back(order.id, slip, [[line, '5']], true);
            await credited(newest);
            const again = await w.ship(order.id);
            await w.back(order.id, again, [[line, '5']]);
            const cannot = `CAD 30.00 of these goods cannot be credited on ${older.number}, because ${one} took 30.00 there that was taken off for goods of ${newest.number}.`;
            const way = `${cannot} Credit CAD 30.00 on ${newest.number} without a quantity as well.`;
            const other = restFirst ? await given(newest, '30') : undefined;
            const shown = await w.preview(order.id);
            assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
            const said = (shown as { summary: string }).summary;
            const words = other
              ? `${cannot} ${other} gave that back already: leave ${other} as it is.`
              : way;
            assert.ok(
              said.includes(words),
              `the draft is too low and nobody is told: ${said}`,
            );
            const review = await credited(older);
            assert.equal(review.includes(way), !restFirst, review);
            if (!restFirst) await given(newest, '30');
            for (const bill of [older, newest])
              assert.equal((await b.header(BILL, bill.id)).balance, '0');
            await w.refusedCredit(
              order.id,
              /nothing left to credit/u,
              'credited again',
            );
          },
        );
    },
    { drafts: true, initial: returnCreditInitial() },
  );
});
