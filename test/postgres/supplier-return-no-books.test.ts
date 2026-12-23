// postgres-suite: postgres-224 (estimate 100 s)
/**
 * SUPPLIER-CREDIT-1 on PostgreSQL: goods go back in a company that keeps no
 * stock in its books. They leave at the cost they arrived at, nothing is
 * journalled, and nothing waits for a credit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';

test('SUPPLIER-CREDIT-1: a company that keeps no stock in its books', async () => {
  await withSupplierCredit(
    'supplier-credit-nobooks',
    async (w) => {
      const { operation: op } = w;
      const supplier = await w.supplier('ACME');
      const lot = await w.buy(supplier, await w.item('PLAIN'), [
        { quantity: '10', cost: '5' },
      ]);
      const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
      const said = await w.confirm(sent.id, op.sendBack);
      assert.doesNotMatch(said.summary, /credit expected/u);
      assert.equal(await w.waiting(T.sent, sent.id), null);
      assert.deepEqual(await w.balances(), {});
      // BATCH-258: the true reason, and the ordinary credit note as the way.
      const credit = await w.draftCredit(supplier, sent, [
        { line: sent.lines[0]!, quantity: '4', amount: '20' },
      ]);
      await assert.rejects(
        w.review(credit, op.issueCredit),
        /does not keep its stock in the books.*Enter what the supplier credits as an ordinary credit note/u,
      );
      const [left] = (
        await w.pool.query<{ quantity: string; minor: string }>(
          `SELECT trim_scale(sum(m.quantity_delta))::text AS quantity,sum(k.minor_delta)::text AS minor
             FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
            WHERE m.item_id=$1`,
          [lot.itemId],
        )
      ).rows;
      assert.deepEqual(left, { quantity: '6', minor: '3000' });

      // Stock only ever begins in the books on a company that never moved any,
      // so no arrival from before can wait there without a clearing row; the
      // books refuse one all the same (stockAccounting.returnBeforeBooks).
      await assert.rejects(
        actualReceiptBooks(w.pool, w.scope),
        /stockAccounting\.nonEmpty/u,
      );
    },
    false,
  );
});
