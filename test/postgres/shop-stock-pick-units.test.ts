// postgres-suite: postgres-515 (estimate 260 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: the pick list of another trade, visits that book
 * a unit. The unit is listed at the place it is kept, until it is out.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { withBookedNumbers } from '../helpers/booked-number-world.js';
import {
  managerIsOwner,
  openDailyStock,
  pickListUrl,
  pickRows,
} from '../helpers/daily-stock-world.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';

const VISITS = `${NS}entity.custom_visit`;

test(
  'SHOP-STOCK-1 pick list, booked units',
  { timeout: 900_000 },
  async (t) => {
    await withBookedNumbers('shop-stock-pick-units', async (w) => {
      const { line, world, pool } = w;
      const scope = {
        tenantId: line.app.runtime.identity.tenantId,
        environmentId: line.app.runtime.identity.environmentId,
      };
      await managerIsOwner(line, pool, scope);
      await openDailyStock(pool, scope, ['pickList']);
      assert.equal(
        (
          await fetch(pickListUrl(line.app.baseUrl), {
            method: 'POST',
            redirect: 'manual',
            headers: { ...MANAGER.headers, origin: line.app.baseUrl },
            body: new URLSearchParams({ act: 'on' }),
          })
        ).status,
        303,
      );
      const page = async (asked: Parameters<typeof pickListUrl>[1]) => {
        const response = await fetch(pickListUrl(line.app.baseUrl, asked), {
          headers: MANAGER.headers,
        });
        return { status: response.status, html: await response.text() };
      };
      await t.test(
        'a booked unit stands at the place it is kept until it is out',
        async () => {
          const saw = await itemsOf(w.line)('unit', 'SAW');
          await comesIn(world, saw, w.yard, [['S-1', '1']]);
          const unit = await w.tool('S-1', saw);
          const visit = await w.book(unit, 'Visit 9');
          const { html } = await page({ type: VISITS });
          const [row] = pickRows(html);
          assert.deepEqual(row?.slice(0, 4), ['YARD', '1', 'S-1', 'Visit 9']);
          assert.match(row[6]!, /^Booked from \d{1,2} \w+ \d{4}, \d\d:\d\d$/u);
          await visit.handOver();
          assert.deepEqual(pickRows((await page({ type: VISITS })).html), []);
        },
      );
    });
  },
);
