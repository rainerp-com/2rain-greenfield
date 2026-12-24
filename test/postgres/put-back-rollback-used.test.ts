// postgres-suite: postgres-268 (estimate 170 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): "Roll back the latest change" gives
 * a design whose returns have no lines, so a return of a part would read as the
 * whole slip. It is refused while one waits and once one is confirmed, at the
 * check and inside the switch.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { putBackSteps } from '../helpers/put-back-steps.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('RETURN-PART-2: a change a return uses is not rolled back', async (t) => {
  await withEphemeralPostgres(
    'put-back-rollback-used',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'put-back-rollback-used',
        {},
      );
      try {
        const {
          order,
          takeAll,
          confirmBack,
          part,
          rollback,
          partReturns,
          newOrder,
        } = await putBackSteps(w);
        const seven = await newOrder('SEVEN', '7');
        const slip = await takeAll(seven.id);
        await partReturns();

        await t.test(
          'while a return of a part waits it is refused, with the way out: discard it',
          async () => {
            const waiting = await part(slip, '2', false);
            const said = await rollback();
            if (said === 'rolledBack') {
              // What a person would have had: the draft of 2, confirmed.
              const summary = await confirmBack(waiting);
              assert.fail(
                `rolled back with a return of 2 waiting; it then reads: ${summary} ${JSON.stringify(await order(seven.id, seven.line))}`,
              );
            }
            assert.match(
              said,
              /1 return with its own quantities waits.*Discard it, then roll back/u,
            );
            w.succeeded(
              await w.world.invoke(
                'custom_repair_order_lines_stock_return_action_discard',
                {
                  recordId: waiting,
                  expectedRevision: (
                    await w.world.read(
                      'custom_repair_order_lines_stock_return',
                      waiting,
                    )
                  ).revision,
                },
              ),
            );
          },
        );

        await t.test(
          'a return of 2 of 7, confirmed after the check and before the switch: the switch itself refuses',
          async () => {
            let confirmed = 0;
            class ConfirmsFirst extends PostgresReleaseActivationService {
              override async activate(
                ...args: Parameters<
                  PostgresReleaseActivationService['activate']
                >
              ) {
                if (confirmed === 0) {
                  confirmed += 1;
                  await confirmBack(await part(slip, '2', false));
                }
                return super.activate(...args);
              }
            }
            const racing = await openCustomizeService({
              databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
              tenantSlug: 'put-back-rollback-used',
              activationKernel: (runtimePool) => new ConfirmsFirst(runtimePool),
            });
            try {
              assert.match(
                await rollback(racing.service),
                /1 return used it to put goods back line by line/u,
                'the switch went through although a return used the change',
              );
              assert.equal(
                confirmed,
                1,
                'the check did not let it through after the discard',
              );
            } finally {
              await racing.close();
            }
          },
        );

        await t.test(
          'after 2 of 7 came back it is refused, and nothing is read otherwise',
          async () => {
            const before = await order(seven.id, seven.line);
            assert.deepEqual(
              before,
              ['7', '7', '2', '2', '0'],
              'the whole slip reads as back',
            );
            const status = await w.opened.service.status();
            const said = await rollback();
            assert.deepEqual(
              await order(seven.id, seven.line),
              before,
              'after the rollback the whole slip reads as back',
            );
            assert.match(said, /1 return used it to put goods back/u);
            assert.match(said, /still put a slip back whole/u);
            // The page says so instead of offering the button.
            assert.equal(status.rollbackAvailable, false);
            assert.match(
              String(status.rollbackRefused),
              /1 return used it to put goods back/u,
            );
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
