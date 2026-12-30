"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withDeliveries = exports.deliveriesChange = exports.withPurchases = exports.purchasesChange = exports.PURCHASE = exports.withoutOrders = exports.DELIVERY = void 0;
/**
 * COST-HOME-1: the shipped application, which has no built-in orders,
 * and two of an owner's own record types that bring goods in at a cost.
 */
const design_in_use_js_1 = require("./design-in-use.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.DELIVERY = 'custom_deliveries';
const withoutOrders = () => (0, design_in_use_js_1.shippedApplication)();
exports.withoutOrders = withoutOrders;
exports.PURCHASE = 'custom_purchases';
/** A second kind of order, whose goods come by a type of arrival of its own. */
const purchasesChange = (authored, label = 'Purchases') => (0, index_js_1.draftLinkedDocument)(authored, (0, part_for_record_designs_js_1.entity)('location'), label, 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    columns: [{ label: 'Unit', format: 'shortCode' }],
    headerReference: { label: 'Supplier', target: (0, part_for_record_designs_js_1.entity)('party') },
    reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
    stock: 'supply',
});
exports.purchasesChange = purchasesChange;
const withPurchases = (authored) => (0, part_for_record_designs_js_1.changed)(authored, (0, exports.purchasesChange)(authored));
exports.withPurchases = withPurchases;
/** A second record type that brings goods in at a cost, as the form drafts it. */
const deliveriesChange = (authored, label = 'Deliveries', order = exports.PURCHASE) => (0, index_js_1.draftLinkedDocument)(authored, (0, part_for_record_designs_js_1.entity)('location'), label, 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    headerReference: { label: 'Source', target: (0, part_for_record_designs_js_1.entity)(order) },
    reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
    stock: 'receiveAgainstSupplyWithCost',
});
exports.deliveriesChange = deliveriesChange;
const withDeliveries = (authored) => (0, part_for_record_designs_js_1.changed)(authored, (0, exports.deliveriesChange)(authored));
exports.withDeliveries = withDeliveries;
