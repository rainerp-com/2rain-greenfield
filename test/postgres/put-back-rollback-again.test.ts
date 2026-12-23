// postgres-suite: postgres-199 (estimate 150 s)
/**
 * BATCH-257 (RETURN-PART-2, review round 2, note 1): "Lines take stock" went
 * live with part returns, 2 of 7 came back, and the whole change was rolled
 * back. Live again WITHOUT part returns, the same return would read as all 7.
 * The guard asks about the design being entered, so it is refused there too.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { putBackSteps } from '../helpers/put-back-steps.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'BATCH-257: a design that reads whole slips is not entered while a return of a part stands',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'put-back-rollback-again',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'put-back-rollback-again',
          { member: { partReturns: true } },
        );
        try {
          const {
            order,
            takeAll,
            confirmBack,
            part,
            rollback,
            wholeAgain,
            newOrder,
          } = await putBackSteps(w);
          const seven = await newOrder('SEVEN', '7');
          await confirmBack(await part(await takeAll(seven.id), '2', true));
          assert.deepEqual(await order(seven.id, seven.line), [
            '7',
            '7',
            '2',
            '0',
            '2',
          ]);
          const live = async () =>
            (
              await pool.query<{
                tenant: string;
                env: string;
                release: string;
              }>(
                'SELECT tenant_id AS tenant, environment_id AS env, release_id AS release FROM platform.active_release_pointers',
              )
            ).rows[0]!;
          const withParts = await live();
          // Nothing is left that reads the return, so this stays allowed.
          assert.equal(await rollback(), 'rolledBack');
          const without = await live();
          assert.notEqual(without.release, withParts.release);

          const drafted = await wholeAgain();
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          const unread = async (next: string) =>
            (
              await pool.query<{ n: string; entering: boolean }>(
                `SELECT (confirmed + waiting)::text AS n, entering
                   FROM north_star_internal.part_returns_unread($1,$2,$3,$4)`,
                [without.tenant, without.env, without.release, next],
              )
            ).rows[0];
          assert.deepEqual(
            await unread(drafted.releaseId),
            { n: '1', entering: true },
            'a return of 2 of 7 would read as the whole slip',
          );
          // Back to the design that reads it: nothing is lost there.
          assert.deepEqual(await unread(withParts.release), {
            n: '0',
            entering: true,
          });
          // The switch itself, whatever ran before it.
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await assert.rejects(
              client.query(
                'UPDATE platform.active_release_pointers SET release_id=$1, fence=fence+1 WHERE (tenant_id,environment_id)=($2,$3)',
                [drafted.releaseId, without.tenant, without.env],
              ),
              { message: 'stock.partReturnsUsed', detail: '1 0 entering' },
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
          assert.equal((await live()).release, without.release);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
