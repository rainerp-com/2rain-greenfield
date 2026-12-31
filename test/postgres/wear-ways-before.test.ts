// postgres-suite: postgres-362 (estimate 10 s)
/**
 * WEAR-1: assets that were in use before there was a choice, with booked months:
 * after the migration every month to the end is what it was, to the cent, and
 * nothing that is booked was touched.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { straightLinePeriod } from '../../packages/canonical-model/src/fixed-asset-depreciation.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { FALLING, SAME, wearWorld } from '../helpers/wear-world.js';

test('assets of before the ways of wear', { timeout: 300_000 }, async () => {
  await withEphemeralPostgres(
    'wear-ways-before',
    async ({ pool, connection }) => {
      const w = await wearWorld(pool, connection, 'ways_of_wear');
      try {
        const c = await w.company();
        const cases = [
          [100_000, 0, 36],
          [123_457, 1_000, 20],
          [4, 0, 14],
          [999_999, 7, 121],
        ] as const;
        const assets = [];
        for (const [cost, residual, lifeMonths] of cases) {
          const one = await w.asset(c, cost, {
            method: SAME,
            residual: String(residual),
            lifeMonths,
          });
          await w.post(c, one, 1, 5);
          assets.push(one);
        }
        const booked = () =>
          w.admin.query(
            'SELECT to_jsonb(d) FROM platform.fixed_asset_depreciations d ORDER BY asset_id,period_index',
          );
        const [books, rows] = [await w.books(c), (await booked()).rows];
        await w.migrate();
        assert.deepEqual((await booked()).rows, rows);
        assert.deepEqual(await w.books(c), books);
        for (const [at, [cost, residual, life]] of cases.entries()) {
          const wanted = Array.from({ length: life }, (_, k) =>
            straightLinePeriod(BigInt(cost - residual), life, k + 1),
          );
          assert.deepEqual(
            await w.months(assets[at]!),
            wanted,
            'an asset of before wears another amount',
          );
          // Booked as well, not only told: as many as have begun by now.
          const upTo = Math.min(life, 23);
          assert.deepEqual(
            await w.post(c, assets[at]!, 6, upTo),
            wanted.slice(5, upTo),
          );
        }
        // And one of them may choose from here on.
        const seen = await w.plan(c, {
          wearAssetNumber: assets[3]!.number,
          wearWay: FALLING,
          wearRate: '30',
        });
        assert.equal(seen.fromPeriod, 24);
      } finally {
        await w.close();
      }
    },
  );
});
