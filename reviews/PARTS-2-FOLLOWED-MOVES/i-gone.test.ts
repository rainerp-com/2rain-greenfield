/** In books: a drill is written over from its number to none by two ordinary
 * adjustments, as the design of PARTS-2 did it, and its company ends. */
import '../../test/helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { COMPANY } from '../../test/agent/agent-world.js';
import { withBookedNumbers } from '../../test/helpers/booked-number-world.js';
import { countBooks } from '../../test/helpers/count-books-world.js';
import { followedWorld, PIECES } from '../../test/helpers/followed-world.js';
import { seatStaffAccount } from '../../test/helpers/stock-tracking-owner.js';
import { cured, note, said } from './lib.js';
import { MANAGER, NS } from '../../test/helpers/line-stock-world.js';
import { operatorDesignatesCostOfSales } from '../../test/helpers/stock-operator-fixture.js';

test(
  'a unit in stock after its company stopped to follow its item can be booked',
  { timeout: 900_000 },
  () =>
    withBookedNumbers('read-followed-gone', async (w) => {
      const { runtime } = w.line.app;
      const principal = await runtime.entry.run(
        MANAGER,
        async (view) => view.principalId,
      );
      const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
        const db = await w.pool.connect();
        try {
          await db.query('BEGIN');
          await db.query(
            `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true),
              set_config('north_star.principal_id',$1,true) FROM platform.active_release_pointers`,
            [principal],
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
      const account = (
        db: PoolClient,
        id: string,
        code: string,
        role: string,
        active = true,
      ) =>
        db.query(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)',
          [COMPANY, id, code, 'northstar.ledger:role.' + role, active],
        );
      await scoped(async (db) => {
        await db.query(
          'SELECT north_star_internal.ledger_provision_company($1)',
          [COMPANY],
        );
        await db.query(
          "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
          [COMPANY],
        );
        const [asset, clearing, cost] = [
          randomUUID(),
          randomUUID(),
          randomUUID(),
        ];
        await account(db, asset, '1200', 'inventory_asset');
        await account(db, clearing, '2100', 'accrued_liability');
        await account(db, cost, '5000', 'cost_of_sales');
        // The supplied release has no action that brings stock into the books, so
        // the owner of the database puts the company there itself.
        await db.query(
          `INSERT INTO platform.ledger_origin_accounts
          SELECT tenant_id,environment_id,$1::uuid,unnest($2::uuid[]) FROM platform.active_release_pointers`,
          [COMPANY, [asset, clearing]],
        );
        await db.query(
          `INSERT INTO platform.stock_accounting_companies
          SELECT tenant_id,environment_id,$1::uuid,$2::uuid,$3::uuid,release_id FROM platform.active_release_pointers`,
          [COMPANY, asset, clearing],
        );
        await operatorDesignatesCostOfSales(db, COMPANY, cost);
      });
      const c = await countBooks(
        {
          world: w.world,
          runtime,
          manager: MANAGER,
          ns: NS,
          location: w.yard,
          pool: w.pool,
        } as never,
        { scoped, account, agrees: async () => ({}) } as never,
      );
      await c.account();
      let priced = false;
      /** Drills found with a cost, each under its own number. */
      const drills = async (name: string, ...numbers: string[]) => {
        const item = await w.pages.item('unit', name);
        const count = await c.reviewed(
          numbers.map((number) => ({ item, physical: '1', number })),
        );
        const asked = await c.preview(count);
        assert.ok(
          asked?.kind === 'refused' && asked.asks,
          JSON.stringify(asked),
        );
        const costs = (typed: string) =>
          Object.fromEntries(asked.asks!.map(({ id }) => [id, typed]));
        if (!priced) {
          // This company has booked in no currency yet, so the cost names its own.
          const bare = await c.preview(count, costs('100'));
          assert.ok(bare?.kind === 'refused');
          assert.match(
            bare.message,
            /“100” needs its currency, such as CAD 100\./u,
          );
        }
        priced = true;
        await c.post(count, costs('CAD 100'));
        return { item, count };
      };
      const scrap = async (item: string, number: string, location = w.yard) =>
        c.adjustment([{ item, quantity: '-1', number, location }], 'DAMAGED');

      const { tenantId, environmentId } = runtime.identity;
      const scope = { tenantId, environmentId };
      const follow = followedWorld(
        w.pool,
        scope,
        await seatStaffAccount(w.pool, scope, 'staff-owner'),
      );
      await cured(w.pool, 'stock_units_gone');
      const { item } = await drills('Drill', 'G-1', 'G-2');
      const unit = await w.tool('G-1', item);
      await follow.declare();
      await follow.carry();
      await (await w.book(unit, 'Smith')).cancel();
      for (const number of ['G-1', 'G-2'])
        await c.post(await scrap(item, number));
      await follow.end(COMPANY, PIECES, item);
      const count = await c.reviewed([{ item, physical: '2' } as never]);
      const asked = await c.preview(count);
      await c.post(
        count,
        asked?.kind === 'refused' && asked.asks
          ? Object.fromEntries(asked.asks.map(({ id }) => [id, 'CAD 100']))
          : {},
      );
      assert.deepEqual(await w.held(item), { '-': '2' });
      const booked = await said(w.book(unit, 'Smith'));
      note('booked after the end', booked);
      assert.equal(booked, 'done');
    }),
);
