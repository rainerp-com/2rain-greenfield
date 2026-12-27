// postgres-suite: postgres-235 (estimate 75 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

const refused = (message: RegExp) => (error: unknown) =>
  error instanceof InventoryPostingError && message.test(error.message);

test(
  'SUPPLIER-CREDIT-1: goods not yet billed go back out of the books at their receipt cost',
  { timeout: 600_000 },
  async (t) => {
    await withStockDocuments(
      false,
      async (w) => {
        const { pool, scope, world } = w;
        const setup = await actualReceiptBooks(pool, scope);
        const books = stockReceipts(w, await w.master('party'));
        const db = await pool.connect();
        const keys = [scope.t, scope.e, COMPANY];
        try {
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
            keys.slice(0, 2),
          );
          const movementOf = async (receipt: string) =>
            (
              await db.query<{ id: string }>(
                'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                [receipt],
              )
            ).rows[0]!.id;
          const receive = async (quantity: string, unitCost: string) => {
            const received = await books.receive(
              [{ quantity, unitCost }],
              COMPANY,
            );
            assert.equal(received.result.outcome, 'succeeded');
            const movement = await movementOf(received.receipt);
            const back = (part: string) =>
              books.supplierReturn(
                received,
                [{ orderLine: 0, movement, quantity: part, unitCost }],
                COMPANY,
              );
            return { received, movement, back };
          };
          const send = async (
            input: Awaited<ReturnType<typeof books.supplierReturn>>,
            key = randomUUID(),
          ) => {
            const result = await world.invoke('goods_receipt_return', input, {
              idempotencyKey: key,
            });
            assert.equal(result.outcome, 'succeeded');
            return input.recordId;
          };
          /** Stock, received-not-billed and the goods, in cents and units. */
          const state = async () => {
            const { rows } = await db.query<{
              stock: string;
              clearing: string;
              units: string;
              cents: string;
              entries: string;
            }>(
              `SELECT
                (SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.inventory_asset') AS stock,
                (SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.accrued_liability') AS clearing,
                (SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text FROM platform.inventory_movement_facts m
                  WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3)) AS units,
                (SELECT coalesce(sum(k.minor_delta),0)::text FROM platform.inventory_cost_components k
                  WHERE (k.tenant_id,k.environment_id,k.company_id)=($1,$2,$3)) AS cents,
                (SELECT count(*)::text FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3)) AS entries`,
              keys,
            );
            return rows[0]!;
          };
          /** Every independent check of the books agrees. */
          const agree = async (why: string) => {
            const stock = await db.query(
              'SELECT difference,first_movement FROM north_star_internal.stock_books_reconcile($1)',
              [COMPANY],
            );
            assert.deepEqual(
              stock.rows,
              [{ difference: '0', first_movement: null }],
              `${why}: stock and books disagree`,
            );
            const clearing = await db.query<{
              difference: string;
              unmatched_count: string;
              first_unmatched: string | null;
              expected_minor: string;
            }>(
              'SELECT difference,unmatched_count,first_unmatched,expected_minor FROM north_star_internal.bill_clearing_reconcile($1)',
              [COMPANY],
            );
            assert.deepEqual(
              clearing.rows,
              [
                {
                  difference: '0',
                  unmatched_count: '0',
                  first_unmatched: null,
                  expected_minor: (await state()).clearing,
                },
              ],
              `${why}: received-not-billed does not reconcile`,
            );
          };
          const open = async (movement: string) =>
            (
              await db.query(
                "SELECT trim_scale(open_quantity)::text AS units,open_minor::text AS cents FROM north_star_internal.bill_lock_receipts($1,'CAD',ARRAY[$2::uuid])",
                [COMPANY, movement],
              )
            ).rows[0];

          await t.test(
            'three at 3.3333 go back one at a time and leave no cent',
            async () => {
              const { back } = await receive('3', '3.3333');
              const cents = [];
              for (let part = 0; part < 3; part++) {
                const id = await send(await back('1'));
                cents.push(
                  (
                    await db.query<{ cents: string }>(
                      'SELECT k.minor_delta::text AS cents FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id) WHERE m.source_record_id=$1',
                      [id],
                    )
                  ).rows[0]!.cents,
                );
                await agree(`part ${part + 1}`);
              }
              assert.deepEqual(
                cents,
                ['-333', '-334', '-333'],
                'a part left at another value than its share of the receipt',
              );
              const { stock, clearing, units } = await state();
              assert.deepEqual([stock, clearing, units], ['0', '0', '0']);
            },
          );

          await t.test(
            'what stays can be billed to the cent: 2 and 4 at 1.335',
            async () => {
              for (const [quantity, left] of [
                ['2', { units: '1', cents: '134' }],
                ['4', { units: '3', cents: '401' }],
              ] as const) {
                const { back, movement } = await receive(quantity, '1.335');
                await send(await back('1'));
                assert.deepEqual(
                  await open(movement),
                  left,
                  'the rest can never be billed: its cents are not quantity x price',
                );
                await agree(`${quantity} at 1.335`);
                await send(await back(left.units));
              }
              const { stock, clearing, units } = await state();
              assert.deepEqual([stock, clearing, units], ['0', '0', '0']);
            },
          );

          const ten = await receive('10', '5');
          await t.test(
            'four of ten go back: stock 30.00, received-not-billed 30.00, six left to bill',
            async () => {
              const key = randomUUID();
              const input = await ten.back('4');
              await send(input, key);
              await agree('four of ten back');
              const after = await state();
              assert.deepEqual(
                [after.stock, after.clearing, after.units, after.cents],
                ['3000', '3000', '6', '3000'],
                'the goods did not leave at the cost of their receipt',
              );
              assert.deepEqual(
                await open(ten.movement),
                { units: '6', cents: '3000' },
                'goods that went back can still be billed',
              );
              assert.deepEqual(
                (
                  await db.query(
                    `SELECT l.line_number::int AS n,l.role_id AS role,l.side,l.amount::text AS amount,x.reason_code AS reason
                       FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                       JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.transaction_id)=(x.tenant_id,x.environment_id,x.record_id)
                      WHERE m.source_record_id=$1 ORDER BY l.line_number`,
                    [input.recordId],
                  )
                ).rows,
                [
                  ['inventory_asset', 'C'],
                  ['accrued_liability', 'D'],
                ].map(([role, side], index) => ({
                  n: index + 1,
                  role: 'northstar.ledger:role.' + role,
                  side,
                  amount: '2000',
                  reason: 'stock.supplierReturn',
                })),
              );
              await send(input, key);
              assert.deepEqual(
                await state(),
                after,
                'one return was posted twice',
              );
            },
          );

          await t.test('more than is left is refused', async () => {
            const before = await state();
            await assert.rejects(
              async () => send(await ten.back('7')),
              refused(/More is being sent back|between zero and ordered/u),
            );
            assert.deepEqual(await state(), before);
          });

          await t.test(
            'the receipt cannot be reversed whole any more',
            async () => {
              const before = await state();
              const reversal = await books.reversal(
                ten.received,
                [{ orderLine: 0, movement: ten.movement, quantity: '-6' }],
                COMPANY,
              );
              await assert.rejects(
                books.submit(reversal),
                refused(/Reverse the whole original receipt|exceeds/u),
              );
              assert.deepEqual(await state(), before);
            },
          );

          await t.test('two returns at once take the goods once', async () => {
            const inputs = [await ten.back('4'), await ten.back('4')];
            const results = await Promise.allSettled(
              inputs.map((i) => send(i)),
            );
            assert.equal(
              results.filter((r) => r.status === 'fulfilled').length,
              1,
              'two returns took the same goods',
            );
            const { stock, clearing, units } = await state();
            assert.deepEqual([stock, clearing, units], ['1000', '1000', '2']);
            await agree('two at once');
          });

          await t.test(
            'goods used at an average cannot take away value that is not there',
            async () => {
              // 2 at 5.00 are left. 2 at 8.00 come in: 4 for 26.00.
              const dear = await receive('2', '8');
              const op = w.f.operation.operationId;
              await setup.enableIssue(op);
              const slip = await w.draft('2');
              const reviewed = await w.review(slip.id, op);
              assert.equal(
                (await w.post(reviewed, randomUUID(), reviewed.grant, op))
                  .outcome,
                'succeeded',
              );
              const before = await state();
              assert.deepEqual([before.units, before.cents], ['2', '1300']);
              await assert.rejects(
                async () => send(await dear.back('2')),
                refused(/sold or used at an average cost/u),
                'a return left less than nothing on the shelf',
              );
              assert.deepEqual(await state(), before);
              await send(await dear.back('1'));
              const { units, cents } = await state();
              assert.deepEqual([units, cents], ['1', '500']);
              await agree('after a sale');
            },
          );

          await t.test(
            'a closed day and a receipt that waits for the books are refused',
            async () => {
              const last = await receive('1', '5');
              await setClosedThroughAsOwner(
                pool,
                'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1',
                [COMPANY],
              );
              const waiting = await receive('1', '5');
              const before = await state();
              await assert.rejects(
                async () => send(await last.back('1')),
                refused(/books are closed for this day/u),
              );
              await assert.rejects(
                async () => send(await waiting.back('1')),
                refused(/still waits for the books/u),
              );
              assert.deepEqual(await state(), before);
            },
          );
        } finally {
          db.release();
        }
      },
      true,
      'returns',
    );
  },
);
