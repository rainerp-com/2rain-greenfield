import { z } from 'zod';
/**
 * What a supplier's bill is compared with: the order and the arrival, or
 * (BILL-FIRST-1) the arrival alone, by the arrival's own link to who supplied
 * it. The second only where an arrival counts on no order.
 */
export const receiptComparisonSchema = (id) => z.union([
    z.strictObject({ orderAccountRelationId: id, orderUnitPriceFieldId: id }),
    z.strictObject({ arrivalAccountRelationId: id }),
]);
/** A comparison as one text, as a form offers it, and back. */
export const comparisonKey = (one) => 'arrivalAccountRelationId' in one
    ? one.arrivalAccountRelationId
    : `${one.orderAccountRelationId}|${one.orderUnitPriceFieldId}`;
export function comparisonOfKey(key) {
    const [link, price, more] = key.split('|');
    if (!link?.includes(':relation.') || more !== undefined)
        return null;
    if (price === undefined)
        return { arrivalAccountRelationId: link };
    return price.includes(':field.')
        ? { orderAccountRelationId: link, orderUnitPriceFieldId: price }
        : null;
}
