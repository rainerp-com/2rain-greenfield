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
  });

/** The sentence for the ledger refusal an operation failed with, if listed. */
export function ledgerRefusalSentence(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const name = /\bledger\.[A-Za-z]+\b/u.exec(error.message)?.[0];
  return (name && LEDGER_REFUSAL_SENTENCES[name]) || null;
}

// A posting review can have several active candidates for an account role.
// Never reflect the database message or a role identifier in the page.
export function issueAccountGuidance(error: unknown): string | null {
  if (!(error instanceof Error) || !('code' in error) || error.code !== 'P0001')
    return null;
  const match =
    /^ledger\.ambiguousRole: northstar\.ledger:role\.([a-z][a-z0-9_]*)$/u.exec(
      error.message,
    );
  if (!match) return null;
  return match[1] === 'cash'
    ? 'More than one active cash account matches this posting. Ask your bookkeeper to check which cash account is assigned before you try again.'
    : 'More than one active account matches this posting. Ask your bookkeeper to check the account assignment before you try again.';
}
