/** Child collections an operation consumes for its target. Scope is the
 * declared storage relation's ownership, also used by the query gateway. */
export interface ChildRead {
  query: string;
  relation: string;
  scope: 'parentScope' | 'referenceScope';
}
const child = (
  entity: string,
  relation: string,
  scope: ChildRead['scope'] = 'parentScope',
): ChildRead => ({ query: entity + '_list', relation, scope });
const purchaseLines = child('purchase_order_line', 'purchase_order_line_order');
const purchaseLineReceipts = child(
  'goods_receipt_line',
  'goods_receipt_line_order_line',
  'referenceScope',
);
const salesLines = child('sales_order_line', 'sales_order_line_order');
const invoiceLines = child(
  'customer_invoice_line',
  'customer_invoice_line_invoice',
);
const billLines = child('vendor_bill_line', 'vendor_bill_line_bill');
const countLines = child('stock_count_line', 'stock_count_line_session');
const journalLines = child(
  'bookkeeping_draft_line',
  'bookkeeping_draft_line_draft',
);
const reads: Record<string, readonly ChildRead[]> = {
  goods_receipt_post: [
    child('goods_receipt_line', 'goods_receipt_line_receipt'),
  ],
  inventory_transaction_post: [
    child(
      'inventory_transaction_line',
      'inventory_transaction_line_transaction',
    ),
  ],
  stock_count_start: [countLines],
  stock_count_review: [countLines],
  stock_count_post: [countLines],
  stock_count_reopen: [],
  stock_count_cancel: [],
  shipment_post: [child('shipment_line', 'shipment_line_shipment')],
  // The receiving writer derives the receipt floor through these line references.
  purchase_order_line_amend: [purchaseLineReceipts],
  purchase_order_line_apply_amendment: [purchaseLineReceipts],
  purchase_order_cancel: [purchaseLines],
  purchase_order_close: [purchaseLines],
  purchase_order_reopen: [purchaseLines],
  sales_order_release: [salesLines],
  sales_order_close: [salesLines],
  sales_order_cancel: [salesLines],
  sales_order_reopen: [salesLines],
  customer_invoice_post: [invoiceLines],
  customer_invoice_void: [invoiceLines],
  vendor_bill_post: [billLines],
  vendor_bill_void: [billLines],
  customer_credit_post: [],
  customer_payment_post: [],
  vendor_credit_post: [],
  vendor_payment_post: [],
  reservation_reserve: [],
  reservation_release: [],
  // Books start acts on the company record alone (ACCOUNTING-1 1a-ii).
  bookkeeping_books_start_set: [],
  // Putting an account acts on the company record alone (1a-ii).
  bookkeeping_account_put: [],
  // Choosing the account a use posts to acts on the company alone.
  bookkeeping_account_choose: [],
  // Setting up a chart acts on the company record alone (1a-ii).
  bookkeeping_chart_setup: [],
  // Setting up stock accounting acts on the company record alone.
  bookkeeping_stock_setup: [],
  // Closing and reopening the books act on the company record alone (CLOSE-1).
  bookkeeping_books_close: [],
  bookkeeping_books_reopen: [],
  // The intercompany Tasks act on the company record alone (INTERCOMPANY-2).
  bookkeeping_intercompany_designate: [],
  bookkeeping_intercompany_post: [],
  bookkeeping_intercompany_reverse: [],
  // Recognition runs and their reversal act on the company record alone.
  bookkeeping_recognition_run: [],
  bookkeeping_recognition_reverse: [],
  // Bank deposits and reconciliation act on the company record alone; the
  // ledger reads every line it needs (BANK-RECONCILIATION-1).
  bookkeeping_bank_deposit: [],
  bookkeeping_bank_deposit_void: [],
  bookkeeping_bank_statement: [],
  bookkeeping_bank_match: [],
  bookkeeping_bank_line_post: [],
  bookkeeping_bank_complete: [],
  bookkeeping_bank_reopen: [],
  bookkeeping_bank_discard: [],
  // The fixed-asset Tasks act on the company record alone; the ledger reads
  // every asset and line it needs (FIXED-ASSETS-WIRING-1).
  bookkeeping_fixed_asset_accounts: [],
  bookkeeping_fixed_asset_register: [],
  bookkeeping_fixed_asset_run: [],
  bookkeeping_fixed_asset_dispose: [],
  // Posting a staged journal reads its lines (DOCUMENT-POSTING slice 1).
  bookkeeping_draft_post: [journalLines],
  bookkeeping_draft_ready: [journalLines],
  bookkeeping_draft_reopen: [journalLines],
};
export function capabilityChildren(operation: string): readonly ChildRead[] {
  const declared = reads[operation];
  if (!declared)
    throw new Error('Child read coverage is not declared for this capability');
  return declared;
}
