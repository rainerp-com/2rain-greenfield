import { pinnedSubterms } from './derived-calculation.js';

/**
 * FAB-GAPS-2: a derived value that divides (percent complete = earned hours /
 * planned hours). A quotient is exact decimal division rounded once, half
 * away from zero, to its own declared scale; a zero divisor makes the value
 * absent (line-totals.ts `exactQuotient`).
 *
 * Operation catalog reader 107: a runtime below it would refuse the term at
 * parse (or, worse, an older one that skipped the key would read it as
 * another operator), so a release that divides anywhere -- a stored derived
 * value or a derived total read on a get -- takes this rung. One rung covers
 * both: a runtime that reads it parses both catalogs' terms with the same
 * reader.
 */
export const DIVISION_OPERATION_READER = 107;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function divides(term: unknown, depth = 0): boolean {
  if (!isRecord(term) || depth > 16) return false;
  if (term.kind === 'arithmetic' && term.operator === 'divide') return true;
  return pinnedSubterms(term).some((sub) => divides(sub, depth + 1));
}

/** The package declares a derived value or derived total that divides. */
export function declaresDivision(revision: unknown): boolean {
  if (!isRecord(revision)) return false;
  return ['derivedDecimals', 'derivedTotals'].some(
    (key) =>
      Array.isArray(revision[key]) &&
      (revision[key] as unknown[]).some(
        (declaration) =>
          isRecord(declaration) && divides(declaration.expression),
      ),
  );
}
