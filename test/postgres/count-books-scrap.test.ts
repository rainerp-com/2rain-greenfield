// postgres-suite: postgres-452 (estimate 125 s)
/**
 * COUNT-BOOKS-1: scrap and damage, by a stock document with a reason, in a
 * company that keeps its stock in the books; units followed by serial number,
 * units held for an order, and one item short here and found there.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { salesOrder } from '../agent/arrange.js';
import { countBooks } from '../helpers/count-books-world.js';
import { countOrder } from '../helpers/count-order-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

test(
  'scrap and damage take units out at their cost, with a reason',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { world, ns } = w;
        const p = await partReturns(w, true);
        const c = await countBooks(w, p);
        await c.account();
        const south = await c.place('SOUTH');
        const today = (offset: number) =>
          p.scoped(
            async (db) =>
              (
                await db.query<{ day: string }>(
                  "SELECT north_star_internal.ledger_business_day($1,now()+$2*interval '1 day')::text AS day",
                  [COMPANY, offset],
                )
              ).rows[0]!.day,
          );
        const bookedDay = async (record: string) =>
          (
            await w.pool.query<{ day: string }>(
              `SELECT DISTINCT x.accounting_date::text AS day FROM platform.ledger_entries x
                 JOIN platform.inventory_movement_facts m ON m.transaction_id=x.record_id WHERE m.source_record_id=$1`,
              [record],
            )
          ).rows[0]!.day;
        const seal = await p.newItem();
        await p.receive(seal, [['7', '2.67']]);

        await t.test('two scrapped of 7 at 2.67', async () => {
          const scrap = await c.adjustment([{ item: seal, quantity: '-2' }]);
          const shown = await c.post(scrap);
          assert.equal(
            shown.summary,
            `CAD 5.34 goes from Inventory to 5200 5200. Booked on ${await today(0)}, the day this document states.`,
          );
          assert.deepEqual(await c.entry(scrap.recordId), [
            'stock.difference D stock_differences 534',
            'stock.difference C inventory_asset 534',
          ]);
          // INTERCO-STOCK-1: a document nobody counted has no day of counting.
          assert.match(
            (await c.booked(scrap)).join(' '),
            /was booked on .* as journal entry/u,
          );
          await c.agree('after scrap', 1335, 534);
          assert.deepEqual(await c.value(seal), ['5', 'CAD 13.35', '0']);
          await assert.rejects(c.confirm(scrap, shown), /already posted/u);
          // Dated yesterday: booked yesterday, and the dialog said so.
          const late = await p.newItem();
          const day = 86_400_000;
          await p.receive(
            late,
            [['2', '1']],
            new Date(Date.now() - 3 * day).toISOString(),
          );
          const old = await c.adjustment(
            [{ item: late, quantity: '-1' }],
            'SCRAP',
            new Date(Date.now() - day).toISOString(),
          );
          assert.match(
            (await c.post(old)).summary,
            new RegExp(`Booked on ${await today(-1)}, the day`, 'u'),
          );
          assert.equal(await bookedDay(old.recordId), await today(-1));
          await c.post(await c.adjustment([{ item: late, quantity: '-1' }]));
          // More than there is, and opening stock: refused, nothing changed.
          await assert.rejects(
            c.confirm(
              await c.adjustment([{ item: seal, quantity: '-6' }]),
              null,
            ),
          );
          await c.refused(
            await c.adjustment(
              [{ item: await p.newItem(), quantity: '1' }],
              'OPENING',
            ),
            /opening stock cannot be entered/u,
          );
          // A place on the wrong side of the line: the review says which.
          const wrong = await c.preview(
            await c.adjustment([
              { item: seal, quantity: '3', otherSide: true },
            ]),
          );
          assert.deepEqual(wrong, {
            kind: 'refused',
            message:
              'Line 1: a positive adjustment adds stock at its To location and names no From location. Nothing was posted and stock did not change.',
          });
          await c.agree('after three refusals', 1335, 734);
        });

        await t.test(
          'a receipt waits for what was scrapped of it',
          async () => {
            const item = await p.newItem();
            await p.receive(item, [['2', '10']]);
            const scrap = await c.adjustment([{ item, quantity: '-1' }]);
            await c.post(scrap);
            // The next take is at the same average, and the last cent leaves.
            await p.take(item, '1');
            assert.deepEqual(await c.value(item), ['0', '0.00', '0']);
            await p.agrees('after scrap and a take');
          },
        );

        await t.test(
          'short here, found there: one average, no cent twice',
          async () => {
            const before = await c.balances();
            const only = await p.newItem();
            await p.receive(only, [['1', '9.99']]);
            await c.post(
              await c.adjustment([
                { item: only, quantity: '-1' },
                { item: only, quantity: '1', location: south },
              ]),
            );
            assert.deepEqual(await c.balances(), {
              stock: before.stock + 999,
              differences: before.differences,
            });
            assert.deepEqual(await c.value(only), ['1', 'CAD 9.99', '0']);
            await p.agrees('after the only unit changed place');
            // 10.00 on three, two of them in two lines each way.
            const three = await p.newItem();
            await p.receive(three, [
              ['1', '3.33'],
              ['2', '3.335'],
            ]);
            const start = await c.balances();
            await c.post(
              await c.adjustment([
                { item: three, quantity: '-1' },
                { item: three, quantity: '1', location: south },
                { item: three, quantity: '-1' },
                { item: three, quantity: '1', location: south },
              ]),
            );
            assert.deepEqual(await c.balances(), start);
            assert.deepEqual(await c.value(three), ['3', 'CAD 10.00', '0']);
            await p.agrees('after thirds changed place');
          },
        );

        await t.test('a unit by its serial number', async () => {
          await switchStockTracking(
            w.pool,
            { tenantId: w.scope.t, environmentId: w.scope.e },
            await seatStaffAccount(
              w.pool,
              { tenantId: w.scope.t, environmentId: w.scope.e },
              'staff-owner',
            ),
            COMPANY,
          );
          const drill = randomUUID();
          await world.invoke('item_create', {
            recordId: drill,
            relations: {},
            values: {
              [ns + 'field.item_sku']: 'DRILL',
              [ns + 'field.item_name']: 'Drill',
              [ns + 'field.item_base_unit']: 'EA',
              [ns + 'field.item_tracking']: ns + 'option.item_tracking_unit',
            },
          });
          const count = await c.reviewed([
            { item: drill, physical: '1', number: 'D-1' },
            { item: drill, physical: '1', number: 'D-2' },
          ]);
          const asked = await c.preview(count);
          assert.ok(asked?.kind === 'refused' && asked.asks?.length === 2);
          await c.post(
            count,
            Object.fromEntries(asked.asks.map(({ id }) => [id, '100'])),
          );
          await assert.rejects(
            c.confirm(
              await c.adjustment([{ item: drill, quantity: '-1' }]),
              null,
            ),
            /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
          );
          const scrap = await c.adjustment(
            [{ item: drill, quantity: '-1', number: 'D-1' }],
            'DAMAGED',
          );
          const shown = await c.post(scrap);
          assert.equal(shown.rows[0]![1], 'Drill D-1');
          assert.deepEqual(await c.value(drill), ['1', 'CAD 100.00', '0']);
          // Gone is gone: the same number leaves only once.
          await assert.rejects(
            c.confirm(
              await c.adjustment([
                { item: drill, quantity: '-1', number: 'D-1' },
              ]),
              null,
            ),
          );
          await p.agrees('after a serial was scrapped');
        });

        await t.test(
          'units held for an order are named, not taken',
          async () => {
            const customer = await w.master('party').catch(() => p.supplier);
            await world.invoke('party_role_create', {
              recordId: randomUUID(),
              values: {
                [ns + 'field.party_role_kind']: ns + 'option.customer',
                [ns + 'field.party_role_status']: ns + 'option.active',
              },
              relations: { [ns + 'relation.party_role_party']: customer },
            });
            const order = await salesOrder(world, customer, [
              { item: seal, quantity: '4', price: '5' },
            ]);
            const hold = await world.create(
              'reservation',
              {
                item_id: seal,
                location_id: w.location,
                number: 'RSV-1',
                quantity: '4',
                reason: 'Arranged',
                state: `${ns}option.reservation_state_draft`,
                unit_id: 'EA',
              },
              { order_line: order.lines[0]! },
            );
            const reserved = await world.invoke('reservation_reserve', {
              recordId: hold.recordId,
              expectedRevision: hold.revision,
            });
            assert.equal(reserved.outcome, 'succeeded');
            const before = await c.balances();
            for (const step of [
              await c.adjustment([{ item: seal, quantity: '-2' }]),
              await c.reviewed([{ item: seal, physical: '3' }]),
            ])
              await assert.rejects(c.confirm(step, null), (error: unknown) => {
                const { details } = error as {
                  details?: { sentence?: string };
                };
                assert.match(
                  String(details?.sentence),
                  new RegExp(
                    `^Line 1, Part 1: fewer would be left than are held for sales order ${order.number}\\. `,
                    'u',
                  ),
                );
                return true;
              });
            assert.deepEqual(await c.balances(), before);
            await c.post(await c.adjustment([{ item: seal, quantity: '-1' }]));
            await p.agrees('after the one that was free');
          },
        );

        await t.test(
          'COUNT-ORDER-2: written off by hand, then the count posted',
          async () => {
            const o = countOrder(w.pool, w.f.storage, c, w.location);
            const item = await p.newItem();
            await p.receive(item, [['20', '10']]);
            const before = await c.balances();
            /** What the accounts changed by: one piece at 10.00 left, once. */
            const leftOnce = async () => {
              await p.agrees('after the piece that is gone');
              const now = await c.balances();
              assert.deepEqual(
                [
                  now.stock - before.stock,
                  now.differences - before.differences,
                ],
                [-1000, 1000],
              );
            };
            const count = await c.counting([{ item, physical: '19' }]);
            const step = await c.review(count);
            const scrap = await c.adjustment([{ item, quantity: '-1' }]);
            await c.post(scrap);
            const refused = await o.outcome(step);
            assert.equal(refused.code, 'INVENTORY_COUNT_EXPECTED_STALE');
            assert.match(
              refused.words,
              /^Stock was written off, added, moved to or from another of your companies, or became your own equipment here after it was counted: line 1\. Line 1, .*taken out by an adjustment, 1 EA \(.+\)\. .*press Return to counting\./u,
            );
            await leftOnce();
            // Read again without counting: refused, and what moved is named.
            const back = await o.reopen(step);
            const again = await o.reviewing(back);
            assert.equal(again.code, 'INVENTORY_COUNT_EXPECTED_STALE');
            assert.match(
              again.words,
              /^Stock moved here after it was counted/u,
            );
            await c.enterAgain(count.lines[0]!, '19');
            await o.post(await c.review(back));
            assert.equal(await o.onHand(item), '19');
            await leftOnce();
          },
        );
      },
      true,
      'purchases',
    ),
);
