"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.numberedItem = numberedItem;
/**
 * LOST-UNIT-2 (1): units of an item followed by serial number, in a company of
 * `lost-unit-world.ts`: received one by one, each under its number and at its
 * own cost, and what stock holds of each number.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const governed_storage_target_js_1 = require("./governed-storage-target.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const followed = new WeakSet();
async function numberedItem(w, 
/** Each number with what it cost. */
pieces, mode = 'unit') {
    const { rows: [scope], } = await w.admin.query('SELECT tenant_id::text AS "tenantId",environment_id::text AS "environmentId" FROM platform.active_release_pointers LIMIT 1');
    if (!followed.has(w)) {
        await (0, stock_tracking_owner_js_1.switchStockTracking)(w.admin, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(w.admin, scope, 'staff-owner'), w.company);
        followed.add(w);
    }
    const item = (0, node_crypto_1.randomUUID)();
    const sku = `SN-${item.slice(0, 6)}`;
    await w.world.invoke('item_create', {
        recordId: item,
        values: Object.fromEntries(Object.entries({
            sku,
            name: `Item ${sku}`,
            base_unit: 'EA',
            tracking: `${agent_world_js_1.NS}:option.item_tracking_${mode}`,
        }).map(([name, value]) => [`${agent_world_js_1.NS}:field.item_${name}`, value])),
    });
    const effective = new Date(Date.now() - 40 * 86_400_000).toISOString();
    for (const [number, cost] of Object.entries(pieces)) {
        const quantity = mode === 'unit' ? '1' : '5';
        const order = await w.world.create('purchase_order', {
            supplier_party_id: w.make.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
            freight_amount: '0',
            other_fee_amount: '0',
        });
        const line = await w.world.create('purchase_order_line', {
            line_number: '1',
            item_id: item,
            ordered_quantity: quantity,
            unit_price: cost,
        }, { order: order.recordId });
        await w.world.invoke('purchase_order_release', {
            recordId: order.recordId,
            expectedRevision: order.revision,
        });
        const receipt = await w.world.create('goods_receipt', {
            state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
            kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
            effective_at: effective,
            location_id: w.make.kept,
            reason_code: 'RECEIVE',
            reason_narrative: 'One piece under its number',
        }, { order: order.recordId });
        await w.world.create('goods_receipt_line', {
            line_number: '1',
            item_id: item,
            quantity,
            unit_id: 'EA',
            cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_known`,
            unit_cost: cost,
            currency: 'CAD',
            reversal_of_movement_id: null,
            tracking_number: number,
        }, { receipt: receipt.recordId, order_line: line.recordId });
        const posted = await w.world.invoke('goods_receipt_post', {
            recordId: receipt.recordId,
            expectedRevision: receipt.revision,
        });
        strict_1.default.equal(posted.outcome, 'succeeded');
    }
    const movement = (await (0, governed_storage_target_js_1.governedStorageTarget)()).entities.find(({ entityId }) => entityId === `${agent_world_js_1.NS}:entity.inventory_movement`);
    const column = (name) => pg_1.default.escapeIdentifier(movement.columns.find(({ canonicalFieldId }) => canonicalFieldId === `${agent_world_js_1.NS}:field.inventory_movement_${name}`).physicalName);
    /** `{ 'S-1 out': 1 }`: what stands where, by number. */
    const stands = async () => Object.fromEntries((await w.admin.query(`SELECT ${column('tracking_number')}||' '||CASE ${column('location_id')}::text WHEN $2 THEN 'home' WHEN $3 THEN 'out' ELSE 'elsewhere' END AS key,
                  sum(${column('quantity_delta')})::text AS n
             FROM ${await w.table('inventory_movement')}
            WHERE ${column('item_id')}::text=$1 AND archived_at IS NULL GROUP BY 1 HAVING sum(${column('quantity_delta')})<>0 ORDER BY 1`, [item, w.make.kept, w.make.out])).rows.map(({ key, n }) => [key, Number(n)]));
    return { item, sku, stands };
}
