// postgres-suite: postgres-198 (estimate 104 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { inventoryValueReader } from '../helpers/inventory-value-reader.js';

const refused = (message: RegExp) => (error: unknown) =>
  error instanceof InventoryPostingError && message.test(error.message);

test(
  'SUPPLIER-CREDIT-1: an owner-built return sends lines of a priced arrival back',
  { timeout: 600_000 },
  async (t) => {
    await withStockDocuments(
      'part',
      async (w) => {
        const { pool, scope, world, f, field, ns } = w;
        const setup = await actualReceiptBooks(pool, scope);
        const receive = f.operation.operationId;
        const back = f.fullReturn!;
        const sendBack = back.operation.operationId;
        await setup.enable(receive);
        const db = await pool.connect();
        const keys = [scope.t, scope.e, COMPANY];
        try {
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
            keys.slice(0, 2),
          );
          const post = async (record: string, operation: string) => {
            const reviewed = await w.review(record, operation);
            const result = await w.post(
              reviewed,
              randomUUID(),
              reviewed.grant,
              operation,
            );
            assert.equal(result.outcome, 'succeeded');
            return reviewed.review;
          };
          const arrive = async (
            lines: readonly { quantity: string; unitCost: string }[],
          ) => {
            const id = await w.createHeader();
            const ids = [];
            for (const [index, line] of lines.entries()) {
              const recordId = randomUUID();
              const created = await world.invoke(f.name + '_line_create', {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [field(f.name + '_line_number')]: String(index + 1),
                  [field(f.name + '_line_side')]:
                    `${ns}option.${f.name}_line_side_debit`,
                  [f.block.roles.quantity]: line.quantity,
                  [f.block.roles.unit]: 'EA',
                  [f.block.roles.unitCost]: line.unitCost,
                },
                relations: {
                  [f.block.lines.relation]: id,
                  [f.block.roles.item]: w.item,
                  [f.block.roles.location]: w.location,
                  [f.block.roles.costObject]: w.cost,
                },
              });
              assert.equal(created.outcome, 'succeeded');
              ids.push(recordId);
            }
            await world.invoke(f.name + '_ready', {
              recordId: id,
              expectedRevision: 1,
            });
            await post(id, receive);
            return { id, lines: ids };
          };
          const totals = async () =>
            (
              await db.query<{
                stock: string;
                clearing: string;
                units: string;
                cents: string;
              }>(
                `SELECT
                  (SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                    WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.inventory_asset') AS stock,
                  (SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                    WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.accrued_liability') AS clearing,
                  (SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text FROM platform.inventory_movement_facts m
                    WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3)) AS units,
                  (SELECT coalesce(sum(k.minor_delta),0)::text FROM platform.inventory_cost_components k
                    WHERE (k.tenant_id,k.environment_id,k.company_id)=($1,$2,$3)) AS cents`,
                keys,
              )
            ).rows[0]!;
          const agree = async (why: string) => {
            assert.deepEqual(
              (
                await db.query(
                  'SELECT difference,first_movement FROM north_star_internal.stock_books_reconcile($1)',
                  [COMPANY],
                )
              ).rows,
              [{ difference: '0', first_movement: null }],
              `${why}: stock and books disagree`,
            );
            assert.deepEqual(
              (
                await db.query(
                  'SELECT difference,unmatched_count,first_unmatched,expected_minor FROM north_star_internal.bill_clearing_reconcile($1)',
                  [COMPANY],
                )
              ).rows,
              [
                {
                  difference: '0',
                  unmatched_count: '0',
                  first_unmatched: null,
                  expected_minor: (await totals()).clearing,
                },
              ],
              `${why}: received-not-billed does not reconcile`,
            );
          };

          const arrival = await arrive([
            { quantity: '10', unitCost: '5' },
            { quantity: '3', unitCost: '3.3333' },
          ]);
          assert.deepEqual(await totals(), {
            stock: '6000',
            clearing: '6000',
            units: '13',
            cents: '6000',
          });

          await t.test(
            'the action is off until a person enables it',
            async () => {
              const early = await w.createReturn(arrival.id, undefined, [
                { line: arrival.lines[0]!, quantity: '4' },
              ]);
              await assert.rejects(
                w.review(early, sendBack),
                refused(/not switched on/u),
              );
            },
          );
          await setup.enable(sendBack);

          await t.test(
            'four of ten go back at 5.00; the review says it in words',
            async () => {
              const review = await post(
                await w.createReturn(arrival.id, undefined, [
                  { line: arrival.lines[0]!, quantity: '4' },
                ]),
                sendBack,
              );
              assert.match(
                review.summary,
                /back to the supplier .*Send back 4 of 10 at the cost they were received at, CAD 20\.00\./u,
              );
              assert.deepEqual(await totals(), {
                stock: '4000',
                clearing: '4000',
                units: '9',
                cents: '4000',
              });
              await agree('four of ten');
            },
          );

          await t.test(
            'three at 3.3333 go back one at a time: 3.33, 3.34, 3.33',
            async () => {
              const cents = [];
              for (let part = 0; part < 3; part++) {
                const before = Number((await totals()).cents);
                await post(
                  await w.createReturn(arrival.id, undefined, [
                    { line: arrival.lines[1]!, quantity: '1' },
                  ]),
                  sendBack,
                );
                cents.push(before - Number((await totals()).cents));
                await agree(`part ${part + 1}`);
              }
              assert.deepEqual(cents, [333, 334, 333]);
            },
          );

          await t.test('more than is left is refused', async () => {
            const before = await totals();
            const id = await w.createReturn(arrival.id, undefined, [
              { line: arrival.lines[0]!, quantity: '7' },
            ]);
            await assert.rejects(
              w.review(id, sendBack),
              refused(/Only 6 of this line can still be sent back, not 7\./u),
            );
            assert.deepEqual(await totals(), before);
          });

          await t.test('two at once take the goods once', async () => {
            const returns = [];
            for (let n = 0; n < 2; n++) {
              const id = await w.createReturn(arrival.id, undefined, [
                { line: arrival.lines[0]!, quantity: '4' },
              ]);
              returns.push(await w.review(id, sendBack));
            }
            const results = await Promise.allSettled(
              returns.map((r) => w.post(r, randomUUID(), r.grant, sendBack)),
            );
            assert.equal(
              results.filter((r) => r.status === 'fulfilled').length,
              1,
              'two returns took the same goods',
            );
            const { units, cents } = await totals();
            assert.deepEqual([units, cents], ['2', '1000']);
            await agree('two at once');
          });

          await t.test('the value page follows the books', async () => {
            const costs = inventoryValueReader({
              runtime: w.runtime,
              pool,
              ns,
              item: w.item,
            });
            assert.deepEqual(await costs.shown(), ['CAD 10.00', 'CAD 5', '0']);
          });
        } finally {
          db.release();
        }
      },
      true,
      'enrol',
      'receive',
    );
  },
);
