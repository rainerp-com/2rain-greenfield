// postgres-suite: postgres-206 (estimate 110 s)
/**
 * FREIGHT-COST-1: a cost that arrives after the goods, on the ledger's own
 * functions, in a company with stock in the books. The expected cents are this
 * file's own arithmetic, never the code under test.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockCosts } from '../helpers/stock-cost-world.js';

test(
  'a late cost joins the goods still in stock and the cost of the goods gone',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await stockCosts(w, p);

        await t.test('10 in at 8.00, 4 gone, 12.00 of freight', async () => {
          const item = await p.newItem();
          await p.receive(item, [['10', '8']]);
          await p.take(item, '4');
          const bill = await c.bill(1200);
          assert.deepEqual(await c.balances(), {
            stock: 4800,
            sales: 3200,
            clearing: -8000,
            freight: 1200,
            owed: -1200,
          });
          const [line] = await c.received(item);
          const added = await c.add(bill, {
            amount: '12.00',
            split: 'value',
            receipts: line!,
          });
          // 6 of 10 are left: 7.20 stays, 4.80 is gone.
          assert.deepEqual(await c.balances(), {
            stock: 5520,
            sales: 3680,
            clearing: -8000,
            freight: 0,
            owed: -1200,
          });
          await p.agrees('after the freight');
          // The next take carries its part: 3 of 6 at 55.20.
          await p.take(item, '3');
          assert.equal((await c.balances()).stock, 2760);
          await p.agrees('after a take that carries freight');
          await assert.rejects(
            c.undo(bill, added.id),
            /stockCost\.stockLeftSince/u,
          );
          await assert.rejects(c.voidBill(bill), /stockCost\.sourceInUse/u);
          await p.take(item, '3');
          assert.equal((await c.balances()).stock, 0);
          await p.agrees('when nothing is left');
        });

        await t.test(
          'several arrivals, spread three ways to the cent',
          async () => {
            const [a, b, d] = [
              await p.newItem(),
              await p.newItem(),
              await p.newItem(),
            ];
            await p.receive(a, [['1', '10']]);
            await p.receive(b, [['1', '10']]);
            await p.receive(d, [['2', '10']]);
            const [la, lb, ld] = [
              (await c.received(a))[0]!,
              (await c.received(b))[0]!,
              (await c.received(d))[0]!,
            ];
            const lines = [la, lb, ld].join(',');
            const before = await c.balances();
            const bill = await c.bill(30_00);
            const split = async (args: Parameters<typeof c.plan>[1]) =>
              (await c.plan(bill, args)).lines.map((l) => [
                l.movement,
                l.share,
              ]);
            // 1.00 by value 10:10:20 is 25, 25, 50 cents.
            assert.deepEqual(
              await split({ amount: '1.00', split: 'value', receipts: lines }),
              [
                [la, '25'],
                [lb, '25'],
                [ld, '50'],
              ],
            );
            // 1.00 over two equal lines and one more: 33.33.. each; the spare cent to the first.
            const third = await p.newItem();
            await p.receive(third, [['1', '10']]);
            const lt = (await c.received(third))[0]!;
            assert.deepEqual(
              await split({
                amount: '1.00',
                split: 'quantity',
                receipts: [la, lb, lt].join(','),
              }),
              [
                [la, '34'],
                [lb, '33'],
                [lt, '33'],
              ],
            );
            assert.deepEqual(
              await split({
                amount: '1.00',
                split: 'typed',
                receipts: `${ld}=0.99,${la}=0.01,${lb}=0`,
              }),
              [
                [la, '1'],
                [lb, '0'],
                [ld, '99'],
              ],
            );
            const refusals: [Parameters<typeof c.plan>[1], RegExp][] = [
              [
                { amount: '1.00', split: 'typed', receipts: `${la}=0.99` },
                /typedTotal: 99/u,
              ],
              [
                { amount: '30.01', split: 'value', receipts: la },
                /moreThanLeft: 3000/u,
              ],
              [
                { amount: '1.001', split: 'value', receipts: la },
                /amountInvalid/u,
              ],
              [{ amount: '0', split: 'value', receipts: la }, /amountInvalid/u],
              [
                { amount: '1', split: 'value', receipts: '' },
                /receiptNeeded|receiptUnavailable/u,
              ],
              [
                { amount: '1', split: 'value', receipts: `${la},${la}` },
                /receiptRepeated/u,
              ],
              [
                { amount: '1', split: 'value', receipts: bill },
                /receiptUnavailable/u,
              ],
              [
                { amount: '1', split: 'typed', receipts: la },
                /receiptUnavailable/u,
              ],
            ];
            for (const [args, reason] of refusals)
              await assert.rejects(
                c.plan(bill, args),
                reason,
                JSON.stringify(args),
              );
            assert.deepEqual(
              await c.balances(),
              {
                ...before,
                stock: before.stock + 1000,
                clearing: before.clearing - 1000,
                freight: before.freight + 3000,
                owed: before.owed - 3000,
              },
              'a review or a refusal wrote something',
            );
          },
        );

        await t.test('an undo is the exact mirror, once', async () => {
          const item = await p.newItem();
          await p.receive(item, [['3', '1']]);
          await p.take(item, '1');
          const bill = await c.bill(100);
          const before = await c.balances();
          const [line] = await c.received(item);
          const args = {
            amount: '1.00',
            split: 'value',
            receipts: line!,
          } as const;
          const added = await c.add(bill, args);
          // 2 of 3 are left: 0.67 stays, 0.33 is gone.
          assert.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock + 67,
            sales: before.sales + 33,
            freight: before.freight - 100,
          });
          await assert.rejects(
            c.add(bill, args),
            /moreThanLeft: 0/u,
            'one charge was added twice',
          );
          await c.undo(bill, added.id);
          assert.deepEqual(await c.balances(), before);
          await p.agrees('after the undo');
          await assert.rejects(c.undo(bill, added.id), /alreadyUndone/u);
          // The bill is free again: the cost goes in once more, or the bill is voided.
          const again = await c.add(bill, args);
          await assert.rejects(c.voidBill(bill), /sourceInUse/u);
          await c.undo(bill, again.id);
          await c.voidBill(bill);
          await assert.rejects(
            c.add(bill, args),
            /nothingCharged/u,
            'a void bill still gave a cost',
          );
          const slips = await p.take(item, '2');
          await p.putBack(slips);
          await p.agrees('after goods moved again');
        });

        await t.test(
          'an undo waits for goods that took a part of the cost',
          async () => {
            const item = await p.newItem();
            await p.receive(item, [['4', '1']]);
            const bill = await c.bill(200);
            const before = await c.balances();
            const [line] = await c.received(item);
            const added = await c.add(bill, {
              amount: '2',
              split: 'value',
              receipts: line!,
            });
            const slip = await p.take(item, '3');
            await assert.rejects(c.undo(bill, added.id), /stockLeftSince/u);
            await p.putBack(slip, '2');
            await assert.rejects(
              c.undo(bill, added.id),
              /stockLeftSince/u,
              'one is still out',
            );
            await p.putBack(slip);
            await c.undo(bill, added.id);
            assert.deepEqual(await c.balances(), before);
            await p.agrees('after everything came back');
          },
        );

        await t.test(
          'nothing goes into a closed month, and the bill’s own day is used',
          async () => {
            const item = await p.newItem();
            await p.receive(item, [['2', '3']]);
            const [line] = await c.received(item);
            const day = async (offset: number) =>
              (
                await w.pool.query<{ day: string }>(
                  'SELECT (CURRENT_DATE+$1::int)::text AS day',
                  [offset],
                )
              ).rows[0]!.day;
            const old = await c.bill(100, await day(-40));
            const args = {
              amount: '1',
              split: 'value',
              receipts: line!,
            } as const;
            const arrived = (
              await w.pool.query<{ day: string }>(
                'SELECT business_day::text AS day FROM platform.inventory_movement_facts WHERE movement_id=$1',
                [line],
              )
            ).rows[0]!.day;
            assert.equal(
              (await c.plan(old, args)).date,
              arrived,
              'dated before the goods arrived',
            );
            const early = await c.bill(100, await day(-40));
            const { id } = await c.add(early, args);
            await setClosedThroughAsOwner(
              w.pool,
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [COMPANY, arrived],
            );
            await assert.rejects(c.plan(old, args), /stockCost\.closed: /u);
            await assert.rejects(c.add(old, args), /stockCost\.closed: /u);
            const kept = await c.balances();
            await assert.rejects(c.undo(early, id), /stockCost\.closed: /u);
            assert.deepEqual(await c.balances(), kept);
          },
        );
      },
      true,
      'enrol',
    ),
);
