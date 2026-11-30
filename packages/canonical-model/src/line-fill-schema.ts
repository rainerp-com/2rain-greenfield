import { z } from 'zod';

export function lineFillSchema(id: z.ZodType<string>) {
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
  });
}
export type LineFill = z.infer<ReturnType<typeof lineFillSchema>>;
