// postgres-suite: postgres-269 (estimate 170 s)
/**
 * RETURN-CREDIT-1, review round 2, on orders of 10 at 5.00 billed by slip: CB-1
 * is 7 for 35.00, CB-2 is 3 for 15.00. Money given on one bill was taken off
 * goods of the other one, so that bill cannot give back all of its own goods.
 *
 * | step                                   | given on CB-1 | on CB-2 | goods |
 * |----------------------------------------|---------------|---------|-------|
 * | CN-1, 5.00 without a quantity, on CB-2 |               |  5.00   |       |
 * | 2 of slip 1 back, less 5.00            |  2 for 5.00   |         | 10.00 |
 * | 3 of slip 2 back: 10.00 is left there  |               | 3 for 10.00 | 25.00 |
 * | the way that is named: 5.00 on CB-1    |  5.00         |         | 25.00 |
 *
 * And while an amount is still open, nobody is told to credit "more".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import {
  BILL,
  CREDIT,
  CREDIT_LINE,
  ORDER,
} from '../helpers/staff-held-money.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const initial = () =>
  returnCreditInitial({
    columns: [
      { label: 'Charge', format: 'money' },
      { label: 'Unit price', format: 'money' },
    ],
    invoice: {
      label: 'Customer bill',
      amountLabel: 'Charge',
      priceLabel: 'Unit price',
      prefix: 'CB',
    },
  });

test('what a bill cannot give back is named, and an open amount is asked for first', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const kit = await w.item('KIT-8', '500');
      const uses = new Map<string, string>();
      const used = async () => (await b.applied(CREDIT_LINE)).map((u) => u.id);
      /** Issued, and what of the invoice it was used on is remembered. */
      const issued = async (id: string) => {
        const before = await used();
        const { number } = await b.issue(CREDIT, id);
        uses.set(
          id,
          (await used()).find((one) => !before.includes(one))!,
        );
        return { id, number: number! };
      };
      const voided = async ({ id }: { id: string }) => {
        await w.release(
          id,
          (await used()).filter((one) => one !== uses.get(id)),
        );
        await w.voided(CREDIT, id);
      };
      type Bill = { readonly id: string; readonly lines: readonly string[] };
      const given = async (
        bill: Bill,
        amount: string,
        quantity: string | null = null,
      ) => {
        const id = await w.credit(bill, [[bill.lines[0]!, amount]]);
        if (quantity !== null) await w.changeCredit(id, { quantity, amount });
        return issued(id);
      };
      /** 10 ordered at 5.00: 7 on slip 1 and CB-1, 3 on slip 2 and CB-2. */
      const sold = async (name: string) => {
        const order = await w.order(name, [
          kit,
          '10',
          { charge: '50', unit_price: '5' },
        ]);
        const line = order.lines[0]!;
        const take = (quantity: string) =>
          w.ship(order.id, { quantities: [{ lineId: line, quantity }] });
        const slips = [await take('7')];
        const bills = [await w.billed(order.id)];
        slips.push(await take('3'));
        bills.push(await w.billed(order.id));
        const [first, second] = await Promise.all(
          bills.map(async (bill) => ({
            ...bill,
            number: (await b.header(BILL, bill.id)).number!,
          })),
        );
        return {
          id: order.id,
          first: first!,
          second: second!,
          back: (slip: 0 | 1, quantity: string) =>
            w.back(order.id, slips[slip]!, [[line, quantity]]),
          owed: async () => [
            (await b.header(BILL, first!.id)).balance,
            (await b.header(BILL, second!.id)).balance,
          ],
        };
      };
      type Sold = Awaited<ReturnType<typeof sold>>;
      const page = async (order: Sold) => {
        const [offer] = await w.offers({
          entityId: `northstar.app:entity.${ORDER}`,
          recordId: order.id,
        });
        assert.ok(offer, 'the page says nothing');
        return offer.notes.join('\n');
      };
      const summary = async (order: Sold) => {
        const shown = await w.preview(order.id);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        return (shown as { summary: string }).summary;
      };
      /** The one draft the button makes, checked, reviewed and issued. */
      const credited = async (
        order: Sold,
        bill: Bill,
        quantity: string,
        amount: string,
        review?: string,
      ) => {
        await w.done(w.draftCredit(order.id));
        const drafts = (await w.credits()).filter((c) => c.state === 'draft');
        assert.deepEqual(
          drafts.map((c) => [
            c.invoice,
            ...c.lines.map((l) => [l.quantity, l.amount]),
          ]),
          [[bill.id, [quantity, amount]]],
        );
        const shown = (await w.review(drafts[0]!.id)).review.summary;
        if (review !== undefined)
          assert.ok(
            shown.includes(review),
            `the review of a draft that is too low does not say so: ${shown}`,
          );
        else assert.doesNotMatch(shown, /cannot be credited on/u);
        return issued(drafts[0]!.id);
      };
      const press = async (order: Sold) => {
        let said = '';
        await assert.rejects(w.billed(order.id, false), (error: Error) => {
          said = error.message;
          return true;
        });
        return said;
      };

      await t.test('the rest is named before the yes, and given', async () => {
        const s = await sold('Rest');
        const one = await given(s.second, '5');
        await s.back(0, '2');
        await credited(s, s.first, '2', '5');
        await s.back(1, '3');
        const rest = `CAD 5.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 5.00 there that was taken off for goods of ${s.first.number}. Credit CAD 5.00 on ${s.first.number} without a quantity as well.`;
        for (const [where, said] of [
          ['page', await page(s)],
          ['review', await summary(s)],
        ] as const)
          assert.ok(
            said.includes(rest),
            `the draft is too low and the ${where} does not say so: ${said}`,
          );
        await credited(s, s.second, '3', '10', rest);
        assert.deepEqual(await s.owed(), ['30', '0']);
        // Issued without the rest: it stays named, and nothing is "settled".
        const left = await w.refusedCredit(s.id, /Nothing is drafted/u, 'rest');
        assert.ok(left.includes(rest), left);
        const last = await given(s.first, '5');
        // 5.00 + 5.00 + 10.00 + 5.00 for goods of 25.00: 5 of 10 are kept.
        assert.deepEqual(await s.owed(), ['25', '0']);
        const done = await w.refusedCredit(
          s.id,
          /nothing left to credit/u,
          'given twice',
        );
        assert.doesNotMatch(done, /cannot be credited on/u);
        // The review's second case of an amount that is still open.
        await s.back(0, '1');
        const way = `${last.number} took back 5.00 without saying how many. If it was for these goods`;
        for (const [where, said] of [
          ['press', await press(s)],
          ['page', (await w.pageNotes(s.id)).join(' ')],
        ] as const) {
          assert.ok(
            said.includes(way),
            `the billing ${where} does not name the open amount: ${said}`,
          );
          assert.doesNotMatch(said, /Credit 1 more/u);
        }
        await credited(s, s.first, '1', '5');
        assert.deepEqual(await s.owed(), ['20', '0']);
      });

      await t.test('the rest given first: the draft says so', async () => {
        const s = await sold('First');
        const one = await given(s.second, '5');
        await s.back(0, '2');
        await credited(s, s.first, '2', '5');
        await s.back(1, '3');
        const other = await given(s.first, '5');
        const said = await summary(s);
        assert.ok(
          said.includes(
            `CAD 5.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 5.00 there that was taken off for goods of ${s.first.number}. ${other.number} gave that back already: leave ${other.number} as it is.`,
          ),
          said,
        );
        assert.doesNotMatch(said, /void it and give it again/u);
        await credited(s, s.second, '3', '10');
        assert.deepEqual(await s.owed(), ['25', '0']);
        await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
      });

      await t.test('a bill that can give nothing more', async () => {
        const s = await sold('Nothing');
        const one = await given(s.second, '15');
        await s.back(0, '4');
        await credited(s, s.first, '4', '5');
        await s.back(1, '3');
        const said = await w.refusedCredit(
          s.id,
          /Nothing is drafted/u,
          'nothing can be drafted on that bill',
        );
        assert.ok(
          said.includes(
            `CAD 15.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 15.00 there that was taken off for goods of ${s.first.number}. Credit CAD 15.00 on ${s.first.number} without a quantity as well.`,
          ),
          `what the bill cannot give is not named: ${said}`,
        );
        await given(s.first, '15');
        // 15.00 + 5.00 + 15.00 for 7 at 5.00.
        assert.deepEqual(await s.owed(), ['15', '0']);
        assert.doesNotMatch(await page(s), /Credit CAD/u);
      });

      await t.test('an amount given after a lower credit is open', async () => {
        const s = await sold('Fee');
        await s.back(0, '2');
        await given(s.first, '8', '2');
        const two = await given(s.first, '5');
        await s.back(0, '1');
        const way = `${two.number} took back 5.00 without saying how many. If it was for these goods, void it and give it again with the quantity 1.`;
        for (const [where, said] of [
          ['press', await press(s)],
          ['page', (await w.pageNotes(s.id)).join(' ')],
        ] as const) {
          assert.ok(
            said.includes(way),
            `the billing ${where} does not name the open amount: ${said}`,
          );
          assert.doesNotMatch(
            said,
            /Credit 1 more/u,
            `the billing ${where} asks for more credit beside an open amount`,
          );
        }
        // That way, to its end: 8.00 and 5.00 for the 3, the fee kept.
        await voided(two);
        await given(s.first, '5', '1');
        assert.deepEqual(await s.owed(), ['22', '15']);
        await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
      });

      // Last: the right is taken away and stays away.
      await t.test('a void names no credit that may not be read', async () => {
        const s = await sold('Withheld');
        const one = await given(s.first, '5');
        await s.back(0, '2');
        const two = await credited(s, s.first, '2', '5');
        await w.release(
          one.id,
          (await used()).filter((id) => id !== uses.get(one.id)),
        );
        await assert.rejects(
          w.voided(CREDIT, one.id),
          new RegExp(`${two.number} was lowered by 5\\.00 because`, 'u'),
        );
        await unseatOwner(
          f.pool,
          f.realm,
          `northstar.app:permission.${CREDIT}_lines_read`,
        );
        await assert.rejects(w.voided(CREDIT, one.id), (error: Error) => {
          assert.match(
            error.message,
            /This credit cannot be voided yet: another credit note that you may not read was lowered because of it\. Ask someone who may read credit notes to void that one first\./u,
          );
          assert.ok(
            !error.message.includes(two.number) &&
              !error.message.includes('5.00'),
            `a credit note was told to a person who may not read it: ${error.message}`,
          );
          return true;
        });
      });
    },
    { drafts: true, initial: initial() },
  );
});
