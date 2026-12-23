/**
 * PRICE-KIND-1: what a rule's prices go by, in one wording for the form, the
 * preview, the approver and the assistant, and the one key a form posts.
 */
export interface PricedByChoice {
  readonly item?: { readonly slotId: string } | { readonly link: string };
  readonly group?: string;
}
const SEPARATOR = '|';
/** The choice as one select value: the item, then the group on it. */
export function pricedByKey({ item, group }: PricedByChoice): string {
  const first =
    item && ('slotId' in item ? item.slotId : item.link + SEPARATOR);
  return first === undefined
    ? (group ?? '')
    : group === undefined
      ? first
      : `${first.replace(SEPARATOR, '')}${SEPARATOR}${group}`;
}
/** The choice a posted key says; the offers decide whether it is one. */
export function pricedByOf(key: string): PricedByChoice | null {
  const [first = '', group, ...more] = key.split(SEPARATOR);
  if (!first || more.length) return null;
  if (first.includes(':slot.'))
    return { item: { slotId: first }, ...(group && { group }) };
  return group ? { item: { link: first }, group } : { group: first };
}

export const PRICED_BY_ORDER =
  'The closest price is charged: one agreed for the record, then the customer’s own for this one or its kind, then the customer’s price list, then the price for this one, then for its kind, then the price for everyone. The prices found when it goes out stay until it is back.';
export const GAPS_WORDS = {
  leave:
    'A time price a set leaves out is not charged, so the next longer one is; it is never taken from another set.',
  fromList:
    'A time price a set leaves out is taken from the price for everyone.',
} as const;
export const PRICED_BOOKED_WORDS =
  'It goes by the one that was handed over first: another one given in exchange keeps the price, unless a person agrees a price for the record.';

/** What the approver and the author read of it. */
export const pricedBySentences = (
  what: string,
  by: { readonly booked: boolean; readonly gaps: boolean },
): readonly string[] => [
  `Its prices can differ for ${what}. ${PRICED_BY_ORDER}`,
  by.gaps ? GAPS_WORDS.fromList : GAPS_WORDS.leave,
  ...(by.booked ? [PRICED_BOOKED_WORDS] : []),
];
