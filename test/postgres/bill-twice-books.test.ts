// postgres-suite: postgres-714 (estimate 230 s)
/**
 * BILL-TWICE-1 on PostgreSQL: the same rule in a company whose stock is in its
 * books. What the books keep of a delivery and what the rule counts agree: the
 * refusal comes first and names the bill, and what went on working goes on.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { billPriceApplication } from '../helpers/bill-price-design.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';

const of = (quantity: string, price = '5') => ({
  quantity,
  price,
  amount: String(Number(quantity) * Number(price)),
});

test('BILL-TWICE-1: a company whose stock is in its books', async (t) => {
  await withSupplierCredit(
    'bill-twice-in',
    async (w) => {
      const { operation: op } = w;
      await w.account('5100', 'purchase_price_variance');
      const supplier = await w.supplier('ACME');
      let made = 0;
      const came = async () =>
        w.buy(supplier, await w.item(`WARE-${String((made += 1))}`), [
          { quantity: '10', cost: '5' },
        ]);
      const issue = (bill: string) => w.confirm(bill, op.issueBill);
      const refusedWith = async (bill: string, words: RegExp) => {
        const before = await w.balances();
        await assert.rejects(issue(bill), (error: Error) => {
          assert.match(error.message, words);
          return true;
        });
        assert.deepEqual(await w.balances(), before);
      };

      await t.test('the same delivery again, also by two at once', async () => {
        const lot = await came();
        const bills = [
          await w.draftBill(lot, [of('10')]),
          await w.draftBill(lot, [of('10')]),
        ];
        const read = [
          await w.review(bills[0]!, op.issueBill),
          await w.review(bills[1]!, op.issueBill),
        ];
        const said = await Promise.all(
          read.map((one) =>
            w.post(one, op.issueBill).then(
              ({ outcome }) => outcome as string,
              (error: unknown) => String((error as Error).message),
            ),
          ),
        );
        assert.equal(said.filter((one) => one === 'succeeded').length, 1);
        assert.match(
          said.join(' | '),
          /BILL-\d+ \(Bill\) for 10 EA has it already\./u,
        );
        await refusedWith(
          await w.draftBill(lot, [of('10', '15')]),
          /nothing of it is left to bill: 10 EA came in; BILL-\d+ \(Bill\) for 10 EA has it already\./u,
        );
        assert.equal(await w.agree('billed once'), '0');
      });

      await t.test(
        'two halves at two prices, one made void and written again',
        async () => {
          const lot = await came();
          await issue(await w.draftBill(lot, [of('4')]));
          const half = await w.draftBill(lot, [of('6', '6')]);
          const { summary } = await issue(half);
          assert.match(summary, /received at CAD 5\.00 each, billed at CAD 6/u);
          assert.equal(summary.split('received at').length, 2, summary);
          await refusedWith(
            await w.draftBill(lot, [of('1')]),
            /for 4 EA and .* for 6 EA have it already/u,
          );
          await w.voidIt(T.bill, half);
          await refusedWith(
            await w.draftBill(lot, [of('7')]),
            /only 6 EA of it is left to bill/u,
          );
          await issue(await w.draftBill(lot, [of('6')]));
          assert.equal(await w.agree('two halves'), '0');
        },
      );

      await t.test(
        'billed goods go back and are credited: nothing is left to bill, and the credit is counted',
        async () => {
          const lot = await came();
          await issue(await w.draftBill(lot, [of('10')]));
          const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
          await w.confirm(sent.id, op.sendBack);
          await refusedWith(
            await w.draftBill(lot, [of('4')]),
            /10 EA came in and 4 EA went back; .* for 10 EA has it already/u,
          );
          const credit = await w.draftCredit(supplier, sent, [
            { line: sent.lines[0]!, quantity: '4', amount: '20' },
          ]);
          await w.confirm(credit, op.issueCredit);
          await refusedWith(
            await w.draftBill(lot, [of('4')]),
            /nothing of it is left to bill: .*4 EA of it was credited/u,
          );
          assert.equal(await w.agree('credited'), '0');
        },
      );

      await t.test('goods taken in again are not billed again', async () => {
        const lot = await came();
        await issue(await w.draftBill(lot, [of('10')]));
        const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
        await w.confirm(sent.id, op.sendBack);
        await w.confirm(await w.draftAgain(sent, lot, '4'), op.takeBack);
        await refusedWith(
          await w.draftBill(lot, [of('4')]),
          /nothing of it is left to bill: 10 EA came in; .* for 10 EA has it already/u,
        );
        assert.equal(await w.agree('taken in again'), '0');
      });
    },
    true,
    billPriceApplication(),
  );
});
