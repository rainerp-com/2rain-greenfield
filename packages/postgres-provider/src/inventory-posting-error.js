export class InventoryPostingError extends Error {
    code;
    details;
    name = 'InventoryPostingError';
    constructor(code, message, details = Object.freeze({})) {
        super(code === 'INVENTORY_DOCUMENT_UNAVAILABLE'
            ? message
            : `${code}: ${message}`);
        this.code = code;
        this.details = details;
    }
}
/** Names no account, amount, person or record: it is shown to anyone who may
 * press the action. */
export const STOCK_ACTION_NOT_ENABLED_SENTENCE = 'Stock accounting is not switched on for this action, so nothing was moved or posted. Ask the person who sets up stock accounts to open the company page and use Set up stock accounting.';
/** MERGE-RECORDS-1: names no record, for the same reason, and no way out that
 * this company would refuse. */
export const itemMergedSentence = (inBooks, sendsBack = false) => 'An item on this document was merged into another item, so this document can no longer bring goods in or send them out. Nothing was changed. ' +
    (inBooks
        ? sendsBack
            ? 'This company keeps its stock in the books, which accept no stock adjustment, so these goods cannot be sent back here.'
            : 'This company keeps its stock in the books, which accept no stock adjustment, so these goods cannot be recorded in stock again here.'
        : 'Open the old item to see which one stayed, and record these goods on that one with a stock adjustment. What they cost before is not restored.');
/** The refusal of goods that are held for somebody else's line, by what it says. */
export const HELD_FOR_SOMEBODY = 'FULFILLMENT_RESERVATION_SHORTAGE';
