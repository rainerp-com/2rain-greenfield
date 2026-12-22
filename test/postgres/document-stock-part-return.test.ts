// postgres-suite: postgres-900 (estimate 90 s)
/**
 * RETURN-PART-1: putting back part of a slip, in a company whose stock is in
 * the books. A return names lines of the original slip and a quantity each;
 * its cost is the cost the parts went out at, its journal its own new lines on
 * the accounts and the record of the issue.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';

const quantityRefusal = (sentence: string) => (error: unknown) => {
  assert.equal(
    (error as { code?: string }).code,
    'INVENTORY_DOCUMENT_RETURN_QUANTITY',
    String(error),
  );
  assert.ok(String(error).endsWith(sentence), String(error));
  return true;
};

test(
  'parts of a slip come back at the cost they went out at, to the cent',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const { pool, scope, cost: job } = w;

        // [quantity out, [received quantity, unit cost], put back, cents]
        const cases = [
          [
            '3',
            [
              ['1', '3.34'],
              ['2', '3.33'],
            ],
            ['1', '1', '1'],
            '333 334 333',
          ],
          [
            '3',
            [
              ['1', '0.01'],
              ['2', '0'],
            ],
            ['1', '1', '1'],
            '0 1 0',
          ],
          [
            '3',
            [
              ['2', '0.01'],
              ['1', '0'],
            ],
            ['1', '1', '1'],
            '1 0 1',
          ],
          [
            '7',
            [
              ['1', '10'],
              ['6', '0'],
            ],
            ['2', '3', '2'],
            '286 428 286',
          ],
          [
            '6',
            [
              ['1', '10'],
              ['5', '0'],
            ],
            ['1', '1', '1', '1', '1', '1'],
            '167 166 167 167 166 167',
          ],
          [
            '2.5',
            [
              ['1', '3.33'],
              ['1.5', '0'],
            ],
            ['0.5', '2'],
            '67 266',
          ],
          [
            '2',
            [
              ['1', '0.05'],
              ['1', '0'],
            ],
            ['1', '1'],
            '3 2',
          ],
          ['4', [['4', '0']], ['1'], '0'],
        ] as const;
        for (const [index, [out, costs, parts, cents]] of cases.entries())
          await t.test(
            `case ${String(index + 1)}: ${out} out, ${parts.join(' + ')} back is ${cents} cents`,
            async () => {
              const slip = await p.slipOf(out, costs);
              const ids: string[] = [];
              for (const quantity of parts)
                ids.push((await p.putBack(slip, quantity)).id);
              const back = await p.returns(slip);
              assert.deepEqual(
                back.map((r) => r.quantity),
                [...parts],
              );
              assert.equal(back.map((r) => r.minor).join(' '), cents);
              for (const [i, r] of back.entries()) {
                assert.equal(r.line, slip.line, 'the fact names the slip line');
                assert.equal(
                  r.outcome,
                  r.minor === '0' ? 'zeroValue' : 'posted',
                );
                assert.deepEqual(
                  await p.journal(ids[i]!),
                  r.minor === '0'
                    ? []
                    : [
                        {
                          reason: 'stock.shipmentPartReturn',
                          line: 1,
                          account: 'cost',
                          side: 'C',
                          amount: r.minor,
                          named: job,
                        },
                        {
                          reason: 'stock.shipmentPartReturn',
                          line: 2,
                          account: 'asset',
                          side: 'D',
                          amount: r.minor,
                          named: null,
                        },
                      ],
                  'a part debits stock and credits cost of sales on the same record',
                );
              }
              await p.agrees('after ' + cents);
            },
          );

        await t.test(
          'the cost is the one it went out at, whatever the average is now',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            await p.receive(slip.item, [['5', '6']]);
            const { reviewed } = await p.putBack(slip, '2');
            assert.match(
              reviewed.review.summary,
              /^Return stock from issue .*\. Restore 2 of 7 and reverse CAD 10\.00 of the original cost of sales/u,
            );
            assert.equal((await p.returns(slip))[0]!.minor, '1000');
            await p.agrees('after a part return at the old cost');
          },
        );

        await t.test('what cannot come back is refused in words', async () => {
          const slip = await p.slipOf('7', [['7', '5']]);
          const other = await p.slipOf('1', [['1', '5']]);
          const { line } = slip;
          await assert.rejects(
            p.reviewBack(slip, [{ line, quantity: '0' }]),
            quantityRefusal(
              'Enter a quantity above zero for each line to put back.',
            ),
          );
          await assert.rejects(
            p.reviewBack(slip, [{ line: other.line, quantity: '1' }]),
            quantityRefusal('A line to put back is not a line of this slip.'),
            'a line of another slip was accepted',
          );
          await assert.rejects(
            p.reviewBack(slip, [
              { line, quantity: '1' },
              { line, quantity: '1' },
            ]),
            quantityRefusal('Each line can be put back once on one slip.'),
          );
          await p.putBack(slip, '3');
          await assert.rejects(
            p.reviewBack(slip, [{ line, quantity: '5' }]),
            quantityRefusal('Only 4 is still out, not 5.'),
          );
          await p.putBack(slip);
          assert.deepEqual(
            (await p.returns(slip)).map((r) => [r.quantity, r.minor]),
            [
              ['3', '1500'],
              ['4', '2000'],
            ],
            'nothing typed is everything still out',
          );
          await assert.rejects(
            p.reviewBack(slip, []),
            quantityRefusal('Everything taken with this slip is already back.'),
          );
        });

        await t.test(
          'a retry answers with its own return, also after a later one',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            const key = randomUUID();
            const all = await p.reviewBack(slip, []);
            const first = await p.reviewBack(slip, [
              { line: slip.line, quantity: '2' },
            ]);
            const posted = await p.confirm(first, key);
            await assert.rejects(
              p.confirm(all),
              { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' },
              'a review of 7 put back 5',
            );
            await p.putBack(slip, '4');
            for (const again of [key, randomUUID()])
              assert.deepEqual(
                (await p.confirm(first, again)).trust,
                posted.trust,
                'the retry was judged on what is left',
              );
            assert.deepEqual(
              (await p.returns(slip)).map((r) => r.quantity),
              ['2', '4'],
            );
          },
        );

        await t.test(
          'two people putting back 4 of 7 at once: one posts, one reviews again',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            const lines = [{ line: slip.line, quantity: '4' }];
            const reviews = [
              await p.reviewBack(slip, lines),
              await p.reviewBack(slip, lines),
            ];
            const race = await Promise.allSettled(
              reviews.map((r) => p.confirm(r)),
            );
            assert.deepEqual(race.map((r) => r.status).sort(), [
              'fulfilled',
              'rejected',
            ]);
            assert.deepEqual(
              (await p.returns(slip)).map((r) => [r.quantity, r.minor]),
              [['4', '2000']],
            );
          },
        );

        await t.test(
          'the receipt under parts still out stays; all back frees it',
          async () => {
            const item = await p.newItem();
            const { receipt } = await p.receive(item, [['7', '5']]);
            const slip = await p.take(item, '7');
            const returnable = () =>
              p.scoped((db) =>
                db.query(
                  `SELECT north_star_internal.stock_require_receipt_returnable($1,$2,$3,m.transaction_id)
                     FROM platform.inventory_movement_facts m WHERE m.source_record_id=$4`,
                  [scope.t, scope.e, COMPANY, receipt],
                ),
              );
            await p.putBack(slip, '2');
            await assert.rejects(
              returnable(),
              /stockAccounting\.receiptInUse/u,
              'the receipt under 5 parts still out could be reversed',
            );
            await p.putBack(slip);
            await returnable();
          },
        );

        await t.test(
          'a held part releases its own cents; the other parts do not wait',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            await p.scoped((db) =>
              p.account(db, p.accounts.cost, '5000', 'cost_of_sales', false),
            );
            const held = await p.putBack(slip, '2');
            assert.deepEqual(await p.journal(held.id), []);
            assert.equal(
              (await p.agrees('with a part held')).held_minor,
              '1000',
            );
            const { tx } = (await p.returns(slip))[0]!;
            const release = () =>
              p.scoped((db) =>
                db.query(
                  'SELECT north_star_internal.stock_release_hold($1,$2,clock_timestamp())',
                  [COMPANY, tx],
                ),
              );
            await assert.rejects(release(), /ledger\.accountInactive/u);
            await p.scoped((db) =>
              p.account(db, p.accounts.cost, '5000', 'cost_of_sales'),
            );
            const free = await p.putBack(slip, '1');
            assert.equal((await p.journal(free.id))[0]!.amount, '500');
            await release();
            assert.deepEqual(
              (await p.journal(held.id)).map((l) => [
                l.reason,
                l.account,
                l.side,
                l.amount,
                l.named,
              ]),
              [
                ['stock.release', 'cost', 'C', '1000', job],
                ['stock.release', 'asset', 'D', '1000', null],
              ],
              'the release posted another amount than the held part',
            );
            assert.equal((await p.agrees('after the release')).held_minor, '0');
          },
        );

        await t.test('a closed ledger holds the part', async () => {
          const slip = await p.slipOf('2', [['2', '5']]);
          const closed = (value: string) =>
            setClosedThroughAsOwner(
              pool,
              `UPDATE platform.ledger_companies SET closed_through=${value} WHERE company_id=$1`,
              [COMPANY],
            );
          await closed('current_date+1');
          try {
            await p.putBack(slip, '1');
          } finally {
            await closed('NULL');
          }
          assert.equal((await p.returns(slip))[0]!.outcome, 'held');
        });

        await t.test(
          'the record of an archived job takes no new cost line',
          async () => {
            const slip = await p.slipOf('2', [['2', '5']]);
            const archive = (value: string) =>
              pool.query(
                `UPDATE ${w.table(w.f.block.header.entity)} SET archived_at=${value} WHERE record_id=$1`,
                [job],
              );
            const reviewed = await p.reviewBack(slip, [
              { line: slip.line, quantity: '1' },
            ]);
            await archive('clock_timestamp()');
            try {
              await assert.rejects(p.confirm(reviewed), {
                code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
              });
            } finally {
              await archive('NULL');
            }
            assert.deepEqual(await p.returns(slip), []);
          },
        );

        await t.test(
          'the job keeps the cost of what is still out',
          async () => {
            const own = await w.createHeader();
            const item = await p.newItem();
            await p.receive(item, [
              ['1', '3.34'],
              ['2', '3.33'],
            ]);
            const drafted = await w.draft('3', undefined, false, item, own);
            await w.post(await w.review(drafted.id));
            const slip = { id: drafted.id, line: drafted.line, item };
            const cost = async () => {
              const pl = (await w.world.read(w.f.name, own))
                .costObjectProfitAndLoss;
              assert.ok(pl?.status === 'available');
              return [pl.totals?.[0]?.cost, pl.partsNotIncluded];
            };
            const seen = [await cost()];
            for (let i = 0; i < 3; i += 1) {
              await p.putBack(slip, '1');
              seen.push(await cost());
            }
            assert.deepEqual(seen, [
              ['10.00', 0],
              ['6.67', 0],
              ['3.33', 0],
              ['0.00', 0],
            ]);
          },
        );

        await t.test(
          'the stock check names a part whose cents are not its share',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            await p.putBack(slip, '2');
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [scope.t, scope.e],
              );
              await db.query("SET LOCAL session_replication_role='replica'");
              // The cent is wrong in the fact, the decision and the journal alike.
              await db.query(
                `WITH m AS (SELECT * FROM platform.inventory_movement_facts WHERE effect='return' AND source_line_id=$1),
                   k AS (UPDATE platform.inventory_cost_components k SET minor_delta=1001 FROM m WHERE k.movement_id=m.movement_id),
                   l AS (UPDATE platform.ledger_lines l SET amount=1001 FROM platform.stock_accounting_outcomes o,m
                     WHERE o.transaction_id=m.transaction_id AND l.entry_id=o.entry_id)
                 UPDATE platform.stock_accounting_outcomes o SET known_minor=1001 FROM m WHERE o.transaction_id=m.transaction_id`,
                [slip.line],
              );
              const { rows } = await db.query<{ first_movement: string }>(
                'SELECT first_movement FROM north_star_internal.stock_books_reconcile($1)',
                [COMPANY],
              );
              assert.ok(rows[0]?.first_movement, 'a wrong cent went unnoticed');
            } finally {
              await db.query('ROLLBACK');
              db.release();
            }
          },
        );
      },
      true,
      'enrol',
    ),
);
