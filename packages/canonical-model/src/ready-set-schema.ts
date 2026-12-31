import { z } from 'zod';

/**
 * BOOKS-START-1: a ready-made set that asks and acts, as it is saved in the
 * design of a company. Apart from what it means (`ready-set.ts`), so that the
 * schemas load no catalogue.
 */
const words = (most: number) =>
  z
    .string()
    .min(1)
    .max(most)
    .refine((text) => text.trim() === text, 'readySets: no space at an end');
/** A name inside one set; it stands in answers as `accounts.0.code`. */
const localId = z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/u);

export const READY_SET_TYPES = [
  'text',
  'day',
  'amount',
  'quantity',
  'yesNo',
  'choice',
] as const;
const plainQuestion = z.strictObject({
  questionId: localId,
  label: words(200),
  type: z.enum(READY_SET_TYPES),
  required: z.boolean().optional(),
  /** What a `choice` offers. */
  options: z
    .array(z.strictObject({ optionId: words(80), label: words(120) }))
    .min(1)
    .max(60)
    .optional(),
});
const rowsQuestion = z.strictObject({
  questionId: localId,
  label: words(200),
  type: z.literal('rows'),
  most: z.int().min(1).max(100),
  asks: z.array(plainQuestion).min(1).max(12),
  /** Rows it proposes: those of a list of an engine, filled in once the set is
   * saved with nothing here yet, to be changed, left out or added to. */
  from: z
    .strictObject({
      sourceId: z.string().min(5).max(180),
      /** Only the rows whose column says what this question was answered with;
       * nothing is proposed before it is. */
      where: z
        .strictObject({ column: z.string().min(5).max(180), answer: localId })
        .optional(),
      /** Which column of the list each column here takes. */
      fills: z
        .array(
          z.strictObject({
            ask: localId,
            column: z.string().min(5).max(180),
          }),
        )
        .min(1)
        .max(12),
    })
    .optional(),
});
/** Where one answer of an act comes from. */
const setAnswer = z.strictObject({
  ask: localId,
  /** Said by the set itself. */
  says: words(200).optional(),
  /** The answer to this question. */
  answer: localId.optional(),
  /** This column of the row the step is done for. */
  row: localId.optional(),
});
const setStep = z.strictObject({
  stepId: localId,
  label: words(120),
  /** A kind of the step catalogue that says it may stand in a set. */
  act: z.string().regex(/^[a-z][a-zA-Z0-9]{0,79}$/u),
  /** Once for each row that was filled in here. */
  each: localId.optional(),
  /** Only when this question was answered with yes. */
  when: localId.optional(),
  answers: z.array(setAnswer).max(40),
  /** For an act on the rows of somebody's list: it is done with a list for each
   * page of "Records from a file" whose rows do it. Which pages those are the
   * design says, so a set names no record type; a page nobody gives a list for
   * is left out. */
  lists: z.literal(true).optional(),
  /** Amounts that were answered in rows, for an act whose list has two sides.
   * Without a list they are the list; beside one they are only held against it. */
  typed: z
    .strictObject({
      each: localId,
      of: localId,
      sides: z.tuple([localId, localId]),
      /** The question that says their currency. */
      currency: localId,
    })
    .optional(),
});

export const readySetSchema = (id: z.ZodType<string>) =>
  z.strictObject({
    setId: id,
    label: words(80),
    about: words(400),
    status: z.enum(['active', 'retired']),
    /** Offered on Today while this record type or this list of an engine has
     * nothing in the company. Without it, it only stands where it is looked for. */
    offered: z
      .strictObject({
        noneIn: id,
        says: words(200),
        /** While this list has a row the set cannot be begun, and this is said. */
        unless: z.strictObject({ in: id, says: words(400) }).optional(),
      })
      .optional(),
    questions: z.array(z.union([plainQuestion, rowsQuestion])).max(40),
    steps: z.array(setStep).min(1).max(60),
  });

export const readySetSchemas = (id: z.ZodType<string>) => ({
  readySets: z
    .array(readySetSchema(id))
    .max(60)
    .refine(
      (all) => new Set(all.map(({ setId }) => setId)).size === all.length,
      'readySets: once',
    )
    .optional(),
});

export type ReadySet = z.infer<ReturnType<typeof readySetSchema>>;
export type ReadySetQuestion = ReadySet['questions'][number];
export type ReadySetPlainQuestion = z.infer<typeof plainQuestion>;
export type ReadySetStep = ReadySet['steps'][number];
