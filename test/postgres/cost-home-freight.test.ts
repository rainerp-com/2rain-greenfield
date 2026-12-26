// postgres-suite: postgres-596 (estimate 100 s)
/**
 * COST-HOME-1, slice 3: a company whose stock is in its books, without the
 * built-in purchase and sales orders. Arrivals at cost, a take, the supplier's
 * bill, freight that comes later and goods sent back, all on an owner's own
 * documents. The expected cents are worked out here, never by the code.
 */
import assert from 'node:assert/strict';
import type { UUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { withoutOrders } from '../helpers/cost-home-designs.js';
import { PEOPLE, valueOf } from '../helpers/cost-home-world.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import { supplierCreditOn } from '../helpers/supplier-credit-design.js';
import { withSupplierCredit } from '../helpers/supplier-credit-world.js';

test('COST-HOME-1: freight joins goods whose arrivals an owner built', async (t) => {
  await withSupplierCredit(
    'cost-home-freight',
    async (w) => {
      const { operation: op } = w;
      const supplier = await w.supplier('ACME');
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
      const item = await w.item('PUMP');
      const told = async () => {
        const value = await valueOf(w.runtime, PEOPLE.MANAGER, item);
        assert.ok(typeof value === 'object', String(value));
        return [value.on_hand, value.inventory_value, value.average_cost];
      };
      const booked = async () => {
        const { inventory_asset: stock, cost_of_sales: sold } =
          await w.balances();
        return [stock, sold];
      };

      await w.buy(supplier, item, [{ quantity: '10', cost: '8' }]);
      const lot = await w.buy(supplier, item, [{ quantity: '10', cost: '12' }]);
      await t.test('10 at 8.00 and 10 at 12.00, 5 out at 10.00', async () => {
        assert.deepEqual(await told(), ['20', 'CAD 200.00', 'CAD 10']);
        await w.takeOut(item, '5');
        assert.deepEqual(await told(), ['15', 'CAD 150.00', 'CAD 10']);
        assert.deepEqual(await booked(), ['15000', '5000']);
      });

      await t.test(
        'a bill at 13.00 is refused as today, and changes nothing',
        async () => {
          const dear = await w.draftBill(lot, [
            { quantity: '10', price: '13', amount: '130' },
          ]);
          await assert.rejects(
            w.confirm(dear, op.issueBill),
            // Which the bill's page puts in words; an owner's question is open.
            /openItemPost\.stockLineExpense/u,
          );
          assert.deepEqual(await booked(), ['15000', '5000']);
          await w.confirm(
            await w.draftBill(lot, [
              { quantity: '10', price: '12', amount: '120' },
            ]),
            op.issueBill,
          );
          assert.deepEqual(await booked(), ['15000', '5000']);
        },
      );

      await t.test('20.00 of freight: 15.00 stays, 5.00 is gone', async () => {
        const { rows } = await w.pool.query<{ id: string }>(
          'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
          [lot.receipt],
        );
        await c.add(await c.bill(2000), {
          amount: '20',
          split: 'value',
          receipts: rows[0]!.id,
        });
        assert.deepEqual(await booked(), ['16500', '5500']);
        assert.deepEqual(await told(), ['15', 'CAD 165.00', 'CAD 11']);
        assert.equal(await w.agree('after the freight'), '0');
      });

      await t.test('one of the 12.00 goes back at its own cost', async () => {
        const sent = await w.draftReturn(lot, [{ quantity: '1' }]);
        await w.confirm(sent.id, op.sendBack);
        assert.deepEqual(await booked(), ['15300', '5500']);
        assert.deepEqual(await told(), ['14', 'CAD 153.00', 'CAD 10.928571']);
        assert.equal(await w.agree('after the return'), '1200');
      });
    },
    true,
    supplierCreditOn(withoutOrders()),
  );
});
