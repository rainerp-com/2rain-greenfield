// postgres-suite: postgres-515 (estimate 260 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: the pick list of another trade, visits that book
 * a unit. The unit is listed at the place it is kept, until it is out.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { STOCK_COLUMNS as K } from '../../packages/canonical-model/src/stock-sources.js';
import { toTakeRows } from '../../packages/postgres-provider/src/to-take-source.js';
import { COMPANY } from '../agent/agent-world.js';
import { withBookedNumbers } from '../helpers/booked-number-world.js';
import { takesFromStock } from '../helpers/daily-stock-world.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';

const VISITS = `${NS}entity.custom_visit`;

test(
  'SHOP-STOCK-1 pick list, booked units',
  { timeout: 900_000 },
  async (t) => {
    await withBookedNumbers('shop-stock-pick-units', async (w) => {
      const { line, world, pool } = w;
      await takesFromStock(line, pool, VISITS);
      await t.test(
        'a booked unit stands at the place it is kept until it is out',
        async () => {
          const saw = await itemsOf(w.line)('unit', 'SAW');
          await comesIn(world, saw, w.yard, [['S-1', '1']]);
          const unit = await w.tool('S-1', saw);
          const visit = await w.book(unit, 'Visit 9');
          const rows = () =>
            line.app.runtime.entry.run(MANAGER, async (view) => {
              const sheet = await line.app.runtime.dailyStock.sheet.sheet(
                view,
                COMPANY,
                { from: '2000-01-01', to: '2100-01-01', undated: true },
              );
              assert.ok(!('withheld' in sheet), JSON.stringify(sheet));
              return toTakeRows(sheet).map(({ values }) =>
                [K.place, K.needed, K.itemName, K.forName, K.which].map(
                  (id) => values[id],
                ),
              );
            });
          const [row] = await rows();
          assert.deepEqual(row?.slice(0, 4), ['YARD', '1', 'S-1', 'Visit 9']);
          assert.match(row[4]!, /^Booked from \d+ [A-Z][a-z]+ \d{4}, /u);
          await visit.handOver();
          assert.deepEqual(await rows(), []);
        },
      );
    });
  },
);
