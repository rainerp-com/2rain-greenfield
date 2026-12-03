import { z } from 'zod';

export const QUANTITY_ENTRY_OPERATION_READER = 33;

export function quantityEntrySchema(id: z.ZodType<string>) {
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
  });
}
export type QuantityEntry = z.infer<ReturnType<typeof quantityEntrySchema>>;
export const quantityEntryPins = z
  .array(quantityEntrySchema(z.string().min(1)))
  .nonempty();
