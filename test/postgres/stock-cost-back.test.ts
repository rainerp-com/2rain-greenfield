// postgres-suite: postgres-230 (estimate 90 s)
/**
 * FREIGHT-COST-1, review round 1: a later cost beside goods that go back to
 * the supplier and beside parts that are merged, and who may read any of it.
 * The expected cents are this file's own arithmetic.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { inventoryValueReader } from '../helpers/inventory-value-reader.js';
import { partReturns } from '../helpers/part-return-world.js';
import { goodsBack } from '../helpers/stock-cost-goods-back.js';
import { BILL_TYPE, stockCosts } from '../helpers/stock-cost-world.js';

test(
  'a later cost follows goods sent back and goods of a merged part',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await stockCosts(w, p);
        const g = goodsBack(w, p);
        const all = (receipts: string, amount: string) =>
          ({ amount, split: 'value', receipts }) as const;
        /** Two arrivals of 10 at 8.00 each. */
        const two = async () => {
          const item = await p.newItem();
          return {
            item,
            a: await g.arrive(item, '10', '8'),
            b: await g.arrive(item, '10', '8'),
          };
        };

        await t.test(
          'sent back first: a cost added with nothing left is all gone',
          async () => {
            const { item, a, b } = await two();
            const slip = await p.take(item, '10');
            assert.equal(await g.sendBack(b, '10'), null);
            assert.deepEqual(await g.holds(item), ['0', '0']);
            const before = await c.balances();
            const added = await c.add(
              await c.bill(1200),
              all(a.movement, '12'),
            );
            assert.equal(
              added.plan.stocked,
              '0',
              'a cost stood on goods that are not there',
            );
            assert.deepEqual(await c.balances(), {
              ...before,
              sales: before.sales + 1200,
              owed: before.owed - 1200,
            });
            // What comes back later brings its own cents; the item works on.
            await p.putBack(slip, '4');
            assert.deepEqual(await g.holds(item), ['4', '3200']);
            // Now 4 of the 10 that carry the cost are here: 4.80 of 12.00.
            const more = await c.add(await c.bill(1200), all(a.movement, '12'));
            assert.equal(more.plan.stocked, '480');
            await p.take(item, '4');
            assert.deepEqual(await g.holds(item), ['0', '0']);
            await p.agrees('after a cost on goods all gone');
          },
        );

        await t.test(
          'cost first: goods do not go back so that the cost stays behind',
          async () => {
            const { item, a, b } = await two();
            await p.take(item, '10');
            const bill = await c.bill(1200);
            const added = await c.add(bill, all(a.movement, '12'));
            assert.equal(added.plan.stocked, '600');
            const before = await c.balances();
            assert.match(
              (await g.sendBack(b, '10')) ?? 'sent back',
              /Undo it on its bill first, send the goods back, then add it again\./u,
            );
            assert.deepEqual(await c.balances(), before);
            // The way out, to its end.
            await c.undo(bill, added.id);
            assert.equal(await g.sendBack(b, '10'), null);
            assert.equal(
              (await c.add(bill, all(a.movement, '12'))).plan.stocked,
              '0',
            );
            assert.deepEqual(await g.holds(item), ['0', '0']);
            await p.take(item, '1').then(
              () => assert.fail('goods that are not there were taken'),
              () => undefined,
            );
            await p.agrees('after the way out');
          },
        );

        await t.test(
          'an arrival is not void when only a cost would stay behind',
          async () => {
            const { item, a, b } = await two();
            await p.take(item, '10');
            const last = await g.arrive(item, '10', '8');
            await c.add(await c.bill(1200), all(a.movement, '12'));
            assert.equal(await g.sendBack(b, '10'), null);
            assert.deepEqual(await g.holds(item), ['10', '8600']);
            const before = await c.balances();
            assert.match(
              (await g.takeBack(last)) ?? 'taken back',
              /leave that cost on goods that are no longer there/u,
            );
            assert.deepEqual(await c.balances(), before);
          },
        );

        await t.test(
          'an undo never leaves the rest worth less than nothing',
          async () => {
            const item = await p.newItem();
            const a = await g.arrive(item, '10', '1');
            const b = await g.arrive(item, '10', '15');
            await p.take(item, '10');
            const bill = await c.bill(10_000);
            const added = await c.add(bill, all(a.movement, '100'));
            assert.equal(added.plan.stocked, '5000');
            assert.equal(await g.sendBack(b, '8'), null);
            // 160.00 less 80.00, plus 50.00, less 120.00.
            assert.deepEqual(await g.holds(item), ['2', '1000']);
            const before = await c.balances();
            await assert.rejects(
              c.undo(bill, added.id),
              /stockCost\.undoLeavesLess/u,
            );
            assert.deepEqual(await c.balances(), before);
            await p.agrees('after an undo that was refused');
          },
        );

        await t.test('the added cents count for what may go back', async () => {
          const { item, a, b } = await two();
          await c.add(await c.bill(10_000), all(a.movement, '100'));
          // 15 of 20 at 260.00 are 195.00, more than the goods alone cost.
          await p.take(item, '15');
          assert.equal(await g.sendBack(b, '4'), null);
          // 260.00 less 195.00 less 32.00.
          assert.deepEqual(await g.holds(item), ['1', '3300']);
          await p.agrees('after goods went back beside a cost');
          // The rest of that arrival is not offered; the arrival with the cost waits for its undo.
          await assert.rejects(
            c.plan(await c.bill(100), all(b.movement, '1')),
            /stockCost\.receiptUnavailable/u,
          );
          assert.match(
            (await g.sendBack(a, '1')) ?? 'sent back',
            /A later cost was added to these goods/u,
          );
        });

        await t.test(
          'goods do not go back before the day of a cost they would carry',
          async () => {
            const { a, b } = await two();
            const ahead = await c.dayFrom(3);
            await c.add(await c.bill(1200, ahead), all(a.movement, '12'));
            const before = await c.balances();
            assert.match(
              (await g.sendBack(b, '1')) ?? 'sent back',
              new RegExp(`counts from ${ahead}\\.`, 'u'),
            );
            assert.deepEqual(await c.balances(), before);
          },
        );

        await t.test(
          'a cost of a merged part follows its goods into the part that stayed',
          async () => {
            const [old, kept] = [await p.newItem(), await p.newItem()];
            const a = await g.arrive(old, '10', '8');
            const b = await g.arrive(kept, '5', '10');
            await g.settle(a);
            await g.settle(b);
            const slip = await p.take(old, '4');
            await g.merge(old, kept);
            assert.deepEqual(await g.holds(kept), ['11', '9800']);
            const before = await c.balances();
            const bill = await c.bill(1200);
            const added = await c.add(bill, all(a.movement, '12'));
            assert.equal(
              added.plan.stocked,
              '720',
              'the goods are here, their cost went to cost of sales',
            );
            assert.deepEqual(await g.holds(old), ['0', '0']);
            assert.deepEqual(await g.holds(kept), ['11', '10520']);
            assert.deepEqual(await c.balances(), {
              ...before,
              stock: before.stock + 720,
              sales: before.sales + 480,
              owed: before.owed - 1200,
            });
            await p.agrees('after a cost of a merged part');
            await c.undo(bill, added.id);
            await c.add(bill, all(a.movement, '12'));
            // Four come back under the old part and go on: 32.00, without a cost that is gone.
            await p.putBack(slip);
            assert.deepEqual(await g.holds(kept), ['15', '13720']);
            // A second cost now finds all ten here.
            const more = await c.add(await c.bill(1000), all(a.movement, '10'));
            assert.equal(more.plan.stocked, '1000');
            await p.take(kept, '15');
            assert.deepEqual(await g.holds(kept), ['0', '0']);
            await p.agrees('after everything of a merged part left');
          },
        );

        await t.test(
          'a part that carries a cost is merged with it, to the cent',
          async () => {
            const [old, kept, last] = [
              await p.newItem(),
              await p.newItem(),
              await p.newItem(),
            ];
            const a = await g.arrive(old, '10', '8');
            await g.settle(a);
            await c.add(await c.bill(1200), all(a.movement, '12'));
            // 4 of 10 at 92.00.
            const slip = await p.take(old, '4');
            const before = await c.balances();
            await g.merge(old, kept);
            assert.deepEqual(await c.balances(), before);
            assert.deepEqual(
              [await g.holds(old), await g.holds(kept)],
              [
                ['0', '0'],
                ['6', '5520'],
              ],
            );
            await p.putBack(slip, '1');
            assert.deepEqual(await g.holds(kept), ['7', '6440']);
            await g.merge(kept, last);
            await p.putBack(slip);
            assert.deepEqual(
              [await g.holds(old), await g.holds(kept), await g.holds(last)],
              [
                ['0', '0'],
                ['0', '0'],
                ['10', '9200'],
              ],
            );
            // Along both ways the goods took, one cost still finds all ten.
            const more = await c.add(await c.bill(100), all(a.movement, '1'));
            assert.equal(more.plan.stocked, '100');
            assert.deepEqual(await g.holds(last), ['10', '9300']);
            await p.agrees('after merges along a chain');
          },
        );

        await t.test(
          'who may not read what items cost is told no cost here',
          async () => {
            const item = await p.newItem();
            const a = await g.arrive(item, '10', '8');
            await p.take(item, '4');
            const job = await w.createHeader();
            const entity = w.f.block.header.entity;
            const bill = await c.bill([{ cents: 1200, entity, record: job }]);
            await c.add(bill, all(a.movement, '12'));
            /** One person's answers while one read is taken from all their roles. */
            const without = <T>(
              permission: string | null,
              read: (db: PoolClient) => Promise<T>,
            ) =>
              p.scoped(async (db) => {
                await db.query('SAVEPOINT whole');
                if (permission)
                  assert.ok(
                    (
                      await db.query(
                        'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
                        [permission],
                      )
                    ).rowCount,
                    permission,
                  );
                const answer = await read(db);
                await db.query('ROLLBACK TO SAVEPOINT whole');
                return answer;
              });
            const told = async (db: PoolClient) =>
              (
                await db.query<{ offered: boolean; may: boolean }>(
                  `SELECT EXISTS (SELECT FROM north_star_internal.stock_cost_receipts($1,$2) WHERE item_id=$3) AS offered,
                     north_star_internal.stock_cost_right($1,$2) AS may`,
                  [COMPANY, c.released, item],
                )
              ).rows[0]!;
            const needs = await p.scoped(async (db) =>
              (
                await db.query<{ permission: string }>(
                  `WITH q AS (SELECT q FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                         'northstar.compiler:projection-family.query-catalog')->'queries') q),
                       cost AS (SELECT q FROM q WHERE q#>'{readModel,resultFields}' ? 'average_cost' LIMIT 1)
                     SELECT DISTINCT q->>'permissionId' AS permission FROM q WHERE q->>'queryId' IN (
                       SELECT q->>'queryId' FROM cost UNION SELECT v->>'targetId' FROM cost,jsonb_each(q#>'{readModel,queries}') x(k,v)) ORDER BY 1`,
                  [c.released],
                )
              ).rows.map((row) => row.permission),
            );
            assert.ok(needs.length > 4, needs.join(' '));
            assert.deepEqual(await without(null, told), {
              offered: true,
              may: true,
            });
            for (const permission of needs)
              assert.deepEqual(
                await without(permission, told),
                { offered: false, may: false },
                permission,
              );
            // All of them in one same company: the last read held in another one does not count.
            const last = needs.at(-1)!;
            const split = (elsewhere: boolean) =>
              p.scoped(async (db) => {
                await db.query('SAVEPOINT whole');
                const { rows: held } = await db.query<{
                  permission_id: string;
                  resource_id: string;
                }>(
                  `SELECT DISTINCT g.permission_id,g.resource_id FROM platform.current_policy_permission_grants g
                     JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
                    WHERE m.principal_id=current_setting('north_star.principal_id')::uuid AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
                );
                await db.query(
                  "UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE principal_id=current_setting('north_star.principal_id')::uuid AND revoked_at IS NULL",
                );
                for (const [company, own] of [
                  [COMPANY, false],
                  [elsewhere ? randomUUID() : COMPANY, true],
                ] as const) {
                  const role = randomUUID();
                  await db.query(
                    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
                    [w.scope.t, w.scope.e, role, 'reader-' + role],
                  );
                  for (const row of held.filter(
                    (one) => (one.permission_id === last) === own,
                  ))
                    await db.query(
                      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                      [
                        w.scope.t,
                        w.scope.e,
                        role,
                        row.permission_id,
                        row.resource_id,
                      ],
                    );
                  await db.query(
                    "INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),current_setting('north_star.principal_id')::uuid,$3,$4)",
                    [w.scope.t, w.scope.e, role, company],
                  );
                }
                const answer = await told(db);
                await db.query('ROLLBACK TO SAVEPOINT whole');
                return answer.may;
              });
            assert.deepEqual(
              [await split(false), await split(true)],
              [true, false],
            );
            // The same person at the page that shows what items cost.
            const page = inventoryValueReader({ ...w, item });
            const both = async () => ({
              page: await page.shown().then(
                ([value]) => typeof value === 'string' && value !== '0.00',
                () => false,
              ),
              here: (await p.scoped(told)).offered,
            });
            assert.deepEqual(await both(), { page: true, here: true });
            await page.without(
              needs.at(-1)!.split('permission.')[1]!,
              async () =>
                assert.deepEqual(await both(), { page: false, here: false }),
            );
            assert.deepEqual(await both(), { page: true, here: true });
            // The record a charge was for is named to a person who may read it, and to nobody else.
            const charged = (db: PoolClient) =>
              db
                .query<{ on: string | null }>(
                  `SELECT north_star_internal.stock_cost_charged_on($1,$2,members)->>'on' AS on FROM north_star_internal.stock_cost_sources($1,$3,$4)`,
                  [COMPANY, c.released, BILL_TYPE, bill],
                )
                .then(({ rows }) => rows[0]!.on);
            assert.ok(await without(null, charged));
            const { rows } = await w.pool.query<{ permission: string }>(
              `SELECT DISTINCT permission_id AS permission FROM platform.current_policy_permission_grants WHERE resource_id=$1 AND permission_id LIKE '%\\_read'`,
              [entity],
            );
            assert.equal(rows.length, 1);
            assert.equal(await without(rows[0]!.permission, charged), null);
          },
        );
      },
      true,
      'purchases',
    ),
);
