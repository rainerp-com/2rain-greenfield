// postgres-suite: postgres-673 (estimate 300 s)
/**
 * BATCH-276, LOST-UNIT-2 beside RHYTHM-CUSTOMER-1, SHOP-RESULT-1A and 2, and
 * SELL-HOME-1. 100.00 a day and 400.00 a week, 25.00 for the delivery; a unit
 * costs 11,300.00 to replace and stands at 9,400.00 in the books. By hand, for
 * an order billed every 7 days that went out 16 days ago at 09:00:
 *
 * | the first two weeks, billed                          |    800.00 |
 * | lost yesterday, charged until its 24:00: 2 days, the  |           |
 * |   delivery and the unit: 200.00 + 25.00 + 11,300.00   | 11,525.00 |
 * | the loss taken back: that invoice is void             |    800.00 |
 * | back today: what its twin pays that was never lost    |           |
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { op } from '../helpers/booking-edges-world.js';
import { shopsInBooks } from '../helpers/goods-marks-world.js';
import { LOST_MONEY_STEPS, SHOP } from '../helpers/lost-beside-steps.js';
import { lostWorld } from '../helpers/lost-unit-world.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { BILLED } from '../helpers/rhythm-hires.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const ORDER = TYPES.rental;
const NS = 'northstar.app:';

test(
  'a loss between two bills of a rhythm, by shop, and the unit sold afterwards',
  { timeout: 1_200_000 },
  async (t) => {
    const w = await lostWorld('batch-276-lost-money', {
      steps: LOST_MONEY_STEPS,
      daily: true,
    });
    t.after(() => w.admin.end());
    // A list that every company shares: made without one.
    const north = randomUUID();
    await w.world.invoke(`${SHOP}_create`, {
      recordId: north,
      values: { [`${NS}field.${SHOP}_name`]: 'North' },
      relations: {},
    });
    /** The order is North's. A page would choose it when the order is made. */
    const ofNorth = async (order: string) => {
      const column = physicalNameFor(
        'column',
        `${NS}relation.${ORDER}_shop/target-record-id`,
      );
      await w.admin.query(
        `UPDATE ${await w.table(ORDER)} SET "${column}"=$2 WHERE record_id=$1`,
        [order, north],
      );
    };
    const byShop = () => shopsInBooks(w.admin, { North: north });
    /** What stands for the time and the delivery of an order, in cents. */
    const charged = async (order: string) =>
      (
        await w.admin.query<{ cents: string }>(
          `SELECT l.cents::text FROM platform.billing_charge_lines l
             JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
             JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
            WHERE s.service_record=$1 AND i.released_at IS NULL
            ORDER BY l.cents`,
          [order],
        )
      ).rows.map(({ cents }) => Number(cents));
    /** Generate, and issue what it drafted: the next period waits for that. */
    const billed = async (order: string) => {
      const known = new Set((await w.bills()).map(({ id }) => id));
      await w.generate(order);
      const drafted = await w.bills(known);
      for (const { id } of drafted) {
        await w.date(id);
        await w.post(TYPES.invoice, id);
      }
      return drafted.length;
    };

    await w.receive(['9400']);
    const [lost, twin] = [await w.unit('M-1'), await w.unit('M-2')];
    const orders: string[] = [];
    for (const [name, unit] of [
      ['Order 1', lost],
      ['Order 2', twin],
    ] as const) {
      const order = await w.out(
        name,
        unit,
        16,
        5,
        'CAD',
        undefined,
        '09:00',
        { [BILLED.days]: '7' },
        ofNorth,
      );
      orders.push(order);
    }
    const [one, two] = orders as [string, string];

    await t.test(
      'two weeks are billed by the rhythm: 400.00 twice',
      async () => {
        for (const order of [one, two]) {
          assert.equal(await billed(order), 1);
          assert.deepEqual(await charged(order), [40000]);
          assert.equal(await billed(order), 1);
          assert.deepEqual(await charged(order), [40000, 40000]);
        }
        // A drafted invoice names no shop, so its income is told as not marked.
        assert.deepEqual(await byShop(), { '-': -160000 });
      },
    );

    await t.test(
      'lost: 11,525.00 on one bill, and its 9,400.00 stand with North',
      async () => {
        const known = new Set((await w.bills()).map(({ id }) => id));
        await w.report(one, w.day(-1));
        const bills = await w.bills(known);
        assert.equal(bills.length, 1);
        assert.deepEqual(
          bills[0]!.lines.map(({ amount }) => Number(amount)),
          [11300, 200, 25],
        );
        assert.deepEqual(await charged(one), [2500, 20000, 40000, 40000]);
        assert.deepEqual(await byShop(), {
          North: 940000,
          '-': -160000 - 1152500,
        });
        assert.notEqual(
          await refusal(
            w.world.invoke(op(`${TYPES.unit}_action_sell`).split('.').at(-1)!, {
              recordId: lost,
              expectedRevision: await w.revision(TYPES.unit, lost),
            }),
          ),
          'done',
          'a lost unit was sold',
        );
      },
    );

    await t.test('taken back: the books are as before the loss', async () => {
      await w.undo(one);
      assert.deepEqual(await charged(one), [40000, 40000]);
      assert.deepEqual(await byShop(), { '-': -160000 });
      const sold = await refusal(w.move(TYPES.unit, lost, 'sell'));
      assert.match(sold, /M-1 is not free: /u, 'it is out again');
    });

    await t.test(
      'back today, both are billed to the end: the same, no day twice',
      async () => {
        for (const order of [one, two]) {
          await w.moveUnit(order, 'return');
          await billed(order);
        }
        const [mine, its] = [await charged(one), await charged(two)];
        assert.deepEqual(mine, its, 'the loss changed what the time costs');
        assert.deepEqual(mine.slice(-2), [40000, 40000]);
        assert.equal(mine.filter((cents) => cents === 2500).length, 1);
        const known = mine.length;
        await billed(one).catch(() => undefined);
        assert.equal((await charged(one)).length, known);
      },
    );

    await t.test('free again, the unit is sold', async () => {
      const stock = await w.stock();
      await w.move(TYPES.unit, lost, 'sell');
      assert.equal(await w.state(TYPES.unit, lost), 'sold');
      assert.deepEqual(await w.stock(), stock, 'a sale moves no stock itself');
      assert.deepEqual(await w.stock(), { home: 10, out: 0 });
    });
  },
);
