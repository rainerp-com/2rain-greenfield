// postgres-suite: postgres-912 (estimate 150 s)
/**
 * GOODS-ODD-1, another cost for one work. A lens leaves stock at 80.00 and counts
 * 60.00 on this repair. The stock, its value and the books keep 80.00, and both
 * figures stand side by side, for whoever may see what goods cost.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';

import { STOCK_COLUMNS as C } from '../../packages/canonical-model/src/stock-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { finishDesign } from '../helpers/finish-world.js';
import { changed, entity, JOB } from '../helpers/part-for-record-designs.js';
import { goodsOddPlain } from '../helpers/goods-odd-steps.js';
import {
  oddDesign,
  oddWorld,
  STOCK,
  tick,
} from '../helpers/goods-odd-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'GOODS-ODD-1: another cost for one work',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-work-cost',
      async ({ connection, pool }) => {
        // This one also takes back a part of what a slip took.
        const base = finishDesign();
        const partly = draftRecordAdditions(base, entity(JOB), {
          partReturns: true,
        });
        assert.ok(partly);
        const w = await oddWorld(
          'goods-work-cost',
          connection,
          pool,
          oddDesign(changed(base, partly)),
        );
        const { refusedAs, askedOf } = goodsOddPlain(w);
        try {
          const lens = await w.item('LENS');
          await w.shelf([[lens, '5', '80']]);
          const { recordId: job } = await w.job('Repair 1', [[lens, '1']]);
          await w.take(job);
          const [row] = await w.used(job);
          const press = w.onRow('sayWorkCost', row!.rowId);
          const says = { cost: '60', reason: 'It had a scratch' };
          const manager = await w.principalOf('manager');
          await t.test('closed, and in no role', async () => {
            // Only looked at: a press that goes through says so by itself.
            const looked = async () =>
              (await w.pressing(press, says)).seen?.kind ?? 'nothing';
            assert.equal(await looked(), 'refused');
            await w.open(true, 'workCost');
            assert.equal(await looked(), 'refused');
            // The other tick is another right.
            await tick(pool, w.scope, manager, COMPANY, 'beyond');
            assert.equal(await looked(), 'refused');
          });
          const costRole = await tick(pool, w.scope, manager, COMPANY, 'cost');

          await t.test('80.00 in the books, 60.00 on the repair', async () => {
            assert.equal(row!.said, '1 stock 80.00 80.00');
            const before = await w.booked();
            const { seen } = await w.pressing(press, says);
            assert.match(
              JSON.stringify(seen),
              /"now":"CAD 80\.00","becomes":"CAD 60\.00"/u,
            );
            const key = randomUUID();
            await w.done(press, says, 'manager', key);
            const [now] = await w.used(job);
            assert.equal(now!.said, '1 stock 80.00 60.00');
            assert.equal(now!.reason, 'It had a scratch');
            assert.deepEqual(await w.booked(), before);
            assert.equal(await w.onHand(lens), 4);
            assert.equal(await refusedAs(press, says), 'already');
          });

          await t.test('empty: as in the books again', async () => {
            await w.done(press, { reason: 'It was another lens' });
            assert.equal((await w.used(job))[0]!.said, '1 stock 80.00 80.00');
          });

          await t.test('what comes back takes its part along', async () => {
            const film = await w.item('FILM');
            await w.shelf([[film, '3', '10']]);
            const other = await w.job('Repair 2', [[film, '3']]);
            const slip = await w.take(other.recordId);
            const [three] = await w.used(other.recordId);
            await w.done(w.onRow('sayWorkCost', three!.rowId), {
              cost: '3.335',
              reason: 'A bad roll',
            });
            // 3 x 3.335 = 10.005.
            assert.equal(
              (await w.used(other.recordId))[0]!.said,
              '3 stock 30.00 10.01',
            );
            // One of the three comes back: two are left, 6.67 of 20.00.
            const [line] = await w.linesOf(
              'custom_jobs_lines_stock_slip',
              slip,
            );
            for (const [quantity, left] of [
              ['1', ['2 stock 20.00 6.67']],
              ['2', []],
            ] as const) {
              const back = w.succeeded(
                await w.press(STOCK.putBackOperationId, {
                  recordId: slip,
                  sendAgain: true,
                  quantities: [{ lineId: line!, quantity }],
                }),
              );
              await w.posted(STOCK.returnOperationId, back.recordId);
              assert.deepEqual(
                (await w.used(other.recordId)).map(({ said }) => said),
                left,
              );
            }
          });

          await t.test(
            'two people at once: the second reads again',
            async () => {
              const both = [
                await w.pressing(press, { cost: '50', reason: 'Said first' }),
                await w.pressing(press, { cost: '50', reason: 'Said too' }),
              ];
              // Both read the same and stand at the same door before one goes in.
              const door = await pool.connect();
              await door.query(
                "SELECT pg_advisory_lock(hashtextextended('northstar.goods-work-cost:'||$1||':'||$2||':'||$3,0))",
                [w.scope[0], w.scope[1], row!.rowId.split(':')[1]],
              );
              const answers = Promise.all(both.map((each) => each.yes()));
              for (let waits = 0; waits < 2; await pause(50))
                waits = (
                  await pool.query(
                    "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted",
                  )
                ).rows.length;
              await door.query('SELECT pg_advisory_unlock_all()');
              door.release();
              assert.deepEqual(
                (await answers)
                  .map((each) =>
                    each?.kind === 'refused' ? each.reason : each?.kind,
                  )
                  .sort(),
                ['changed', 'done'],
              );
              assert.equal((await w.used(job))[0]!.said, '1 stock 80.00 50.00');
              assert.match(
                await askedOf(press, { cost: 'x', reason: 'abc' }),
                /as an amount/u,
              );
            },
          );

          await t.test(
            'who may not see costs reads neither figure',
            async () => {
              // The warehouse clerk of the demo sees stock, and no cost.
              const { rows } = await pool.query<{ told: string }>(
                `SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),
                    set_config('north_star.principal_id',gen_random_uuid()::text,false),
                    (SELECT jsonb_agg(jsonb_build_array(u.currency,u.books,u.counts,u.unit_counts,u.changed,u.reason,u.by_name,u.seen))::text
                       FROM north_star_internal.goods_used_of($3::uuid,(SELECT release_id FROM platform.active_release_pointers LIMIT 1),$4::uuid,NULL) u) AS told`,
                [w.scope[0], w.scope[1], COMPANY, job],
              );
              assert.deepEqual(JSON.parse(rows[0]!.told), [
                [null, null, null, null, null, null, null, false],
              ]);
              await pool.query('RESET ALL');
            },
          );

          await t.test('the list says it in its own view', async () => {
            const { rows } = await w.list('Another cost was said');
            assert.deepEqual(
              rows.map(({ values: v }) => [v[C.booksCost], v[C.recordCost]]),
              [['80.00', '50.00']],
            );
            // The stock books agree to the cent with every movement.
            assert.equal((await w.reconciled())[0]!.difference, '0');
          });

          await t.test(
            'a tick in another company opens nothing here',
            async () => {
              await pool.query(
                'UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE role_id=$1',
                [costRole, randomUUID()],
              );
              assert.equal(
                await refusedAs(press, { cost: '1', reason: 'abc' }),
                'notAllowed',
              );
              assert.equal((await w.used(job))[0]!.said, '1 stock 80.00 50.00');
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
