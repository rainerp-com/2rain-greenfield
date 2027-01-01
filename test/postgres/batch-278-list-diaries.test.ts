// postgres-suite: postgres-619 (estimate 134 s)
/**
 * BATCH-278: LOST-SAYS-1 with KIND-COUNT-1. A list of steps on two machines of
 * one kind takes both and the kind in one statement, by key. Beside a hand-over
 * of the second one, which takes that machine and the kind, nobody is ended by
 * the database: a list with followers and one without. Machines are a test case.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { lockFollows } from '../../packages/postgres-provider/src/record-follows-host.js';
import { lockStepKeys } from '../../packages/postgres-provider/src/step-locks.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { LOST_AND_MOVED } from '../helpers/batch-277-kind-steps.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { deadlocks } from '../helpers/lost-of-several.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import { entity, withProofWorld } from '../helpers/proof-world.js';
import { storageOf } from '../helpers/says-locks.js';
import { ORDER, PUMP, SLOT, UNIT } from '../helpers/several-units-steps.js';
import {
  anyoneWaits,
  endOf,
  endWriters,
  openWriter,
  untilItWaits,
  untilTheyWait,
} from '../helpers/two-connections.js';

test(
  'BATCH-278: a list on two machines of one kind beside a hand-over by the kind',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('batch-278-list-diaries', LOST_AND_MOVED, async (w) => {
      const start = wall(-3);
      await w.clock(start);
      const y = await kindYard(w, '', {
        since: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      });
      const keys = async () =>
        new Map(
          (
            await w.pool.query<{ id: string; key: string }>(
              `SELECT record_id::text AS id, resource_key::text AS key FROM platform.booking_resources`,
            )
          ).rows.map(({ id, key }) => [id, key]),
        );
      // A machine that comes before its kind by key: the hand-over holds it
      // while it waits for the kind.
      const pumps = [...y.pumps];
      const lower = async () => {
        const at = await keys();
        return pumps.find((pump) => at.get(pump)! < at.get(y.kind)!);
      };
      for (let k = 0; k < 40 && !(await lower()); k += 1) {
        const more = await y.pump(`More ${String(k)}`);
        assert.equal(await y.belongs('add', y.kind, more), 'succeeded');
        pumps.push(more);
      }
      const second = (await lower())!;
      const first = pumps.find((pump) => pump !== second)!;
      const birk = await y.lineOf('Birk', start, wall(3));
      await birk.order.move('agree');
      await birk.unit.hold(second);
      await birk.unit.confirm();

      const context = await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) => Promise.resolve(trustedContextForRequestRuntimeView(view)),
      );
      const { host, port, database } = w.pool.options;
      const runtime = new pg.Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
        max: 2,
      } as pg.PoolConfig);
      runtime.on('error', () => undefined);
      const scope = {
        tenantId: context.tenantId,
        environmentId: context.environmentId,
      };
      const storage = await storageOf({
        w,
        scope: [scope.tenantId, scope.environmentId],
      });
      const both = () =>
        Promise.resolve(
          [first, second].map((recordId) => ({
            entityId: entity(PUMP),
            recordId,
          })),
        );
      const none = () => Promise.resolve();
      const pressed = `northstar.app:operation.${ORDER}_action_close`;
      /** The list starts first; both then wait for the kind's own row. */
      const crossing = async (
        kind: 'plain' | 'followed',
        step: 'start' | 'return',
      ) => {
        await w.clock(Date.now());
        const before = await deadlocks(w);
        const holder = await w.pool.connect();
        try {
          await holder.query('BEGIN');
          const { rowCount } = await holder.query(
            `SELECT FROM platform.booking_resources WHERE record_id=$1 AND kind='class' FOR UPDATE`,
            [y.kind],
          );
          assert.equal(rowCount, 1);
          const writer = await openWriter(runtime, w.pool, context);
          await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const list = writer.step((client) =>
                kind === 'plain'
                  ? lockStepKeys(
                      client,
                      storage,
                      view,
                      scope,
                      COMPANY,
                      [],
                      pressed,
                      none,
                      [],
                      [],
                      undefined,
                      both,
                    )
                  : lockFollows(
                      { client, storage, view } as never,
                      {
                        operationId: pressed,
                        company: COMPANY,
                        records: [],
                        named: [],
                        entries: [],
                        steps: [],
                        customers: [],
                      },
                      none,
                      undefined,
                      [],
                      undefined,
                      [],
                      both,
                    ),
              );
              const listed = endOf(list);
              await untilItWaits(anyoneWaits(w.pool), list);
              const handed = outcome(y.handOver(birk.unit.line, step));
              await untilTheyWait(w.pool, 2);
              await holder.query('COMMIT');
              // One that was ended lets go too, or the other waits for ever.
              const done = await listed;
              await (done === 'done' ? writer.commit() : writer.undo());
              assert.deepEqual([done, await handed], ['done', 'succeeded']);
            },
          );
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
          await endWriters();
        }
        await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
        assert.equal(await deadlocks(w), before);
      };
      try {
        await t.test('a list without followers', async () => {
          await crossing('plain', 'start');
          assert.equal((await y.live(birk.unit.line, SLOT))?.state, 'inUse');
        });
        await t.test('a list with followers', async () => {
          // Handed over by now, also where the one above was ended.
          if ((await y.live(birk.unit.line, SLOT))?.state !== 'inUse')
            assert.equal(
              await outcome(y.handOver(birk.unit.line, 'start')),
              'succeeded',
            );
          await crossing('followed', 'return');
          assert.equal(await y.live(birk.unit.line, SLOT), undefined);
          assert.equal(await w.state(UNIT, birk.unit.line), 'agreed');
        });
      } finally {
        await runtime.end();
      }
    }),
);
