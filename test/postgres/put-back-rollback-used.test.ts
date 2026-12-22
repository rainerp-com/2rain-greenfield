// postgres-suite: postgres-228 (estimate 170 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): once a confirmed return has lines of
 * its own, rolling its change back is refused, at the check and inside the
 * switch; a later change is rolled back as ever and keeps the setting.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { HOLDING, putBackSteps } from '../helpers/put-back-steps.js';
import { NS, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('RETURN-PART-2: a change a confirmed return used is not rolled back', async (t) => {
  await withEphemeralPostgres(
    'put-back-rollback-used',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'put-back-rollback-used',
        { hold: HOLDING },
      );
      try {
        const {
          order,
          takeAll,
          confirmBack,
          part,
          rollback,
          partReturns,
          remark,
          newOrder,
        } = await putBackSteps(w);
        const seven = await newOrder('SEVEN', '7');
        const slip = await takeAll(seven.id);
        await partReturns();

        await t.test(
          'after 2 of 7 came back it is refused, and nothing is read otherwise',
          async () => {
            await confirmBack(await part(slip, '2', false));
            const before = await order(seven.id, seven.line);
            assert.deepEqual(before, ['7', '7', '2', '2', '0']);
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

        await t.test(
          'a later change that has nothing to do with it is rolled back as before, and keeps the setting',
          async () => {
            await remark('Remark two');
            assert.equal(await rollback(), 'rolledBack');
            assert.deepEqual(await order(seven.id, seven.line), [
              ...['7', '7', '2', '2', '0'],
            ]);
            await confirmBack(await part(slip, '1', true));
            assert.deepEqual(await order(seven.id, seven.line), [
              ...['7', '7', '3', '2', '1'],
            ]);
          },
        );

        await t.test(
          'the hold follows: goods the order never owed are held when it is raised',
          async () => {
            const held = await newOrder('HELD', '7');
            const move = async (local: string) =>
              w.succeeded(
                await w.world.invoke(`custom_repair_order_action_${local}`, {
                  recordId: held.id,
                  expectedRevision: (
                    await w.world.read('custom_repair_order', held.id)
                  ).revision,
                }),
              );
            const quantity = async (qty: string) =>
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_update', {
                  recordId: held.line,
                  expectedRevision: (
                    await w.world.read('custom_repair_order_lines', held.line)
                  ).revision,
                  patch: { [`${NS}field.custom_repair_order_lines_qty`]: qty },
                }),
              );
            const heldSlip = await takeAll(held.id);
            await quantity('5');
            await confirmBack(await part(heldSlip, '2', false));
            await quantity('6');
            await move('parts_used');
            const RESERVATION = `${NS}entity.reservation`;
            const field = (name: string) =>
              w.column(RESERVATION, `${NS}field.reservation_${name}`);
            const { rows } = await pool.query<{ quantity: string }>(
              `SELECT trim_scale(${field('quantity')})::text AS quantity FROM ${w.table(RESERVATION)}
                WHERE ${field('held_for_record')} = $1 AND ${field('state')} = $2`,
              [held.id, `${NS}option.reservation_state_active`],
            );
            assert.deepEqual(rows, [{ quantity: '1' }]);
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
