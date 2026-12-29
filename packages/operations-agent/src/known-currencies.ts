/**
 * BOOKS-HANDS-1: where a company says a currency besides the choices of a
 * screen. The design names the price lists itself: a price that is looked up
 * says which field holds the currency of its list.
 */
import {
  isStartingValue,
  pricedValues,
} from '../../canonical-model/src/starting-value-schema.js';
import { ISO_4217_CODES } from '../../runtime/src/import-profile/exact-decimal.js';
import { localName, type PinnedCatalog } from './catalog.js';

/** A code there is. Whoever says it, a made-up one is none. */
export const isCurrencyCode = (code: string): boolean =>
  ISO_4217_CODES.has(code);

/** The fields that hold the currency of a price list, over the whole design. */
export function priceListCurrencies(catalog: PinnedCatalog): readonly string[] {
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

/** How the assistant is told of them. */
export function currencyUse(
  screens: string | null,
  known: readonly string[],
): string {
  if (screens !== null)
    return 'A customer or supplier record carrying its own default currency takes precedence over default, which applies when it has none or the person names none. Use only a code the person named or one of these.';
  if (known.length === 1)
    return "This company keeps its books and prices in the default currency. A record you resolved that carries its own takes precedence. Any other code needs the person's word.";
  if (known.length > 1)
    return 'This company uses each of the offered currencies, and none is the default. Take the one that the person, the record, the paper or its bank account says; where none of them says it, ask the person which.';
  return 'No company default currency is declared. Use a currency the person names or the customer or supplier record you resolved carries; if there is none anywhere, do not invent one.';
}
