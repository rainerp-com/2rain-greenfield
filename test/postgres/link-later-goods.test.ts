// postgres-suite: postgres-678 (estimate 150 s)
/**
 * LINK-SET-LATER S3, B2: goods are given back by quantity. Of 12 pieces that
 * went out 5 come back: 7 still stand on the record. With the 7 back as well,
 * nothing does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { Pool } from 'pg';

import { linkRestsNow } from '../../packages/postgres-provider/src/link-rests.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  goodsMarksWorld,
  JOB_SHOP,
  SHOP,
} from '../helpers/goods-marks-world.js';
import { entity, JOB } from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('12 out and 5 back leaves 7', { timeout: 600_000 }, () =>
  withEphemeralPostgres(
    'link-later-goods',
    async ({ connection, pool }) => {
      const w = await goodsMarksWorld('link-later-goods', connection, pool);
      // As the server itself signs in.
      const login = new Pool({ ...connection, user: 'north_star_runtime' });
      try {
        const pump = await w.item('PUMP');
        await w.shelfAt(w.main, [[pump, '12', '40']]);
        const job = await w.jobFor('Sale', null, [[pump, '12']]);
        const stands = () =>
          w.runtime.entry.run(w.manager, (view) =>
            withTrustedRequestTransaction(
              login,
              trustedContextForRequestRuntimeView(view),
              (db) =>
                withModuleRuntimeRole(db, async () => {
                  const { rests } = await linkRestsNow(
                    db,
                    w.storage,
                    view,
                    view,
                    {
                      entityId: entity(JOB),
                      recordId: job,
                      company: COMPANY,
                      values: {},
                    },
                    ['stock'],
                    { relationId: JOB_SHOP, targetEntityId: SHOP, now: null },
                  );
                  return rests.map(({ how }) => how);
                }),
            ),
          );
        assert.deepEqual(await stands(), []);
        const slip = await w.takeSlip(job);
        assert.deepEqual(await stands(), ['waiting']);
        await w.confirmTake(slip);
        assert.deepEqual(await stands(), ['taken']);
        await w.partBack(slip, '5');
        assert.deepEqual(await stands(), ['taken'], '7 pieces are forgotten');
        await w.partBack(slip, '7');
        assert.deepEqual(await stands(), []);
      } finally {
        await login.end();
        await w.runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
