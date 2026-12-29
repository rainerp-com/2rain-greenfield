// postgres-suite: postgres-414 (estimate 177 s)
/**
 * FREIGHT-COST-1, review round 1: a later cost beside goods that go back to
 * the supplier and beside parts that are merged, and who may read any of it.
 * The expected cents are this file's own arithmetic.
 */
import '../helpers/use-orders-design.js';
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
              /Or, if no stock left since that cost was added, undo it on its bill first and then send the goods back\./u,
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
          'whatever takes the last goods out, a cost never stays behind on none',
          async () => {
            // Every way out a page has counts the added cents itself, so the
            // last line is asked directly: goods leave as an engine writes it.
            const item = await p.newItem();
            const { movement } = await g.arrive(item, '10', '8');
            await c.add(await c.bill(1200), all(movement, '12'));
            await p.take(item, '4');
            // 92.00 less 36.80: 48.00 of their own and 7.20 of freight on 6.
            assert.deepEqual(await g.holds(item), ['6', '5520']);
            const leave = async (cents: number) => {
              const db = await w.pool.connect();
              const tx = randomUUID();
              try {
                await db.query('BEGIN');
                await db.query(
                  `SELECT set_config('north_star.tenant_id',m.tenant_id::text,true),set_config('north_star.environment_id',m.environment_id::text,true)
                     FROM platform.inventory_movement_facts m WHERE m.movement_id=$1`,
                  [movement],
                );
                // The real take of 4 again, as a take of the last 6.
                const stored = (
                  await db.query<{ columns: string }>(
                    `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS columns FROM pg_attribute
                      WHERE attrelid='platform.inventory_movement_facts'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
                  )
                ).rows[0]!.columns;
                const { rows } = await db.query<{ id: string }>(
                  `INSERT INTO platform.inventory_movement_facts(${stored}) SELECT ${stored} FROM (
                     SELECT (jsonb_populate_record(m,jsonb_build_object('movement_id',gen_random_uuid(),
                         'transaction_id',$2::uuid,'source_line_id',gen_random_uuid(),'quantity_delta',-6))).*
                       FROM platform.inventory_movement_facts m WHERE m.item_id=$1 AND m.effect='issue') again RETURNING movement_id AS id`,
                  [item, tx],
                );
                await db.query(
                  `INSERT INTO platform.inventory_cost_components SELECT (jsonb_populate_record(k,jsonb_build_object(
                       'movement_id',$2::uuid,'minor_delta',$3::bigint))).*
                     FROM platform.inventory_cost_components k JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
                    WHERE m.item_id=$1 AND m.effect='issue' AND m.movement_id<>$2`,
                  [item, rows[0]!.id, -cents],
                );
                await db.query(
                  `INSERT INTO platform.stock_accounting_obligations SELECT tenant_id,environment_id,company_id,transaction_id
                     FROM platform.inventory_movement_facts WHERE movement_id=$1`,
                  [rows[0]!.id],
                );
                return await db
                  .query(
                    `INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,hold_reason,movement_ids)
                       SELECT tenant_id,environment_id,company_id,transaction_id,'held','CAD',$2,'ledgerClosed',ARRAY[movement_id]
                         FROM platform.inventory_movement_facts WHERE movement_id=$1`,
                    [rows[0]!.id, -cents],
                  )
                  .then(
                    () => 'left',
                    (error: Error) => error.message,
                  );
              } finally {
                await db.query('ROLLBACK');
                db.release();
              }
            };
            assert.equal(
              await leave(4800),
              'stockCost.returnLeavesCost',
              'the last goods left and 7.20 of freight stayed on none',
            );
            assert.equal(await leave(5520), 'left');
            assert.deepEqual(await g.holds(item), ['6', '5520']);
          },
        );

        await t.test(
          'a wrong arrival is void after freight left with sold goods',
          async () => {
            const item = await p.newItem();
            const right = await g.arrive(item, '10', '8');
            await c.add(await c.bill(1200), all(right.movement, '12'));
            const sold = await c.balances();
            await p.take(item, '10');
            assert.deepEqual(await g.holds(item), ['0', '0']);
            const before = await c.balances();
            assert.equal(before.sales - sold.sales, 9200);
            const wrong = await g.arrive(item, '10', '8');
            assert.equal(
              await g.takeBack(wrong),
              null,
              'freight that left with sold goods stopped the void of a wrong arrival',
            );
            assert.deepEqual(await g.holds(item), ['0', '0']);
            assert.deepEqual(await c.balances(), before);
            // The same with goods on the shelf: 2 of 10, freight on each delivery.
            for (let month = 0; month < 3; month++) {
              const next = await g.arrive(item, month ? '10' : '12', '8');
              await c.add(await c.bill(1200), all(next.movement, '12'));
              await p.take(item, '10');
            }
            // 108.00 less 90.00 leaves 18.00 on 2; 110.00 on 12 less 91.67 leaves 18.33; 110.33 less 91.94.
            assert.deepEqual(await g.holds(item), ['2', '1839']);
            const shelf = await c.balances();
            assert.equal(
              await g.takeBack(await g.arrive(item, '10', '8')),
              null,
            );
            assert.deepEqual(await g.holds(item), ['2', '1839']);
            assert.deepEqual(await c.balances(), shelf);
            await p.agrees('after wrong arrivals were void');
          },
        );

        await t.test(
          'a void that would leave less than nothing says so, and its way out ends right',
          async () => {
            const item = await p.newItem();
            await g.arrive(item, '10', '2');
            const dear = await g.arrive(item, '10', '20');
            await p.take(item, '10');
            // 220.00 less 110.00, 30.00 more, 120.00 back: 20.00 on 14.
            const wrong = await g.arrive(item, '10', '3');
            assert.equal(await g.sendBack(dear, '6'), null);
            assert.deepEqual(await g.holds(item), ['14', '2000']);
            const before = await c.balances();
            assert.match(
              (await g.takeBack(wrong)) ?? 'taken back',
              /Taking this arrival back at its own cost would leave a value on goods that are no longer there, or less than nothing on goods that are\. Take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note/u,
            );
            assert.deepEqual(await c.balances(), before);
            // Ten of 14 go out at 14.29; the supplier gives 30.00.
            await p.take(item, '10');
            await c.creditNote(3000);
            assert.deepEqual(await g.holds(item), ['4', '571']);
            assert.deepEqual(await c.balances(), {
              ...before,
              stock: before.stock - 1429,
              sales: before.sales + 1429,
              freight: before.freight - 3000,
              owed: before.owed + 3000,
            });
            await p.agrees('after an arrival below its value');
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

        await t.test(
          'an undo leaves no day since worth less than nothing, whatever came later',
          async () => {
            const [first, back, later] = [
              await c.dayFrom(-6),
              await c.dayFrom(-5),
              await c.dayFrom(-3),
            ];
            /** 20 for 160.00, 10 taken, 100.00 of freight of which 50.00 stays, 8 back for 120.00: 2 worth 10.00. */
            const hole = async () => {
              const item = await p.newItem();
              const at = await c.moment(first);
              const a = await g.arrive(item, '10', '1', at);
              const b = await g.arrive(item, '10', '15', at);
              await p.take(item, '10', at);
              const bill = await c.bill(10_000, first);
              const added = await c.add(bill, all(a.movement, '100'));
              assert.equal(added.plan.stocked, '5000');
              assert.equal(
                await g.sendBack(b, '8', await c.moment(back)),
                null,
              );
              assert.deepEqual(await g.holds(item), ['2', '1000']);
              return { item, a, bill, added };
            };
            const refused = async (
              { item, bill, added }: Awaited<ReturnType<typeof hole>>,
              why: string,
            ) => {
              const before = await c.balances();
              await assert.rejects(
                c.undo(bill, added.id),
                /stockCost\.undoLeavesLess/u,
                why,
              );
              assert.deepEqual(await c.balances(), before);
              assert.ok((await c.lowestOf(item)) >= 0);
            };
            // 80.00 of new goods two days later: 90.00 now, but 10.00 until then.
            const goods = await hole();
            await g.arrive(goods.item, '10', '8', await c.moment(later));
            assert.deepEqual(await g.holds(goods.item), ['12', '9000']);
            await refused(goods, 'later goods hid the days before them');
            // A second cost with a later day: 55.00 now, but 10.00 until then.
            const cost = await hole();
            const second = await c.add(
              await c.bill(9000, later),
              all(cost.a.movement, '90'),
            );
            assert.equal(second.plan.stocked, '4500');
            assert.deepEqual(await g.holds(cost.item), ['2', '5500']);
            await refused(cost, 'a later cost hid the days before it');
            await p.agrees('after undos of days gone by');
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
          // The rest of that arrival is not offered.
          await assert.rejects(
            c.plan(await c.bill(100), all(b.movement, '1')),
            /stockCost\.receiptUnavailable/u,
          );
          // The last one does not go back and leave the cost on nothing; it goes out at what stock holds.
          assert.match(
            (await g.sendBack(a, '1')) ?? 'sent back',
            /take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note\./u,
          );
          const before = await c.balances();
          await p.take(item, '1');
          await c.creditNote(800);
          assert.deepEqual(await g.holds(item), ['0', '0']);
          assert.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock - 3300,
            sales: before.sales + 3300,
            freight: before.freight - 800,
            owed: before.owed + 800,
          });
          await p.agrees('after the way out');
        });

        await t.test(
          'goods that carry a cost go back while others stay, and the cost stays with those',
          async () => {
            const item = await p.newItem();
            const a = await g.arrive(item, '10', '8');
            const bill = await c.bill(1200);
            const added = await c.add(bill, all(a.movement, '12'));
            await p.take(item, '2');
            // 92.00 less 18.40.
            assert.deepEqual(await g.holds(item), ['8', '7360']);
            const before = await c.balances();
            const drafted = await g.draftBack(a, '3');
            assert.match(
              (await w.runtime.entry.run(w.manager, (view) =>
                w.runtime.taskInputReview.operationNotice!(
                  view,
                  w.ns + 'operation.goods_receipt_return',
                  drafted.recordId,
                  COMPANY,
                ),
              )) ?? 'nothing said',
              /^Part \d+: after this return CAD 9\.60 of cost added later, such as freight, stays on the 5 still in stock\.$/u,
            );
            assert.equal(await g.sendBack(a, '3'), null);
            // Three at their own 8.00: 9.60 of freight is on the five that stay.
            assert.deepEqual(await g.holds(item), ['5', '4960']);
            assert.deepEqual(await c.balances(), {
              ...before,
              stock: before.stock - 2400,
              clearing: before.clearing + 2400,
            });
            await assert.rejects(c.undo(bill, added.id), /stockLeftSince/u);
            await p.take(item, '5');
            assert.deepEqual(await g.holds(item), ['0', '0']);
            await p.agrees('after goods with a cost went back');
          },
        );

        await t.test(
          'goods with a cost that went back do not stop its undo when the rest is worth it',
          async () => {
            const item = await p.newItem();
            const a = await g.arrive(item, '10', '8');
            const bill = await c.bill(1200);
            const before = await c.balances();
            const added = await c.add(bill, all(a.movement, '12'));
            assert.equal(await g.sendBack(a, '3'), null);
            assert.deepEqual(await g.holds(item), ['7', '6800']);
            await c.undo(bill, added.id);
            assert.deepEqual(await g.holds(item), ['7', '5600']);
            assert.deepEqual(await c.balances(), {
              ...before,
              stock: before.stock - 2400,
              clearing: before.clearing + 2400,
            });
            await p.agrees('after an undo of goods partly back');
          },
        );

        await t.test(
          'an arrival with a cost is not void once goods left, and its way out ends right',
          async () => {
            const { item, a } = await two();
            const bill = await c.bill(1200);
            const added = await c.add(bill, all(a.movement, '12'));
            // 172.00 less 17.20.
            await p.take(item, '2');
            await assert.rejects(c.undo(bill, added.id), /stockLeftSince/u);
            const before = await c.balances();
            assert.match(
              (await g.takeBack(a)) ?? 'taken back',
              /A later cost was added to these goods, so this arrival cannot be taken back as it is\. Take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note\./u,
            );
            assert.deepEqual(await c.balances(), before);
            // Ten of 18 go out at 86.00; the supplier gives 80.00.
            await p.take(item, '10');
            await c.creditNote(8000);
            assert.deepEqual(await c.balances(), {
              ...before,
              stock: before.stock - 8600,
              sales: before.sales + 8600,
              freight: before.freight - 8000,
              owed: before.owed + 8000,
            });
            assert.deepEqual(await g.holds(item), ['8', '6880']);
            await p.agrees('after an arrival that was not void');
          },
        );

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
            const bill = await c.bill(1200);
            const added = await c.add(bill, all(a.movement, '12'));
            // 4 of 10 at 92.00.
            const slip = await p.take(old, '4');
            const before = await c.balances();
            await g.merge(old, kept);
            assert.deepEqual(await c.balances(), before);
            await assert.rejects(
              c.undo(bill, added.id),
              /stockCost\.mergedSince/u,
              'what was merged was said to have left',
            );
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
            const added = await c.add(bill, all(a.movement, '12'));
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
            // Every read held, but in another company only: nothing of a cost in this one is told, and
            // the code that binds what was shown is not made from what was withheld.
            const undoing = await p.take(item, '1');
            await p.putBack(undoing);
            const elsewhere = await p.scoped(async (db) => {
              const ask = async () =>
                (
                  await db.query<{ right: boolean; told: boolean }>(
                    `SELECT north_star_internal.stock_cost_right($1,$2) AS right,north_star_internal.stock_cost_told($1,$2,$3) AS told`,
                    [COMPANY, c.released, added.id],
                  )
                ).rows[0]!;
              await db.query('SAVEPOINT whole');
              const here = await ask();
              await db.query(
                "UPDATE platform.current_policy_memberships SET legal_entity_id=$1 WHERE principal_id=current_setting('north_star.principal_id')::uuid AND revoked_at IS NULL",
                [randomUUID()],
              );
              const there = await ask();
              await db.query('ROLLBACK TO SAVEPOINT whole');
              return [here, there];
            });
            assert.deepEqual(elsewhere, [
              { right: true, told: true },
              { right: true, told: false },
            ]);
            const bound = await p.scoped(
              async (db) =>
                (
                  await db.query<{ same: boolean }>(
                    `SELECT v->>'digest'=encode(sha256(convert_to((v-'digest'-'stocked')::text,'UTF8')),'hex') AS same
                       FROM north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) v`,
                    [COMPANY, BILL_TYPE, bill, added.id],
                  )
                ).rows[0]!.same,
            );
            assert.ok(bound, 'the code was made from a withheld figure');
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
