/**
 * BUILT-IN-OUT-1: what the assistant reads before it presses a button of a
 * record of the frozen design (`use-orders-design.ts`). The application ships
 * none of these records, so it no longer lists them; a test in which the
 * assistant presses one imports this. It goes with that design.
 */
import {
  CAPABILITY_CHILDREN,
  type ChildRead,
} from '../../packages/domain/src/app/capability-children.js';

const lines = (
  entity: string,
  relation: string,
  scope: ChildRead['scope'] = 'parentScope',
): readonly ChildRead[] => [
  { query: `${entity}_list`, relation: `${entity}_${relation}`, scope },
];
const received = lines('goods_receipt_line', 'order_line', 'referenceScope');
Object.assign(CAPABILITY_CHILDREN, {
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
} satisfies Record<string, readonly ChildRead[]>);
