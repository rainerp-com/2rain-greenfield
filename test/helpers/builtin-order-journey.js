"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runOrders = runOrders;
const strict_1 = __importDefault(require("node:assert/strict"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
async function runOrders(world, customized, instant) {
    const { notebook: item, calgary: location, cascade: supplier, lethbridge: customer, } = (0, arrange_js_1.ids)();
    const po = await (0, arrange_js_1.purchaseOrder)(world, supplier, [{ item, quantity: '7', price: '3.25' }], false);
    const so = await (0, arrange_js_1.salesOrder)(world, customer, [{ item, quantity: '3', price: '12.5' }], false);
    const records = [
        ['item', item],
        ['location', location],
        ['party', supplier],
        ['party', customer],
        ['purchase_order', po.recordId],
        ['sales_order', so.recordId],
    ].map(([local, id], index) => {
        const ext = (suffix) => (0, arrange_js_1.f)(`custom_${local}_${suffix}`);
        return {
            local,
            id,
            values: {
                [ext('thickness')]: `${index + 1}.125`,
                [ext('tolerance')]: `${index + 1}.45`,
                [ext('quote_currency')]: 'USD',
                [ext('quoted_fee')]: `${index + 1}.73`,
                [ext('deposit')]: `${index + 1}.99`,
                [ext('handling_notes')]: `${local} ${index}\nKeep upright.`,
            },
        };
    });
    const update = async (local, id, patch) => {
        const current = await world.read(local, id);
        const result = await world.invoke(`${local}_update`, {
            recordId: id,
            expectedRevision: current.revision,
            patch,
        });
        strict_1.default.equal(result.outcome, 'succeeded', `update ${local}: ${JSON.stringify(result)}`);
    };
    await update('sales_order', so.recordId, {
        [(0, arrange_js_1.f)('sales_order_payment_terms')]: `${agent_world_js_1.NS}:option.sales_order_payment_terms_net_30`,
    });
    if (customized) {
        for (const { local, id, values } of records)
            await update(local, id, values);
    }
    async function checkExtensions(step) {
        for (const { local, id, values } of records) {
            const record = await world.read(local, id);
            for (const [field, value] of Object.entries(values)) {
                if (customized)
                    strict_1.default.equal(record.values[field], value, `${step} ${field}`);
                else
                    strict_1.default.equal(Object.hasOwn(record.values, field), false, `${step} exposed ${field}`);
            }
        }
    }
    await checkExtensions('initial values');
    const invoke = async (op, input, options) => {
        const result = await world.invoke(op, input, options);
        strict_1.default.equal(result.outcome, 'succeeded', `${op}: ${JSON.stringify(result)}`);
        await checkExtensions(op);
        return result;
    };
    const transition = async (local, id, op) => invoke(op, {
        recordId: id,
        expectedRevision: (await world.read(local, id)).revision,
    });
    await transition('purchase_order', po.recordId, 'purchase_order_release');
    const receipt = await world.create('goods_receipt', {
        state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
        kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
        effective_at: instant,
        location_id: location,
        reason_code: 'RECEIVE',
        reason_narrative: 'Received in full',
    }, { order: po.recordId });
    await world.create('goods_receipt_line', {
        line_number: '1',
        item_id: item,
        quantity: '7',
        unit_id: 'EA',
        cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_known`,
        unit_cost: '3.25',
        currency: 'CAD',
    }, { receipt: receipt.recordId, order_line: po.lines[0] });
    await checkExtensions('receipt drafted');
    await transition('goods_receipt', receipt.recordId, 'goods_receipt_post');
    await transition('sales_order', so.recordId, 'sales_order_release');
    // The fixture reserves and posts through invoke, checking all values after both operations.
    await (0, arrange_js_1.ship)({ ...world, invoke }, so, item, '3', location);
    const invoice = await world.create('customer_invoice', {
        state: `${agent_world_js_1.NS}:option.customer_invoice_state_draft`,
        invoice_date: instant,
    }, { order: so.recordId });
    await transition('customer_invoice', invoice.recordId, 'customer_invoice_post');
    const posted = await world.read('customer_invoice', invoice.recordId);
    const amounts = Object.fromEntries([
        'subtotal',
        'charges',
        'tax',
        'total',
        'balance',
        'paid_amount',
        'credited_amount',
    ].map((name) => [
        name,
        (0, arrange_js_1.canonical)(String(posted.values[(0, arrange_js_1.f)(`customer_invoice_${name}`)])),
    ]));
    strict_1.default.equal(amounts.subtotal, '37.5');
    const due = posted.values[(0, arrange_js_1.f)('customer_invoice_due_date')];
    strict_1.default.equal(due, new Date(Date.parse(instant) + 30 * 86400000).toISOString());
    const rows = async (local, fields) => (await world.list((0, arrange_js_1.q)(local + '_list')))
        .map((r) => fields.map((name) => {
        const value = r.values[(0, arrange_js_1.f)(local + '_' + name)];
        strict_1.default.notEqual(value, undefined, `${local}.${name}`);
        return (0, arrange_js_1.canonical)(String(value));
    }))
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const movements = await rows('inventory_movement', [
        'source_type',
        'quantity_delta',
        'unit_id',
        'item_id',
        'location_id',
        'posting_role',
        'reason_code',
    ]);
    strict_1.default.deepEqual(movements.map((m) => m.slice(0, 5)), [
        ['goodsReceipt', '7', 'EA', item, location],
        ['shipment', '-3', 'EA', item, location],
    ]);
    const balances = await rows('posted_stock_balance', [
        'posted_quantity',
        'unit_id',
        'item_id',
        'location_id',
    ]);
    const received = await rows('purchase_order_received', [
        'received_quantity',
        'unit_id',
    ]);
    const shipped = await rows('sales_order_shipped', [
        'shipped_quantity',
        'unit_id',
    ]);
    const reserved = await rows('reservation_balance', [
        'remaining_quantity',
        'unit_id',
    ]);
    strict_1.default.deepEqual(balances, [['4', 'EA', item, location]]);
    strict_1.default.deepEqual(received, [['7', 'EA']]);
    strict_1.default.deepEqual(shipped, [['3', 'EA']]);
    strict_1.default.deepEqual(reserved, [['0', 'EA']]);
    // Reconcile a real aggregate anchor along with the documents, ledger and projections.
    const horizon = new Date().toISOString();
    const onHand = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invokeAggregate(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: (0, arrange_js_1.q)('inventory_movement_on_hand'),
        arguments: {
            [`${agent_world_js_1.NS}:parameter.on_hand_at_time`]: horizon,
            [`${agent_world_js_1.NS}:parameter.on_hand_recorded_at_horizon`]: horizon,
            [`${agent_world_js_1.NS}:parameter.on_hand_legal_entity_id`]: agent_world_js_1.COMPANY,
            [`${agent_world_js_1.NS}:parameter.on_hand_item_id`]: item,
            [`${agent_world_js_1.NS}:parameter.on_hand_location_id`]: location,
        },
    }));
    strict_1.default.equal((0, arrange_js_1.canonical)(String(onHand.value.value)), '4');
    return {
        movements,
        balances,
        received,
        shipped,
        reserved,
        amounts,
        due,
        currency: posted.values[(0, arrange_js_1.f)('customer_invoice_currency')],
    };
}
