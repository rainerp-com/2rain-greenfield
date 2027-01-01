/**
 * BILL-TWICE-CURE: a delivery that an older bill has already, one that is in no
 * books and that this person cannot make void.
 * The new bill goes on, but a person reads it before the yes, and the history
 * of the new bill says afterwards that they went on and in spite of which bills.
 */

import { CanonicalIdSchema } from './schemas.js';

/** The same record ID can occur in different bill types. Each request is
 * already bound to one company. A canonical type ID never contains a slash. */
export const billKey = (entityId: string, recordId: string): string =>
  `${entityId}/${recordId.toLowerCase()}`;

/** What the confirmed input carries: the older bills the person read of. */
export const OLDER_BILLS = 'olderBills';
/** The entry of the record's change document that keeps it. */
export const OLDER_BILLS_KEPT = 'olderBills';
/** More older bills of one new bill than this is no mistake of one line. */
export const OLDER_BILLS_MOST = 200;

/** One older bill, and what it bills of these goods. */
export interface OlderBill {
  readonly entityId: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly quantity: string;
}
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
export const olderBillsRead = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= OLDER_BILLS_MOST &&
  value.every((one) => {
    if (typeof one !== 'string') return false;
    const [type, id, extra] = one.split('/');
    return (
      extra === undefined &&
      !!id &&
      UUID.test(id) &&
      CanonicalIdSchema.safeParse(type).success
    );
  });

export const olderBillsKept = (bills: readonly OlderBill[]): string =>
  JSON.stringify(bills);
/** The history's words for it. `mayOpen`: whether this reader may open that
 * bill; a bill they may not open is counted and not named. */
export function olderBillsWords(
  kept: unknown,
  mayOpen: (entityId: string, recordId: string) => boolean,
): string {
  let bills: readonly Partial<OlderBill>[] = [];
  try {
    const read: unknown = JSON.parse(String(kept));
    if (Array.isArray(read)) bills = read as readonly Partial<OlderBill>[];
  } catch {
    // An entry nobody can read is still told.
  }
  const named: string[] = [];
  let unseen = 0;
  for (const { entityId, recordId, number, quantity } of bills)
    if (number && mayOpen(String(entityId), String(recordId)))
      named.push(`${number} for ${String(quantity)}`);
    else unseen += 1;
  const all = [
    ...named,
    ...(unseen
      ? [`${String(unseen)} ${unseen === 1 ? 'bill' : 'bills'} you may not see`]
      : []),
  ];
  return `Issued although an older bill outside the books has the same goods${all.length ? `: ${all.join(', ')}` : ''}`;
}
