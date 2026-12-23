// postgres-suite: postgres-206 (estimate 110 s)
/**
 * FREIGHT-COST-1: a cost that arrives after the goods, on the ledger's own
 * functions, in a company with stock in the books. The expected cents are this
 * file's own arithmetic, never the code under test.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockCosts } from '../helpers/stock-cost-world.js';

test(
  'a late cost joins the goods still in stock and the cost of the goods gone',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await stockCosts(w, p);

        await t.test('10 in at 8.00, 4 gone, 12.00 of freight', async () => {
          const item = await p.newItem();
          await p.receive(item, [['10', '8']]);
          await p.take(item, '4');
          const bill = await c.bill(1200);
          assert.deepEqual(await c.balances(), {
            stock: 4800,
            sales: 3200,
            clearing: -8000,
            freight: 1200,
            owed: -1200,
          });
          const [line] = await c.received(item);
          const added = await c.add(bill, {
            amount: '12.00',
            split: 'value',
            receipts: line!,
          });
          // 6 of 10 are left: 7.20 stays, 4.80 is gone.
          assert.deepEqual(await c.balances(), {
            stock: 5520,
            sales: 3680,
            clearing: -8000,
            freight: 0,
            owed: -1200,
          });
          await p.agrees('after the freight');
          // The next take carries its part: 3 of 6 at 55.20.
          await p.take(item, '3');
          assert.equal((await c.balances()).stock, 2760);
          await p.agrees('after a take that carries freight');
          await assert.rejects(
            c.undo(bill, added.id),
            /stockCost\.stockLeftSince/u,
          );
          await assert.rejects(c.voidBill(bill), /stockCost\.sourceInUse/u);
          await p.take(item, '3');
          assert.equal((await c.balances()).stock, 0);
          await p.agrees('when nothing is left');
        });
      },
      true,
      'enrol',
    ),
);
