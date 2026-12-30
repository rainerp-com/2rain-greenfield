/**
 * BUILT-IN-OUT-1: the names under which the application's own orders, slips
 * and bills once bound their reads and their posted event. The application
 * ships none of those documents any more; recorded releases and the posting
 * code that still recognises them read these names until that code goes. This
 * list MAY ONLY SHRINK, and nothing new may use it.
 */
export const COMMERCIAL_CAPABILITY_ID = 'northstar.sales:capability.commercial';
export const FULFILLMENT_READ_MODEL_BINDINGS = Object.freeze({
    line: 'northstar.sales:read_model.line',
    reservation: 'northstar.sales:read_model.reservation',
    // An item's posted stock at each location, less what holds keep there.
    stock: 'northstar.sales:read_model.stock',
});
export const SALES_SHORTAGE_STATES = Object.freeze([
    'draft',
    'released',
]);
export const COMMERCIAL_READ_MODEL_BINDINGS = Object.freeze({
    line: 'northstar.sales:read_model.commercial_line',
    order: 'northstar.sales:read_model.commercial_order',
    purchaseLine: 'northstar.sales:read_model.commercial_purchase_line',
    purchaseOrder: 'northstar.sales:read_model.commercial_purchase_order',
    // The customer's own page, which the application still ships.
    customerCredit: 'northstar.sales:read_model.party_credit',
});
export const RECEIVING_READ_MODEL_BINDINGS = Object.freeze({
    receiptLine: 'northstar.purchasing:read_model.receipt_line',
});
/** The versioned event a posted receipt writes. */
export const RECEIPT_POSTED_EVENT = Object.freeze({
    postingAction: 'northstar.purchasing:capability.receiving',
    eventType: 'northstar.purchasing:event.receipt_posted',
    label: 'A goods receipt is posted',
    schemaVersion: 'northstar.purchasing-receipt-posted/v1',
    recordType: 'northstar.purchasing:record.goods_receipt',
});
