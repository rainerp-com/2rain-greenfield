// postgres-suite: postgres-558 (estimate 200 s)
/**
 * BATCH-274: a unit that is taken off its order (SEVERAL-UNITS-1) and the
 * collection that follows it (RECORD-FOLLOWS-1). The page says both before one
 * yes: 270.00 comes off the draft and the collection is called off. A
 * collection that has left keeps the unit on the order.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { COLLECTION, collectionSteps } from '../helpers/line-follower-steps.js';
import { pressFollowed } from '../helpers/press-followed.js';
import { later } from '../helpers/proof-hire-price.js';
import { field } from '../helpers/proof-names.js';
import { N, withProofWorld } from '../helpers/proof-world.js';
import {
  OPEN_STEPS,
  ORDER,
  UNIT,
  openOrders,
} from '../helpers/several-units.js';
import {
  endWriters,
  openWriter,
  untilItWaits,
} from '../helpers/two-connections.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const START = '2027-06-01T09:00';

test('a unit leaves its order', { timeout: 1_200_000 }, (t) =>
  withProofWorld(
    'batch-274-line-leaves',
    [...OPEN_STEPS, ...collectionSteps],
    async (w) => {
      const s = await openOrders(w);
      const { runtime } = w.app;
      const post = async (url: URL, values: Record<string, string>) => {
        const answer = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { ...MANAGER.headers, origin: url.origin },
          body: new URLSearchParams(values),
        });
        return { status: answer.status, html: await answer.text() };
      };
      const plain = (html: string) =>
        html.replace(/<[^>]+>|\s+/gu, ' ').replace(/\s+/gu, ' ');
      /** Save on the unit's page, with the yes to what follows. */
      const stops = async (line: string, day: string) =>
        pressFollowed(w.world.runtime, `${N}operation.${UNIT}_update`, {
          ...(await w.onRecord(UNIT, line)),
          patch: { [field(`${UNIT}_stops_on`)]: day },
        } as never);
      /** The collections of a unit, as they are stored. */
      const collections = async (line: string) => {
        const [first] = await w.world.list(`${N}query.${COLLECTION}_list`);
        if (!first) return [];
        const { rows } = await w.pool.query<{ row: Record<string, unknown> }>(
          `SELECT to_jsonb(f) AS row FROM ${await tableOf(w.pool, first.recordId)} f WHERE to_jsonb(f)::text LIKE '%' || $1 || '%'`,
          [line],
        );
        return rows.map(({ row }) => ({
          recordId: String(row.record_id),
          stage: Object.values(row)
            .map(String)
            .find((v) => v.includes(':state.'))!
            .split(`${COLLECTION}_`)[1],
        }));
      };
      const stageOf = async (line: string) =>
        (await collections(line)).map(({ stage }) => stage);
      /** “Remove” on the page of the unit: what it says before the yes. */
      const remove = async (line: string) => {
        const url = w.urlOf(UNIT, line);
        const asked = await post(url, {
          operationId: `${N}operation.${UNIT}_archive`,
          recordId: line,
          idempotencyKey: randomUUID(),
          expectedRevision: String(await w.revision(UNIT, line)),
        });
        // The page has other forms; the one with the grant is the yes.
        const form =
          asked.html
            .split('<form')
            .find((one) => one.includes('name="confirmationGrant"')) ?? '';
        const fields = Object.fromEntries(
          [
            ...form.matchAll(
              /<input type="hidden" name="([^"]+)" value="([^"]*)"/gu,
            ),
          ].map(([, name, value]) => [
            name!,
            value!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
          ]),
        );
        return {
          said: plain(asked.html),
          yes: () => post(url, fields),
        };
      };
      await w.clock('2027-05-31T09:00');
      const priced = await s.order(s.alder, 'Prices');
      await s.prices((await priced.unit(START, later(START, 1))).line);
      /** Two units, 270.00 and 450.00 on one draft, each with a collection. */
      const drafted = async (start: string) => {
        await w.clock(later(start, -1));
        const o = await s.ordered(
          [start, later(start, 3)],
          [start, later(start, 5)],
        );
        const [a, b] = o.units.map(({ line }) => line) as [string, string];
        await w.clock(start);
        for (const unit of o.units) await unit.out();
        await w.clock(later(start, 3));
        await o.units[0]!.back();
        await w.clock(later(start, 5));
        await o.units[1]!.back();
        await stops(a, later(start, 3).slice(0, 10));
        await stops(b, later(start, 5).slice(0, 10));
        assert.equal(await s.generate(o.id), 'succeeded');
        assert.deepEqual(
          [await s.cents(a), await s.cents(b)],
          [['27000'], ['45000']],
        );
        assert.deepEqual(
          [await stageOf(a), await stageOf(b)],
          [['planned'], ['planned']],
        );
        return { id: o.id, a, b };
      };

      await t.test(
        'one yes: 270.00 comes off the draft and the collection is called off',
        async () => {
          const { a, b } = await drafted(START);
          const { said, yes } = await remove(a);
          assert.match(said, /CAD 270\.00\. That charge is taken off/u);
          assert.match(said, /Collections .* is called off/u);
          assert.deepEqual(
            [await s.cents(a), await stageOf(a)],
            [['27000'], ['planned']],
            'something was done before the yes',
          );
          const done = await yes();
          assert.ok(done.status < 400, plain(done.html).slice(0, 900));
          assert.deepEqual(
            [await s.cents(a), await stageOf(a)],
            [[], ['not_needed']],
          );
          assert.deepEqual(
            [await s.cents(b), await stageOf(b)],
            [['45000'], ['planned']],
          );
        },
      );
      await t.test(
        'a collection that has left: the unit stays, and so does its charge',
        async () => {
          const { a } = await drafted('2027-07-01T09:00');
          const [job] = await collections(a);
          await w.move(COLLECTION, job!.recordId, 'leave');
          const { said } = await remove(a);
          assert.match(
            said,
            /is started already, so it stays as it is.* is not removed\. Nothing was saved\./u,
          );
          assert.deepEqual(
            [await s.cents(a), await stageOf(a)],
            [['27000'], ['under_way']],
          );
        },
      );
      await t.test(
        'beside Generate, which holds the order and then its lines: the removal waits and holds none of them',
        async () => {
          const { id, a } = await drafted('2027-08-03T09:00');
          const { yes } = await remove(a);
          const context = await runtime.entry.run(MANAGER, (view) =>
            Promise.resolve(trustedContextForRequestRuntimeView(view)),
          );
          const { host, port, database } = w.pool.options;
          const login = new pg.Pool({
            host,
            port,
            database,
            user: 'north_star_runtime',
            max: 3,
          } as pg.PoolConfig);
          try {
            const g = await openWriter(login, w.pool, context);
            await g.step((c) =>
              c.query(
                'SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)',
                [
                  COMPANY,
                  `${N}entity.${ORDER}`,
                  id,
                  `${N}operation.${ORDER}_billing_generate`,
                ],
              ),
            );
            const gone = yes();
            await untilItWaits(
              async () =>
                (
                  await w.pool.query(
                    `SELECT 1 FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0`,
                  )
                ).rowCount! > 0,
              gone,
            );
            // The line and the order are free: Generate takes them next.
            for (const record of [a, id])
              assert.equal(await freeRow(w.pool, record), true);
            await g.commit();
            const done = await gone;
            assert.ok(done.status < 400, plain(done.html).slice(0, 900));
            assert.deepEqual(await stageOf(a), ['not_needed']);
          } finally {
            await endWriters();
            await login.end();
          }
        },
      );
    },
  ),
);

async function tableOf(pool: pg.Pool, id: string): Promise<string> {
  const { rows } = await pool.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND column_name='record_id'`,
  );
  for (const { name } of rows) {
    const table = `north_star_module."${name}"`;
    if (
      (await pool.query(`SELECT FROM ${table} WHERE record_id=$1`, [id]))
        .rowCount
    )
      return table;
  }
  throw new Error('no table holds the record');
}
/** Whether nobody holds this record's row for a change. */
const freeRow = async (pool: pg.Pool, id: string): Promise<boolean> =>
  (
    await pool.query(
      `SELECT FROM ${await tableOf(pool, id)} WHERE record_id=$1 FOR SHARE SKIP LOCKED`,
      [id],
    )
  ).rowCount === 1;
