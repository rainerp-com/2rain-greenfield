import { z } from 'zod';
export const QUANTITY_ENTRY_OPERATION_READER = 33;
/** INVENTORY-FOR-CUSTOM-APPS-1: a runtime below this rung would store a
 * price per entered unit as the stock cost, so a declared price basis
 * refuses below it. */
export const QUANTITY_PRICE_OPERATION_READER = 129;
export function quantityEntrySchema(id) {
    const catalogue = { entityId: id, queryId: id };
    return z.strictObject({
        entityId: id,
        fieldId: id,
        enteredFieldId: id,
        enteredCodeId: id,
        baseCodeId: id,
        evidence: z.strictObject({
            numerator: id,
            denominator: id,
            direction: id,
            sourceId: id,
            revision: id,
            ownerId: id,
            companyId: id,
            enteredPlaces: id,
            basePlaces: id,
        }),
        unit: z.strictObject({
            ...catalogue,
            codeId: id,
            labelId: id,
            placesId: id,
        }),
        conversion: z.strictObject({
            ...catalogue,
            fromRelationId: id,
            toRelationId: id,
            numeratorId: id,
            denominatorId: id,
            ownerRelationId: id.optional(),
        }),
        fixed: z
            .strictObject({ unitId: id, code: z.string().min(1).max(80) })
            .optional(),
        owner: z
            .strictObject({ ...catalogue, relationId: id, baseCodeId: id })
            .optional(),
        /** The price per entered unit and the cost per stock unit the server
         * writes from it (INVENTORY-FOR-CUSTOM-APPS-1). */
        price: z.strictObject({ enteredFieldId: id, fieldId: id }).optional(),
    });
}
export const quantityEntryPins = z
    .array(quantityEntrySchema(z.string().min(1)))
    .nonempty();
