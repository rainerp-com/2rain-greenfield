// postgres-suite: postgres-262 (estimate 170 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): before any return used it, a change
 * to part returns is rolled back, and whole returns stay what they were.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { putBackSteps } from '../helpers/put-back-steps.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('RETURN-PART-2: a change to part returns is rolled back while no return uses it', async (t) => {
  await withEphemeralPostgres(
    'put-back-rollback',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'put-back-rollback',
        {},
      );
      try {
        const {
          order,
          takeAll,
          confirmBack,
          draftBack,
          rollback,
          partReturns,
          newOrder,
        } = await putBackSteps(w);
        const whole = await newOrder('WHOLE', '4');
        await confirmBack(await draftBack(await takeAll(whole.id)));
        const seven = await newOrder('SEVEN', '7');
        await takeAll(seven.id);

        await t.test(
          'before any such return it works, and whole returns stay whole',
          async () => {
            assert.deepEqual(await order(whole.id, whole.line), [
              ...['4', '4', '4', '0', '4'],
            ]);
            await partReturns();
            assert.equal(await rollback(), 'rolledBack');
            assert.deepEqual(await order(whole.id, whole.line), [
              ...['4', '4', '4', '0', '4'],
            ]);
            assert.deepEqual(await order(seven.id, seven.line), [
              ...['7', '7', '0', '0', '0'],
            ]);
          },
        );

        const size = await pool.query<{ mb: string }>(
          'SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database',
        );
        t.diagnostic(`databases at the end: ${size.rows[0]!.mb} MB`);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
