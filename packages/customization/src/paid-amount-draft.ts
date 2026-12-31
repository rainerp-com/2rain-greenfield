/**
 * OUTSIDE-1-A7: "so much is paid", as Customize, the assistant and the approver
 * say it: a choice on the rule of `bills-paid-draft.ts`.
 */
import { z } from 'zod';

import type { BillsPaidOffer } from '../../canonical-model/src/bills-paid.js';
import {
  FIXED_AMOUNT,
  type PaidAmount,
} from '../../canonical-model/src/paid-amount-schema.js';
import { rows } from '../../canonical-model/src/record-fact.js';

const id = z.string().min(1).max(180);
/** As it is typed; `amountAsked` says what is wrong with it. */
export const PaidAmountRequirement = z.union([
  z.strictObject({
    value: z.string().trim().min(1).max(20),
    currency: z.string().trim().min(1).max(3),
  }),
  z.strictObject({ field: id }),
]);
export type PaidAmountRequirement = z.infer<typeof PaidAmountRequirement>;

/** The amount as the design keeps it, or why it cannot be asked. */
export function amountAsked(
  offer: BillsPaidOffer,
  type: string,
  amount: PaidAmountRequirement,
): PaidAmount | string {
  if ('field' in amount)
    return offer.amounts?.some((one) => one.fieldId === amount.field)
      ? { fieldId: amount.field }
      : `Choose an amount of ${type} that has a currency${offer.amounts?.length ? `: ${offer.amounts.map((one) => `“${one.label}”`).join(' or ')}` : '. It has none yet; add one first'}.`;
  const [, whole = '', cents = ''] =
    /^(\d{1,12})(?:\.(\d{1,2}))?$/u.exec(amount.value) ?? [];
  const value = `${whole.replace(/^0+(?=\d)/u, '')}.${cents.padEnd(2, '0')}`;
  if (!FIXED_AMOUNT.test(value))
    return `“${amount.value}” cannot be asked. Say one amount above 0.00, with at most two decimals and without a comma, such as 1500.00.`;
  const currency = amount.currency.toUpperCase();
  if (!Intl.supportedValuesOf('currency').includes(currency))
    return 'Say in which currency the amount has to be paid, by its three letters, such as CAD.';
  return { value, currency };
}

/** What has to be paid, in words. */
export const amountWords = (source: unknown, amount: PaidAmount): string =>
  'fieldId' in amount
    ? `the amount in “${String(rows(source, 'fields').find((one) => one.fieldId === amount.fieldId)?.label ?? amount.fieldId)}”`
    : `${amount.currency} ${amount.value}`;

/** What counts, for the approver. */
export const amountCounts = (
  amount: PaidAmount,
  type: string,
  /** The links that say whose money it is. */
  payers: readonly string[],
): string =>
  [
    `It is asked whether or not there is a bill yet, and also where its bills come to less. What counts is what was paid on the issued bills that a button or a price rule made from the ${type} or its lines. A payment on a bill that bills other records too counts first for the lines of those, with their tax and less what was credited on them, and only what is left counts here; a credit that names no line of such a bill stands against this one.`,
    'A payment that was taken back or given back, money used for something else, a credit note and a write-off do not count, nor does what is held for the record from a credit note and not from a payment.',
    payers.length
      ? `Only money of who stands in ${payers.map((one) => `“${one}”`).join(' or ')} counts; while that is empty, nobody’s does.`
      : `No link of the ${type} says who its customer is, so what is held for it counts whoever paid it.`,
    'Only money in the currency of the amount counts, nothing is converted, and nothing is rounded.',
    ...('fieldId' in amount
      ? [
          'While the amount is empty, below nothing or without a currency, the action is refused; 0.00 asks for nothing.',
        ]
      : []),
    'It looks at what is paid so far and uses nothing up: the same money counts again for another action of the same record that asks.',
  ].join(' ');

/** What the assistant may choose, by listed IDs. */
export const DRAFTER_PAID_AMOUNT = {
  amount: PaidAmountRequirement.optional(),
} as const;
export const PAID_AMOUNT_GUIDANCE =
  ' amount instead of share when the request names a sum of money ("500 CAD is paid before it is confirmed"), also before there is a bill: value with two decimals and currency, or field, one of its listed amounts ("the deposit asked is paid"). Never guess the currency: ask for it.';
export const offeredAmounts = (offer: BillsPaidOffer): string =>
  `, amount too${offer.unbilled ? ' and only with amount' : ''}${offer.amounts?.length ? `, field one of ${offer.amounts.map((one) => `${one.fieldId} "${one.label}"`).join(', ')}` : ''}`;
