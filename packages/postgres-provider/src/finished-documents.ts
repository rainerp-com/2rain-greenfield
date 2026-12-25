/**
 * MERGE-RECORDS-1: when a built-in document is finished, by the end of its
 * stored state id. A type an owner built says so itself (its terminal states);
 * these either declare no state machine or keep Closed reopenable. A document
 * that is not listed here is never taken for finished. Kept as data until the
 * built-in types declare their own end states (generic code does not import
 * the application's declarations).
 */
export const FINISHED_DOCUMENT_STATES: Readonly<
  Record<string, readonly string[]>
> = Object.freeze({
  customer_credit: ['posted'],
  customer_invoice: ['paid', 'void'],
  customer_payment: ['posted'],
  goods_receipt: ['posted'],
  inventory_transaction: ['posted', 'reversed'],
  purchase_order: ['closed', 'cancelled'],
  reservation: ['consumed', 'released'],
  sales_order: ['closed', 'cancelled'],
  shipment: ['posted'],
  stock_count: ['posted', 'cancelled'],
  vendor_bill: ['paid', 'void'],
  vendor_credit: ['posted'],
  vendor_payment: ['posted'],
});
