"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-278 (estimate 104 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const inventory_value_reader_js_1 = require("../helpers/inventory-value-reader.js");
const refused = (message) => (error) => error instanceof inventory_posting_error_js_1.InventoryPostingError && message.test(error.message);
(0, node_test_1.default)('SUPPLIER-CREDIT-1: an owner-built return sends lines of a priced arrival back', { timeout: 600_000 }, async (t) => {
    await (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
        const { pool, scope, world, f, field, ns } = w;
        const setup = await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, scope);
        const receive = f.operation.operationId;
        const back = f.fullReturn;
        const sendBack = back.operation.operationId;
        await setup.enable(receive);
        const db = await pool.connect();
        const keys = [scope.t, scope.e, agent_world_js_1.COMPANY];
        try {
            await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", keys.slice(0, 2));
            const post = async (record, operation) => {
                const reviewed = await w.review(record, operation);
                const result = await w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, operation);
                strict_1.default.equal(result.outcome, 'succeeded');
                return reviewed.review;
            };
            const arrive = async (lines) => {
                const id = await w.createHeader();
                const ids = [];
                for (const [index, line] of lines.entries()) {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    const created = await world.invoke(f.name + '_line_create', {
                        recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [field(f.name + '_line_number')]: String(index + 1),
                            [field(f.name + '_line_side')]: `${ns}option.${f.name}_line_side_debit`,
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
                    strict_1.default.equal(created.outcome, 'succeeded');
                    ids.push(recordId);
                }
                await world.invoke(f.name + '_ready', {
                    recordId: id,
                    expectedRevision: 1,
                });
                await post(id, receive);
                return { id, lines: ids };
            };
            const totals = async () => (await db.query(`SELECT
                  (SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                    WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.inventory_asset') AS stock,
                  (SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text FROM platform.ledger_lines l
                    WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.role_id='northstar.ledger:role.accrued_liability') AS clearing,
                  (SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text FROM platform.inventory_movement_facts m
                    WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3)) AS units,
                  (SELECT coalesce(sum(k.minor_delta),0)::text FROM platform.inventory_cost_components k
                    WHERE (k.tenant_id,k.environment_id,k.company_id)=($1,$2,$3)) AS cents`, keys)).rows[0];
            const agree = async (why) => {
                strict_1.default.deepEqual((await db.query('SELECT difference,first_movement FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY])).rows, [{ difference: '0', first_movement: null }], `${why}: stock and books disagree`);
                strict_1.default.deepEqual((await db.query('SELECT difference,unmatched_count,first_unmatched,expected_minor FROM north_star_internal.bill_clearing_reconcile($1)', [agent_world_js_1.COMPANY])).rows, [
                    {
                        difference: '0',
                        unmatched_count: '0',
                        first_unmatched: null,
                        expected_minor: (await totals()).clearing,
                    },
                ], `${why}: received-not-billed does not reconcile`);
            };
            const arrival = await arrive([
                { quantity: '10', unitCost: '5' },
                { quantity: '3', unitCost: '3.3333' },
            ]);
            strict_1.default.deepEqual(await totals(), {
                stock: '6000',
                clearing: '6000',
                units: '13',
                cents: '6000',
            });
            await t.test('the action is off until a person enables it', async () => {
                const early = await w.createReturn(arrival.id, undefined, [
                    { line: arrival.lines[0], quantity: '4' },
                ]);
                await strict_1.default.rejects(w.review(early, sendBack), refused(/not switched on/u));
            });
            await setup.enable(sendBack);
            await t.test('four of ten go back at 5.00; the review says it in words', async () => {
                const review = await post(await w.createReturn(arrival.id, undefined, [
                    { line: arrival.lines[0], quantity: '4' },
                ]), sendBack);
                strict_1.default.match(review.summary, /back to the supplier .*Send back 4 of 10 at the cost they were received at, CAD 20\.00\./u);
                strict_1.default.deepEqual(await totals(), {
                    stock: '4000',
                    clearing: '4000',
                    units: '9',
                    cents: '4000',
                });
                await agree('four of ten');
            });
            await t.test('three at 3.3333 go back one at a time: 3.33, 3.34, 3.33', async () => {
                const cents = [];
                for (let part = 0; part < 3; part++) {
                    const before = Number((await totals()).cents);
                    await post(await w.createReturn(arrival.id, undefined, [
                        { line: arrival.lines[1], quantity: '1' },
                    ]), sendBack);
                    cents.push(before - Number((await totals()).cents));
                    await agree(`part ${part + 1}`);
                }
                strict_1.default.deepEqual(cents, [333, 334, 333]);
            });
            await t.test('more than is left is refused', async () => {
                const before = await totals();
                const id = await w.createReturn(arrival.id, undefined, [
                    { line: arrival.lines[0], quantity: '7' },
                ]);
                await strict_1.default.rejects(w.review(id, sendBack), refused(/Only 6 of this line can still be sent back, not 7\./u));
                strict_1.default.deepEqual(await totals(), before);
            });
            await t.test('two at once take the goods once', async () => {
                const returns = [];
                for (let n = 0; n < 2; n++) {
                    const id = await w.createReturn(arrival.id, undefined, [
                        { line: arrival.lines[0], quantity: '4' },
                    ]);
                    returns.push(await w.review(id, sendBack));
                }
                const results = await Promise.allSettled(returns.map((r) => w.post(r, (0, node_crypto_1.randomUUID)(), r.grant, sendBack)));
                strict_1.default.equal(results.filter((r) => r.status === 'fulfilled').length, 1, 'two returns took the same goods');
                const { units, cents } = await totals();
                strict_1.default.deepEqual([units, cents], ['2', '1000']);
                await agree('two at once');
            });
            await t.test('the value page follows the books', async () => {
                const costs = (0, inventory_value_reader_js_1.inventoryValueReader)({
                    runtime: w.runtime,
                    pool,
                    ns,
                    item: w.item,
                });
                strict_1.default.deepEqual(await costs.shown(), ['CAD 10.00', 'CAD 5', '0']);
            });
        }
        finally {
            db.release();
        }
    }, true, 'enrol', 'receive');
});
