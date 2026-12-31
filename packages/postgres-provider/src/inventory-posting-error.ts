import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';

export type InventoryPostingErrorCode =
  | 'CREDIT_CURRENCY_MISMATCH'
  | 'CREDIT_EXPOSURE_UNSTATED'
  | 'CREDIT_HOLD'
  | 'CREDIT_LIMIT_EXCEEDED'
  | 'FULFILLMENT_CUSTOMER_INELIGIBLE'
  | 'FULFILLMENT_ORDER_NOT_RELEASED'
  | 'FULFILLMENT_PROJECTION_DIVERGED'
  | 'FULFILLMENT_QUANTITY_OUT_OF_BOUNDS'
  | 'FULFILLMENT_RESERVATION_SHORTAGE'
  | 'FULFILLMENT_RESERVATION_STATE_CONFLICT'
  | 'FULFILLMENT_SHIPMENT_INVALID'
  | 'PAYABLES_AMOUNT_EXCEEDS_BALANCE'
  | 'PAYABLES_AMOUNT_INVALID'
  | 'PAYABLES_BILL_SETTLED'
  | 'PAYABLES_BILL_STATE_CONFLICT'
  | 'PAYABLES_DUPLICATE_SUPPLIER_INVOICE'
  | 'PAYABLES_LINE_UNPRICED'
  | 'PAYABLES_NOTHING_TO_BILL'
  | 'PAYABLES_ORDER_BILLED'
  | 'PAYABLES_ORDER_NOT_BILLABLE'
  | 'PAYABLES_SUPPLIER_TOTAL_MISSING'
  | 'PAYABLES_SUPPLIER_TOTAL_MISMATCH'
  | 'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE'
  | 'RECEIVABLES_AMOUNT_INVALID'
  | 'RECEIVABLES_INVOICE_SETTLED'
  | 'RECEIVABLES_INVOICE_STATE_CONFLICT'
  | 'RECEIVABLES_LINE_UNPRICED'
  | 'RECEIVABLES_NOTHING_TO_INVOICE'
  | 'RECEIVABLES_ORDER_NOT_CONFIRMABLE'
  | 'RECEIVABLES_ORDER_NOT_INVOICEABLE'
  | 'RECEIVABLES_ORDER_NOT_REOPENABLE'
  | 'RECEIPT_ORDER_NOT_RELEASED'
  | 'RECEIPT_COST_REQUIRED'
  | 'RECEIPT_PROJECTION_DIVERGED'
  | 'RECEIPT_QUANTITY_OUT_OF_BOUNDS'
  | 'RECEIPT_CORRECTION_INVALID'
  | 'SUPPLIER_RETURN_INVALID'
  | 'SUPPLIER_RETURN_ALREADY_BILLED'
  | 'RECEIPT_FORWARD_DATE_REFUSED'
  | 'INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED'
  | 'INVENTORY_ADJUSTMENT_REASON_REQUIRED'
  | 'INVENTORY_BACKDATE_LIMIT_EXCEEDED'
  | 'INVENTORY_BASE_UNIT_IMMUTABLE'
  | 'INVENTORY_COUNT_APPROVAL_REQUIRED'
  | 'INVENTORY_COUNT_COMPENSATION_CONFLICT'
  | 'INVENTORY_COUNT_EVIDENCE_CONFLICT'
  | 'INVENTORY_COUNT_EXPECTED_STALE'
  | 'INVENTORY_COUNT_REASON_REQUIRED'
  | 'INVENTORY_COUNTED_LATER'
  | 'INVENTORY_DELIVERY_REFUSED'
  | 'INVENTORY_DOCUMENT_UNAVAILABLE'
  | 'INVENTORY_DOCUMENT_RETURN_PLACE'
  | 'INVENTORY_DOCUMENT_RETURN_QUANTITY'
  | 'INVENTORY_DOCUMENT_REVIEW_CHANGED'
  | 'INVENTORY_DOCUMENT_APPROVAL_REQUIRED'
  | 'INVENTORY_DOCUMENT_COST_CURRENCY'
  | 'INVENTORY_DOCUMENT_COST_ORDER'
  | 'INVENTORY_MERGE_COST_UNKNOWN'
  | 'INVENTORY_MERGE_CURRENCY'
  | 'INVENTORY_MERGE_LINES_INVALID'
  | 'INVENTORY_DOCUMENT_COST_POOL_INVALID'
  | 'INVENTORY_DOCUMENT_FACT_INCOMPLETE'
  | 'INVENTORY_FORWARD_DATE_REFUSED'
  | 'INVENTORY_ITEM_INACTIVE'
  | 'INVENTORY_ITEM_MERGED'
  | 'INVENTORY_ITEM_UNIT_MISMATCH'
  | 'INVENTORY_LEGAL_ENTITY_INACTIVE'
  | 'INVENTORY_LOCATION_INACTIVE'
  | 'INVENTORY_LOT_EXPIRED'
  | 'INVENTORY_STOCK_HELD'
  | 'INVENTORY_PERIOD_CLOSED'
  | 'INVENTORY_POSTING_CAPABILITY_MISMATCH'
  | 'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT'
  | 'INVENTORY_POSTING_INPUT_INVALID'
  | 'INVENTORY_POSTING_LOCK_TIMEOUT'
  | 'INVENTORY_POSTING_RELEASE_MISMATCH'
  | 'INVENTORY_POSTING_STORAGE_INVALID'
  | 'INVENTORY_POSTING_STORAGE_REJECTED'
  | 'INVENTORY_RECORDED_AT_REGRESSION'
  | 'INVENTORY_RETURN_NOT_CARRIED'
  | 'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE'
  | 'INVENTORY_STOCK_ACCOUNTING_REFUSED'
  | 'INVENTORY_STOCK_ACTION_NOT_ENABLED'
  | 'INVENTORY_STOCK_BOOKED'
  | 'INVENTORY_STOCK_NEGATIVE'
  | 'INVENTORY_TRACKING_HISTORY_MISMATCH'
  | 'INVENTORY_TRACKING_NUMBER_INVALID'
  | 'INVENTORY_TRACKING_NUMBER_NOT_THE_SAME'
  | 'INVENTORY_TRACKING_NUMBER_NOT_TRACKED'
  | 'INVENTORY_TRACKING_NUMBER_REQUIRED'
  | 'INVENTORY_TRACKING_UNIT_DUPLICATE'
  | 'INVENTORY_TRACKING_SWITCH_OFF'
  | 'INVENTORY_TRACKING_UNIT_QUANTITY'
  | 'INVENTORY_TRANSFER_APPROVAL_REQUIRED'
  | 'INVENTORY_TRANSFER_REASON_REQUIRED'
  | 'INVENTORY_UNIT_RESERVED'
  | 'INVENTORY_TRANSACTION_STATE_CONFLICT'
  | 'MODULE_WRITE_RELEASE_MOVED';

