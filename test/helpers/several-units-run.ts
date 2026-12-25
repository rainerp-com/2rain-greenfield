/**
 * SEVERAL-UNITS-1, slices 2a and 2b on PostgreSQL: two people at one order, the
 * daily run, and a deposit of the order beside the charges of its units.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import pg from 'pg';

import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { preparing } from './prepared-bills.js';
import { later } from './proof-hire-price.js';
import { when, type ProofWorld } from './proof-world.js';
import {
  GENERATE,
  INVOICE,
  ORDER,
  deposit,
  type openOrders,
} from './several-units.js';
import {
  anyoneWaits,
  endWriters,
  holdRecord,
  openWriter,
  untilItWaits,
} from './two-connections.js';

export async function unitRun(
  t: TestContext,
  w: ProofWorld,
  orders: Awaited<ReturnType<typeof openOrders>>,
): Promise<void> {
  const { ordered, cents, invoicesOf, generate } = orders;
  await t.test('two people press at once: one draft of 720.00', async () => {
    const start = '2027-07-01T09:00';
    await w.clock('2027-06-30T09:00');
    const o = await ordered([start, later(start, 3)], [start, later(start, 5)]);
    await w.clock(start);
    for (const unit of o.units) await unit.out();
    await w.clock(later(start, 3));
    await o.units[0]!.back();
    await w.clock(later(start, 5));
    await o.units[1]!.back();
    assert.deepEqual(
      await Promise.all([generate(o.id), generate(o.id), generate(o.id)]),
      ['succeeded', 'succeeded', 'succeeded'],
    );
    const lines = o.units.map((unit) => unit.line);
    assert.deepEqual(
      [await cents(lines[0]!), await cents(lines[1]!)],
      [['27000'], ['45000']],
    );
    assert.equal((await invoicesOf(...lines)).length, 1);
  });

  await t.test(
    'the daily run: one draft for each day a period ends',
    async () => {
      const start = '2027-09-01T09:00';
      await w.clock('2027-08-31T09:00');
      const o = await ordered(
        [start, later(start, 80)],
        ['2027-09-01T09:10', later(start, 80)],
        ['2027-09-03T09:00', later(start, 80)],
      );
      for (const [k, at] of [
        start,
        '2027-09-01T09:10',
        '2027-09-03T09:00',
      ].entries()) {
        await w.clock(at);
        await o.units[k]!.out();
      }
      const p = await preparing(w);
      try {
        const { scheduleId } = await p.setUp(await p.owner(), ORDER);
        await w.clock(later('2027-09-01T09:05', 28));
        await p.run(scheduleId);
        const [x, y, z] = o.units.map((unit) => unit.line) as [
          string,
          string,
          string,
        ];
        assert.deepEqual(
          [(await cents(x)).length, (await cents(y)).length],
          [1, 0],
        );
        // Ten minutes later the second one is due too: on the draft of that day.
        await w.clock(later('2027-09-01T12:00', 31));
        await p.run(scheduleId);
        assert.deepEqual(
          [await cents(x), await cents(y), await cents(z)],
          [['252000'], ['252000'], ['252000']],
        );
        assert.deepEqual(
          [(await invoicesOf(x, y)).length, (await invoicesOf(x, y, z)).length],
          [1, 2],
          JSON.stringify(await p.itemsOf(scheduleId, o.id)),
        );
        // The second period, and two people who issue both drafts at once.
        await w.clock(later('2027-09-01T12:00', 56));
        await p.run(scheduleId);
        const both = await invoicesOf(x, y);
        assert.equal(both.length, 2);
        assert.deepEqual(
          await Promise.all(
            both.map((id) =>
              w.issue(INVOICE, id, later(start, 56).slice(0, 10)),
            ),
          ),
          ['succeeded', 'succeeded'],
        );
      } finally {
        await p.close();
      }
    },
  );

  const { host, port, database } = w.pool.options;
  const runtime = new pg.Pool({
    host,
    port,
    database,
    user: 'north_star_runtime',
    max: 4,
  } as pg.PoolConfig);
  const { context, release } = await w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      Promise.resolve({
        context: trustedContextForRequestRuntimeView(view),
        release: view.release.releaseId,
      }),
  );
  await t.test(
    'a unit that comes back while its order is billed: nothing is drafted from what was read before',
    async () => {
      const start = '2027-11-01T09:00';
      await w.clock('2027-10-31T09:00');
      const o = await ordered(
        [start, later(start, 60)],
        [start, later(start, 60)],
      );
      const lines = o.units.map((unit) => unit.line);
      await w.clock(start);
      for (const unit of o.units) await unit.out();
      await w.clock(later(start, 1));
      await o.units[0]!.back();
      assert.equal(await generate(o.id), 'succeeded');
      const [draft] = await invoicesOf(...lines);
      await w.clock(later(start, 29));
      const { rows } = await w.pool.query<{ name: string }>(
        `SELECT DISTINCT table_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND column_name='record_id'`,
      );
      let table = '';
      for (const { name } of rows)
        if (
          (
            await w.pool.query(
              `SELECT FROM north_star_module."${name}" WHERE record_id=$1`,
              [draft],
            )
          ).rowCount
        )
          table = name;
      // Generate has read every use when it asks for the draft that stands.
      const holds = await openWriter(runtime, w.pool, context);
      try {
        await holds.step((c) => holdRecord(c, table, draft!, 'FOR UPDATE'));
        const press = generate(o.id);
        await untilItWaits(anyoneWaits(w.pool), press);
        await o.units[1]!.back();
        await holds.undo();
        assert.match(await press, /changed/iu);
      } finally {
        await endWriters();
      }
      assert.deepEqual(await Promise.all(lines.map(cents)), [['9000'], []]);
      assert.equal(await generate(o.id), 'succeeded');
      assert.deepEqual(await cents(lines[0]!), ['9000']);
      assert.equal((await cents(lines[1]!)).length, 1);
    },
  );
  await t.test(
    'which units were out is told only to whoever may see the prices, in that company',
    async () => {
      const o = await ordered(['2027-12-02T09:00', '2027-12-05T09:00']);
      const p = await preparing(w);
      const read = (as: typeof context, company: string = COMPANY) =>
        withTrustedRequestTransaction(runtime, as, (client) =>
          client.query(
            'SELECT * FROM platform.billing_used_units($1,$2,$3,$4)',
            [release, company, GENERATE, [o.units[0]!.line]],
          ),
        ).then(
          ({ rowCount }) => rowCount,
          (error: unknown) => (error as { code?: string }).code,
        );
      try {
        await w.clock('2027-12-02T09:00');
        await o.units[0]!.out();
        assert.equal(await read(context), 1);
        const nobody = await p.stranger();
        assert.equal(await read(nobody.context), '42501');
        const other = '00000000-0000-4000-8000-0000000000b2';
        assert.notEqual(await read(context, other), 1);
      } finally {
        await p.close();
      }
    },
  );

  await t.test(
    'every press takes the row of the order first, so the second finds the draft of the first',
    async () => {
      const start = '2027-12-12T09:00';
      await w.clock('2027-12-11T09:00');
      const o = await ordered([start, later(start, 1)]);
      await w.clock(start);
      await o.units[0]!.out();
      await w.clock(later(start, 1));
      await o.units[0]!.back();
      const other = await openWriter(runtime, w.pool, context);
      try {
        await other.step((c) =>
          c.query('SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)', [
            COMPANY,
            `northstar.app:entity.${ORDER}`,
            o.id,
            GENERATE,
          ]),
        );
        const press = generate(o.id);
        await untilItWaits(anyoneWaits(w.pool), press);
        await other.undo();
        assert.equal(await press, 'succeeded');
      } finally {
        await endWriters();
      }
    },
  );

  await t.test('a deposit of the order stands on the same draft', async () => {
    await w.ship([deposit]);
    const start = '2028-01-01T09:00';
    await w.clock('2027-12-31T09:00');
    const o = await ordered([start, later(start, 3)], [start, later(start, 5)]);
    await w.edit(ORDER, o.id, {
      from: when(start),
      until: when(later(start, 5)),
    });
    await w.publish(ORDER, o.id, 'Deposit', { price: '200' });
    await w.clock(start);
    for (const unit of o.units) await unit.out();
    await w.clock(later(start, 3));
    await o.units[0]!.back();
    await w.clock(later(start, 5));
    await o.units[1]!.back();
    assert.equal(await generate(o.id), 'succeeded');
    const lines = [o.id, ...o.units.map((unit) => unit.line)];
    assert.deepEqual(await Promise.all(lines.map(cents)), [
      ['20000'],
      ['27000'],
      ['45000'],
    ]);
    assert.equal((await invoicesOf(...lines)).length, 1);
  });
  await runtime.end();
}
