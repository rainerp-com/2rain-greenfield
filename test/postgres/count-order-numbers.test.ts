// postgres-suite: postgres-14 (estimate 90 s)
/**
 * COUNT-ORDER-1 with lots, serial numbers and units that are booked by name: a
 * later count speaks for its own number alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withBookedNumbers } from '../helpers/booked-number-world.js';
import { countBooks } from '../helpers/count-books-world.js';
import { countOrder } from '../helpers/count-order-world.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';

const LATER = 'INVENTORY_COUNTED_LATER';

test('COUNT-ORDER-1 numbers', { timeout: 900_000 }, async (t) =>
  withBookedNumbers('count-order-numbers', async (w) => {
    const c = await countBooks(
      {
        world: w.world,
        runtime: w.line.app.runtime,
        manager: MANAGER,
        ns: NS,
        location: w.yard,
        pool: w.pool,
      },
      null as never,
    );
    const o = countOrder(w.pool, await governedStorageTarget(), c, w.yard);

    await t.test('lots: the same lot once, another lot beside it', async () => {
      const item = await w.pages.item('batch', 'Paint');
      for (const number of ['L-1', 'L-2'])
        await o.adjust(item, '20', { number });
      const old = await o.pair(
        [{ item, physical: '19', number: 'L-1' }],
        // The same lot, typed another way.
        [{ item, physical: '19', number: ' l-1 ' }],
      );
      const beside = await c.reviewed([
        { item, physical: '18', number: 'L-2' },
      ]);
      assert.equal((await o.outcome(old.tuesday)).code, 'posted');
      const refused = await o.outcome(old.monday);
      assert.equal(refused.code, LATER);
      assert.match(refused.words, /line 1, Paint.* number L-1, by count/u);
      assert.equal((await o.outcome(beside)).code, 'posted');
      assert.deepEqual(
        [
          await o.onHand(item, w.yard, 'L-1'),
          await o.onHand(item, w.yard, 'L-2'),
        ],
        ['19', '18'],
      );
    });

    await t.test('a lot counted earlier than another lot posts', async () => {
      const item = await w.pages.item('batch', 'Glue');
      for (const number of ['G-1', 'G-2'])
        await o.adjust(item, '20', { number });
      const { monday, tuesday } = await o.pair(
        [{ item, physical: '19', number: 'G-1' }],
        [{ item, physical: '19', number: 'G-2' }],
      );
      assert.equal((await o.outcome(tuesday)).code, 'posted');
      assert.equal((await o.outcome(monday)).code, 'posted');
      assert.equal(await o.onHand(item), '38');
    });

    await t.test('serials: gone once, found once', async () => {
      const item = await w.pages.item('unit', 'Drill');
      await o.adjust(item, '1', { number: 'S-1' });
      const gone = await o.pair([{ item, physical: '0', number: 'S-1' }]);
      assert.equal((await o.outcome(gone.tuesday)).code, 'posted');
      assert.equal((await o.outcome(gone.monday)).code, LATER);
      assert.equal(await o.onHand(item), '0');
      const found = await o.pair([{ item, physical: '1', number: 'S-2' }]);
      assert.equal((await o.outcome(found.tuesday)).code, 'posted');
      assert.equal((await o.outcome(found.monday)).code, LATER);
      assert.equal(await o.onHand(item), '1');
    });

    await t.test('a unit that is booked by its name', async () => {
      const item = await w.pages.item('unit', 'Lift');
      await o.adjust(item, '1', { number: 'U-1' });
      const unit = await w.tool('U-1', item);
      const gone = await o.pair([{ item, physical: '0', number: 'U-1' }]);
      assert.equal((await o.outcome(gone.tuesday)).code, 'posted');
      assert.equal((await o.outcome(gone.monday)).code, LATER);
      assert.equal(await o.onHand(item), '0');
      // Found again and counted again: it can be booked.
      await o.post(await c.reviewed([{ item, physical: '1', number: 'U-1' }]));
      await w.book(unit, 'Smith');
      assert.equal(await o.onHand(item), '1');
    });
  }),
);
