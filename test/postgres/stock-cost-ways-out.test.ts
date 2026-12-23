// postgres-suite: postgres-277 (estimate 170 s)
/**
 * FREIGHT-COST-1, review round 2: every way out that a refusal names, followed
 * to its end on documents an owner built in Customize: goods that carry a
 * later cost go back to the supplier, or leave as used goods beside an ordinary
 * credit note. The expected cents are this file's own arithmetic.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { UUID } from 'node:crypto';
import { stockCostSentence } from '../../packages/canonical-model/src/stock-cost.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import { withSupplierCredit } from '../helpers/supplier-credit-world.js';

test('goods that carry a later cost: each way out ends right', async (t) => {
  await withSupplierCredit('stock-cost-ways-out', async (w) => {
    const { operation: op } = w;
    const supplier = await w.supplier('ACME');
    await w.account('5100', 'purchase_price_variance');
    const freight = await w.account('5900', 'expense');
    await w.setup!.enableIssue(op.takeOut);
    const principal = await w.runtime.entry.run(w.manager, (view) =>
      Promise.resolve(view.principalId),
    );
    const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
      const db = await w.pool.connect();
      try {
        await db.query('BEGIN');
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [w.scope.t, w.scope.e, principal],
        );
        const result = await run(db);
        await db.query('COMMIT');
        return result;
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release();
      }
    };
    const { rows: named } = await w.pool.query<{ role: string; id: UUID }>(
      "SELECT split_part(kind_role_id,'role.',2) AS role,account_id AS id FROM platform.ledger_accounts",
    );
    const of = (role: string) => named.find((row) => row.role === role)!.id;
    const c = await stockCosts(w, {
      accounts: {
        asset: of('inventory_asset'),
        clearing: of('accrued_liability'),
        cost: of('cost_of_sales'),
        owed: of('payable'),
        freight,
      },
      scoped,
      account: () => assert.fail('this world has its own accounts'),
    });
    /** 10 billed at 8.00, then 12.00 of freight on them. */
    const carrying = async (name: string) => {
      const item = await w.item(name);
      const lot = await w.buy(supplier, item, [{ quantity: '10', cost: '8' }]);
      await w.confirm(
        await w.draftBill(lot, [{ quantity: '10', price: '8', amount: '80' }]),
        op.issueBill,
      );
      const { rows } = await w.pool.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
        [lot.receipt],
      );
      const bill = await c.bill(1200);
      const added = await c.add(bill, {
        amount: '12',
        split: 'value',
        receipts: rows[0]!.id,
      });
      return { item, lot, bill, added };
    };
    /** What these steps changed, account by account, in cents. */
    const changed = async (run: () => Promise<unknown>) => {
      const before: Record<string, string> = await w.balances();
      await run();
      const after: Record<string, string> = await w.balances();
      return Object.fromEntries(
        [...new Set([...Object.keys(before), ...Object.keys(after)])]
          .map(
            (k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)] as const,
          )
          .filter(([, cents]) => cents !== 0)
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      );
    };

    await t.test(
      'broken goods go back; the freight stays on the rest, said before the yes',
      async () => {
        const { item, lot, bill, added } = await carrying('BROKEN');
        await w.takeOut(item, '2');
        const sent = await w.draftReturn(lot, [{ quantity: '3' }]);
        // 92.00 less 18.40 less 24.00: 49.60, of which 8 tenths of 12.00.
        assert.match(
          (await w.review(sent.id, op.sendBack)).review.summary,
          /In stock after this: BROKEN: 5, worth CAD 49\.60, on average CAD 9\.92 each, and CAD 9\.60 of cost added later, such as freight, stays on the 5 still in stock\./u,
        );
        assert.deepEqual(await changed(() => w.confirm(sent.id, op.sendBack)), {
          accrued_liability: 2400,
          inventory_asset: -2400,
        });
        // The supplier's credit note for the three, and the books agree.
        assert.deepEqual(
          await changed(async () =>
            w.confirm(
              await w.draftCredit(supplier, sent, [
                { line: sent.lines[0]!, quantity: '3', amount: '24' },
              ]),
              op.issueCredit,
            ),
          ),
          { accrued_liability: -2400, payable: 2400 },
        );
        assert.equal(await w.agree('after the credit note'), '0');
        await assert.rejects(
          c.undo(bill, added.id),
          /stockCost\.stockLeftSince/u,
        );
      },
    );

    await t.test(
      'nothing would stay: used goods and an ordinary credit note',
      async () => {
        const { item, lot } = await carrying('LAST');
        await w.takeOut(item, '2');
        const whole = await w.draftReturn(lot, [{ quantity: '8' }]);
        await assert.rejects(
          w.review(whole.id, op.sendBack),
          /A cost added later, such as freight, .*take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note\./u,
        );
        assert.deepEqual(
          await changed(async () => {
            await w.takeOut(item, '8');
            await w.confirm(await w.plainCredit(supplier, '64'), op.issuePlain);
          }),
          {
            cost_of_sales: 7360,
            expense: -6400,
            inventory_asset: -7360,
            payable: 6400,
          },
        );
        assert.equal(await w.agree('after used goods'), '0');
      },
    );

    await t.test(
      'nothing would stay and nothing left since: undo, then send all back',
      async () => {
        const { lot, bill, added } = await carrying('WHOLE');
        const whole = await w.draftReturn(lot, [{ quantity: '10' }]);
        await assert.rejects(
          w.review(whole.id, op.sendBack),
          /if no stock left since that cost was added, undo it on its bill first and then send the goods back\./u,
        );
        assert.deepEqual(
          await changed(async () => {
            await c.undo(bill, added.id);
            await w.confirm(whole.id, op.sendBack);
          }),
          { accrued_liability: 8000, expense: 1200, inventory_asset: -9200 },
        );
        assert.equal(await w.agree('after everything went back'), '8000');
      },
    );

    await t.test(
      'a cost that was undone is not named as what stands in the way',
      async () => {
        const { item, bill, added } = await carrying('UNDONE');
        await c.undo(bill, added.id);
        const dear = await w.buy(supplier, item, [
          { quantity: '10', cost: '16' },
        ]);
        await w.takeOut(item, '15');
        // Left: 5 at an average of 12.00. The dear 5 would take 80.00 of 60.00.
        const sent = await w.draftReturn(dear, [{ quantity: '5' }]);
        await assert.rejects(
          w.review(sent.id, op.sendBack),
          /Part of these goods has been sold or used at an average cost\./u,
        );
      },
    );

    await t.test(
      'a bill whose cost left with goods: not void, the carrier gives a credit note',
      async () => {
        const { item, bill, added } = await carrying('CARRIED');
        await w.takeOut(item, '2');
        await assert.rejects(
          c.undo(bill, added.id),
          /stockCost\.stockLeftSince/u,
        );
        await assert.rejects(c.voidBill(bill), /stockCost\.sourceInUse/u);
        assert.match(
          stockCostSentence('stockCost.sourceInUse')!,
          /If that is refused, leave this bill as it is and enter what the supplier gives back as an ordinary credit note\./u,
        );
        assert.deepEqual(
          await changed(async () =>
            w.confirm(await w.plainCredit(supplier, '12'), op.issuePlain),
          ),
          { expense: -1200, payable: 1200 },
        );
        assert.equal(await w.agree('after the carrier gave a credit'), '8000');
      },
    );
  });
});
