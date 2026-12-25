import { z } from 'zod';

/**
 * FIRST-PAGE-1: by when a stage of a record must be done, as the company says
 * it: a date field of the record, or a number of days after the stage began.
 * One optional v6 key, `stepDeadlines`. What is late is worked out when
 * somebody looks; nothing is stored, sent or done by itself.
 */
export const STEP_DEADLINE_SURFACE_READER = 228;
export const MAX_STEP_DEADLINES = 128;
/** The longest time a stage may be given. */
export const MAX_STEP_DAYS = 366;

export const stepDeadlineSchemas = (id: z.ZodType<string>) => ({
  stepDeadlines: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        entityId: id,
        stateId: id,
        by: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('field'), fieldId: id }),
          z.strictObject({
            kind: z.literal('days'),
            count: z.int().min(0).max(MAX_STEP_DAYS),
          }),
          z.strictObject({
            kind: z.literal('workingDays'),
            count: z.int().min(1).max(MAX_STEP_DAYS),
            /** Monday (1) to Sunday (7), in order. */
            weekdays: z
              .array(z.int().min(1).max(7))
              .min(1)
              .max(7)
              .refine((days) =>
                days.every((day, at) => at === 0 || day > days[at - 1]!),
              ),
            /** Records of the company that each name a day, or a stretch of
             * days, on which it is closed. */
            closed: z
              .strictObject({
                entityId: id,
                fromFieldId: id,
                toFieldId: id.optional(),
              })
              .optional(),
          }),
        ]),
      }),
    )
    .min(1)
    .max(MAX_STEP_DEADLINES)
    .refine(
      (all) =>
        new Set(all.map((one) => `${one.entityId} ${one.stateId}`)).size ===
        all.length,
      'stepDeadlines: one entry for each stage',
    )
    .optional(),
});
export type StepDeadline = NonNullable<
  z.infer<ReturnType<typeof stepDeadlineSchemas>['stepDeadlines']>
>[number];
