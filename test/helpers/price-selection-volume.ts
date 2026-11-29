// On-demand files-mode measurement for G15's 20,000 items × 30 lists × 3 breaks.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import pg from 'pg';

import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as quote,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from './governed-storage-target.js';
import { withOrderEntryFixture } from './order-entry-fixture.js';

test('G15 measures the production lookup at 1.8 million rows on the shipped and proposed indexes', async (t) => {
  await withOrderEntryFixture(
    async (f) => {
      const ns = 'northstar.app';
      const storage = await governedStorageTarget();
      const entry = storage.entities.find(
        (e) => e.entityId === ns + ':entity.price_list_entry',
      )!;
      const table = fulfillmentTable(entry);
      const column = (name: string) =>
        quote(fulfillmentColumn(entry, 'price_list_entry_' + name));
      const parent = quote(
        storage.relations.find(
          (r) =>
            r.sourceEntityId === entry.entityId &&
            r.ownership === 'parentScopedChild',
        )!.relationColumn.physicalName,
      );
      const lists: string[] = [];
      for (let i = 0; i < 30; i++) {
        const list = await f.create(
          'price_list',
          {
            code: 'VOLUME-' + i,
            name: 'Volume ' + i,
            priority: String(i),
            currency: ns + ':option.price_list_currency_cad',
            status: ns + ':option.price_list_status_active',
          },
          {},
          false,
        );
        lists.push(list.recordId);
        if (i < 2)
          await f.create(
            'price_list_assignment',
            { party_id: f.customer },
            { price_list: list.recordId },
            false,
          );
      }
      for (const list of lists) {
        const fill = await f.pool.query(
          `INSERT INTO ${table}
        (tenant_id, environment_id, record_id, ${parent}, ${column('item_id')}, ${column('minimum_quantity')}, ${column('unit_price')})
        SELECT $1, $2, gen_random_uuid(), $3, CASE WHEN item = 1 THEN $4 ELSE md5(item::text)::uuid::text END, minimum, 20 - minimum/10
          FROM generate_series(1, 20000) item CROSS JOIN (VALUES (1), (10), (50)) breaks(minimum)`,
          [
            f.app.runtime.identity.tenantId,
            f.app.runtime.identity.environmentId,
            list,
            f.item,
          ],
        );
        assert.equal(fill.rowCount, 60000);
      }
      await f.pool.query(`ANALYZE ${table}`);
      const order = await f.create('sales_order', {
        customer_party_id: f.customer,
        order_date: new Date().toISOString(),
        currency: 'CAD',
      });
      const times: number[] = [];
      const original = pg.Client.prototype.query;
      t.mock.method(
        pg.Client.prototype,
        'query',
        function (this: pg.Client, ...args: unknown[]) {
          const start = performance.now();
          const result = Reflect.apply(original, this, args);
          if (
            typeof args[0] === 'string' &&
            args[0].includes('candidate.value::text AS ranked')
          ) {
            return result.then((value: unknown) => {
              times.push(performance.now() - start);
              return value;
            });
          }
          return result;
        },
      );
      let number = 0;
      const sample = async (index: string) => {
        times.length = 0;
        for (let i = 0; i < 21; i++) {
          const line = await f.create(
            'sales_order_line',
            {
              item_id: f.item,
              unit_id: 'EA',
              ordered_quantity: '12',
              line_number: String(++number),
            },
            { order: order.recordId },
          );
          assert.equal(
            line.values[ns + ':field.sales_order_line_price_list_id'],
            lists[1],
          );
          assert.equal(
            Number(line.values[ns + ':field.sales_order_line_unit_price']),
            19,
          );
        }
        assert.equal(times.length, 21);
        const warm = times.slice(1).sort((a, b) => a - b);
        t.diagnostic(
          `${index}, 1.8M rows, 2 assigned lists, 20 warm lookups: median ${warm[9]!.toFixed(2)} ms, p95 ${warm[18]!.toFixed(2)} ms`,
        );
      };
      await sample('shipped indexes');
      await f.pool.query(
        `CREATE INDEX g15_candidate ON ${table} (tenant_id, environment_id, ${parent}, ${column('item_id')}, ${column('minimum_quantity')})`,
      );
      await sample('candidate index');
    },
    'demo',
    0,
    0,
    undefined,
    false,
    { dataSizeMegabytes: 3072 },
  );
});
