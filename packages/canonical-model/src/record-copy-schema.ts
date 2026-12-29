import { z } from 'zod';

/** COPY-RECORD-1: what a design says of a copy (`record-copy.ts`), apart so that
 * the language reads it without the parts that work on a whole design. */
export const MAX_RECORD_COPIES = 128;
export const MAX_COPIED_PARTS = 400;
export const RECORD_COPY_NAME = 60;

/** `asTheyWere`: what the first record has stays. `asToday`: what the setup
 * fills in by itself is asked anew, and stands wherever it gives something. */
export const COPY_STARTS = ['asTheyWere', 'asToday'] as const;
export type CopyStarts = (typeof COPY_STARTS)[number];

export const recordCopySchemas = (id: z.ZodType<string>) => ({
  recordCopies: z
    .array(
      z.strictObject({
        id,
        entityId: id,
        label: z
          .string()
          .min(1)
          .max(RECORD_COPY_NAME)
          .refine((text) => text.trim() === text, 'no spaces at the ends'),
        /** Fields and links of the record and of its lines. A kind of lines
         * goes along with the first of its own that stands here. */
        along: z.array(id).min(1).max(MAX_COPIED_PARTS),
        starts: z.enum(COPY_STARTS),
        /** A link of the type to its own type: the new one names the first. */
        backLink: id.optional(),
        /** One link and one text that whoever presses may fill in. */
        asksLink: id.optional(),
        asksField: id.optional(),
      }),
    )
    .min(1)
    .max(MAX_RECORD_COPIES)
    .refine(
      (all) => new Set(all.map((one) => one.id)).size === all.length,
      'recordCopies: each has an ID of its own',
    )
    .optional(),
});
