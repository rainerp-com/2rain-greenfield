import { z } from 'zod';

/** PARTS-1: apart, so that the schemas load no register (`parts-away.ts` says
 * what stands in it). */
const MOST = 256;

/** What the program writes by itself for a box that is not there. One kind; what
 * is decided at the press, under a lock, is no value of a design. */
export const PartFillSchema = z.strictObject({
  kind: z.literal('fixed'),
  /** Of the box's own type, as a write takes it (`field-value.ts`). */
  value: z.union([z.string().min(1).max(4_000), z.boolean()]),
});
export type PartFill = z.infer<typeof PartFillSchema>;

const text = z.string().min(1);
/** Only these boxes may take different spellings of the same number. */
export const NumericFillKind = z.enum([
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
const named = { label: text, part: text };
const ofField = {
  ...named,
  fieldId: text,
  /** What is written for it stands in the history as any value. */
  classification: z.enum(['INTERNAL', 'PUBLIC']),
};
/** What the writer of a record is told of what is not there: the one statement on
 * its way to the one wall. */
export const AbsentInputSchema = z.union([
  z.strictObject({ ...named, relationId: text }),
  z.strictObject({
    ...ofField,
    fill: PartFillSchema.optional(),
    numericKind: NumericFillKind.optional(),
  }),
  /** The box is there; only these answers are not. */
  z.strictObject({
    ...ofField,
    options: z.array(z.strictObject({ optionId: text, label: text })).min(1),
  }),
]);
export type AbsentInput = z.infer<typeof AbsentInputSchema>;

const identifiers = z.array(text.max(180)).min(1).max(MOST);
/** A part that is away, as the design holds it. */
export const partAwaySchema = (id: z.ZodType<string>) =>
  z.strictObject({
    partId: id,
    // The approved design, read directly by part_things at the switch.
    // A design-wide part needs none of these keys.
    width: z.enum(['design', 'company', 'item']).optional(),
    acts: identifiers.optional(),
    finishes: identifiers.optional(),
    reads: identifiers.optional(),
    pages: identifiers.optional(),
    stops: identifiers.optional(),
    open: text.max(180).optional(),
    answers: z
      .strictObject({ question: text.max(180), is: text.max(180) })
      .optional(),
    /** As the register calls it on that day: what a refusal names. */
    label: z.string().trim().min(1).max(80),
    /** A box is a field, or a link to another record. Which record an empty
     * link would name is data: a link has no filler. */
    boxes: z
      .array(
        z.union([
          z.strictObject({
            fieldId: id,
            entityId: id,
            fill: PartFillSchema.optional(),
            oneValue: z.literal(true).optional(),
            and: id.optional(),
            or: id.optional(),
          }),
          z.strictObject({
            relationId: id,
            entityId: id,
            oneValue: z.literal(true).optional(),
            and: id.optional(),
            or: id.optional(),
          }),
        ]),
      )
      .max(MOST),
    choices: z.array(z.strictObject({ fieldId: id, optionId: id })).max(MOST),
  });
export const partsAwaySchemas = (id: z.ZodType<string>) => ({
  partsAway: z
    .array(partAwaySchema(id))
    .max(MOST)
    .refine(
      (all) => new Set(all.map(({ partId }) => partId)).size === all.length,
      'partsAway: a part stands once',
    )
    .optional(),
});
