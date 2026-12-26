// postgres-suite: postgres-730 (estimate 80 s)
/**
 * CANCELLED-ASKS-1: a stage is cancelled only where the owner marked it. The
 * same design without the mark asks for everything, as before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASKING,
  CANCELLED,
  cancelledAsksDesign,
  cancelledAsksWorld,
  toOrder,
} from '../helpers/cancelled-asks-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'CANCELLED-ASKS-1: without the mark nothing changes',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'cancelled-asks-plain',
      async ({ connection, pool }) => {
        const w = await cancelledAsksWorld(
          'cancelled-asks-plain',
          connection,
          pool,
          cancelledAsksDesign(false),
        );
        try {
          const bar = await w.item('BAR');
          for (const type of ASKING) {
            const one = await w.make(type, 'Unmarked', [[bar, '16']]);
            await w.moved(type, one.recordId, 'drop');
            const page = await w.page(type, one.recordId);
            assert.deepEqual(
              toOrder(page),
              ['16 BAR'],
              'a stage nobody marked was taken for cancelled',
            );
            assert.ok(!page.includes(CANCELLED));
          }
          assert.deepEqual(await w.planned(bar), ['48', '0']);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
