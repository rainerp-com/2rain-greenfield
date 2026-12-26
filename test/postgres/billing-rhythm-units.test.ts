// postgres-suite: postgres-612 (estimate 400 s)
/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL: the units of one order, and the daily run.
 * Each unit is billed as it says itself, else as its order, else as the
 * customer: 90.00 a day, 630.00 a week, 2,520.00 for 28 days.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { draftPriceRule } from '../../packages/customization/src/index.js';
import { preparing } from '../helpers/prepared-bills.js';
import { withProofWorld, type Json } from '../helpers/proof-world.js';
import { historyOnTheClock, says } from '../helpers/rhythm-hires.js';
import {
  openOrders,
  OPEN_STEPS,
  ORDER,
  priceOf,
  UNIT,
} from '../helpers/several-units.js';

const STEPS = [
  ...OPEN_STEPS.slice(0, -1),
  {
    name: 'The price rule of a unit follows the customer',
    draft: (authored: Json) =>
      draftPriceRule(
        authored,
        priceOf({ schedule: 'days28', prepared: true, rhythm: {} }),
      ),
  },
];
const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];

test('one order, one rhythm', { timeout: 1_200_000 }, async (t) => {
  await withProofWorld('billing-rhythm-units', STEPS, async (w) => {
    const s = await openOrders(w);
    await historyOnTheClock(w);
    await w.clock('2027-05-01T09:00');
    await says(w, 'party', s.alder, { day: 31 });
    let priced = false;
    const out = async (units: number) => {
      await w.clock('2027-05-20T09:00');
      const o = await s.ordered(
        ...Array.from({ length: units }, () => [START, END] as const),
      );
      if (!priced) await s.prices(o.units[0]!.line);
      priced = true;
      await w.clock(START);
      for (const unit of o.units) await unit.out();
      return o;
    };
    const cents = (o: Awaited<ReturnType<typeof out>>) =>
      Promise.all(o.units.map((unit) => s.cents(unit.line)));

    await t.test('two units by the month, on one draft each time', async () => {
      const o = await out(2);
      await w.clock('2027-06-29T00:00');
      assert.equal(await s.generate(o.id), 'succeeded');
      assert.deepEqual(await cents(o), [[], []]);
      await w.clock('2027-07-01T00:00');
      assert.equal(await s.generate(o.id), 'succeeded');
      assert.deepEqual(await cents(o), [['270000'], ['270000']]);
      assert.equal(
        (await s.invoicesOf(...o.units.map((unit) => unit.line))).length,
        1,
      );
      // The order says otherwise while that is a draft: it is made again.
      await says(w, ORDER, o.id, { days: 28 });
      assert.equal(await s.generate(o.id), 'succeeded');
      assert.deepEqual(await cents(o), [['252000'], ['252000']]);
    });

    await t.test(
      'the order says otherwise, and one unit otherwise still',
      async () => {
        const o = await out(2);
        await says(w, ORDER, o.id, { days: 28 });
        await says(w, UNIT, o.units[1]!.line, { days: 7 });
        await w.clock('2027-06-08T00:00');
        assert.equal(await s.generate(o.id), 'succeeded');
        assert.deepEqual(await cents(o), [[], ['63000']]);
        // One press bills one period of each: three more weeks of the second.
        await w.clock('2027-06-29T00:00');
        for (let press = 0; press < 3; press++)
          assert.equal(await s.generate(o.id), 'succeeded');
        const now = await cents(o);
        assert.deepEqual(now[0], ['252000']);
        assert.equal(
          now[1]!.reduce((sum, one) => sum + Number(one), 0),
          252000,
        );
      },
    );

    await t.test('the daily run asks the same', async () => {
      const o = await out(1);
      const p = await preparing(w);
      try {
        const { scheduleId } = await p.setUp(await p.owner(), ORDER);
        await w.clock('2027-06-29T12:00');
        await p.run(scheduleId);
        assert.deepEqual(await cents(o), [[]]);
        await w.clock('2027-07-01T12:00');
        await p.run(scheduleId);
        assert.deepEqual(
          await cents(o),
          [['270000']],
          JSON.stringify(await p.itemsOf(scheduleId, o.id)),
        );
      } finally {
        await p.close();
      }
    });
  });
});
