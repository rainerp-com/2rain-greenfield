/**
 * ADOPT-1: where the papers issued before the books began are listed, and by whose
 * right. It stands by itself, so that the step catalogue and the sources of the
 * engines can both ask it.
 */
import { active, type Json } from './record-fact.js';

export const START_PROVIDER = 'northstar.start';
export const ISSUED_BEFORE_SOURCE = `${START_PROVIDER}:source.issued_before`;

/** The first day of the books, as the design has the act that sets it: whoever may
 * set it is told of what came before it, and may bring it in. */
export const booksStartOperation = (
  operations: readonly Json[],
): string | undefined => {
  const found = operations.find(
    (one) =>
      active(one) &&
      ((one.effect as Json | undefined)?.capability as Json | undefined)
        ?.targetId === 'northstar.ledger:capability.ledger_books_start',
  );
  return found && String(found.operationId);
};

/** What a paper issued before the first day waits for, once that day has come. */
export const OLDER_PAPERS_WAIT =
  'From that day on a paper that was issued before it, and on which something is open, takes no new money until it is brought into the books. One with sales tax inside stays out of them until your accountant has said how it comes in.';
