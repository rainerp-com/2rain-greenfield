import { z } from 'zod';

/**
 * LOST-UNIT-1A: the one block of an application definition that offers "Report
 * lost". It names five things and nothing about what the press does.
 */
export function lossReportSchemas(id: z.ZodType<string>) {
  const report = z.strictObject({
    /** The record type that books the unit. */
    entityId: id,
    /** The booked role whose unit is lost: the field for the unit. */
    slotId: id,
    /** Its link to who is billed. */
    customerRelationId: id,
    /** The money field on the unit: what a lost one is billed at. */
    priceFieldId: id,
    /** The staff role whose people may press it; absent, everybody who has
     * every right it needs. */
    roleKey: z.string().min(1).max(64).optional(),
  });
  return { lossReports: z.array(report).min(1).max(32).optional() };
}
type Schemas = ReturnType<typeof lossReportSchemas>;
export type LossReportDefinition = NonNullable<
  z.infer<Schemas['lossReports']>
>[number];

