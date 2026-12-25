/**
 * SEVERAL-UNITS-1, slices 2a and 2b on PostgreSQL: two people at one order, the
 * daily run, and a deposit of the order beside the charges of its units.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { preparing } from './prepared-bills.js';
import { later } from './proof-hire-price.js';
import { when, type ProofWorld } from './proof-world.js';
import { INVOICE, ORDER, deposit, type openOrders } from './several-units.js';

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
}
