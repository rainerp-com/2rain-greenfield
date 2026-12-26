// postgres-suite: postgres-213 (estimate 420 s)
/**
 * RETURN-PART-2, review round 1: a change made after part returns were used is
 * rolled back as ever and keeps the setting. And the hold of a record follows
 * what is owed: goods the order never owed are held once it is raised.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { HOLDING, putBackSteps } from '../helpers/put-back-steps.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('RETURN-PART-2: a later change is rolled back and keeps part returns', async (t) => {
  await withEphemeralPostgres(
    'put-back-rollback-later',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'put-back-rollback-later',
        { hold: HOLDING, member: { partReturns: true } },
      );
      try {
        const {
          order,
          takeAll,
          confirmBack,
          part,
          rollback,
          remark,
          newOrder,
        } = await putBackSteps(w);
        const seven = await newOrder('SEVEN', '7');
        const slip = await takeAll(seven.id);

        await t.test(
          'a later change that has nothing to do with it is rolled back as before, and keeps the setting',
          async () => {
            await confirmBack(await part(slip, '2', false));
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
            // TAKEN-LINE-1: no door lowers it below what is out any more. Lines
            // from before that rule stand there; the table's owner still can.
            await assert.rejects(quantity('5'), {
              code: 'LINE_STOCK_PARTS_OUT',
            });
            const LINES = `${NS}entity.custom_repair_order_lines`;
            await pool.query(
              `UPDATE ${w.table(LINES)} SET ${w.column(LINES, `${NS}field.custom_repair_order_lines_qty`)}=5, revision=revision+1 WHERE record_id=$1`,
              [held.line],
            );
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
