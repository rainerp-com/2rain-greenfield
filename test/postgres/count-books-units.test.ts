// postgres-suite: postgres-256 (estimate 320 s)
/**
 * COUNT-BOOKS-1, D5: a unit that is booked, out on hire or free, in a company
 * that keeps its stock in the books. A booked one is refused with its booking,
 * by scrap and by a count; a scrapped one cannot be booked again, and one that
 * is found again can.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import { keptBy, withBookedNumbers } from '../helpers/booked-number-world.js';
import {
  countBooks,
  openStockDifferences,
} from '../helpers/count-books-world.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';
import { writableColumns } from '../helpers/unit-stock-world.js';
import { operatorDesignatesCostOfSales } from '../helpers/stock-operator-fixture.js';

test('COUNT-BOOKS-1 units', { timeout: 900_000 }, async (t) =>
  withBookedNumbers('count-books-units', async (w) => {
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
      assert.ok(asked?.kind === 'refused' && asked.asks, JSON.stringify(asked));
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

    await t.test('a booked unit is refused with its booking', async () => {
      const { item } = await drills('Booked', 'D-1', 'D-2');
      const visit = await w.book(await w.tool('D-2', item), 'Smith');
      const before = await c.balances();
      for (const step of [
        await scrap(item, 'D-2'),
        await c.reviewed([{ item, physical: '0', number: 'D-2' }]),
      ])
        await assert.rejects(
          c.confirm(step, await c.preview(step)),
          keptBy('D-2', /is booked for Smith from/u),
        );
      await visit.handOver();
      for (const step of [
        await scrap(item, 'D-2', w.out),
        await c.reviewed([{ item, physical: '0', number: 'D-2' }], {
          location: w.out,
        }),
      ])
        await assert.rejects(
          c.confirm(step, await c.preview(step)),
          keptBy('D-2', /is out on a booking for Smith from/u),
        );
      assert.deepEqual(await c.balances(), before);
      await visit.giveBack();
      // Its booking is settled: now it may go, and D-1 always could.
      await c.post(await scrap(item, 'D-2'));
      await c.post(await scrap(item, 'D-1'));
      assert.deepEqual(await w.held(item), {});
    });

    await t.test('a scrapped or missing unit cannot be booked', async () => {
      const { item } = await drills('Gone', 'G-1', 'G-2', 'G-3');
      const [one, two, three] = [
        await w.tool('G-1', item),
        await w.tool('g-2', item),
        await w.tool('G-3', item),
      ];
      const gone = (unit: string) =>
        assert.rejects(w.book(unit, 'Smith'), /booking\.resourceBlocked/u);
      await c.post(await scrap(item, 'G-1'));
      await gone(one!);
      const missing = await c.reviewed([
        { item, physical: '0', number: 'G-2' },
      ]);
      await c.post(missing);
      await gone(two!);
      // Found again by reversing the count: free as before.
      await c.post(await c.reversal(missing.recordId));
      await (await w.book(two!, 'Smith')).cancel();
      await (await w.book(three!, 'Smith')).cancel();
      // Sold later, it is a sold unit: the count that was reversed says nothing.
      const table = (kind: string, id: string) =>
        physicalNameFor(kind as never, NS + id);
      const moves = `north_star_module.${table('table', 'entity.inventory_movement')}`;
      const number = table(
        'column',
        'field.inventory_movement_tracking_number',
      );
      const delta = table('column', 'field.inventory_movement_quantity_delta');
      const db = await w.pool.connect();
      try {
        await db.query('BEGIN');
        await db.query("SET LOCAL session_replication_role='replica'");
        await db.query(
          `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
             FROM platform.active_release_pointers`,
        );
        const names = await writableColumns(db as never, moves);
        const sold = await db.query(
          `INSERT INTO ${moves}(${names}) SELECT ${names
            .split(',')
            .map((name) =>
              name === 'record_id'
                ? 'gen_random_uuid()'
                : name === delta
                  ? `-m.${delta}`
                  : 'm.' + name,
            )
            .join(
              ',',
            )} FROM ${moves} m WHERE m.${number}='G-2' AND m.${delta}>0 LIMIT 1`,
        );
        assert.equal(sold.rowCount, 1);
        const { rows } = await db.query<{ gone: string[] }>(
          `SELECT north_star_internal.stock_units_gone(tenant_id,environment_id,release_id,$1,$2::uuid[])::text[] AS gone
             FROM platform.active_release_pointers`,
          [`${NS}entity.custom_tool`, [one, two, three]],
        );
        assert.deepEqual(rows[0]!.gone, [one], 'a reversed count still counts');
      } finally {
        await db.query('ROLLBACK');
        db.release();
      }
      // One of a kind nobody follows by number was never in stock: as before.
      const plain = await w.pages.item('unit', 'Never here');
      await w.book(await w.tool('N-1', plain), 'Smith', undefined, false);
    });

    await t.test('a unit that is gone is counted out once', async () => {
      const { item } = await drills('Counted twice', 'C-1');
      await w.tool('C-1', item);
      const none = [{ item, physical: '0', number: 'C-1' }];
      const before = await c.balances();
      const [monday, tuesday] = [
        await c.reviewed(none),
        await c.reviewed(none),
      ];
      await c.post(tuesday);
      await c.refused(
        monday,
        /This was counted again later.* number C-1, by count /u,
      );
      assert.deepEqual(await w.held(item), {});
      assert.equal((await c.balances()).stock, before.stock - 10_000);
    });

    // MOVE-IN-1: each unit that was there when the books started, at its own cost.
    await t.test('opening stock of units, each at its own cost', async () => {
      await openStockDifferences(w.pool, true, 'openingStock');
      await scoped((db) =>
        account(db, randomUUID(), '3900', 'opening_balance'),
      );
      const before = await c.balances();
      const item = await w.pages.item('unit', 'Moved over');
      const count = await c.counting([
        { item, physical: '1', number: 'M-1' },
        { item, physical: '1', number: 'M-2' },
      ]);
      const step = await c.review(count);
      const shown = await c.post(step, {
        [count.lines[0]!]: '900',
        [count.lines[1]!]: '650.55',
      });
      assert.match(
        shown.summary,
        /^CAD 1550\.55 comes into Inventory against/u,
      );
      assert.deepEqual(await w.held(item), { 'M-1': '1', 'M-2': '1' });
      assert.equal((await c.balances()).stock, before.stock + 155055);
      assert.equal((await c.balances()).differences, before.differences);
      await c.post(await scrap(item, 'M-1'));
      await c.refused(
        await c.reversal(step.recordId),
        /moved after this opening stock was brought in/u,
      );
    });
  }),
);
