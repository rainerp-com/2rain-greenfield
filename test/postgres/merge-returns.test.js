"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-265 (estimate 93 s)
/**
 * MERGE-RECORDS-1, review round 3, on PostgreSQL in a company without stock
 * accounting: a slip put back whole after its part was merged away; a built-in
 * receipt that is sent back, before the merge (nobody owes a bill for that)
 * and after it (refused, and what the refusal says to do really works).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const record_merge_words_js_1 = require("../../packages/postgres-provider/src/record-merge-words.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const ITEM = 'northstar.app:entity.item';
let w;
let supplier;
let release = () => { };
let closed = Promise.resolve();
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        closed = (0, document_stock_world_js_1.withStockDocuments)(true, async (world) => {
            w = world;
            supplier = await w.master('party');
            await w.world.invoke('party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [w.ns + 'field.party_role_kind']: w.ns + 'option.supplier',
                    [w.ns + 'field.party_role_status']: w.ns + 'option.active',
                },
                relations: { [w.ns + 'relation.party_role_party']: supplier },
            });
            ready();
            await new Promise((done) => {
                release = done;
            });
        }, true);
        closed.catch(failed);
    });
}, { timeout: 300_000 });
(0, node_test_1.after)(async () => {
    release();
    await closed;
});
let made = 0;
const newItem = async () => {
    const recordId = (0, node_crypto_1.randomUUID)();
    made += 1;
    const created = await w.world.invoke('item_create', {
        recordId,
        values: {
            [w.ns + 'field.item_sku']: 'MR-' + String(made),
            [w.ns + 'field.item_name']: 'Part ' + String(made),
            [w.ns + 'field.item_base_unit']: 'EA',
        },
        relations: {},
    });
    strict_1.default.equal(created.outcome, 'succeeded');
    return recordId;
};
const row = async (sql, values) => (await w.pool.query(sql, values)).rows[0];
const revision = async (entity, recordId) => Number((await row(`SELECT revision::text FROM ${w.table(w.ns + 'entity.' + entity)} WHERE record_id=$1`, [recordId])).revision);
const press = async (entity, action, recordId) => {
    const done = await w.world.invoke(`${entity}_${action}`, {
        recordId,
        expectedRevision: await revision(entity, recordId),
    });
    strict_1.default.equal(done.outcome, 'succeeded');
};
const column = (entity, field) => '"' +
    w.f.storage.entities
        .find((e) => e.entityId === w.ns + 'entity.' + entity)
        .columns.find((c) => c.canonicalFieldId === w.ns + 'field.' + field)
        .physicalName +
    '"';
/** A released order for 10 at 2.00, and the documents made on it. */
const order = async (item) => {
    const header = await w.world.create('purchase_order', {
        supplier_party_id: supplier,
        order_date: new Date().toISOString(),
        expected_date: null,
        currency: 'CAD',
        notes: null,
        freight_amount: null,
        other_fee_amount: null,
    });
    const line = await w.world.create('purchase_order_line', {
        line_number: '1',
        item_id: item,
        ordered_quantity: '10',
        unit_price: '2',
        tax_rate_percent: '0',
    }, { order: header.recordId });
    await press('purchase_order', 'release', header.recordId);
    const draft = async (kind, quantity, from) => {
        const receipt = await w.world.create('goods_receipt', {
            state: w.ns + 'option.goods_receipt_state_draft',
            kind: w.ns + 'option.goods_receipt_kind_' + kind,
            effective_at: new Date().toISOString(),
            location_id: w.location,
            reason_code: kind.toUpperCase(),
            reason_narrative: 'Merge proof',
        }, {
            order: header.recordId,
            ...(from ? { supersedes: from.receipt } : {}),
        });
        await w.world.create('goods_receipt_line', {
            line_number: '1',
            item_id: item,
            quantity,
            unit_id: 'EA',
            cost_status: w.ns + 'option.goods_receipt_line_cost_status_known',
            unit_cost: '2',
            currency: 'CAD',
            reversal_of_movement_id: from?.movement ?? null,
        }, { receipt: receipt.recordId, order_line: line.recordId });
        return receipt.recordId;
    };
    return {
        id: header.recordId,
        draft,
        async receive(quantity) {
            const receipt = await draft('initial', quantity);
            await press('goods_receipt', 'post', receipt);
            const { id } = await row(`SELECT record_id::text AS id FROM ${w.table(w.ns + 'entity.inventory_movement')}
          WHERE ${column('inventory_movement', 'inventory_movement_source_id')}=$1`, [receipt]);
            return { receipt, movement: id };
        },
        async sendBack(from, quantity) {
            await press('goods_receipt', 'return', await draft('supplier_return', '-' + quantity, from));
        },
        /** The supplier's bill for what came and is on no bill, paid. */
        async bill(total) {
            const at = new Date().toISOString();
            const bill = await w.world.create('vendor_bill', {
                state: w.ns + 'option.vendor_bill_state_draft',
                bill_date: at,
                supplier_total: total,
            }, { order: header.recordId });
            await press('vendor_bill', 'post', bill.recordId);
            const payment = await w.world.create('vendor_payment', {
                state: w.ns + 'option.vendor_payment_state_draft',
                payment_date: at,
                amount: total,
                method: w.ns + 'option.vendor_payment_method_cheque',
            }, { bill: bill.recordId });
            await press('vendor_payment', 'post', payment.recordId);
        },
        close: () => press('purchase_order', 'close', header.recordId),
    };
};
const pairOf = (duplicateId, keepId) => ({
    entityId: ITEM,
    duplicateId,
    keepId,
});
const preview = async (pair) => {
    const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.preview(view, pair));
    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
    return answer;
};
const merge = async (pair) => {
    const seen = await preview(pair);
    strict_1.default.ok(seen.confirmation, JSON.stringify(seen));
    const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
        ...pair,
        ...seen.confirmation,
        requestKey: (0, node_crypto_1.randomUUID)(),
    }));
    strict_1.default.equal(answer.kind, 'merged', JSON.stringify(answer));
    return seen;
};
const onHand = async (item) => (await row(`SELECT trim_scale(coalesce(sum(${column('inventory_movement', 'inventory_movement_quantity_delta')}),0))::text AS quantity
         FROM ${w.table(w.ns + 'entity.inventory_movement')}
        WHERE ${column('inventory_movement', 'inventory_movement_item_id')}::text=$1`, [item])).quantity;
