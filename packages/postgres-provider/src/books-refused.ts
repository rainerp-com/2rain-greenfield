/**
 * BOOKS-GAPS-1: a refusal of the books that an act has no sentence of its own
 * for. Nothing was written, since every write of an act is one transaction, so a
 * person is told that and why, and never a general error. Only the engines' own
 * refusals are read here; anything else is no refusal and stays an error.
 */
import { currencySentence } from '../../canonical-model/src/currency-words.js';

const CODE =
  /^(?:ledger|openItem|openItemPost|openItemTax|documentTax|tax|bank)\.([A-Za-z]+)(?=$|[: ])/u;

/** What stands in the code, as words: `assetInService` is "asset in service". */
export function booksRefused(error: unknown): string | null {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 4;
    at = at.cause, depth += 1
  ) {
    const said = currencySentence(at.message);
    if (said) return `${said} Nothing was posted.`;
    const [, code] = CODE.exec(at.message.trim()) ?? [];
    if (code)
      return `The books refused it, and gave this reason: ${code.replace(/([a-z])([A-Z])/gu, '$1 $2').toLowerCase()}. Nothing was posted.`;
  }
  return null;
}
