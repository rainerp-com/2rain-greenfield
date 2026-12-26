// postgres-suite: postgres-158 (estimate 470 s)
/**
 * SEVERAL-UNITS-1 on PostgreSQL: one order with a line for each unit, in one
 * world: the units, their money, and the locks two writers of it take.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { refusal } from '../helpers/proof-hire-stock.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  ORDER,
  UNIT_STEPS,
  price,
  severalUnits,
} from '../helpers/several-units.js';
import { unitLocks } from '../helpers/several-units-locks.js';
import { unitMoney } from '../helpers/several-units-money.js';

test('one order, a unit on each line', { timeout: 900_000 }, async (t) => {
  await withProofWorld('several-units', [...UNIT_STEPS, price], async (w) => {
    const s = await severalUnits(w);
    const [p1, p2, p3] = s.pumps as [string, string, string];
    const alder = await w.party('Alder');
    const one = await s.order(alder);
    const a = await one.unit('2027-06-01T09:00', '2027-06-04T09:00');
    const b = await one.unit('2027-06-01T09:00', '2027-06-06T09:00');

    await t.test(
      'two units of one order are booked, each its own',
      async () => {
        await w.clock('2027-05-31T09:00');
        await one.move('agree');
        for (const [unit, pump] of [
          [a, p1],
          [b, p2],
        ] as const) {
          await unit.move('agree');
          await unit.hold(pump);
          await unit.confirm();
        }
        assert.equal(await s.pieces(), '3/0');
      },
    );
    await t.test('out together, one back early, the other stays', async () => {
      await w.clock('2027-06-01T09:00');
      await a.out();
      await b.out();
      assert.equal(await s.pieces(), '1/2');
      await w.clock('2027-06-04T09:00');
      await a.back();
      assert.equal(await s.pieces(), '2/1');
    });
    await t.test('the other is exchanged on its own line', async () => {
      await b.exchange(p3);
      assert.equal(await s.pieces(), '2/1');
    });
    await t.test('the order cannot close while one unit is out', async () => {
      assert.match(
        await refusal(one.move('close')),
        /MODULE_MOVE_BOOKINGS_OPEN .*open booking: Pump \(in use\)/u,
      );
      assert.equal(await w.state(ORDER, one.id), 'agreed');
      await w.clock('2027-06-06T09:00');
      await b.back();
      assert.equal(await s.pieces(), '3/0');
      await one.move('close');
      assert.equal(await w.state(ORDER, one.id), 'closed');
    });
    await t.test('the money of two units', (own) => unitMoney(own, w));
    await t.test('two writers of one order', (own) => unitLocks(own, w));
  });
});
