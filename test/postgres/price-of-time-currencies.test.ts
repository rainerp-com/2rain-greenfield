// postgres-suite: postgres-863 (estimate 150 s)
/**
 * OUTSIDE-1 on PostgreSQL: prices of the time in two currencies are told each by
 * itself and never added, between the parts of a record and within one.
 *
 * Orders, pumps and hoses are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FROM,
  GOODS,
  goods,
  hoseOf,
  ordersOf,
  priceBeside,
  THREE,
} from '../helpers/price-of-time-orders.js';
import {
  askedPrice,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  NO_STOCK_STEPS,
  ORDER,
  orderDates,
  price,
  RULE,
  severalUnits,
  UNIT,
} from '../helpers/several-units.js';

const BORDER = 'Border fee';
const TRANSPORT = 'Transport';
const PACKING = 'Packing';

test(
  'OUTSIDE-1: prices of the time in two currencies',
  { timeout: 1_200_000 },
  async (t) => {
    await withProofWorld(
      'price-of-time-currencies',
      [],
      async (w) => {
        const s = await severalUnits(w);
        await w.clock('2027-05-20T09:00');
        const one = await ordersOf(w, s)('Alder');
        const unit = await one.unit(FROM, THREE);
        await one.move('agree');
        await unit.move('agree');
        await w.publish(UNIT, unit.line, RULE, {
          day: '90',
          week: '500',
          fourWeek: '1500',
        });
        const usd = { currency: 'USD' };
        await w.publish(ORDER, one.id, BORDER, { price: '15' }, usd);
        const ask = async () =>
          told(
            await askedPrice(w.app.runtime, ORDER, {
              recordId: one.id,
              revision: await w.revision(ORDER, one.id),
            }),
          );

        await t.test('of two parts: each by itself, and no total', async () => {
          const asked = await ask();
          assert.equal(totalOf(asked), null, 'two currencies are added');
          assert.match(asked.said[0]!, /prices in two currencies/u);
          assert.deepEqual(partsOf(asked).sort(), [
            'Unit 1: CAD 270.00',
            'itself: USD 15.00',
          ]);
        });
        await t.test('of one part: no amount of that part', async () => {
          const hose = await hoseOf(w, one.id);
          await w.publish(GOODS, hose, TRANSPORT, { price: '40' }, usd);
          await w.publish(GOODS, hose, PACKING, { price: '7' });
          const asked = await ask();
          assert.equal(totalOf(asked), null, 'two currencies are added');
          assert.ok(
            partsOf(asked).includes(
              'Hose: Its price rules use two currencies.',
            ),
            partsOf(asked).join('\n'),
          );
        });
      },
      [
        ...NO_STOCK_STEPS,
        orderDates,
        price,
        goods,
        priceBeside(ORDER, BORDER, 'USD'),
        priceBeside(GOODS, TRANSPORT, 'USD'),
        priceBeside(GOODS, PACKING, 'CAD'),
      ],
    );
  },
);
