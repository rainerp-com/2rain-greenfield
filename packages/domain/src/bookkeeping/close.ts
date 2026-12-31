/**
 * CLOSE-1: close and reopen the books of a company (GL-CLOSE-FX design
 * section 6). Two confirmation-class operations on the company record, each
 * run by its own ledger capability under its own permission: "Close books
 * through" moves the books' closed-through date forward after the ledger's
 * checks, "Reopen books to" moves it back with a typed reason. "Close year" is
 * the close operation with span `year`: its date must be a fiscal year end.
 * The ledger's SQL (migration `ledger_books_close`) holds every check and
 * writes one audit row per move. The books lock stays separate from the stock
 * lock (Inventory's period lock): the wording matches, the labels differ.
 */
export const LEDGER_BOOKS_CLOSE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_books_close' as const;
export const LEDGER_BOOKS_REOPEN_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_books_reopen' as const;

export function bookkeepingCloseIds(namespace: string) {
  return {
    operationIds: {
      close: `${namespace}:operation.bookkeeping_books_close`,
      reopen: `${namespace}:operation.bookkeeping_books_reopen`,
    },
    permissionIds: {
      close: `${namespace}:permission.bookkeeping_books_close`,
      reopen: `${namespace}:permission.bookkeeping_books_reopen`,
    },
  } as const;
}
