// postgres-suite: postgres-939 (estimate 240 s)
/**
 * STANDING-YES-1, slice 2, on PostgreSQL: what a company's own program prepared is
 * done under a yes that an owner signed beforehand, up to a limit, and history says so.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  AGREE,
  J,
  LATE_FEES,
  standingYesWorld,
} from '../helpers/standing-yes-world.js';

test(
  'a program acts by itself where an owner signed for it, and nowhere else',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'standing-yes',
      async ({ connection, pool }) => {
        const w = await standingYesWorld(connection, pool, 'standing-yes');
        try {
          await t.test('without a signature a person is asked', async () => {
            const at = await w.nudge('agree', await w.zarf('85'));
            assert.equal(await w.pass(), 0);
            await w.prepare(AGREE, LATE_FEES);
            assert.equal(await w.pass(), 0);
            assert.equal(await w.status(at), 'open');
          });

          await t.test('85.00 is done, 340.00 waits and says why', async () => {
            await w.signed(AGREE, LATE_FEES);
            const small = await w.nudge('agree', await w.zarf('85'));
            const large = await w.nudge('agree', await w.zarf('340'));
            await w.pass();
            assert.deepEqual(w.faults, []);
            assert.deepEqual(
              await w.ask(small),
              { state: 'done', why: null, figure: '8500', n: 1, sum: '8500' },
              J(await w.ask(small)),
            );
            assert.equal(await w.status(small), 'done');
            const waits = await w.ask(large);
            assert.equal(waits?.state, 'waits', J(waits));
            assert.match(
              waits.why!,
              /^CAD 340\.00 is above 200\.00, the most for one\.$/u,
            );
            assert.equal(await w.status(large), 'open');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