export class InventoryPostingError extends Error {
  override readonly name = 'InventoryPostingError';

  constructor(
    readonly code: InventoryPostingErrorCode,
    message: string,
    readonly details: Readonly<Record<string, string>> = Object.freeze({}),
  ) {
    super(
      code === 'INVENTORY_DOCUMENT_UNAVAILABLE'
        ? message
        : `${code}: ${message}`,
    );
  }
}

/** The words of a posting refusal, without the code they stand behind. */
export const postingWords = ({
  code,
  message,
}: InventoryPostingError): string =>
  message.startsWith(`${code}: `) ? message.slice(code.length + 2) : message;

/** Names no account, amount, person or record: it is shown to anyone who may
 * press the action. */
export const STOCK_ACTION_NOT_ENABLED_SENTENCE = `Stock accounting is not switched on for this action, so nothing was moved or posted. Ask the person who sets up stock accounts to use ${buttonNamed('setUpStockBooks')}. ${whereButton('setUpStockBooks')}`;

/** MERGE-RECORDS-1: names no record, for the same reason, and no way out that
 * this company would refuse. */
export const itemMergedSentence = (inBooks: boolean, sendsBack = false) =>
  'An item on this document was merged into another item, so this document can no longer bring goods in or send them out. Nothing was changed. ' +
  (inBooks
    ? sendsBack
      ? 'This company keeps its stock in the books, which accept no stock adjustment, so these goods cannot be sent back here.'
      : 'This company keeps its stock in the books, which accept no stock adjustment, so these goods cannot be recorded in stock again here.'
    : 'Open the old item to see which one stayed, and record these goods on that one with a stock adjustment. What they cost before is not restored.');

/** The refusal of goods that are held for somebody else's line, by what it says. */
export const HELD_FOR_SOMEBODY = 'FULFILLMENT_RESERVATION_SHORTAGE' as const;
