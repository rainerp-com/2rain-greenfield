/**
 * BOOKS-GAPS-1: a refusal of the books that an act has no sentence of its own
 * for. Nothing was written, since every write of an act is one transaction, so a
 * person is told that and why, and never a general error. Only the engines' own
 * refusals are read here; anything else is no refusal and stays an error.
 */
import { currencySentence } from '../../canonical-model/src/currency-words.js';
import { accountNameProblem } from './account-name-words.js';

const CODE =
  /^(?:ledger|openItem|openItemPost|openItemTax|documentTax|tax|bank)\.([A-Za-z]+)(?=$|[: ])/u;

/** BANK-MATCH-1: what holds an undo back is said with what to do about it. */
const SAID: Readonly<Record<string, string>> = {
  entryMatched:
    'It is matched with the bank. Undo the match first. Nothing was posted.',
  entryFinished:
    'It is matched with a bank statement that is finished. Take it back on a later day than that statement ends, or reopen the statement first. Nothing was posted.',
  entryFinishedReopen:
    'It is matched with a bank statement that is finished, and it can only be taken back on its own day. Reopen the statement first. Nothing was posted.',
};

/** Why the first day of the books stays as it is. */
export const FIRST_DAY_STAYS: Readonly<Record<string, string>> = {
  'ledger.booksStartLocked':
    'The books of this company already hold an entry, or a paper that was brought in as open, so the day they start can no longer change. Only openings that were taken back whole do not count.',
  'ledger.booksStartUsed':
    'A month of this company is closed, or a statement of a bank is begun, so the day the books start can no longer change.',
  'ledger.booksStartStock':
    'This company keeps its stock in the books, and that is for good. The day they start stays.',
};
/** What stands in the code, as words: `assetInService` is "asset in service". */
export function booksRefused(error: unknown): string | null {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 4;
    at = at.cause, depth += 1
  ) {
    const said = currencySentence(at.message);
    if (said) return `${said} Nothing was posted.`;
    const named = accountNameProblem(at.message.trim());
    if (named) return named;
    const [, code] = CODE.exec(at.message.trim()) ?? [];
    if (code)
      return (
        SAID[code] ??
        FIRST_DAY_STAYS[at.message.trim()] ??
        `The books refused it, and gave this reason: ${code.replace(/([a-z])([A-Z])/gu, '$1 $2').toLowerCase()}. Nothing was posted.`
      );
  }
  return null;
}
