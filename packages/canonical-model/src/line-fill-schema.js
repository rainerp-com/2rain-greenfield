import { z } from 'zod';
export function lineFillSchema(id) {
    return z.strictObject({
        id,
        targetEntity: id,
        targetLines: id,
        sourceLink: id,
        sourceLines: id,
        scale: z.strictObject({
            targetQuantityField: id,
            sourceBatchField: id.optional(),
        }),
        map: z
            .array(z.strictObject({ from: id, to: id, scaled: z.boolean() }))
            .min(1)
            .max(128),
        allowedStates: z.array(id).min(1).max(128),
        // BOM-2 (design note BOM-PLANNING §3.2-§3.3). Absent on every older fill,
        // so its bytes are unchanged; present asks for rung 116.
        /** `append`: add after the record's lines; never twice from one source image. */
        mode: z.literal('append').optional(),
        /** `up`: round away from zero, once, after the exact product. */
        round: z.literal('up').optional(),
        /** Append only: a copied whole-number target line field offset by its live maximum. */
        offset: id.optional(),
        /**
         * JOB-GAPS-276: amounts copied to the cent where both sides have the same
         * currency at the press. Absent on every older fill; present asks for
         * rung 241.
         */
        amounts: z
            .array(z.strictObject({ from: id, to: id }))
            .min(1)
            .max(32)
            .optional(),
    });
}
