import { z } from 'zod';

/** BOOKS-PARTS-1: apart, so that the schemas load no catalogue
 * (`placed-things.ts` says what stands in it). */
export const placedThingSchemas = (id: z.ZodType<string>) => ({
  placedThings: z
    .array(id)
    .max(256)
    .refine((all) => new Set(all).size === all.length, 'placedThings: once')
    .optional(),
});
