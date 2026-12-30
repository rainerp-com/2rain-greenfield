"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILT-IN-OUT-1: what the assistant reads before it presses a button of a
 * record of the frozen design (`use-orders-design.ts`). The application ships
 * none of these records, so it no longer lists them; a test in which the
 * assistant presses one imports this. It goes with that design.
 */
const capability_children_js_1 = require("../../packages/domain/src/app/capability-children.js");
const record_references_js_1 = require("../../packages/domain/src/app/record-references.js");
const lines = (entity, relation, scope = 'parentScope') => [
    { query: `${entity}_list`, relation: `${entity}_${relation}`, scope },
];
const received = lines('goods_receipt_line', 'order_line', 'referenceScope');
Object.assign(capability_children_js_1.CAPABILITY_CHILDREN, {
    goods_receipt_post: lines('goods_receipt_line', 'receipt'),
    goods_receipt_return: lines('goods_receipt_line', 'receipt'),
    shipment_post: lines('shipment_line', 'shipment'),
    purchase_order_line_amend: received,
    purchase_order_line_apply_amendment: received,
    purchase_order_cancel: lines('purchase_order_line', 'order'),
    purchase_order_close: lines('purchase_order_line', 'order'),
    purchase_order_reopen: lines('purchase_order_line', 'order'),
    sales_order_release: lines('sales_order_line', 'order'),
    sales_order_close: lines('sales_order_line', 'order'),
    sales_order_cancel: lines('sales_order_line', 'order'),
    sales_order_reopen: lines('sales_order_line', 'order'),
    customer_invoice_post: lines('customer_invoice_line', 'invoice'),
    customer_invoice_void: lines('customer_invoice_line', 'invoice'),
    vendor_bill_post: lines('vendor_bill_line', 'bill'),
    vendor_bill_void: lines('vendor_bill_line', 'bill'),
    customer_credit_post: [],
    customer_payment_post: [],
    vendor_credit_post: [],
    vendor_payment_post: [],
});
/** The fields of those records that hold the id of a shared one. */
for (const [entity, fields] of Object.entries({
    party: [
        'customer_invoice_customer_party_id',
        'purchase_order_supplier_party_id',
        'sales_order_customer_party_id',
        'sales_order_salesperson_party_id',
        'vendor_bill_supplier_party_id',
    ],
    party_address: ['sales_order_ship_to_address_id'],
    item: [
        'customer_invoice_line_item_id',
        'goods_receipt_line_item_id',
        'purchase_order_line_item_id',
        'sales_order_line_item_id',
        'shipment_line_item_id',
        'vendor_bill_line_item_id',
    ],
    location: [
        'goods_receipt_location_id',
        'purchase_order_receiving_location_id',
        'shipment_location_id',
    ],
    tax_code: [
        'purchase_order_line_tax_code_id',
        'purchase_order_tax_code_id',
        'sales_order_line_tax_code_id',
        'sales_order_tax_code_id',
    ],
    inventory_movement: [
        'goods_receipt_line_reversal_of_movement_id',
        'shipment_line_reversal_of_movement_id',
    ],
    price_list: ['sales_order_line_price_list_id'],
}))
    for (const field of fields)
        record_references_js_1.referenceTargets.set(`northstar.app:field.${field}`, `northstar.app:entity.${entity}`);
