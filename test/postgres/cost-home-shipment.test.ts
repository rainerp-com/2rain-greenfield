// postgres-suite: postgres-648 (estimate 90 s)
/**
 * COST-HOME-1, slice 2: purchasing is out and the built-in sales stay. Goods
 * came by an owner's own arrivals; what a built-in shipment, its order and its
 * invoice cost is stated from the stored costs, to who may read them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { PEOPLE, type Person, roleOf } from '../helpers/cost-home-world.js';
import { shipAndInvoice } from '../helpers/inventory-valuation-fixture.js';
import {
  ARRIVAL,
  type Json,
  ns,
  withOrders,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withoutBuiltInOrders } from '../helpers/without-built-in-orders.js';

test(
  'COST-HOME-1: a built-in shipment costs what the owner’s arrivals brought its goods in at',
  { timeout: 600_000 },
  async (t) => {
    const authored = withOrders(
      withoutBuiltInOrders(
        JSON.parse(
          readFileSync('apps/web/release/app.authored.json', 'utf8'),
        ) as Json,
        ['purchasing'],
      ).authored,
    );
    await withEphemeralPostgres(
      'cost-home-shipment',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'cost-home-shipment',
          connection,
          pool,
        );
        try {
          const item = await w.item('PUMP');
          const o = await w.order('Stock', [
            { item, quantity: '10' },
            { item, quantity: '10' },
          ]);
          for (const [k, cost] of ['8', '12'].entries())
            await w.receive(
              await w.arrival(`Truck ${cost}`, o.recordId, [
                { item, quantity: '10', origin: o.lines[k]!, cost },
              ]),
            );
          // Built-in sales sell to a party with the customer's role.
          const role = await w.world.invoke('party_role_create', {
            recordId: randomUUID(),
            values: {
              [`${ns}field.party_role_kind`]: `${ns}option.customer`,
              [`${ns}field.party_role_status`]: `${ns}option.active`,
            },
            relations: { [`${ns}relation.party_role_party`]: w.customer },
          });
          assert.equal(role.outcome, 'succeeded', JSON.stringify(role));
          const sold = await shipAndInvoice(
            {
              item,
              scope: COMPANY,
              customer: w.customer,
              location: w.main,
              create: (local, values, relations) =>
                w.world.create(local, values, relations),
              invoke: w.world.invoke,
            },
            { quantity: '5', at: new Date().toISOString() },
          );
          const costs = async (who: Person, query: string, recordId: string) =>
            w.runtime.entry.run(who, async (view) => {
              const queryId = `${ns}query.${query}`;
              const { operand } = registeredQueryFromPinnedView(
                view,
                queryId,
              )!.legalEntityScope!;
              const { records } = await w.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: { recordId, [operand.parameterId]: COMPANY },
              });
              const value = (key: string) =>
                records[0]!.values[`${ns}metric.${key}`];
              return [
                value('cost_of_goods'),
                value('cost_unvalued_quantity'),
                value('cost_coverage'),
                value('product_margin'),
              ];
            });
          const pages = async (who: Person) => ({
            shipment: await costs(who, 'valuation_shipment_get', sold.shipment),
            order: await costs(who, 'commercial_order_get', sold.order),
            invoice: await costs(
              who,
              'valuation_customer_invoice_get',
              sold.invoice,
            ),
          });
          const { BUYER, MANAGER } = PEOPLE;
          await t.test(
            '5 of 20 cost 50.00; at 25.00 each 75.00 is left',
            async () => {
              // (10 x 8.00 + 10 x 12.00) / 20 x 5, and 5 x 25.00 less that.
              assert.deepEqual(await pages(MANAGER), {
                shipment: ['CAD 50.00', '0', 'Fully valued', undefined],
                order: ['CAD 50.00', '0', 'Fully valued', 'CAD 75.00'],
                invoice: ['CAD 50.00', '0', 'Fully valued', 'CAD 75.00'],
              });
            },
          );
          await t.test(
            'who may not read the arrivals sees the documents and no cost or margin',
            async () => {
              const give = await roleOf(w, pool);
              for (const type of [ARRIVAL, `${ARRIVAL}_lines`]) {
                await give([`${type}_read`]);
                const seen = await pages(BUYER);
                for (const [
                  page,
                  [cost, unvalued, coverage, margin],
                ] of Object.entries(seen)) {
                  assert.equal(cost, null, `the cost on the ${page}`);
                  assert.equal(unvalued, null, page);
                  assert.match(
                    String(coverage),
                    /^(?:Unstated|Withheld)/u,
                    `${page} says that there is no cost`,
                  );
                  assert.ok(margin == null, `the margin on the ${page}`);
                }
              }
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
