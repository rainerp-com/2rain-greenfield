/**
 * SIGNIN-CARE-1: why a journal's reversal could not be posted and what to do,
 * from the ledger's own refusal (0154 `held_reason` or `last_error`). A person
 * who may post the journal reads it; the refusal's name never reaches a page.
 */
export function reversalRefusalWords(reason: string): string {
  const closed = /ledger\.closedBooks(?:: (\d{4}-\d{2}-\d{2}))?/u.exec(reason);
  if (closed)
    return `The books are closed${closed[1] ? ` through ${closed[1]}` : ' for that day'}. Reopen them to a day before the reversal’s own day first.`;
  if (reason.includes('fixedAsset.sourceCapitalized'))
    return 'A fixed asset in service was registered from this entry. Withdraw that asset first, or ask your bookkeeper to correct the rest with another journal entry.';
  if (reason.includes('fixedAsset.sourceDisposed'))
    return 'A fixed asset was registered from this entry and has since been sold or scrapped, so its cost has left the books already. What you owe the supplier is lowered with a supplier credit, not on the Fixed asset account; your bookkeeper corrects the rest with a journal entry.';
  if (reason.includes('ledger.controlRoleRefused'))
    return 'One of its accounts is now kept by documents only, such as what customers owe. Ask your bookkeeper to check the accounts of this entry.';
  if (reason.includes('ledger.accountUnavailable'))
    return 'One of its accounts can no longer be used. Ask your bookkeeper to check the accounts of this entry.';
  if (/calendarUn|companyUnavailable/u.test(reason))
    return 'The company has no calendar that says which day it is there. Ask whoever set the company up to add it.';
  if (/\b(?:40001|40P01|55P03|57014)\b/u.test(reason))
    return 'The books were busy at that moment. Try it again.';
  return 'An internal check stopped it. Ask whoever runs this installation to look in the staff worker’s log.';
}

/** Whether a failed press by hand has words of its own here. */
export const reversalRefusalKnown = (reason: string): boolean =>
  /^(?:ledger\.closedBooks|ledger\.controlRoleRefused|ledger\.accountUnavailable|fixedAsset\.source(?:Capitalized|Disposed))\b/u.test(
    reason,
  );

/**
 * ASSET-VOID-GUARD-1: the asset register's refusal in the ledger's own sentences
 * (0327), which name an asset's number only to a person who may read the register.
 * Undefined for every other error.
 */
export const assetSourceRefusal = (error: unknown): string | undefined =>
  /^fixedAsset\.(?:sourceCapitalized|sourceDisposed|costReversalDue): (\S.*)$/u.exec(
    error instanceof Error ? error.message : '',
  )?.[1];