(0, node_test_1.default)('what went back to the supplier is not owed a bill, and what stayed is', async () => {
    const [old, kept] = [await newItem(), await newItem()];
    const o = await order(old);
    await o.receive('7');
    await o.bill('14');
    const rest = await o.receive('3');
    await o.sendBack(rest, '2');
    // Two more for the two that went back: the order asks for 10.
    await o.receive('2');
    await o.close();
    // 12 came, 2 went back, 7 are billed: three are still owed.
    const named = await preview(pairOf(old, kept));
    strict_1.default.deepEqual(named.blockers.map((g) => g.shown.map((s) => s.recordId)), [[o.id]], 'three pieces that were kept and never billed were taken for billed');
    await press('purchase_order', 'reopen', o.id);
    await o.bill('6');
    await o.close();
    // 10 kept, 10 billed, though 12 came.
    strict_1.default.deepEqual((await preview(pairOf(old, kept))).blockers, []);
});
(0, node_test_1.default)('a slip put back whole after the merge comes in as the part that stayed', async () => {
    const [old, kept] = [await newItem(), await newItem()];
    const o = await order(old);
    await o.receive('10');
    await o.bill('20');
    await o.close();
    const slip = await w.draft('4', undefined, false, old);
    strict_1.default.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
    await merge(pairOf(old, kept));
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['0', '6']);
    const putBack = w.f.fullReturn.operation.operationId;
    const reviewed = await w.review(await w.createReturn(slip.id), putBack);
    await w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, putBack);
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['0', '10'], 'a whole return did not reach the part that stayed');
    const { minor } = await row(`SELECT sum(k.minor_delta)::text AS minor FROM platform.inventory_movement_facts m
       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1`, [kept]);
    strict_1.default.equal(minor, '2000');
});
(0, node_test_1.default)('goods do not come back into a part that is kept by number since', async () => {
    const [old, kept] = [await newItem(), await newItem()];
    const o = await order(old);
    await o.receive('10');
    await o.bill('20');
    await o.close();
    const slip = await w.draft('10', undefined, false, old);
    strict_1.default.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
    await merge(pairOf(old, kept));
    // The part that stayed never had stock, so its owner may still choose this.
    const { tenantId, environmentId } = w.runtime.identity;
    const at = { tenantId, environmentId };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(w.pool, at, await (0, stock_tracking_owner_js_1.seatStaffAccount)(w.pool, at, 'staff-owner'), agent_world_js_1.COMPANY);
    const tracked = await w.world.invoke('item_update', {
        recordId: kept,
        expectedRevision: await revision('item', kept),
        patch: {
            [w.ns + 'field.item_tracking']: w.ns + 'option.item_tracking_unit',
        },
    });
    strict_1.default.equal(tracked.outcome, 'succeeded');
    const putBack = w.f.fullReturn.operation.operationId;
    const reviewed = await w.review(await w.createReturn(slip.id), putBack);
    await strict_1.default.rejects(w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, putBack), /could not be taken in there: one of the two is kept by lot or serial number/u);
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['0', '0']);
});
(0, node_test_1.default)('a receipt of a part merged away is not sent back on; what the refusal says to do works', async () => {
    const [old, kept] = [await newItem(), await newItem()];
    const o = await order(old);
    const received = await o.receive('10');
    await o.bill('20');
    await o.close();
    const seen = await merge(pairOf(old, kept));
    strict_1.default.deepEqual(seen.laterReturns, {
        land: false,
        refused: true,
        sendBack: false,
        inBooks: false,
    });
    strict_1.default.ok((0, record_merge_words_js_1.mergeEffects)(seen).some((effect) => /record them on .+ with a stock adjustment\. What they cost before is not restored\./u.test(effect)));
    await strict_1.default.rejects(o.draft('supplier_return', '-2', received), /record these goods on that one with a stock adjustment\. What they cost before is not restored\./u, 'the refusal sent the person to an item this line cannot name');
    // What it says: a stock adjustment on the part that stayed.
    const stock = (0, node_crypto_1.randomUUID)();
    const at = new Date().toISOString();
    await w.world.create('inventory_transaction', {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'SENT_BACK',
        reason_narrative: 'Sent back to the supplier',
        source_id: stock,
        source_type: 'inventoryTransaction',
        state: w.ns + 'option.inventory_transaction_state_draft',
        type: w.ns + 'option.inventory_transaction_type_adjustment',
    }, {}, stock);
    await w.world.create('inventory_transaction_line', {
        item_id: kept,
        from_location_id: w.location,
        line_number: '1',
        quantity: '-2',
        unit_id: 'EA',
    }, { transaction: stock });
    await press('inventory_transaction', 'post', stock);
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['0', '8']);
});
