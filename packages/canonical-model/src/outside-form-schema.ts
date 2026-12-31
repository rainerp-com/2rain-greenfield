import { z } from 'zod';

/**
 * OUTSIDE-1-C6: how a form for people outside stands in a design, by itself like
 * a view and a page, for `schemas.ts` reads it. What of it may stand there is
 * `outside-form.ts`.
 */
export const MAX_OUTSIDE_FORMS = 32;
export const MAX_FORM_FIELDS = 24;
export const MAX_FORM_LINE_FIELDS = 8;
export const MAX_FORM_VIEWS = 8;
export const MAX_FORM_DAYS = 3_650;
export const MAX_FORM_WORDS = 2_000;

const once = (all: readonly string[]) => new Set(all).size === all.length;
const words = z.string().trim().min(1).max(MAX_FORM_WORDS);

const filledIn = (id: z.ZodType<string>, most: number) =>
  z
    .array(
      z.strictObject({
        fieldId: id,
        /** Nothing is sent without it. */
        must: z.literal(true).optional(),
      }),
    )
    .max(most)
    .refine(
      (all) => once(all.map(({ fieldId }) => fieldId)),
      'A field stands on a form once',
    );

export const outsideFormSchemas = (id: z.ZodType<string>) => ({
  outsideForms: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        formId: id,
        /** What is made of it when it is sent: one record of this type. */
        entityId: id,
        /** What people read over it, and under that. */
        title: z.string().trim().min(1).max(80),
        intro: words.optional(),
        /** Fields and places for files of the record, in their order. */
        fields: filledIn(id, MAX_FORM_FIELDS),
        /** One kind of its lines. */
        lines: z
          .strictObject({
            /** The link that makes them lines of the record. */
            relationId: id,
            fields: filledIn(id, MAX_FORM_LINE_FIELDS),
            /** The link of a line that names what was chosen, and the shown
             * views it is chosen from. */
            chosen: z
              .strictObject({
                relationId: id,
                viewIds: z
                  .array(id)
                  .min(1)
                  .max(MAX_FORM_VIEWS)
                  .refine(once, 'A view is named once'),
              })
              .optional(),
            /** A whole number or a quantity of the line: how many. */
            manyField: id.optional(),
            /** Nothing is sent without a line. */
            must: z.literal(true).optional(),
          })
          .optional(),
        /** An action from the first stage: what it asks is asked here too. The
         * form only takes the list; a person of the company does the action. */
        step: id.optional(),
        /** Two of its fields: from when, and until when. */
        dates: z.strictObject({ from: id, until: id }).optional(),
        /** Where the price that was said, and when, is kept. Nobody types it. */
        said: z.strictObject({ amountField: id, atField: id }).optional(),
        /** How long the words and files are kept when nothing came of it. */
        keepDays: z.int().min(1).max(MAX_FORM_DAYS),
        /** What stands there once it was sent. */
        after: words,
      }),
    )
    .min(1)
    .max(MAX_OUTSIDE_FORMS)
    .refine(
      (all) => once(all.map(({ formId }) => formId)),
      'A form stands once',
    )
    .optional(),
});

export interface OutsideFormField {
  readonly fieldId: string;
  readonly must?: true | undefined;
}
export interface OutsideFormLines {
  readonly relationId: string;
  readonly fields: readonly OutsideFormField[];
  readonly chosen?:
    | { readonly relationId: string; readonly viewIds: readonly string[] }
    | undefined;
  readonly manyField?: string | undefined;
  readonly must?: true | undefined;
}
export interface OutsideForm {
  readonly schemaVersion: 'v6';
  readonly formId: string;
  readonly entityId: string;
  readonly title: string;
  readonly intro?: string | undefined;
  readonly fields: readonly OutsideFormField[];
  readonly lines?: OutsideFormLines | undefined;
  readonly step?: string | undefined;
  readonly dates?:
    { readonly from: string; readonly until: string } | undefined;
  readonly said?:
    { readonly amountField: string; readonly atField: string } | undefined;
  readonly keepDays: number;
  readonly after: string;
}
