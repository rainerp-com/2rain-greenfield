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

/** What a price agreed on a record in the middle of it does to what is still
 * to be charged, by the terms of the rule. */
export const agreedInsideWords = (plan: {
  readonly components: readonly {
    readonly kind: string;
    readonly minimumScope?: unknown;
    readonly occurrence?: unknown;
  }[];
}): string =>
  [
    'Days, weeks and months are not counted anew from that day: what is still to be charged is all of the time at these prices, less what the time before that day costs at them.',
    ...(plan.components.some(
      ({ kind, occurrence }) =>
        kind === 'meter' ||
        (kind === 'fixed' &&
          (occurrence as { kind?: unknown } | undefined)?.kind === 'recurring'),
    )
      ? ['A fee for a period that began before that day keeps its price.']
      : []),
    ...(plan.components.some((c) => c.minimumScope === 'perEnrollment')
      ? ['The least amount for the whole time stays what it was.']
      : []),
  ].join(' ');
const centsOf = (amount: string) => BigInt(amount.replace('.', ''));
const amountOf = (cents: bigint) => {
  const digits = cents.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
/** Time given back, or billed ahead and not used. */
const overBilled = (now: { readonly total: string; readonly billed: string }) =>
  centsOf(now.billed) - centsOf(now.total);
/** What it comes to, before anybody says yes. */
export const agreedAmountWords = (
  currency: string,
  now: {
    readonly total: string;
    readonly billed: string;
    readonly next: string;
  },
  without: string | null,
): string =>
  `With this the record comes to ${currency} ${now.total} for the time until now: ${currency} ${now.billed} is on issued invoices, and the next bill for that time is ${currency} ${now.next}.${
    /[1-9]/u.test(now.next) || !/[1-9]/u.test(now.billed)
      ? ''
      : ' So nothing more is charged for it.'
  }${overBilled(now) > 0n ? ` ${currency} ${amountOf(overBilled(now))} more is billed than that.` : ''}${without === null || without === now.total ? '' : ` Without this it is ${currency} ${without}.`}`;
export const AGREED_AMOUNT_UNKNOWN =
  'What the record comes to with this cannot be shown to you here.';
export const DRAFT_REMADE_WORDS =
  'A draft invoice of this record was made at the prices before. It cannot be issued then: press Generate charges again and it is made anew.';

/** What the approver and the author read of it. */
export const pricedBySentences = (
  what: string,
  by: { readonly booked: boolean; readonly gaps: boolean },
): readonly string[] => [
  `Its prices can differ for ${what}. ${PRICED_BY_ORDER}`,
  by.gaps ? GAPS_WORDS.fromList : GAPS_WORDS.leave,
  ...(by.booked ? [PRICED_BOOKED_WORDS] : []),
];
