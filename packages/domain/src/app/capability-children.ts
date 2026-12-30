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
const countLines = child('stock_count_line', 'stock_count_line_session');
const journalLines = child(
  'bookkeeping_draft_line',
  'bookkeeping_draft_line_draft',
);
export const CAPABILITY_CHILDREN: Record<string, readonly ChildRead[]> = {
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
  reservation_reserve: [],
  reservation_release: [],
  // Books start acts on the company record alone (ACCOUNTING-1 1a-ii).
  bookkeeping_books_start_set: [],
  // Putting an account acts on the company record alone (1a-ii).
  bookkeeping_account_put: [],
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
  const declared = CAPABILITY_CHILDREN[operation];
  if (!declared)
    throw new Error('Child read coverage is not declared for this capability');
  return declared;
}
