"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-235 (estimate 75 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
const refused = (message) => (error) => error instanceof inventory_posting_error_js_1.InventoryPostingError && message.test(error.message);
(0, node_test_1.default)('SUPPLIER-CREDIT-1: goods not yet billed go back out of the books at their receipt cost', { timeout: 600_000 }, async (t) => {
    await (0, document_stock_world_js_1.withStockDocuments)(false, async (w) => {
        const { pool, scope, world } = w;
        const setup = await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, scope);
        const books = (0, stock_books_fixture_js_1.stockReceipts)(w, await w.master('party'));
        const db = await pool.connect();
        const keys = [scope.t, scope.e, agent_world_js_1.COMPANY];
        try {
            await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", keys.slice(0, 2));
            const movementOf = async (receipt) => (await db.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [receipt])).rows[0].id;
            const receive = async (quantity, unitCost) => {
                const received = await books.receive([{ quantity, unitCost }], agent_world_js_1.COMPANY);
                strict_1.default.equal(received.result.outcome, 'succeeded');
                const movement = await movementOf(received.receipt);
                const back = (part) => books.supplierReturn(received, [{ orderLine: 0, movement, quantity: part, unitCost }], agent_world_js_1.COMPANY);
                return { received, movement, back };
            };
            const send = async (input, key = (0, node_crypto_1.randomUUID)()) => {
                const result = await world.invoke('goods_receipt_return', input, {
                    idempotencyKey: key,
                });
                strict_1.default.equal(result.outcome, 'succeeded');
                return input.recordId;
            };
            /** Stock, received-not-billed and the goods, in cents and units. */
            const state = async () => {
                const { rows } = await db.query(`SELECT
                (SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.inventory_asset') AS stock,
                (SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.accrued_liability') AS clearing,
                (SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text FROM platform.inventory_movement_facts m
                  WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3)) AS units,
                (SELECT coalesce(sum(k.minor_delta),0)::text FROM platform.inventory_cost_components k
                  WHERE (k.tenant_id,k.environment_id,k.company_id)=($1,$2,$3)) AS cents,
                (SELECT count(*)::text FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3)) AS entries`, keys);
                return rows[0];
            };
            /** Every independent check of the books agrees. */
            const agree = async (why) => {
                const stock = await db.query('SELECT difference,first_movement FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
                strict_1.default.deepEqual(stock.rows, [{ difference: '0', first_movement: null }], `${why}: stock and books disagree`);
                const clearing = await db.query('SELECT difference,unmatched_count,first_unmatched,expected_minor FROM north_star_internal.bill_clearing_reconcile($1)', [agent_world_js_1.COMPANY]);
                strict_1.default.deepEqual(clearing.rows, [
                    {
                        difference: '0',
                        unmatched_count: '0',
                        first_unmatched: null,
                        expected_minor: (await state()).clearing,
                    },
                ], `${why}: received-not-billed does not reconcile`);
            };
            const open = async (movement) => (await db.query("SELECT trim_scale(open_quantity)::text AS units,open_minor::text AS cents FROM north_star_internal.bill_lock_receipts($1,'CAD',ARRAY[$2::uuid])", [agent_world_js_1.COMPANY, movement])).rows[0];
            await t.test('three at 3.3333 go back one at a time and leave no cent', async () => {
                const { back } = await receive('3', '3.3333');
                const cents = [];
                for (let part = 0; part < 3; part++) {
                    const id = await send(await back('1'));
                    cents.push((await db.query('SELECT k.minor_delta::text AS cents FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id) WHERE m.source_record_id=$1', [id])).rows[0].cents);
                    await agree(`part ${part + 1}`);
                }
                strict_1.default.deepEqual(cents, ['-333', '-334', '-333'], 'a part left at another value than its share of the receipt');
                const { stock, clearing, units } = await state();
                strict_1.default.deepEqual([stock, clearing, units], ['0', '0', '0']);
            });
            await t.test('what stays can be billed to the cent: 2 and 4 at 1.335', async () => {
                for (const [quantity, left] of [
                    ['2', { units: '1', cents: '134' }],
                    ['4', { units: '3', cents: '401' }],
                ]) {
                    const { back, movement } = await receive(quantity, '1.335');
                    await send(await back('1'));
                    strict_1.default.deepEqual(await open(movement), left, 'the rest can never be billed: its cents are not quantity x price');
                    await agree(`${quantity} at 1.335`);
                    await send(await back(left.units));
                }
                const { stock, clearing, units } = await state();
                strict_1.default.deepEqual([stock, clearing, units], ['0', '0', '0']);
            });
            const ten = await receive('10', '5');
            await t.test('four of ten go back: stock 30.00, received-not-billed 30.00, six left to bill', async () => {
                const key = (0, node_crypto_1.randomUUID)();
                const input = await ten.back('4');
                await send(input, key);
                await agree('four of ten back');
                const after = await state();
                strict_1.default.deepEqual([after.stock, after.clearing, after.units, after.cents], ['3000', '3000', '6', '3000'], 'the goods did not leave at the cost of their receipt');
                strict_1.default.deepEqual(await open(ten.movement), { units: '6', cents: '3000' }, 'goods that went back can still be billed');
                strict_1.default.deepEqual((await db.query(`SELECT l.line_number::int AS n,l.role_id AS role,l.side,l.amount::text AS amount,x.reason_code AS reason
                       FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                       JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.transaction_id)=(x.tenant_id,x.environment_id,x.record_id)
                      WHERE m.source_record_id=$1 ORDER BY l.line_number`, [input.recordId])).rows, [
                    ['inventory_asset', 'C'],
                    ['accrued_liability', 'D'],
                ].map(([role, side], index) => ({
                    n: index + 1,
                    role: 'northstar.ledger:role.' + role,
                    side,
                    amount: '2000',
                    reason: 'stock.supplierReturn',
                })));
                await send(input, key);
                strict_1.default.deepEqual(await state(), after, 'one return was posted twice');
            });
            await t.test('more than is left is refused', async () => {
                const before = await state();
                await strict_1.default.rejects(async () => send(await ten.back('7')), refused(/More is being sent back|between zero and ordered/u));
                strict_1.default.deepEqual(await state(), before);
            });
            await t.test('the receipt cannot be reversed whole any more', async () => {
                const before = await state();
                const reversal = await books.reversal(ten.received, [{ orderLine: 0, movement: ten.movement, quantity: '-6' }], agent_world_js_1.COMPANY);
                await strict_1.default.rejects(books.submit(reversal), refused(/Reverse the whole original receipt|exceeds/u));
                strict_1.default.deepEqual(await state(), before);
            });
            await t.test('two returns at once take the goods once', async () => {
                const inputs = [await ten.back('4'), await ten.back('4')];
                const results = await Promise.allSettled(inputs.map((i) => send(i)));
                strict_1.default.equal(results.filter((r) => r.status === 'fulfilled').length, 1, 'two returns took the same goods');
                const { stock, clearing, units } = await state();
                strict_1.default.deepEqual([stock, clearing, units], ['1000', '1000', '2']);
                await agree('two at once');
            });
            await t.test('goods used at an average cannot take away value that is not there', async () => {
                // 2 at 5.00 are left. 2 at 8.00 come in: 4 for 26.00.
                const dear = await receive('2', '8');
                const op = w.f.operation.operationId;
                await setup.enableIssue(op);
                const slip = await w.draft('2');
                const reviewed = await w.review(slip.id, op);
                strict_1.default.equal((await w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, op))
                    .outcome, 'succeeded');
                const before = await state();
                strict_1.default.deepEqual([before.units, before.cents], ['2', '1300']);
                await strict_1.default.rejects(async () => send(await dear.back('2')), refused(/sold or used at an average cost/u), 'a return left less than nothing on the shelf');
                strict_1.default.deepEqual(await state(), before);
                await send(await dear.back('1'));
                const { units, cents } = await state();
                strict_1.default.deepEqual([units, cents], ['1', '500']);
                await agree('after a sale');
            });
            await t.test('a closed day and a receipt that waits for the books are refused', async () => {
                const last = await receive('1', '5');
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                const waiting = await receive('1', '5');
                const before = await state();
                await strict_1.default.rejects(async () => send(await last.back('1')), refused(/books are closed for this day/u));
                await strict_1.default.rejects(async () => send(await waiting.back('1')), refused(/still waits for the books/u));
                strict_1.default.deepEqual(await state(), before);
            });
        }
        finally {
            db.release();
        }
    }, true, 'returns');
});
