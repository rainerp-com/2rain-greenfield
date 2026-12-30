"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-560 (estimate 243 s)
/**
 * SUPPLIER-CREDIT-1 on PostgreSQL: goods go back in a company that keeps no
 * stock in its books. They leave at the cost they arrived at, nothing is
 * journalled, and nothing waits for a credit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
(0, node_test_1.default)('SUPPLIER-CREDIT-1: a company that keeps no stock in its books', async () => {
    await (0, supplier_credit_world_js_1.withSupplierCredit)('supplier-credit-nobooks', async (w) => {
        const { operation: op } = w;
        const supplier = await w.supplier('ACME');
        const lot = await w.buy(supplier, await w.item('PLAIN'), [
            { quantity: '10', cost: '5' },
        ]);
        const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
        const said = await w.confirm(sent.id, op.sendBack);
        strict_1.default.doesNotMatch(said.summary, /credit expected/u);
        strict_1.default.equal(await w.waiting(supplier_credit_world_js_1.T.sent, sent.id), null);
        strict_1.default.deepEqual(await w.balances(), {});
        // BATCH-258: the true reason, and the ordinary credit note as the way.
        const credit = await w.draftCredit(supplier, sent, [
            { line: sent.lines[0], quantity: '4', amount: '20' },
        ]);
        await strict_1.default.rejects(w.review(credit, op.issueCredit), /does not keep its stock in the books.*Enter what the supplier credits as an ordinary credit note/u);
        const [left] = (await w.pool.query(`SELECT trim_scale(sum(m.quantity_delta))::text AS quantity,sum(k.minor_delta)::text AS minor
             FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
            WHERE m.item_id=$1`, [lot.itemId])).rows;
        strict_1.default.deepEqual(left, { quantity: '6', minor: '3000' });
        // Stock only ever begins in the books on a company that never moved any,
        // so no arrival from before can wait there without a clearing row; the
        // books refuse one all the same (stockAccounting.returnBeforeBooks).
        await strict_1.default.rejects((0, actual_receipt_books_js_1.actualReceiptBooks)(w.pool, w.scope), /stockAccounting\.nonEmpty/u);
    }, false);
});
