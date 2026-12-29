// postgres-suite: postgres-826 (estimate 180 s)
/**
 * COUNT-ORDER-1 in a company that keeps its stock in the books: the piece that
 * is gone leaves the shelf and the account once, and the refusal names the
 * later count. The cents are this file's own arithmetic. The company is that of
 * BATCH-288: its own records, tax in the cost of goods, goods made with hours.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { togetherDesign } from '../helpers/batch-288-design.js';
import { countOwn } from '../helpers/count-own-world.js';
import { madeCostWorld } from '../helpers/made-cost-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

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
