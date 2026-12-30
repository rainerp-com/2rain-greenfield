"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.receivePricedStock = receivePricedStock;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
/** Supply the configured demand line from a priced first-party receipt. */
async function receivePricedStock(world, product, location, quantity = '10') {
    const supplier = (0, node_crypto_1.randomUUID)();
    const party = await world.invoke('party_create', {
        recordId: supplier,
        values: {
            [(0, arrange_js_1.f)('party_number')]: 'S-01',
            [(0, arrange_js_1.f)('party_name')]: 'Supplier A',
        },
        relations: {},
    });
    strict_1.default.equal(party.outcome, 'succeeded', JSON.stringify(party));
    const role = await world.invoke('party_role_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            [(0, arrange_js_1.f)('party_role_kind')]: `${agent_world_js_1.NS}:option.supplier`,
            [(0, arrange_js_1.f)('party_role_status')]: `${agent_world_js_1.NS}:option.active`,
        },
        relations: { [(0, arrange_js_1.rel)('party_role_party')]: supplier },
    });
    strict_1.default.equal(role.outcome, 'succeeded', JSON.stringify(role));
    const unitCost = '2.5';
    const order = await (0, arrange_js_1.purchaseOrder)(world, supplier, [{ item: product, quantity, price: unitCost }], true, location);
    const receipt = await world.create('goods_receipt', {
        state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
        kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
        effective_at: new Date().toISOString(),
        location_id: location,
        reason_code: 'RECEIVE',
        reason_narrative: 'Received in full at the agreed price',
    }, { order: order.recordId });
    const line = await world.create('goods_receipt_line', {
        line_number: '1',
        item_id: product,
        quantity,
        unit_id: 'EA',
        cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_known`,
        unit_cost: unitCost,
        currency: 'CAD',
    }, { receipt: receipt.recordId, order_line: order.lines[0] });
    const posted = await world.invoke('goods_receipt_post', {
        recordId: receipt.recordId,
        expectedRevision: receipt.revision,
    });
    strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
    const stored = await world.read('goods_receipt', receipt.recordId);
    strict_1.default.equal(stored.values[(0, arrange_js_1.f)('goods_receipt_state')], `${agent_world_js_1.NS}:option.goods_receipt_state_posted`, 'the priced goods receipt was not posted');
    return { recordId: receipt.recordId, lineId: line.recordId };
}
