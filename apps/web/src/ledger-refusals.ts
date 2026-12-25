/**
 * REVERSE-1 fix round 3: plain words for the ledger refusals a person can
 * meet when posting a journal. The posting kernel refuses by name
 * (`ledger.reverseOnNeedsReview`); the page shows the sentence, never the name.
 * A refusal not listed keeps the page's ordinary diagnostic.
 */
export const LEDGER_REFUSAL_SENTENCES: Readonly<Record<string, string>> =
  Object.freeze({
    'ledger.reverseOnNeedsReview':
      'This journal cannot reverse itself automatically: only a journal posted through a review card (one with a job or cost column) can carry a Reverse on date. Clear Reverse on, or post it from a journal with a review card.',
    'ledger.reverseOnNotAfter':
      'Reverse on must be a later day than the journal date. Change Reverse on and post again.',
    // SIGNIN-CARE-1: the reversal of a posted journal, put in by hand.
    'ledger.reversalNotDue':
      'The day this journal is to be reversed on has not come yet. From that day the reversal can be confirmed here.',
    'ledger.reversalPosted':
      'The reversal of this journal is already in the books. Nothing was posted again.',
    'ledger.closeReversalDue':
      'A journal was to be reversed on or before that day, and its reversal is not in the books yet. Open the journal, choose Review the reversal and confirm it, then close the books again.',
    // SUPPLIER-CREDIT-1: stock, received-not-billed and Price difference.
    'ledger.originClaimRequired':
      'One of these accounts is booked only by the documents that move stock: Inventory, goods received and not yet billed, or Price difference. No journal, opening entry or posting rule can use it. Choose another account.',
    // SALES-TAX-T1: the account of one tax, chosen with Put account (0296).
    'ledger.taxAccountChanged':
      'Somebody else chose the account for this tax after you looked at it. Look at it again, then confirm.',
    'ledger.taxAccountKind':
      'Tax you collect needs an account of the kind tax_payable, and tax you claim back one of the kind tax_recoverable. Choose such an account.',
    'ledger.taxAccountInactive':
      'The account for a tax must be active. Switch it on, or choose another.',
    'ledger.taxUnknown':
      'This tax is not in the list. Enter it with its rate first.',
  });

/** The sentence for the ledger refusal an operation failed with, if listed. */
export function ledgerRefusalSentence(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const name = /\bledger\.[A-Za-z]+\b/u.exec(error.message)?.[0];
  return (name && LEDGER_REFUSAL_SENTENCES[name]) || null;
}

// A posting review needs one active account for each role.
// Never reflect the database message or a role identifier in the page.
export function issueAccountGuidance(error: unknown): string | null {
  if (!(error instanceof Error) || !('code' in error) || error.code !== 'P0001')
    return null;
  if (error.message === 'ledger.accountInactive')
    return 'This posting needs an active account. Ask your bookkeeper to check the assigned account before you try again.';
  // The empty qualifier in 0153 leaves a final space. A qualified
  // mapping can need different setup, so keep its ordinary diagnostic.
  const missing =
    /^ledger\.unmappedRole: northstar\.ledger:role\.([a-z][a-z0-9_]*) $/u.exec(
      error.message,
    );
  if (missing)
    return missing[1] === 'cash'
      ? 'No cash account is set up for this posting. Ask your bookkeeper to set up a cash account for this company, then try again.'
      : 'No account is set up for this posting. Ask your bookkeeper to check the account assignments for this company, then try again.';
  const match =
    /^ledger\.ambiguousRole: northstar\.ledger:role\.([a-z][a-z0-9_]*)$/u.exec(
      error.message,
    );
  if (!match) return null;
  return match[1] === 'cash'
    ? 'More than one active cash account matches this posting. Ask your bookkeeper to check which cash account is assigned before you try again.'
    : 'More than one active account matches this posting. Ask your bookkeeper to check the account assignment before you try again.';
}
