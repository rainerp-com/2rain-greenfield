// postgres-suite: postgres-784 (estimate 180 s)
/**
 * COUNT-ORDER-1 in a company that keeps its stock in the books: the piece that
 * is gone leaves the shelf and the account once, and the refusal names the
 * later count. The cents are this file's own arithmetic. The company is that of
 * BATCH-288: its own records, tax in the cost of goods, goods made with hours.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { togetherDesign } from '../helpers/batch-288-design.js';
import { countOwn } from '../helpers/count-own-world.js';
import { madeCostWorld } from '../helpers/made-cost-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const LATER = 'INVENTORY_COUNTED_LATER';
const STALE = 'INVENTORY_COUNT_EXPECTED_STALE';

test('COUNT-ORDER-1 in the books', { timeout: 900_000 }, async (t) =>
  withEphemeralPostgres(
    'count-order-books',
    async ({ connection, pool }) => {
      const w = await madeCostWorld(
        'count-order-books',
        connection,
        pool,
        togetherDesign(),
      );
      t.after(() => w.runtime.close());
      const { c, o } = await countOwn(w, pool);
      let made = 0;
      /** Twenty at 10.00 of a new item, and what the accounts change by. */
      const twenty = async () => {
        const item = await w.item(`COUNTED-${String((made += 1))}`);
        await w.shelf([[item, '20', '10']]);
        const before = await c.balances();
        const moved = async () => {
          await w.nothingApart();
          const now = await c.balances();
          return [
            now.stock - before.stock,
            now.differences - before.differences,
          ];
        };
        return { item, moved };
      };

      /** An item whose every lot, or every piece, has a number. */
      const tracked = async (mode: 'batch' | 'unit') => {
        const { rows } = await pool.query<{ t: string; e: string }>(
          'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
        );
        const at = { tenantId: rows[0]!.t, environmentId: rows[0]!.e };
        await switchStockTracking(
          pool,
          at,
          await seatStaffAccount(pool, at, 'staff-owner'),
          COMPANY,
        );
        const recordId = randomUUID();
        const item = 'northstar.app:field.item_';
        const done = await w.world.invoke('item_create', {
          recordId,
          relations: {},
          values: {
            [`${item}sku`]: `NO-${recordId.slice(0, 6)}`,
            [`${item}name`]: `Pump ${mode}`,
            [`${item}base_unit`]: 'EA',
            [`${item}tracking`]: `northstar.app:option.item_tracking_${mode}`,
          },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
      };

      /** So many of an item leave for a job, as its own button takes them. */
      const takes = async (item: string, quantity: string) => {
        const makes = await w.item(`MADE-${String((made += 1))}`);
        const { recordId } = await w.making('Uses it', makes, '1', [
          [item, quantity],
        ]);
        await w.take(recordId);
      };

      await t.test('Tuesday first: 10.00 leaves once', async () => {
        const { item, moved } = await twenty();
        const { monday, tuesday } = await o.pair([{ item, physical: '19' }]);
        assert.equal((await o.outcome(tuesday)).code, 'posted');
        assert.deepEqual(await c.entry(tuesday.recordId), [
          'stock.difference D stock_differences 1000',
          'stock.difference C inventory_asset 1000',
        ]);
        const refused = await o.outcome(monday);
        assert.equal(refused.code, LATER);
        assert.match(
          refused.words,
          new RegExp(`by count ${await o.numberOf(tuesday)} of `, 'u'),
        );
        const shown = await c.preview(monday);
        assert.ok(shown?.kind === 'refused');
        assert.equal(shown.message, refused.words);
        assert.deepEqual(await c.entry(monday.recordId), []);
        assert.equal(await o.onHand(item), '19');
        assert.deepEqual(await moved(), [-1000, 1000]);
      });

      await t.test('three counts, in every order', async () => {
        const found = ['19', '18', '18'];
        for (const order of [
          [0, 1, 2],
          [0, 2, 1],
          [1, 0, 2],
          [1, 2, 0],
          [2, 0, 1],
          [2, 1, 0],
        ]) {
          const { item, moved } = await twenty();
          const steps = [];
          for (const physical of found)
            steps.push(await c.reviewed([{ item, physical }]));
          const [first, ...others] = order as [number, number, number];
          assert.equal((await o.outcome(steps[first]!)).code, 'posted');
          for (const day of others)
            assert.equal(
              (await o.outcome(steps[day]!)).code,
              day < first ? LATER : STALE,
            );
          assert.equal(await o.onHand(item), found[first]);
          const gone = (20 - Number(found[first])) * 1000;
          assert.deepEqual(await moved(), [-gone, gone], order.join());
        }
      });

      await t.test('goods taken between Monday and Tuesday', async () => {
        const { item, moved } = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await w.take((await w.job('Takes', [[item, '4']])).recordId);
        const tuesday = await c.reviewed([{ item, physical: '15' }]);
        await o.post(tuesday);
        assert.equal((await o.outcome(monday)).code, LATER);
        assert.equal(await o.onHand(item), '15');
        // Four to cost of sales, one to stock differences.
        assert.deepEqual(await moved(), [-5000, 1000]);
      });

      await t.test('one line counted later: the others can post', async () => {
        const [one, two] = [await twenty(), await twenty()];
        const count = await c.counting([
          { item: one.item, physical: '19' },
          { item: two.item, physical: '19' },
        ]);
        const monday = await c.review(count);
        await o.post(await c.reviewed([{ item: two.item, physical: '19' }]));
        const refused = await o.outcome(monday);
        assert.equal(refused.code, LATER);
        assert.match(refused.words, /on line 1 was not booked either\./u);
        const back = await o.reopen(monday);
        await o.removeLine(count.lines[1]!);
        await o.post(await c.review(back));
        assert.deepEqual(
          [await o.onHand(one.item), await o.onHand(two.item)],
          ['19', '19'],
        );
        // Both came in after `two` was read: 10.00 left for each.
        assert.deepEqual(await two.moved(), [-2000, 2000]);
      });

      await t.test('a line taken out: the other books its own', async () => {
        const [one, two] = [await twenty(), await twenty()];
        const monday = await c.reviewed([
          { item: one.item, physical: '18' },
          { item: two.item, physical: '19' },
        ]);
        await o.post(await c.reviewed([{ item: two.item, physical: '19' }]));
        const step = await o.takeOut(monday);
        await o.post(step);
        assert.deepEqual(
          [await o.onHand(one.item), await o.onHand(two.item)],
          ['18', '19'],
        );
        assert.deepEqual(await c.entry(step.recordId), [
          'stock.difference D stock_differences 2000',
          'stock.difference C inventory_asset 2000',
        ]);
        // Two at 10.00 of the one, and one of the other, once.
        assert.deepEqual(await two.moved(), [-3000, 3000]);
      });

      await t.test('lots and serials: a line taken out', async () => {
        const [lot, serial] = [await tracked('batch'), await tracked('unit')];
        const numbers = (many: readonly [string, string, string, string]) =>
          [
            { item: lot, physical: many[0], number: 'L-7' },
            { item: lot, physical: many[1], number: 'L-8' },
            { item: serial, physical: many[2], number: 'S-7' },
            { item: serial, physical: many[3], number: 'S-8' },
          ] as const;
        const found = await c.counting(numbers(['20', '20', '1', '1']));
        await c.post(
          await c.review(found),
          Object.fromEntries(found.lines.map((line) => [line, 'CAD 10'])),
        );
        const before = await c.balances();
        const monday = await c.reviewed(numbers(['18', '19', '0', '0']));
        const [, second, third] = numbers(['18', '19', '0', '0']);
        // One of L-8 and S-7 are gone, counted again and posted: 20.00.
        await o.post(await c.reviewed([second, third]));
        const step = await o.takeOut(monday);
        await o.post(step);
        // S-8 and two of L-7 are the other lines' own: 10.00 and 20.00.
        assert.deepEqual((await c.entry(step.recordId)).sort(), [
          'stock.difference C inventory_asset 1000',
          'stock.difference C inventory_asset 2000',
          'stock.difference D stock_differences 1000',
          'stock.difference D stock_differences 2000',
        ]);
        assert.deepEqual(
          [
            await o.onHand(lot, w.main, 'L-7'),
            await o.onHand(lot, w.main, 'L-8'),
            await o.onHand(serial),
          ],
          ['18', '19', '0'],
        );
        await w.nothingApart();
        const now = await c.balances();
        assert.deepEqual(
          [now.stock - before.stock, now.differences - before.differences],
          [-5000, 5000],
        );
      });

      await t.test('all that stands in the way is said at once', async () => {
        const [one, two] = [await twenty(), await twenty()];
        const [sold, gone] = [await twenty(), await twenty()];
        const count = await c.counting([
          { item: one.item, physical: '18' },
          { item: two.item, physical: '19' },
          { item: sold.item, physical: '19' },
          { item: gone.item, physical: '20' },
        ]);
        const monday = await c.review(count);
        // Nothing is different on the last line, and it stands in the way too.
        await takes(gone.item, '1');
        await takes(sold.item, '4');
        await o.post(await c.reviewed([{ item: two.item, physical: '19' }]));
        const before = await c.balances();
        const refused = await o.outcome(monday);
        assert.equal(refused.code, LATER);
        assert.match(
          refused.words,
          /^This was counted again later, and that count is posted: line 2, Sample \S+ \(\S+\), by count \S+ of [^;]+\. Posting this one too would book the same difference twice\. Stock moved at this place after it was counted: lines 3, 4\. Line 3, Sample \S+ \(\S+\): taken from stock, 4 EA[^.]*\. Line 4, Sample \S+ \(\S+\): taken from stock, 1 EA[^.]*\. This company keeps its stock in the books, .*To post the others, take line 2, [^;]+; line 3, [^;]+; line 4, [^;]+, out of this count\. The other line keeps its figure and the moment it was counted\. .*Then post again\. Or count again: press Return to counting\./u,
        );
        const shown = await c.preview(monday);
        assert.ok(shown?.kind === 'refused');
        assert.equal(shown.message, refused.words);
        // One press, and the count posts: nobody is sent round in a circle.
        const step = await o.takeOut(monday);
        assert.deepEqual(await c.booked(step), []);
        await o.post(step);
        const now = await c.balances();
        assert.deepEqual(
          [now.stock - before.stock, now.differences - before.differences],
          [-2000, 2000],
        );
        assert.deepEqual(
          await Promise.all(
            [one, two, sold, gone].map(({ item }) => o.onHand(item)),
          ),
          ['18', '19', '16', '19'],
        );
        await w.nothingApart();
        const said = await c.booked(step);
        assert.match(said[0]!, /^Its difference was booked on /u);
        assert.equal(
          said.at(-1),
          '3 lines were taken out of this count after it was reviewed and before it was posted.',
        );
      });

      await t.test('two lines sold from since: both are named', async () => {
        const items = [await twenty(), await twenty(), await twenty()];
        const monday = await c.reviewed(
          items.map(({ item }) => ({ item, physical: '19' })),
        );
        await takes(items[0]!.item, '1');
        await takes(items[2]!.item, '2');
        const refused = await o.outcome(monday);
        assert.equal(refused.code, STALE);
        assert.match(
          refused.words,
          /^Stock moved at this place after it was counted: lines 1, 3\. Line 1, .*1 EA.* Line 3, .*2 EA/u,
        );
        await o.post(await o.takeOut(monday));
        assert.deepEqual(
          await Promise.all(items.map(({ item }) => o.onHand(item))),
          ['19', '19', '18'],
        );
      });

      await t.test('not taken back under a later one', async () => {
        const { item, moved } = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(monday);
        const early = await c.reversal(monday.recordId);
        const tuesday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(tuesday);
        const refused = await o.outcome(early);
        assert.equal(refused.code, LATER);
        assert.match(refused.words, /^This count cannot be taken back alone/u);
        assert.deepEqual(await moved(), [-1000, 1000]);
        await o.post(await c.reversal(tuesday.recordId));
        await o.post(early);
        assert.equal(await o.onHand(item), '20');
        assert.deepEqual(await moved(), [0, 0]);
      });
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
