// postgres-suite: postgres-602 (estimate 150 s)
/**
 * SHOP-RESULT-2: goods sold, used and back carry their shop, by hand:
 *
 * | step                                    | North  | South  | not marked |
 * | 10 of 40.00 from North's shelf          | 400.00 |        |            |
 * | 5 of 50.00 from South's shelf           | 400.00 | 250.00 |            |
 * | 4 of the 10 come back                   | 240.00 | 250.00 |            |
 * | North's job takes 40.00 from South's    | 280.00 | 250.00 |            |
 * | 7.00 from a shelf of no shop            | 280.00 | 250.00 | 7.00       |
 * | the slip's line says South: 7.00 more for South, whatever job or shelf   |
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import type { MarksWorld } from '../helpers/result-marks-world.js';
import { reportOf } from '../helpers/result-report-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  goodsMarksDesign,
  goodsMarksWorld,
} from '../helpers/goods-marks-world.js';

const SLIP_LINES = 'custom_jobs_lines_stock_slip_lines';

test(
  'goods sold, used and back carry the shop they had when they went',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-marks-taken',
      async ({ connection, pool }) => {
        const w = await goodsMarksWorld(
          'goods-marks-taken',
          connection,
          pool,
          goodsMarksDesign(undefined, undefined, [SLIP_LINES]),
        );
        try {
          const { North, South } = w.names;
          const north = await w.shelfOf('NORTH', North);
          const south = await w.shelfOf('SOUTH', South);
          const [pump, hose, part, held, bare] = [
            await w.item('PUMP'),
            await w.item('HOSE'),
            await w.item('PART'),
            await w.item('HELD'),
            await w.item('BARE'),
          ];
          await w.shelfAt(north, [
            [pump, '10', '40'],
            [held, '4', '25'],
          ]);
          await w.shelfAt(south, [
            [hose, '5', '50'],
            [part, '1', '40'],
          ]);
          await w.shelfAt(w.main, [[bare, '2', '7']]);
          assert.deepEqual(await w.byShop(), {}, 'goods in are no cost');

          let sold = '';
          await t.test('each shelf gives its shop: 650.00 in all', async () => {
            sold = await w.takeFrom(
              await w.jobFor('Sale 1', null, [[pump, '10']]),
              [north],
            );
            await w.takeFrom(await w.jobFor('Sale 2', null, [[hose, '5']]), [
              south,
            ]);
            assert.deepEqual(
              await w.byShop(),
              { North: 40000, South: 25000 },
              'goods stand on the wrong shop',
            );
          });

          await t.test('4 of 10 back: North keeps 240.00', async () => {
            // The shelf is South's by now; the goods went from North's.
            await w.belongs('location', north, South);
            await w.partBack(sold, '4');
            assert.deepEqual(
              await w.byShop(),
              { North: 24000, South: 25000 },
              'goods stand on the wrong shop',
            );
            await w.belongs('location', north, North);
          });

          await t.test('the page says whose cost it will be', async () => {
            const slip = await w.takeSlip(
              await w.jobFor('Job R', North, [[bare, '1']]),
            );
            const read = async () => {
              const { columns, rows } = await w.review(w.TAKE, slip);
              return [columns.at(-1), rows[0]!.at(-1)];
            };
            assert.deepEqual(
              await read(),
              ['Shop', 'North'],
              'the page names another shop',
            );
            assert.deepEqual(await w.withoutShopRead(read), [
              'Shop',
              'a shop you may not see',
            ]);
          });

          await t.test('the job decides before the shelf', async () => {
            await w.takeFrom(await w.jobFor('Job N', North, [[part, '1']]), [
              south,
            ]);
            assert.deepEqual(
              await w.byShop(),
              { North: 28000, South: 25000 },
              'goods stand on the wrong shop',
            );
          });

          await t.test(
            'nothing names one: not marked, not stopped',
            async () => {
              const slip = await w.takeFrom(
                await w.jobFor('Job -', null, [[bare, '1']]),
                [w.main],
              );
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 28000,
                  South: 25000,
                  '-': 700,
                },
                'goods stand on the wrong shop',
              );
              await w.partBack(slip, '1');
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 28000,
                  South: 25000,
                },
                'goods stand on the wrong shop',
              );
            },
          );

          await t.test(
            'held in May on the shelf of North, released in June when it is of South',
            async () => {
              await w.accountActive('5000', false);
              const job = await w.jobFor('Job H', null, [[held, '4']]);
              const slip = await w.takeFrom(job, [north]);
              await w.accountActive('5000', true);
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 28000,
                  South: 25000,
                },
                'goods stand on the wrong shop',
              );
              await w.belongs('location', north, South);
              await w.release(slip);
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 38000,
                  South: 25000,
                },
                'goods stand on the wrong shop',
              );
              // Put back whole, also then: the same shop.
              await w.partBack(slip, '4');
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 28000,
                  South: 25000,
                },
                'goods stand on the wrong shop',
              );
              await w.belongs('location', north, North);
            },
          );

          await t.test(
            'who takes the goods need not see the shop, nor must it be open',
            async () => {
              await w.withoutShopRead(async () =>
                w.takeFrom(await w.jobFor('Job B', null, [[pump, '1']]), [
                  north,
                ]),
              );
              await w.setArchived(North, true);
              await w.takeFrom(await w.jobFor('Job A', null, [[pump, '1']]), [
                north,
              ]);
              await w.setArchived(North, false);
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 36000,
                  South: 25000,
                },
                'goods stand on the wrong shop',
              );
            },
          );

          await t.test(
            'an open edit of the shop does not stop the goods',
            async () => {
              const editing = await pool.connect();
              try {
                await editing.query('BEGIN');
                await editing.query(
                  `SELECT FROM ${w.table('northstar.app:entity.custom_shop').name} WHERE record_id=$1 FOR UPDATE`,
                  [North],
                );
                await w.takeFrom(await w.jobFor('Job E', null, [[pump, '1']]), [
                  north,
                ]);
              } finally {
                await editing.query('ROLLBACK');
                editing.release();
              }
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 40000,
                  South: 25000,
                },
                'goods stand on the wrong shop',
              );
            },
          );

          await t.test(
            "the slip's own line decides before the job and the shelf",
            async () => {
              // The job and the shelf are North's both.
              await w.belongs('location', w.main, North);
              const before = await w.byShop();
              const slip = await w.takeSlip(
                await w.jobFor('Job L', North, [[bare, '1']]),
              );
              const [line] = await w.linesOf(
                SLIP_LINES.slice(0, -'_lines'.length),
                slip,
              );
              await w.belongs(SLIP_LINES, line!, South);
              await w.confirmTake(slip);
              assert.deepEqual(
                await w.byShop(),
                { ...before, South: (before.South ?? 0) + 700 },
                'goods stand on the wrong shop',
              );
            },
          );
          await t.test(
            'BATCH-275: the income statement by shop shows these goods in their shops',
            async () => {
              const person = await w.runtime.entry.run(w.manager, (view) =>
                Promise.resolve({
                  scope: [view.tenantId, view.environmentId],
                  principal: view.principalId,
                }),
              );
              const books = await reportOf({
                ...person,
                pool,
                app: w.runtime,
              } as unknown as MarksWorld);
              const now = await w.byShop();
              const year = String(new Date().getUTCFullYear());
              const ask = {
                from: `${String(Number(year) - 1)}-01-01`,
                asOf: `${year}-12-31`,
              };
              const { line } = await books.byShop(COMPANY, ask);
              const amount = (cents: number) => (-cents / 100).toFixed(2);
              assert.deepEqual(
                line('Marked so far'),
                { North: amount(now.North!), South: amount(now.South!) },
                'the report shows other amounts than the books',
              );
              await books.opens(
                COMPANY,
                await books.agrees(COMPANY, 'after the goods', ask),
              );
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
