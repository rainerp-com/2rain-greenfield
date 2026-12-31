// postgres-suite: postgres-932 (estimate 150 s)
/**
 * ASKED-SHORT-1, an amount: a job needs five of an item and three are at its
 * place. Kept where a move holds the stock and refuses, and where goods are taken
 * and the stock engine refuses; a job that gets what it needs asks for nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ent } from '../helpers/line-stock-fixture.js';
import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const op = (local: string) => `northstar.app:operation.custom_${local}`;

test('an amount, and not enough of it', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'asked-short-stock',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'asked-short-stock',
        {
          hold: {
            on: [op('repair_order_action_parts_used')],
            releaseOn: [
              op('repair_order_action_cancel'),
              op('repair_order_action_invoice'),
              op('repair_order_action_reopen'),
            ],
          },
        },
      );
      try {
        await w.ship({
          kind: 'declareChangeHistory',
          entity: ent('repair_order'),
          show: true,
          of: 'askedShort',
        });
        const kept = async () => {
          await w.app.runtime.askedShort.settled();
          const { rows } = await pool.query<Record<string, string>>(
            `SELECT asking_type AS type, asking_id::text AS record, thing_id::text AS item, place_id::text AS place,
                    trim_scale(asked)::text AS asked, trim_scale(short)::text AS short, unit
               FROM platform.asked_short ORDER BY asked_at`,
          );
          return rows;
        };
        const job = (name: string, qty: string) =>
          w.order(name, [{ description: 'Hose', qty, item: w.item }]);
        const use = (recordId: string) =>
          w.world
            .invoke('custom_repair_order_action_parts_used', {
              recordId,
              expectedRevision: 1,
            })
            .then(
              (done) => JSON.stringify(done),
              (error: unknown) => String(error),
            );

        await t.test('a move that holds: 12 asked for, 10 there', async () => {
          assert.equal(await w.onHand(), 10);
          const big = await job('JOB-BIG', '12');
          assert.match(await use(big.recordId), /Only 10 of/u);
          assert.deepEqual(await kept(), [
            {
              type: ent('repair_order'),
              record: big.recordId,
              item: w.item,
              place: w.van,
              asked: '12',
              short: '2',
              unit: w.baseUnit,
            },
          ]);
        });
        await t.test('a job that gets it asks for nothing', async () => {
          assert.match(
            await use((await job('JOB-FITS', '8')).recordId),
            /succeeded/u,
          );
          assert.equal((await kept()).length, 1, 'what was to be had was kept');
        });
        await t.test(
          'taking what others are promised: asked on the job',
          async () => {
            const loose = await job('JOB-LOOSE', '5');
            w.succeeded(await w.take(loose.recordId));
            const [slip] = await w.slips(loose.recordId);
            await assert.rejects(
              w
                .review(slip!.id)
                .then((reviewed) => w.post(reviewed))
                .then((done) => {
                  if ((done as { outcome?: string }).outcome !== 'succeeded')
                    throw new Error(JSON.stringify(done));
                }),
            );
            const row = (await kept())[1];
            assert.deepEqual(
              [row?.type, row?.record, row?.asked, row?.short],
              [ent('repair_order'), loose.recordId, '5', '3'],
              'the paper stands there and not the job that asked',
            );
            assert.equal(await w.onHand(), 10);
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
