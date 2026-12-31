import { z } from 'zod';

/** PARTS-1, TRIAL: apart, so that the schemas load no register
 * (`parts-away.ts` says what stands in it). */
export const partsAwaySchemas = (id: z.ZodType<string>) => ({
  partsAway: z
    .array(
      z.strictObject({
        partId: id,
        /** As the register calls it on that day: what a refusal names. */
        label: z.string().trim().min(1).max(80),
        boxes: z
          .array(
            z.strictObject({
              fieldId: id,
              entityId: id,
              /** What the program writes for it on a new record; without it the
               * value is not known, and stays empty. */
              fill: z.string().min(1).max(200).optional(),
            }),
          )
          .max(256),
        choices: z
          .array(z.strictObject({ fieldId: id, optionId: id }))
          .max(256),
      }),
    )
    .max(256)
    .refine(
      (all) => new Set(all.map(({ partId }) => partId)).size === all.length,
      'partsAway: once',
    )
    .optional(),
});
