// postgres-suite: postgres-595 (estimate 110 s)
/**
 * COST-HOME-1 on PostgreSQL, the second rule about who sees a cost: standard
 * costs, freight, what finished goods cost, the plan, a count's and an opening
 * stock's amounts. A new shop has no record yet that brings goods in at a cost:
 * nobody is told one. With the first such record its readers are, and nobody
 * else; once that record is taken out again, nobody.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deliver,
  deliveriesChange,
  DELIVERY,
  PEOPLE,
  type Person,
  recordOf,
  roleOf,
  STANDARD_COST,
  valueOf,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-world.js';
import { COMPANY } from '../agent/agent-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const { BUYER, MANAGER } = PEOPLE;

test(
  'COST-HOME-1: what items cost is told by the first record that brings goods in at one',
  { timeout: 600_000 },
  async (t) => {
    const authored = withPurchases(withoutOrders());
    await withEphemeralPostgres(
      'cost-home-first-arrival',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          undefined,
          'cost-home-first-arrival',
          connection,
          pool,
        );
        try {
          const item = await w.item('PUMP', { standard_cost_cad: '7.31' });
          let role = await roleOf(w, pool);
          /** The two questions the database asks, as this person: items' costs
           * (freight, finished goods, the plan) and a count's amounts. */
          const told = async (who: Person) => {
            const view = await w.runtime.entry.run(who, (v) =>
              Promise.resolve(v),
            );
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              for (const [name, value] of [
                ['tenant_id', view.tenantId],
                ['environment_id', view.environmentId],
                ['principal_id', view.principalId],
              ])
                await client.query('SELECT set_config($1, $2, true)', [
                  `north_star.${name!}`,
                  value,
                ]);
              const { rows } = await client.query<{
                costs: boolean;
                counts: boolean;
              }>(
                `SELECT north_star_internal.stock_cost_right($1, $2) AS costs,
                        north_star_internal.stock_difference_costs_read($1, $2) AS counts`,
                [COMPANY, view.release.releaseId],
              );
              return {
                ...rows[0]!,
                standard:
                  STANDARD_COST in
                  (await recordOf(w, who, 'item', item)).values,
              };
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const nobody = { costs: false, counts: false, standard: false };
          const all = { costs: true, counts: true, standard: true };

          await t.test('a new shop: nobody is told a cost', async () => {
            // Everything but the arrivals: a storeman who reads movements.
            await role([]);
            for (const who of [BUYER, MANAGER])
              assert.deepEqual(await told(who), nobody);
            const page = await valueOf(w.runtime, MANAGER, item);
            assert.ok(typeof page === 'object', String(page));
            assert.equal(page.inventory_value, null);
            assert.match(
              String(page.unvalued_quantity),
              /^Unstated: no record brings goods in at a cost yet$/u,
            );
          });

          await w.publish(deliveriesChange(authored));
          // The owner's rights as they are with the new record type.
          role = await roleOf(w, pool);
          await t.test(
            'with it, who may read it is, and nobody else',
            async () => {
              await deliver(
                w,
                { item, quantity: '10', cost: '8' },
                w.now(120_000),
              );
              await role([]);
              for (const who of [BUYER, MANAGER])
                assert.deepEqual(await told(who), all);
              for (const type of [DELIVERY, `${DELIVERY}_lines`]) {
                await role([`${type}_read`]);
                assert.deepEqual(await told(BUYER), nobody, type);
              }
              await role(['inventory_movement_read']);
              assert.deepEqual(await told(BUYER), nobody);
            },
          );

          await t.test(
            'taken out again, its cost is told to nobody',
            async () => {
              const rolled = await w.service.rollback();
              assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
              await role([]);
              for (const who of [BUYER, MANAGER])
                assert.deepEqual(await told(who), nobody);
              const page = await valueOf(w.runtime, MANAGER, item);
              assert.ok(typeof page === 'object', String(page));
              assert.equal(page.on_hand, '10');
              assert.equal(page.inventory_value, null);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
