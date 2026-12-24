// postgres-suite: postgres-356 (estimate 110 s)
/**
 * COUNT-BOOKS-1: a count, scrap or damage in a company that keeps its stock in
 * the books, on real PostgreSQL through the released operations. The expected
 * cents are this file's own arithmetic, never the code under test.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { countBooks } from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';

const NO_ACCOUNT = /has no account for stock differences yet/u;

test(
  'a counted difference is booked against Stock differences, to the cent, once',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await countBooks(w, p);
        /** The ledger, the item's own book and the value page are one. */
        const agree = async (when: string, stock: number, gone: number) => {
          assert.deepEqual(
            await c.balances(),
            { stock, differences: gone },
            when,
          );
          const row = await p.agrees(when);
          assert.deepEqual(
            [row.fact_minor, row.asset_minor, row.held_minor],
            [String(stock), String(stock), '0'],
            when,
          );
        };
        const refused = async (
          step: Parameters<typeof c.preview>[0],
          words: RegExp,
        ) => {
          const shown = await c.preview(step);
          assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
          assert.match(shown.message, words);
          await assert.rejects(c.confirm(step, null), words);
        };

        let first: Awaited<ReturnType<typeof c.reviewed>>;
        const seal = await p.newItem();
        await t.test(
          'without the account nothing posts, in words',
          async () => {
            await p.receive(seal, [['7', '2.67']]);
            first = await c.reviewed([{ item: seal, physical: '6' }]);
            await refused(first, NO_ACCOUNT);
            await agree('after the refusal', 1869, 0);
            assert.equal((await c.value(seal))[0], '7');
            // Two accounts are as unclear as none.
            const second = randomUUID();
            await c.account();
            await c.account(true, second, '5201');
            await refused(first, /more than one active account/u);
            await c.account(false, second, '5201');
          },
        );

        await t.test('7 at 2.67, counted 6: 2.67 out, 16.02 left', async () => {
          const shown = await c.post(first);
          assert.equal(
            shown.summary,
            'CAD 2.67 goes from Inventory to 5200 5200.',
          );
          assert.deepEqual(shown.rows, [['1', 'Part 1', '-1 EA', 'CAD -2.67']]);
          assert.deepEqual(await c.entry(first.recordId), [
            'stock.difference D stock_differences 267',
            'stock.difference C inventory_asset 267',
          ]);
          await agree('after the count', 1602, 267);
          assert.deepEqual(await c.value(seal), ['6', 'CAD 16.02', '0']);
          // Pressed again, by anyone: nothing more.
          await assert.rejects(c.confirm(first, shown));
          await agree('after a second press', 1602, 267);
        });

        await t.test('reversed: the exact mirror, once', async () => {
          const back = await c.reversal(first.recordId);
          await c.post(back);
          assert.deepEqual(await c.entry(back.recordId), [
            'stock.differenceMirror C stock_differences 267',
            'stock.differenceMirror D inventory_asset 267',
          ]);
          await agree('after the reversal', 1869, 0);
          assert.deepEqual(await c.value(seal), ['7', 'CAD 18.69', '0']);
          await assert.rejects(c.reversal(first.recordId));
        });

        await t.test('found: in at the average the shelf has', async () => {
          const count = await c.reviewed([{ item: seal, physical: '9' }]);
          const shown = await c.post(count);
          assert.equal(
            shown.summary,
            'CAD 5.34 goes from 5200 5200 to Inventory.',
          );
          assert.deepEqual(await c.entry(count.recordId), [
            'stock.difference D inventory_asset 534',
            'stock.difference C stock_differences 534',
          ]);
          await agree('after finding two', 2403, -534);
          // Corrected: there are 8. The correction is a difference of its own.
          const correction = await c.reviewed([{ item: seal, physical: '8' }], {
            kind: 'correction',
            supersedes: count.recordId,
          });
          await c.post(correction);
          await agree('after the correction', 2136, -267);
          assert.deepEqual(await c.value(seal), ['8', 'CAD 21.36', '0']);
        });

        await t.test(
          'cents: thirds lose none, the last unit takes the rest',
          async () => {
            const before = await c.balances();
            const item = await p.newItem();
            await p.receive(item, [
              ['1', '3.33'],
              ['2', '3.335'],
            ]);
            // 10.00 on three: 3.33, then 3.34 of 6.67 (half up), then 3.33.
            for (const [left, cents] of [
              ['2', 667],
              ['1', 333],
              ['0', 0],
            ] as const) {
              await c.post(await c.reviewed([{ item, physical: left }]));
              assert.equal(
                (await c.balances()).stock - before.stock,
                cents,
                left + ' left',
              );
              await p.agrees('with ' + left + ' left');
            }
            assert.deepEqual(await c.value(item), ['0', '0.00', '0']);
          },
        );

        await t.test(
          'missing and found on one count: one entry, and nothing in sum',
          async () => {
            const [a, b] = [await p.newItem(), await p.newItem()];
            await p.receive(a, [['4', '2.67']]);
            await p.receive(b, [['4', '2.67']]);
            const before = await c.balances();
            const count = await c.reviewed([
              { item: a, physical: '3' },
              { item: b, physical: '5' },
              { item: seal, physical: '8' },
            ]);
            const shown = await c.post(count);
            assert.equal(
              shown.rows.length,
              2,
              'the unchanged line is not booked',
            );
            assert.equal((await c.entry(count.recordId)).length, 4);
            assert.deepEqual(await c.balances(), before);
            await p.agrees('after a count that adds up to nothing');
            // Stock taken afterwards leaves at the unchanged average.
            await p.take(a, '3');
            await p.take(b, '5');
            assert.equal((await c.balances()).stock, before.stock - 8 * 267);
            await p.agrees('after both are used');
          },
        );

        await t.test(
          'a count that finds nothing different posts, and books nothing',
          async () => {
            const before = await c.balances();
            const count = await c.reviewed([{ item: seal, physical: '8' }]);
            assert.equal(
              (await c.post(count)).summary,
              'Nothing is different, so no entry is booked.',
            );
            assert.deepEqual(await c.entry(count.recordId), []);
            assert.deepEqual(await c.balances(), before);
            await p.agrees('after an equal count');
          },
        );

        await t.test(
          'scrap and damage: the same entry, with a reason',
          async () => {
            const before = await c.balances();
            const scrap = await c.adjustment([{ item: seal, quantity: '-2' }]);
            await c.post(scrap);
            assert.deepEqual(await c.entry(scrap.recordId), [
              'stock.difference D stock_differences 534',
              'stock.difference C inventory_asset 534',
            ]);
            assert.deepEqual(await c.balances(), {
              stock: before.stock - 534,
              differences: before.differences + 534,
            });
            await p.agrees('after scrap');
            // More than there is: refused, nothing changed.
            await assert.rejects(
              c.confirm(
                await c.adjustment([{ item: seal, quantity: '-7' }]),
                null,
              ),
            );
            await p.agrees('after too much scrap');
            await refused(
              await c.adjustment([{ item: seal, quantity: '1' }], 'OPENING'),
              /opening stock cannot be entered/u,
            );
          },
        );

        await t.test(
          'found with no known cost: held until somebody gives one',
          async () => {
            const before = await c.balances();
            const item = await p.newItem();
            const count = await c.reviewed([{ item, physical: '2' }]);
            const shown = await c.preview(count);
            assert.ok(shown?.kind === 'refused' && shown.asks?.length === 1);
            assert.match(
              shown.message,
              /was found and has no known cost\. This waits until somebody gives it a cost/u,
            );
            await assert.rejects(c.confirm(count, null), /no known cost/u);
            assert.deepEqual(await c.balances(), before);
            const { id } = shown.asks[0]!;
            for (const typed of ['', 'cheap', '-1', '1.2345678']) {
              const again = await c.preview(count, { [id]: typed });
              assert.equal(again?.kind, 'refused', typed);
            }
            await c.post(count, { [id]: '3.25' });
            assert.deepEqual(await c.entry(count.recordId), [
              'stock.difference D inventory_asset 650',
              'stock.difference C stock_differences 650',
            ]);
            assert.deepEqual(await c.value(item), ['2', 'CAD 6.50', '0']);
            await p.agrees('after a stated cost');
            // Zero is a cost when it is said.
            const free = await p.newItem();
            const gift = await c.reviewed([{ item: free, physical: '1' }]);
            const asked = await c.preview(gift);
            assert.ok(asked?.kind === 'refused');
            await c.post(gift, { [asked.asks![0]!.id]: '0' });
            assert.deepEqual(await c.entry(gift.recordId), []);
            assert.deepEqual(await c.value(free), ['1', 'CAD 0.00', '0']);
            await p.agrees('after a cost of zero');
            // What was found and used since is not taken back by a reversal.
            await p.take(item, '1');
            const back = await c.reversal(count.recordId).catch(() => null);
            if (back) await assert.rejects(c.confirm(back, null));
            await p.agrees('after a refused reversal');
          },
        );

        await t.test(
          'stock that moved after the review stops the post',
          async () => {
            const count = await c.reviewed([{ item: seal, physical: '5' }]);
            await p.take(seal, '1');
            const before = await c.balances();
            await assert.rejects(
              c.confirm(count, null),
              /Press Return to counting/u,
            );
            assert.deepEqual(await c.balances(), before);
          },
        );

        await t.test(
          'figures that changed since they were read are not posted',
          async () => {
            const item = await p.newItem();
            await p.receive(
              item,
              [['4', '1']],
              new Date(Date.now() - 60_000).toISOString(),
            );
            const count = await c.reviewed([{ item, physical: '3' }]);
            const shown = c.said(await c.preview(count));
            const carried = shown.carries!.stockDifference as {
              digest: string;
            };
            assert.match(carried.digest, /^[0-9a-f]{64}$/u);
            await assert.rejects(
              c.confirm(count, {
                ...shown,
                carries: { stockDifference: { digest: 'a'.repeat(64) } },
              }),
              /changed since you read it/u,
            );
            assert.equal((await c.confirm(count, shown)).outcome, 'succeeded');
          },
        );

        await t.test('two people press at once: one entry', async () => {
          const before = await c.balances();
          const count = await c.reviewed([{ item: seal, physical: '4' }]);
          const shown = await c.preview(count);
          const pressed = await Promise.allSettled([
            c.confirm(count, shown),
            c.confirm(count, shown),
            c.confirm(count, shown),
          ]);
          assert.equal(
            pressed.filter((r) => r.status === 'fulfilled').length,
            1,
          );
          assert.equal((await c.entry(count.recordId)).length, 2);
          assert.equal((await c.balances()).stock, before.stock - 267);
          // Two counts of one item at once: each books what it still finds.
          const [x, y] = [
            await c.reviewed([{ item: seal, physical: '3' }]),
            await c.reviewed([{ item: seal, physical: '3' }]),
          ];
          await Promise.allSettled([c.confirm(x, null), c.confirm(y, null)]);
          assert.equal((await c.balances()).stock, before.stock - 2 * 267);
          await p.agrees('after presses at once');
        });

        await t.test(
          'a closed month takes no count, no scrap and no reversal',
          async () => {
            const posted = await c.reviewed([{ item: seal, physical: '2' }]);
            await c.post(posted);
            const count = await c.reviewed([{ item: seal, physical: '1' }]);
            const scrap = await c.adjustment([{ item: seal, quantity: '-1' }]);
            const back = await c.reversal(posted.recordId);
            const before = await c.balances();
            const close = (sql: string) =>
              setClosedThroughAsOwner(
                w.pool,
                `UPDATE platform.ledger_companies SET closed_through=${sql} WHERE company_id=$1`,
                [COMPANY],
              );
            await close(
              'north_star_internal.ledger_business_day(company_id,now())',
            ).catch(async () => close("(now() AT TIME ZONE 'UTC')::date+1"));
            for (const step of [count, scrap])
              await refused(step, /the books are closed through/u);
            await assert.rejects(c.confirm(back, null), /closed through/u);
            assert.deepEqual(await c.balances(), before);
            await close('NULL');
            await c.post(back);
            await p.agrees('after the month was opened again');
          },
        );

        await t.test(
          'an account only a posting of stock writes to',
          async () => {
            const today = new Date().toISOString().slice(0, 10);
            await assert.rejects(
              p.scoped((db) =>
                db.query(
                  `SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,'manual',
                   jsonb_build_object('civil',$2::text),'CAD',$3::jsonb,'{}',NULL)`,
                  [
                    COMPANY,
                    today,
                    JSON.stringify([
                      { accountId: c.differences, side: 'D', amount: 100 },
                      { accountId: p.accounts.cost, side: 'C', amount: 100 },
                    ]),
                  ],
                ),
              ),
              /ledger\.originClaimRequired/u,
            );
          },
        );
      },
      true,
      'enrol',
    ),
);
