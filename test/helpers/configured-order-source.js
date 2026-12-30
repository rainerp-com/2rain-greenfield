"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customReceiptOrigin = exports.customReceiptCost = exports.configured = exports.operation = exports.members = void 0;
exports.configuredOrderSource = configuredOrderSource;
const design_in_use_js_1 = require("./design-in-use.js");
// Independent expectations for a test release. Rename every operation and
// its references. Keep the record graph and grants unchanged.
exports.members = [
    ['goods_receipt_post', 'post', 'goods_receipt'],
    ['purchase_order_close', 'close', 'purchase_order'],
    ['purchase_order_reopen', 'reopen', 'purchase_order'],
    ['purchase_order_cancel', 'cancel', 'purchase_order'],
    ['purchase_order_line_amend', 'amend', 'purchase_order_line'],
    ['purchase_order_line_apply_amendment', 'quantity', 'purchase_order_line'],
    ['shipment_post', 'post', 'shipment'],
    ['reservation_reserve', 'reserve', 'reservation'],
    ['reservation_release', 'release', 'reservation'],
    ['sales_order_close', 'close', 'sales_order'],
    ['sales_order_cancel', 'cancel', 'sales_order'],
];
const operation = (name) => 'northstar.app:operation.' + name;
exports.operation = operation;
const configured = (index) => (0, exports.operation)('custom_step_' + index);
exports.configured = configured;
const customStockFields = {
    goods_receipt_line: {
        item_id: 'northstar.app:field.custom_inbound_resource',
        unit_id: 'northstar.app:field.custom_inbound_measure',
        quantity: 'northstar.app:field.custom_inbound_amount',
    },
    shipment_line: {
        item_id: 'northstar.app:field.custom_outbound_resource',
        unit_id: 'northstar.app:field.custom_outbound_measure',
        quantity: 'northstar.app:field.custom_outbound_amount',
    },
};
exports.customReceiptCost = 'northstar.app:field.custom_received_rate';
exports.customReceiptOrigin = 'northstar.app:relation.custom_receipt_origin';
function configuredOrderSource(withReceiptBooks = false, lineFields = 'supplied') {
    let authored = JSON.stringify((0, design_in_use_js_1.composedApplicationDefinition)());
    for (const [i, [name]] of exports.members.entries())
        authored = authored.replaceAll(JSON.stringify((0, exports.operation)(name)), JSON.stringify((0, exports.configured)(i)));
    const priced = lineFields === 'priced' || lineFields === 'linked';
    if (lineFields === 'linked')
        authored = authored.replaceAll('northstar.app:relation.goods_receipt_line_order_line', exports.customReceiptOrigin);
    const pricedFields = {
        ...customStockFields.goods_receipt_line,
        unit_cost: exports.customReceiptCost,
    };
    if (lineFields !== 'supplied') {
        const selected = priced
            ? { goods_receipt_line: pricedFields }
            : customStockFields;
        // Rewrite authored references together, before the compiler generates storage.
        for (const [line, fields] of Object.entries(selected))
            for (const [slot, id] of Object.entries(fields))
                authored = authored.replaceAll(JSON.stringify(`northstar.app:field.${line}_${slot}`), JSON.stringify(id));
    }
    const app = JSON.parse(authored);
    for (const [i, [, action]] of exports.members.entries())
        app.operations.find((op) => op.operationId === (0, exports.configured)(i)).orderAction =
            { bindingVersion: 'orderAction/v1', action };
    if (lineFields === 'renamed') {
        for (const [i, stockLineFields] of [
            [0, customStockFields.goods_receipt_line],
            [6, customStockFields.shipment_line],
        ])
            app.operations.find((op) => op.operationId === (0, exports.configured)(i)).orderAction = {
                bindingVersion: 'orderAction/v2',
                action: 'post',
                stockLineFields: { ...stockLineFields },
            };
    }
    if (priced) {
        app.operations.find((op) => op.operationId === (0, exports.configured)(0)).orderAction =
            {
                bindingVersion: lineFields === 'linked' ? 'orderAction/v4' : 'orderAction/v3',
                ...(lineFields === 'linked' && {
                    orderLineRelation: exports.customReceiptOrigin,
                }),
                action: 'post',
                stockLineFields: pricedFields,
            };
    }
    if (withReceiptBooks) {
        app.operations.find((op) => op.operationId === (0, exports.configured)(0)).stockBinding = {
            bindingVersion: 'stockAccounting/v1',
            familyId: 'northstar.app:entity.goods_receipt',
            effect: 'receipt',
            assetRole: 'northstar.ledger:role.inventory_asset',
            counterRole: 'northstar.ledger:role.accrued_liability',
        };
    }
    return app;
}
