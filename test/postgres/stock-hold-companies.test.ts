// postgres-suite: postgres-855 (estimate 120 s)
/**
 * LOT-TRACE-1: two companies share an item, a place and a lot number. The shop
 * holds lot L-1 of 10; the rental company's own L-1 of 10 is another lot. By
 * hand: nothing of the shop's leaves, not to the other company either; the
 * rental company's goes to the shop, and each company reads its own holds only.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import { traceGoods } from '../../packages/postgres-provider/src/stock-trace.js';
import { companyMoves, RENTAL } from '../helpers/company-move-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import { tickHolds } from '../helpers/stock-hold-world.js';

test(
  'LOT-TRACE-1: the same lot number in two companies',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { pool, scope } = w;
        const m = await companyMoves(w, await partReturns(w, true));
        await m.company(RENTAL, 'Rental', true);
        await m.pair(SHOP, RENTAL);
        const paint = await m.numbered('batch', [SHOP, RENTAL]);
        for (const company of [SHOP, RENTAL])
          await m.receiveIn(company, paint, [
            { quantity: '10', unitCost: '2', number: 'L-1' },
          ]);
        const who = await w.runtime.entry.run(
          w.manager,
          async (view) => view.principalId,
        );
        await openStockDifferences(pool, true, 'stockHold');
        await tickHolds(pool, [scope.t, scope.e], who, SHOP, 'hold', 'release');
        const as = async (sql: string, values: unknown[], role: string) => {
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(`SET LOCAL ROLE ${role}`);
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [scope.t, scope.e, who],
            );
            const { rows } = await db.query<Record<string, unknown>>(
              sql,
              values,
            );
            await db.query('COMMIT');
            return rows;
          } catch (error) {
            await db.query('ROLLBACK');
            throw error;
          } finally {
            db.release();
          }
        };
        const hold = (company: string) =>
          as(
            'SELECT platform.stock_hold_set($1,$2,NULL,false,$3,$4)',
            [
              company,
              JSON.stringify([{ item: paint, lot: 'L-1' }]),
              'Cracked seals',
              randomUUID(),
            ],
            'north_star_runtime',
          );
        const holdsOf = (company: string) =>
          as(
            'SELECT hold_id::text AS id FROM north_star_internal.stock_holds_of($1,true)',
            [company],
            'north_star_module_runtime',
          );
        const goods = (from: string, to: string) =>
          m.goods(from, to, [{ item: paint, quantity: '1', number: 'L-1' }]);

        await t.test(
          'the tick of one company holds nothing in the other',
          async () => {
            await assert.rejects(hold(RENTAL), /stockHold\.denied/u);
            await hold(SHOP);
            assert.equal((await holdsOf(SHOP)).length, 1);
            assert.deepEqual(await holdsOf(RENTAL), []);
          },
        );
        await t.test(
          'held goods do not go to the other company, theirs come',
          async () => {
            await m.refused(goods(SHOP, RENTAL), /held/u);
            assert.equal(await m.onHand(SHOP, paint), 10);
            await m.move(goods(RENTAL, SHOP));
            assert.equal(await m.onHand(RENTAL, paint), 9);
            assert.equal(await m.onHand(SHOP, paint), 11);
            await m.agrees(RENTAL, 'after its paint left');
            await m.agrees(SHOP, 'after paint came in to a held lot');
          },
        );
        await t.test(
          'a hold of one company is not released in the other',
          async () => {
            const [held] = await holdsOf(SHOP);
            await tickHolds(pool, [scope.t, scope.e], who, RENTAL, 'release');
            await assert.rejects(
              as(
                'SELECT platform.stock_hold_release($1,$2,$3,$4)',
                [RENTAL, [held!.id], 'Not mine', randomUUID()],
                'north_star_runtime',
              ),
              /stockHold\.changed/u,
            );
            await as(
              'SELECT platform.stock_hold_release($1,$2,$3,$4)',
              [SHOP, [held!.id], 'Tested, it is good', randomUUID()],
              'north_star_runtime',
            );
            await m.move(goods(SHOP, RENTAL));
          },
        );
        await t.test(
          'what went to the other company is told so, and ends there',
          async () => {
            await m.move(goods(SHOP, RENTAL));
            const told = async (company: string) => {
              const db = await pool.connect();
              try {
                await db.query('BEGIN');
                await db.query('SET LOCAL ROLE north_star_module_runtime');
                await db.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [scope.t, scope.e, who],
                );
                const { steps } = await traceGoods(db, w.f.storage, company, [
                  { itemId: paint, number: 'L-1' },
                ]);
                return steps
                  .filter(({ way }) => way === 'forward')
                  .map(({ happened, move }) => [happened, move.toOwn]);
              } finally {
                await db.query('ROLLBACK');
                db.release();
              }
            };
            for (const company of [SHOP, RENTAL]) {
              const rows = await told(company);
              assert.ok(rows.length > 0);
              for (const row of rows) assert.deepEqual(row, ['to_own', true]);
            }
          },
        );
      },
      true,
      'purchases',
    ),
);
