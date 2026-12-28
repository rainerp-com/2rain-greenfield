import { z } from 'zod';

/**
 * What a supplier's bill is compared with: the order and the arrival, or
 * (BILL-FIRST-1) the arrival alone, by the arrival's own link to who supplied
 * it. The second only where an arrival counts on no order.
 */
export const receiptComparisonSchema = <T extends z.ZodType<string>>(id: T) =>
  z.union([
    z.strictObject({ orderAccountRelationId: id, orderUnitPriceFieldId: id }),
    z.strictObject({ arrivalAccountRelationId: id }),
  ]);
export type ReceiptComparison =
  | {
      readonly orderAccountRelationId: string;
      readonly orderUnitPriceFieldId: string;
    }
  | { readonly arrivalAccountRelationId: string };
/** A comparison as one text, as a form offers it, and back. */
export const comparisonKey = (one: ReceiptComparison): string =>
  'arrivalAccountRelationId' in one
    ? one.arrivalAccountRelationId
    : `${one.orderAccountRelationId}|${one.orderUnitPriceFieldId}`;
export function comparisonOfKey(key: string): ReceiptComparison | null {
  const [link, price, more] = key.split('|');
  if (!link?.includes(':relation.') || more !== undefined) return null;
  if (price === undefined) return { arrivalAccountRelationId: link };
  return price.includes(':field.')
    ? { orderAccountRelationId: link, orderUnitPriceFieldId: price }
    : null;
}
