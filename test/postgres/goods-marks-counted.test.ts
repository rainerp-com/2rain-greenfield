// postgres-suite: postgres-601 (estimate 140 s)
/**
 * SHOP-RESULT-2, trap (b): a counted or scrapped difference belongs to the shop
 * of the shelf, and its undo takes exactly that back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { goodsMarksWorld } from '../helpers/goods-marks-world.js';

test(
  'what is counted and scrapped is the cost of its shelf, and undone whole',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-marks-counted',
      async ({ connection, pool }) => {
        const w = await goodsMarksWorld(
          'goods-marks-counted',
          connection,
          pool,
        );
        try {
          const { North, South } = w.names;
          const north = await w.shelfOf('NORTH', North);
          const south = await w.shelfOf('SOUTH', South);
          const c = await w.counts();
          const [pump, hose] = [await w.item('PUMP'), await w.item('HOSE')];
          await w.shelfAt(north, [[pump, '10', '10']]);
          await w.shelfAt(south, [[hose, '10', '5']]);

          await t.test(
            '3 of 10.00 short: North 30.00; undone: 0.00',
            async () => {
              const count = await c.reviewed([{ item: pump, physical: '7' }], {
                location: north,
              });
              const shown = await c.post(count);
              assert.deepEqual(
                [shown.columns.at(-1), shown.rows[0]!.at(-1)],
                ['Shop', 'North'],
              );
              assert.deepEqual(
                await w.byShop(),
                { North: 3000 },
                'a difference stands on the wrong shop',
              );
              // Undone by somebody who may not see shops, when the shelf is
              // another shop's: the mirror of what was booked.
              await w.belongs('location', north, South);
              const back = await c.reversal(count.recordId, north);
              await w.withoutShopRead(() => c.post(back));
              assert.deepEqual(
                await w.byShop(),
                {},
                'a difference stands on the wrong shop',
              );
              await w.belongs('location', north, North);
            },
          );

          await t.test('found goods take cost off the shop', async () => {
            await c.post(
              await c.reviewed([{ item: hose, physical: '12' }], {
                location: south,
              }),
            );
            assert.deepEqual(
              await w.byShop(),
              { South: -1000 },
              'a difference stands on the wrong shop',
            );
          });

          await t.test('scrap on two shelves, one document', async () => {
            await c.post(
              await c.adjustment([
                { item: pump, quantity: '-1', location: north },
                { item: hose, quantity: '-2', location: south },
              ]),
            );
            assert.deepEqual(
              await w.byShop(),
              { North: 1000 },
              'a difference stands on the wrong shop',
            );
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
