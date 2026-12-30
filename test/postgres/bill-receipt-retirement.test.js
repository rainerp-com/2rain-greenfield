"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-253 (estimate 86 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const stage_receipt_bill_js_1 = require("../helpers/stage-receipt-bill.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
(0, node_test_1.default)('a receipt reversal refuses a live bill even with zero cents consumed', async () => {
    await (0, document_stock_world_js_1.withStockDocuments)(false, async (w) => {
        const { pool, scope, master } = w;
        await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, scope);
        const books = (0, stock_books_fixture_js_1.stockReceipts)(w, await master('party'));
        const keys = [scope.t, scope.e];
        const db = await pool.connect();
        try {
            await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", keys);
            const movements = async (id) => (await db.query('SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [id])).rows;
            const reconcile = async () => (await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY])).rows;
            const outcome = async (id) => (await db.query(`SELECT o.transaction_id FROM platform.stock_accounting_outcomes o
     JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
     WHERE m.source_record_id=$1`, [id])).rows;
            const received = await books.receive([{ quantity: '2', unitCost: '4' }], agent_world_js_1.COMPANY);
            strict_1.default.equal(received.result.outcome, 'succeeded');
            const [source] = await movements(received.receipt);
            const mirror = await books.reversal(received, [
                {
                    orderLine: 0,
                    movement: source.movement_id,
                    quantity: '-2',
                },
            ], agent_world_js_1.COMPANY);
            const before = await reconcile();
            const state = async () => (await db.query(`SELECT (SELECT count(*) FROM platform.stock_clearing_retirements WHERE movement_id=$1) AS retired,
                    (SELECT count(*) FROM platform.bill_clearing_settlements WHERE movement_id=$1) AS billed,
                    (SELECT count(*) FROM platform.ledger_entries WHERE tenant_id=$2 AND environment_id=$3) AS journals`, [source.movement_id, ...keys])).rows;
            const balances = await state();
            await (0, stage_receipt_bill_js_1.withStagedBill)(db, () => books.submit(mirror));
            strict_1.default.deepEqual(await movements(mirror.recordId), [], 'refusal left a stock movement');
            strict_1.default.deepEqual(await outcome(mirror.recordId), [], 'refusal left a posting outcome');
            strict_1.default.deepEqual(await state(), balances, 'refusal left a retirement, settlement or journal');
            strict_1.default.deepEqual(await reconcile(), before, 'refusal changed the books');
            const posted = await books.submit(mirror);
            strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
            strict_1.default.equal((await state())[0].retired, '1', 'the unbilled receipt could not be reversed');
            strict_1.default.deepEqual((await reconcile()).map((r) => [
                r.asset_minor,
                r.clearing_minor,
                r.difference,
            ]), [['0', '0', '0']], 'the successful retry did not balance');
        }
        finally {
            db.release();
        }
    }, false, 'enrol');
});
