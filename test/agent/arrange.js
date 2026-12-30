"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seededCustomer = exports.WATCHED_LISTS = exports.SHIP_TO = exports.ids = exports.NAMES = exports.op = exports.q = exports.rel = exports.f = void 0;
exports.openingStock = openingStock;
exports.purchaseOrder = purchaseOrder;
exports.salesOrder = salesOrder;
exports.reserve = reserve;
exports.ship = ship;
exports.shipReserved = shipReserved;
exports.invoice = invoice;
exports.pay = pay;
exports.canonical = canonical;
exports.snapshot = snapshot;
exports.onHand = onHand;
/**
 * Governed arrange steps for the agent's tasks: each is the operation sequence
 * the screens run, invoked through the operation gateway on channel `UI` as
 * the demo manager. None of them goes through the agent.
 */
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("./agent-world.js");
const f = (local) => `${agent_world_js_1.NS}:field.${local}`;
exports.f = f;
const rel = (local) => `${agent_world_js_1.NS}:relation.${local}`;
exports.rel = rel;
const q = (local) => `${agent_world_js_1.NS}:query.${local}`;
exports.q = q;
const op = (local) => `${agent_world_js_1.NS}:operation.${local}`;
exports.op = op;
exports.NAMES = {
    notebook: 'Field notebook',
    calgary: 'Calgary warehouse',
    vancouver: 'Vancouver warehouse',
    cascade: 'Cascade Fastener Works',
    lethbridge: 'Lethbridge Millwork',
};
const ids = () => ({
    notebook: (0, agent_world_js_1.seededId)(exports.NAMES.notebook),
    calgary: (0, agent_world_js_1.seededId)(exports.NAMES.calgary),
    vancouver: (0, agent_world_js_1.seededId)(exports.NAMES.vancouver),
    cascade: (0, agent_world_js_1.seededId)(exports.NAMES.cascade),
    lethbridge: (0, agent_world_js_1.seededId)(exports.NAMES.lethbridge),
});
exports.ids = ids;
exports.SHIP_TO = {
    ship_to_name: 'Lethbridge Millwork receiving',
    ship_to_street: '400 Mayor Magrath Dr',
    ship_to_city: 'Lethbridge',
    ship_to_region: 'AB',
    ship_to_postal_code: 'T1J 0A1',
    ship_to_country: 'Canada',
};
const now = () => new Date().toISOString();
async function succeed(world, local, record) {
    const current = await world.read(local.replace(/_[a-z]+$/u, ''), record.recordId);
    const result = await world.invoke(local, {
        recordId: record.recordId,
        expectedRevision: current.revision,
    });
    if (result.outcome !== 'succeeded' || !result.readBack)
        throw new Error(`arrange ${local} withheld`);
    return result.readBack;
}
async function openingStock(world, item, location, quantity, effectiveAt = now(), trackingNumber) {
    const id = (0, node_crypto_1.randomUUID)();
    const document = await world.create('inventory_transaction', {
        actor_id: 'agent-arrange',
        recorded_at: now(),
        source_id: id,
        source_type: 'inventoryTransaction',
        state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
        effective_at: effectiveAt,
        reason_code: 'SETUP',
        reason_narrative: 'Arranged opening stock',
        type: `${agent_world_js_1.NS}:option.inventory_transaction_type_adjustment`,
    }, {}, id);
    await world.create('inventory_transaction_line', {
        from_location_id: null,
        to_location_id: location,
        item_id: item,
        line_number: '1',
        quantity,
        unit_id: 'EA',
        ...(trackingNumber && { tracking_number: trackingNumber }),
    }, { transaction: document.recordId });
    await succeed(world, 'inventory_transaction_post', document);
}
async function purchaseOrder(world, supplier, lines, place = true, location = (0, agent_world_js_1.seededId)(exports.NAMES.calgary)) {
    const order = await world.create('purchase_order', {
        supplier_party_id: supplier,
        order_date: now(),
        currency: 'CAD',
        receiving_location_id: location,
    });
    const lineIds = [];
    for (const [index, line] of lines.entries())
        lineIds.push((await world.create('purchase_order_line', {
            line_number: String(index + 1),
            item_id: line.item,
            ordered_quantity: line.quantity,
            unit_price: line.price,
        }, { order: order.recordId })).recordId);
    if (place)
        await succeed(world, 'purchase_order_release', order);
    return {
        recordId: order.recordId,
        number: String(order.values[(0, exports.f)('purchase_order_number')]),
        lines: lineIds,
    };
}
async function salesOrder(world, customer, lines, confirm = true) {
    const order = await world.create('sales_order', {
        customer_party_id: customer,
        order_date: now(),
        requested_date: now(),
        currency: 'CAD',
        ...exports.SHIP_TO,
    });
    const lineIds = [];
    for (const [index, line] of lines.entries())
        lineIds.push((await world.create('sales_order_line', {
            line_number: String(index + 1),
            item_id: line.item,
            ordered_quantity: line.quantity,
            unit_id: 'EA',
            unit_price: line.price,
        }, { order: order.recordId })).recordId);
    if (confirm)
        await succeed(world, 'sales_order_release', order);
    return {
        recordId: order.recordId,
        number: String(order.values[(0, exports.f)('sales_order_number')]),
        lines: lineIds,
    };
}
/** Reserve one order line in full at one location. */
async function reserve(world, order, item, quantity, location, trackingNumber) {
    const reservation = await world.create('reservation', {
        item_id: item,
        location_id: location,
        number: `RSV-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        quantity,
        reason: 'Arranged',
        state: `${agent_world_js_1.NS}:option.reservation_state_draft`,
        unit_id: 'EA',
        ...(trackingNumber && { tracking_number: trackingNumber }),
    }, { order_line: order.lines[0] });
    await succeed(world, 'reservation_reserve', reservation);
    return reservation.recordId;
}
/** Reserve and ship one order line in full from one location. */
async function ship(world, order, item, quantity, location, 
/** The number that is kept and shipped. */
trackingNumber) {
    await shipReserved(world, order, await reserve(world, order, item, quantity, location, trackingNumber), item, quantity, location, trackingNumber);
}
/** Ship what one live reservation of the order's first line holds. */
async function shipReserved(world, order, reservationId, item, quantity, location, trackingNumber) {
    const shipment = await world.create('shipment', {
        state: `${agent_world_js_1.NS}:option.shipment_state_draft`,
        kind: `${agent_world_js_1.NS}:option.shipment_kind_initial`,
        effective_at: now(),
        location_id: location,
        external_reference: null,
        reason_code: 'SHIP',
        reason_narrative: 'Arranged',
        carrier: 'Northline Freight',
        shipping_reference_kind: `${agent_world_js_1.NS}:option.shipment_shipping_reference_kind_tracking`,
        shipping_reference: `TRK-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        ...exports.SHIP_TO,
    }, { order: order.recordId });
    await world.create('shipment_line', {
        line_number: '1',
        item_id: item,
        quantity,
        unit_id: 'EA',
        reversal_of_movement_id: null,
        ...(trackingNumber && { tracking_number: trackingNumber }),
    }, {
        shipment: shipment.recordId,
        order_line: order.lines[0],
        reservation: reservationId,
    });
    await succeed(world, 'shipment_post', shipment);
}
async function invoice(world, orderId) {
    const draft = await world.create('customer_invoice', {
        state: `${agent_world_js_1.NS}:option.customer_invoice_state_draft`,
        invoice_date: now(),
    }, { order: orderId });
    const posted = await succeed(world, 'customer_invoice_post', draft);
    return {
        recordId: posted.recordId,
        number: String(posted.values[(0, exports.f)('customer_invoice_number')]),
        total: canonical(String(posted.values[(0, exports.f)('customer_invoice_total')])),
    };
}
async function pay(world, invoiceId, amount) {
    const payment = await world.create('customer_payment', {
        state: `${agent_world_js_1.NS}:option.customer_payment_state_draft`,
        payment_date: now(),
        amount,
        method: `${agent_world_js_1.NS}:option.customer_payment_method_cash`,
        reference: null,
    }, { invoice: invoiceId });
    await succeed(world, 'customer_payment_post', payment);
}
function canonical(value) {
    return /^-?\d+\.\d+$/u.test(value)
        ? value.replace(/0+$/u, '').replace(/\.$/u, '')
        : value;
}
/** Row counts of every document list a task could write to. */
exports.WATCHED_LISTS = [
    'purchase_order_list',
    'purchase_order_line_list',
    'goods_receipt_list',
    'sales_order_list',
    'sales_order_line_list',
    'reservation_list',
    'shipment_list',
    'customer_invoice_list',
    'customer_payment_list',
    'inventory_movement_list',
    'inventory_transaction_list',
];
async function snapshot(world) {
    const counts = {};
    for (const list of exports.WATCHED_LISTS)
        counts[list] = (await world.list((0, exports.q)(list))).length;
    return counts;
}
async function onHand(world, item, location) {
    const rows = await world.list((0, exports.q)('posted_stock_balance_list'), {
        fieldFilters: [
            { fieldId: (0, exports.f)('posted_stock_balance_item_id'), value: item },
            { fieldId: (0, exports.f)('posted_stock_balance_location_id'), value: location },
        ],
    });
    return rows.reduce((sum, row) => sum + Number(row.values[(0, exports.f)('posted_stock_balance_posted_quantity')]), 0);
}
/** Another seeded customer, for invoices that must not be counted. */
const seededCustomer = () => (0, agent_world_js_1.seededId)('Ponoka Livestock Equipment');
exports.seededCustomer = seededCustomer;
