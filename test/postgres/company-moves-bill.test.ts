// postgres-suite: postgres-652 (estimate 135 s)
/**
 * INTERCO-STOCK-1 beside BILL-PRICE-1: 12 pieces came in at 5.00 and 4 of them
 * went to another own company for 20.00. The supplier's bill then says 5.90.
 * While that bill stands nothing comes back; once it is void, everything does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PoolClient } from 'pg';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { companyMoves, RENTAL } from '../helpers/company-move-world.js';
import { T } from '../helpers/supplier-credit-world.js';

const NS = 'northstar.app:';

test('a bill at another price keeps a move from being taken back', async () => {
  await withBillPrice('company-moves-bill', async (w) => {
    const [t, e] = w.keys;
    const who = await w.runtime.entry.run(
      w.manager,
      async (view) => view.principalId,
    );
    /** Statements as the database's own functions run them, kept. */
    const own = async <R>(run: (db: PoolClient) => Promise<R>) => {
      const db = await w.pool.connect();
      try {
        await db.query('BEGIN');
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [t, e, who],
        );
        const answer = await run(db);
        await db.query('COMMIT');
        return answer;
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release();
      }
    };
    const m = await companyMoves({ ...w, ns: NS } as never, {
      scoped: own,
      supplier: await w.supplier('Mover'),
    });
    await m.company(RENTAL, 'Rental', true);
    await m.pair(SHOP, RENTAL);
    const item = await w.item('BILLED-LATER');
    const lot = await w.lot(item, '12', '5');
    const { shown, moved } = await m.move(
      m.goods(SHOP, RENTAL, [{ item, quantity: '4' }]),
    );
    assert.equal(shown.total, 'CAD 20.00');
    const { bill } = await w.billed(lot, '12', '5.9');
    // 10.80 more: 7.20 for the eight here, 3.60 a cost of the shop.
    assert.deepEqual(await m.book(RENTAL, item), [4, 2000]);
    assert.deepEqual(await w.told(item), ['8', 'CAD 47.20', 'CAD 5.9']);
    await m.refused(
      { undoes: moved.moveId },
      /has had a cost added in DEFAULT since: freight, or a supplier's bill at another price/u,
    );
    await w.voidIt(T.bill, bill);
    await m.move({ undoes: moved.moveId });
    assert.deepEqual(await m.book(RENTAL, item), [0, 0]);
    assert.deepEqual(await m.book(SHOP, item), [12, 6000]);
    assert.equal(await m.owed(SHOP, RENTAL), 0);
  });
});
