import { z } from 'zod';

const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

export const ProgressMeasure = z.strictObject({
  id,
  sourceLineType: id,
  sourceParentRelation: id,
  unitField: id,
  cap: z.strictObject({ kind: z.literal('storedField'), fieldId: id }),
});
export const ProgressLink = z.strictObject({
  id,
  measureId: id,
  targetHeaderType: id,
  targetLineType: id,
  lineParentRelation: id,
  sourceRelation: id,
  quantityField: id,
  unitField: id,
  applyTransition: id,
  undoTransition: id,
  // A classified line requires the goods/charge arm of the contract.
  lineClass: z.never().optional(),
});
export const progressDeclarations = {
  progressMeasures: z.array(ProgressMeasure).min(1).max(128).optional(),
  progressLinks: z.array(ProgressLink).min(1).max(128).optional(),
};

export const ProgressOperation = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.enum(['apply', 'undo']),
    links: z
      .array(z.strictObject({ link: ProgressLink, measure: ProgressMeasure }))
      .min(1)
      .max(128),
  }),
  z.strictObject({
    action: z.literal('floor'),
    measures: z.array(ProgressMeasure).min(1).max(128),
  }),
]);
export type ProgressOperation = z.infer<typeof ProgressOperation>;
