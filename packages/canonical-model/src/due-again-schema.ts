import { z } from 'zod';

/**
 * SERVICE-DUE-1: two optional blocks of an application definition.
 *
 * - `meterReadings`: a record type whose records each carry one reading of a
 *   meter of the record they link to (a number, its day, and the reason when
 *   it is lower than the one before). Several types may read one meter.
 * - `dueRules`: records of a type are due again after an interval of time, an
 *   amount of use of a meter, or whichever comes first, counted from the last
 *   time it was done. What is due is worked out when it is read; nothing is
 *   stored and nothing runs by itself.
 */
export const METER_NAME = z.string().trim().min(1).max(40);
/** Up to nine whole digits and four decimals, never negative. */
export const DUE_AMOUNT = z.string().regex(/^\d{1,9}(\.\d{1,4})?$/u);
export const DUE_COUNT = z.number().int().min(1).max(9999);
export const DUE_SOON_DAYS = z.number().int().min(0).max(3650);

export function dueAgainSchemas(id: z.ZodType<string>) {
  const meterReading = z.strictObject({
    id,
    /** The meter's name; types with one name and one target read one meter. */
    meter: METER_NAME,
    entityId: id,
    /** The link to the record that has the meter. */
    relationId: id,
    dayFieldId: id,
    readingFieldId: id,
    /** Text a person fills when a reading is lower than the one before. */
    reasonFieldId: id,
    /** A yes/no that says this is the first reading of a new meter. */
    newMeterFieldId: id.optional(),
  });
  const dueRule = z
    .strictObject({
      id,
      entityId: id,
      label: z.string().trim().min(1).max(60),
      /** The link to the record it is about: it may have the meter. */
      aboutRelationId: id.optional(),
      time: z
        .strictObject({
          unit: z.enum(['day', 'month']),
          count: DUE_COUNT.optional(),
          countFieldId: id.optional(),
          soonDays: DUE_SOON_DAYS,
        })
        .refine(
          (time) =>
            (time.count === undefined) !== (time.countFieldId === undefined),
          'An interval is a number or a field, not both.',
        )
        .optional(),
      use: z
        .strictObject({
          /** A meter of the record it is about, else of the record itself. */
          meter: METER_NAME,
          amount: DUE_AMOUNT.optional(),
          amountFieldId: id.optional(),
          soon: DUE_AMOUNT,
        })
        .refine(
          (use) =>
            (use.amount === undefined) !== (use.amountFieldId === undefined),
          'An amount of use is a number or a field, not both.',
        )
        .optional(),
      /** When it was last done, as the record itself says. */
      start: z
        .strictObject({ dayFieldId: id, readingFieldId: id.optional() })
        .optional(),
      /** The record that does it: finished in one of these states, on this day. */
      done: z.strictObject({
        relationId: id,
        stateIds: z.array(id).min(1).max(12),
        dayFieldId: id,
      }),
    })
    .refine(
      (rule) => rule.time !== undefined || rule.use !== undefined,
      'Something is due after a time, an amount of use, or both.',
    );
  return {
    meterReadings: z.array(meterReading).min(1).max(64).optional(),
    dueRules: z.array(dueRule).min(1).max(64).optional(),
  };
}
type Schemas = ReturnType<typeof dueAgainSchemas>;
export type MeterReading = NonNullable<
  z.infer<Schemas['meterReadings']>
>[number];
export type DueRule = NonNullable<z.infer<Schemas['dueRules']>>[number];
