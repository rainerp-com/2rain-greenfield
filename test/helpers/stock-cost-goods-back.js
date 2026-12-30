"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.goodsBack = goodsBack;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const stock_books_fixture_js_1 = require("./stock-books-fixture.js");
/** FREIGHT-COST-1: one-line arrivals that go back to the supplier or are taken back, and parts that are merged. */
function goodsBack(w, p) {
    const arrive = async (item, quantity, unitCost, at) => {
        const received = await p.receive(item, [[quantity, unitCost]], at);
        const { rows } = await w.pool.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [received.receipt]);
        return { received, item, quantity, unitCost, movement: rows[0].id };
    };
    const said = (run) => run.then((result) => {
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return null;
    }, (error) => String(error));
    /** A return to the supplier, not posted yet. */
    const draftBack = (arrival, quantity, at) => (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item: arrival.item }, p.supplier).supplierReturn(arrival.received, [
        {
            orderLine: 0,
            movement: arrival.movement,
            quantity,
            unitCost: arrival.unitCost,
        },
    ], agent_world_js_1.COMPANY, at);
    /** Goods go back to the supplier; null, or why not. */
    const sendBack = async (arrival, quantity, at) => said(w.world.invoke('goods_receipt_return', await draftBack(arrival, quantity, at), { idempotencyKey: (0, node_crypto_1.randomUUID)() }));
    /** The whole arrival is void: it never came. */
    const takeBack = async (arrival, at) => {
        const books = (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item: arrival.item }, p.supplier);
        return said(books.submit(await books.reversal(arrival.received, [
            {
                orderLine: 0,
                movement: arrival.movement,
                quantity: `-${arrival.quantity}`,
            },
        ], agent_world_js_1.COMPANY, 'reversal', at)));
    };
    const post = async (kind, values, relations) => {
        const draft = await w.world.create('vendor_' + kind, values, relations);
        const posted = await w.world.invoke('vendor_' + kind + '_post', {
            recordId: draft.recordId,
            expectedRevision: draft.revision,
        });
        strict_1.default.equal(posted.outcome, 'succeeded');
        return draft.recordId;
    };
    /** Billed, paid and its order closed: what a merge asks of an arrival. */
    const settle = async (arrival) => {
        const { order } = arrival.received;
        const at = new Date().toISOString();
        const bill = await post('bill', {
            state: w.ns + 'option.vendor_bill_state_draft',
            bill_date: at,
            supplier_total: arrival.quantity,
        }, { order });
        await post('payment', {
            state: w.ns + 'option.vendor_payment_state_draft',
            payment_date: at,
            amount: arrival.quantity,
            method: w.ns + 'option.vendor_payment_method_cheque',
        }, { bill });
        const { rows } = await w.pool.query(`SELECT revision::text FROM ${w.table(w.ns + 'entity.purchase_order')} WHERE record_id=$1`, [order]);
        const closed = await w.world.invoke('purchase_order_close', {
            recordId: order,
            expectedRevision: Number(rows[0].revision),
        });
        strict_1.default.equal(closed.outcome, 'succeeded');
    };
    const merge = async (duplicateId, keepId) => {
        const pair = { entityId: w.ns + 'entity.item', duplicateId, keepId };
        const seen = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.preview(view, pair));
        strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
        const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
            ...pair,
            ...seen.confirmation,
            requestKey: (0, node_crypto_1.randomUUID)(),
        }));
        strict_1.default.equal(answer.kind, 'merged', JSON.stringify(answer));
    };
    /** Units on hand, and the cents of the goods and of what was added to them. */
    const holds = async (item) => {
        const { rows } = await w.pool.query(`SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS units,(coalesce(sum(k.minor_delta),0)+coalesce(
          (SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s WHERE s.item_id=$1),0))::text AS minor
         FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.item_id=$1`, [item]);
        return [rows[0].units, rows[0].minor];
    };
    return { arrive, draftBack, sendBack, takeBack, settle, merge, holds };
}
