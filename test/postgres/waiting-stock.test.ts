/**
 * WAITING-STOCK-1 on PostgreSQL: stock that becomes free goes to the line that
 * waits longest for it, in the transaction that frees it. Every figure was
 * worked out by hand from one rule: the oldest line gets what it still needs,
 * then the next, until nothing of what came free is left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { JOB, withOrderingFor } from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: free stock goes to the line that waits longest',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withOrderingFor(),
          'waiting-stock',
          connection,
          pool,
        );
        const { bring, held } = waitingSteps(w);
        try {
          await t.test('MAKE 24: 6 come for nobody, 4 and 2', async () => {
            const seal = await w.item('SEAL');
            const k = await w.job('K', [[seal, '4']], true);
            const l = await w.job('L', [[seal, '4']], true);
            await bring(seal, '6');
            assert.deepEqual(
              await held(k, l),
              [4, 2],
              'free stock did not go to the lines that wait, oldest first',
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
void JOB;
