// postgres-suite: postgres-inventory
/**
 * LOT-SERIAL-2: lot and serial numbers on the built-in purchase and sale, over
 * the application's own pages: received (several numbers on one order line),
 * sent back to the supplier, reserved, shipped and corrected.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { trackedStockWorld, words } from '../helpers/tracked-stock-world.js';

test('LOT-SERIAL-2 trade', { timeout: 600_000 }, async (t) => {
  await withOrderEntryFixture(async (f) => {
    const w = await trackedStockWorld(f);
    const drill = await w.item('unit', 'Drill');
    const paint = await w.item('batch', 'Paint');
    const plain = await w.item('none', 'Rag');
    const order = await w.buy([
      [drill, '5', '40'],
      [paint, '20', '3'],
      [plain, '10', '1'],
    ]);
    const [drills, paints, plains] = order.lines as [string, string, string];
    const receipt = (fill: Record<string, string>) =>
      w.task(w.purchasePage(order.orderId), 'receive_lines_known', {
        receive_lines_location: f.location,
        receive_lines_currency: 'CAD',
        [`receive_lines_quantity@${drills}`]: '5',
        [`receive_lines_cost@${drills}`]: '40',
        [`receive_lines_quantity@${paints}`]: '20',
        [`receive_lines_cost@${paints}`]: '3',
        [`receive_lines_quantity@${plains}`]: '10',
        [`receive_lines_cost@${plains}`]: '1',
        ...fill,
      });

    await t.test(
      'LOT-SERIAL-2 receive: a followed line without its numbers is not received',
      async () => {
        const without = await receipt({});
        assert.match(words(without.review), /serial number of each piece/u);
        assert.match(words(without.review), /Give the lot number/u);
        const short = await receipt({
          [`receive_lines_numbers@${drills}`]: 'D-1\nD-2',
          [`receive_lines_numbers@${paints}`]: 'P-7',
        });
        assert.match(
          words(short.review),
          /add up to 2, and the quantity is 5/u,
        );
        assert.deepEqual(await w.stock(drill), {});
      },
    );

    await t.test(
      'LOT-SERIAL-2 receive: several numbers on one line are several rows that add up',
      async () => {
        const run = await receipt({
          [`receive_lines_numbers@${drills}`]: 'D-1\nD-2\nD-3\nd-4\nD-5',
          [`receive_lines_numbers@${paints}`]: 'P-7 = 12\nP-8 = 8',
        });
        assert.match(words(run.review), /P-7/u);
        const done = await run.confirm();
        assert.deepEqual(
          await w.stock(drill),
          { 'D-1': '1', 'D-2': '1', 'D-3': '1', 'D-4': '1', 'D-5': '1' },
          words(done).slice(0, 800),
        );
        assert.deepEqual(await w.stock(paint), { 'P-7': '12', 'P-8': '8' });
        assert.deepEqual(await w.stock(plain), { '-': '10' });
      },
    );
  });
});
