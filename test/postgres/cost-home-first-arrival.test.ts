// postgres-suite: postgres-645 (estimate 110 s)
/**
 * COST-HOME-1 on PostgreSQL, the second rule about who sees a cost: standard
 * costs, freight, what finished goods cost, the plan, a count's and an opening
 * stock's amounts. A new shop has no record yet that brings goods in at a cost:
 * nobody is told one that was worked out, and only the owner reads the standard
 * cost that was typed on an item. With the first such record its readers are
 * told, and nobody else, the owner without that read neither; once that record
 * is taken out again, it is as in a new shop.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  costsToldTo,
  deliver,
  PEOPLE,
  type Person,
  roleOf,
  valueOf,
} from '../helpers/cost-home-world.js';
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
          const told = (who: Person) => costsToldTo(w, pool, who, item);
          const nobody = { costs: false, counts: false, standard: false };
          const typed = { ...nobody, standard: true };
          const all = { costs: true, counts: true, standard: true };

          /** The owner less these rights, for a while. */
          const without = async (
            rights: readonly string[],
            run: () => Promise<void>,
          ) => {
            const set = (value: string) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=${value}
                   FROM platform.current_policy_roles r, platform.current_policy_memberships m
                  WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                    AND (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                    AND m.principal_id=$2 AND m.revoked_at IS NULL AND g.permission_id=ANY($1)`,
                [rights.map((one) => `northstar.app:permission.${one}`), owner],
              );
            assert.ok((await set('clock_timestamp()')).rowCount);
            try {
              await run();
            } finally {
              await set('NULL');
            }
          };
          const owner = await w.runtime.entry.run(MANAGER, (view) =>
            Promise.resolve(view.principalId),
          );
          await t.test(
            'a new shop: the owner reads what was typed',
            async () => {
              // Everything but the books: whoever works with items and stock.
              await role([]);
              assert.deepEqual(await told(BUYER), nobody);
              assert.deepEqual(await told(MANAGER), typed);
              // The owner's seat is the owner, whatever else is held or not.
              const seat = (key: string) =>
                pool.query(
                  `UPDATE platform.current_policy_roles SET role_key=$1 WHERE role_key LIKE $2 AND revoked_at IS NULL
                   AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE revoked_at IS NULL)`,
                  [key, key === 'staff-owner' ? 'cost-home-%' : 'staff-owner'],
                );
              assert.equal((await seat('staff-owner')).rowCount, 1);
              assert.deepEqual(await told(BUYER), typed);
              assert.equal((await seat('cost-home-seat')).rowCount, 1);
              assert.deepEqual(await told(BUYER), nobody);
              // One read less than every read is not the owner.
              await without(['location_read'], async () => {
                assert.deepEqual(await told(MANAGER), nobody);
              });
              const page = await valueOf(w.runtime, MANAGER, item);
              assert.ok(typeof page === 'object', String(page));
              assert.equal(page.inventory_value, null);
              assert.match(
                String(page.unvalued_quantity),
                /^Unstated: no record brings goods in at a cost yet$/u,
              );
            },
          );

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
                await without([`${type}_read`], async () => {
                  assert.deepEqual(await told(MANAGER), nobody, type);
                });
              }
              await role(['inventory_movement_read']);
              assert.deepEqual(await told(BUYER), nobody);
            },
          );

          await t.test(
            'taken out again, what its goods cost is told to nobody',
            async () => {
              const rolled = await w.service.rollback();
              assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
              await role([]);
              assert.deepEqual(await told(BUYER), nobody);
              assert.deepEqual(await told(MANAGER), typed);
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
