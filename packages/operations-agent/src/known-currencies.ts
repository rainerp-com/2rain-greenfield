/**
 * BOOKS-HANDS-1: where a company says a currency besides the choices of a
 * screen. The design names the price lists itself: a price that is looked up
 * says which field holds the currency of its list.
 */
import {
  isStartingValue,
  pricedValues,
} from '../../canonical-model/src/starting-value-schema.js';
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import type { MoneyAccount } from '../../postgres-provider/src/books-told.js';
import { localName, type PinnedCatalog } from './catalog.js';

/** A currency the platform knows. Whoever says it, a made-up one is none. */
export const isCurrencyCode = (code: string): boolean =>
  Object.hasOwn(CURRENCY_MINOR_UNITS_V0, code);

/** The fields that hold the currency of a price list, over the whole design. */
export function lookedUpPriceCurrencies(
  catalog: PinnedCatalog,
): readonly string[] {
  const found = new Set<string>();
  for (const operation of catalog.operations) {
    const rules =
      'inputContract' in operation
        ? operation.inputContract?.resolvedValues
        : undefined;
    for (const rule of rules ?? [])
      if (isStartingValue(rule) && rule.prices)
        found.add(rule.prices.source.currencyFieldId);
    for (const rule of pricedValues(rules))
      for (const { fieldId } of rule.tables.match)
        if (localName(fieldId).endsWith('_currency')) found.add(fieldId);
  }
  return [...found];
}

/** What a company uses without anybody saying so. */
export interface CompanyCurrencies {
  /**
   * The one place for the currency a company calls its own (CURRENCY-1). Until
   * it can say one, it is the only one its books and price lists use, if so.
   */
  readonly home: string | null;
  readonly known: readonly string[];
  readonly accounts: readonly MoneyAccount[];
}

/** The one currency of each account these words name: by its whole name, or by
 * its number where they call it an account. A name inside a longer one that is
 * named ("Bank" in "US bank") names nothing. */
export function accountsNamed(
  text: string,
  accounts: readonly MoneyAccount[],
): readonly string[] {
  const escaped = (part: string) =>
    part.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
  const found = accounts.flatMap(({ code, label, holds }) =>
    [
      escaped(label.trim()),
      `account\\s+(?:no\\.?\\s*|number\\s+|#\\s*)?${escaped(code)}`,
    ].flatMap((part) =>
      [
        ...text.matchAll(
          new RegExp(`(?<![\\p{L}\\p{N}])(?:${part})(?![\\p{L}\\p{N}])`, 'giu'),
        ),
      ].map((match) => ({
        from: match.index,
        to: match.index + match[0].length,
        holds,
      })),
    ),
  );
  return found
    .filter(
      (one) =>
        one.to > one.from &&
        !found.some(
          (other) =>
            other.from <= one.from &&
            other.to >= one.to &&
            other.to - other.from > one.to - one.from,
        ),
    )
    .flatMap(({ holds }) => (holds.length === 1 ? [holds[0]!] : []));
}

/** How the assistant is told of them. */
export function currencyUse(
  screens: string | null,
  { home, known }: CompanyCurrencies,
): string {
  if (screens !== null)
    return 'A customer or supplier record carrying its own default currency takes precedence over default, which applies when it has none or the person names none. Use only a code the person named or one of these.';
  if (home !== null)
    return "This company keeps its books and prices in the default currency. A record you resolved that carries its own takes precedence. Any other code needs the person's word.";
  if (known.length > 1)
    return 'This company uses each of the offered currencies, and none is the default. What the paper rests on decides: the order or bill it comes from, the bank account it is paid from, the own currency of the customer or supplier. Look at those first and link them. Only where they are silent or disagree, ask the person which, once.';
  return 'No company default currency is declared. Use a currency the person names or the customer or supplier record you resolved carries; if there is none anywhere, do not invent one.';
}
