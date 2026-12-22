// postgres-suite: postgres-227 (estimate 170 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): "Roll back the latest change" gives
 * a design whose returns have no lines. Before any return used them it works
 * and whole returns stay what they were; while one waits it is refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { putBackSteps } from '../helpers/put-back-steps.js';
import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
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
      );
      try {
        const {
          order,
          takeAll,
          confirmBack,
          draftBack,
          part,
          rollback,
          partReturns,
          newOrder,
        } = await putBackSteps(w);
        const whole = await newOrder('WHOLE', '4');
        await confirmBack(await draftBack(await takeAll(whole.id)));
        const seven = await newOrder('SEVEN', '7');
        const slip = await takeAll(seven.id);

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
              tenantSlug: 'put-back-rollback',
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
