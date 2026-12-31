// postgres-suite: postgres-856 (estimate 800 s)
/**
 * BATCH-283-NOTES 54: over every source there is and every column of it, one
 * right after the other is taken away in a shop with lots. Nobody reads another
 * figure without a word. A company with bills and jobs in its books is asked the
 * same in source-rights-everywhere.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { offeredSourceColumns } from '../../packages/canonical-model/src/source-list.js';
import { STOCK_COLUMNS } from '../../packages/canonical-model/src/stock-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { baseAuthored, NS } from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { ownStockDesign, withOwnStock } from '../helpers/own-stock-world.js';
import { everyColumnToldTruly } from '../helpers/source-rights.js';

/** A list over what the stock engine knows now, with every column it offers. */
const listOver = (sourceId: string, label: string) => {
  const source = engineCatalogue(baseAuthored()).sources.get(sourceId)!;
  return {
    kind: 'saveListView',
    surface: sourceId,
    listLabel: label,
    label: 'All',
    columns: offeredSourceColumns(source).map(({ columnId }) => columnId),
    sort: [],
    filters: [],
  };
};
const STOCK_LISTS = [
  listOver('northstar.stock:source.lots_now', 'Lots there now'),
  listOver('northstar.stock:source.free_now', 'Free at each place'),
];

test(
  'no right that goes changes a figure of stock without a word',
  { timeout: 1_200_000 },
  async () => {
    const design = ownStockDesign(STOCK_LISTS);
    await withOwnStock('stock-rights', design, async (w) => {
      const filter = await w.item('FILTER', {
        tracking: `${NS}:option.item_tracking_batch`,
      });
      await w.arrives(filter, [['F-1', '12', '4.9']]);
      const { wrong, taken, seen } = await everyColumnToldTruly({
        runtime: w.runtime,
        pool: w.pool,
        authored: design,
        company: COMPANY,
      });
      assert.deepEqual(wrong, [], 'a figure changed without a word');
      const lots = seen.get('northstar.stock:source.lots_now') ?? [];
      assert.ok(lots.includes(STOCK_COLUMNS.number));
      assert.ok(taken > 20, String(taken));
      // The same of a list, which reads one row for each lot or place.
      const { asked } = await oneListAway({
        admin: w.pool,
        gateway: w.runtime.queryGateway,
        run: (work) =>
          w.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => work(view as never),
          ),
        company: COMPANY,
      });
      assert.deepEqual(
        [...asked].sort(),
        STOCK_LISTS.map(({ surface }) => surface).sort(),
      );
    });
  },
);
