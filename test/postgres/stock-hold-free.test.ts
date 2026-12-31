// postgres-suite: postgres-474 (estimate 100 s)
/**
 * COUNT-SPEED-1 with LOT-TRACE-1 (BATCH-292): what is free at many places is
 * asked once for all of them, and what is held there is not free: a record keeps
 * nothing of it, so nobody is promised goods that may not leave. The record types are a
 * company's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { JOB, withOrderingFor } from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { holdsBy } from '../helpers/stock-hold-world.js';

test(
  'BATCH-292: held goods are kept for nobody',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-hold-free',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withOrderingFor(true),
          'stock-hold-free',
          connection,
          pool,
        );
        try {
          const goods = [await w.item('PUMP'), await w.item('GLUE')];
          const order = await w.order(
            'Shelf',
            goods.map((item) => ({ item, quantity: '10' })),
          );
          await w.receive(
            await w.arrival(
              'Truck',
              order.recordId,
              goods.map((item, k) => ({
                item,
                quantity: '10',
                origin: order.lines[k]!,
                cost: '2',
              })),
            ),
          );
          const { rows } = await pool.query<{ id: string }>(
            `SELECT principal_id::text AS id FROM platform.current_policy_memberships WHERE revoked_at IS NULL LIMIT 1`,
          );
          const { hold, release } = await holdsBy(pool, {
            tenant: w.scope[0]!,
            environment: w.scope[1]!,
            principal: rows[0]!.id,
          });
          /** What a new job for 8 of one and 3 of the other keeps of each. */
          const kept = async (name: string) => {
            const job = await w.job(name, [
              [goods[0]!, '8'],
              [goods[1]!, '3'],
            ]);
            const found: number[] = [];
            for (const line of job.lines) found.push(await w.heldFor(line));
            await w.move(JOB, job.recordId, 'cancel');
            return found;
          };
          await t.test('nothing held: a job keeps what it needs', async () => {
            assert.deepEqual(await kept('Before'), [8, 3]);
          });
          await t.test(
            'the place is held: a job keeps nothing of what lies there',
            async () => {
              await hold({ place: w.main });
              assert.deepEqual(
                await kept('Held'),
                [0, 0],
                'held goods are kept for a job',
              );
            },
          );
          await t.test('let go: it keeps them again', async () => {
            await release();
            assert.deepEqual(await kept('After'), [8, 3]);
          });
        } finally {
          await w.runtime.close();
        }
      },
    );
  },
);
