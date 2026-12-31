/**
 * OUTSIDE-1-A1: the shape of "asked only when ..." beside a thing an action
 * asks, as a design holds it and as a release carries it. Working it out is
 * `asked-when.ts`; the schema of a design needs the shape alone.
 */
import { z } from 'zod';

import {
  CompiledKnownSchema,
  type CompiledKnown,
} from './approval-steps-schema.js';
import {
  CompiledLinkedHasAsked,
  type CompiledLinkedHas,
} from './linked-has-schema.js';
import { conditionSchema, PLAIN_CONDITION_SCALARS } from './condition.js';

/** A lower runtime would ask of every record, or refuse the catalogue as
 * unknown. Provisional: renumbered at merge. */
export const ASKED_WHEN_OPERATION_READER = 410;

const id = PLAIN_CONDITION_SCALARS.canonicalId;
/** The condition itself; of a rule on an action also over lines. */
export const AskedWhenSchema = conditionSchema(PLAIN_CONDITION_SCALARS, {
  lines: true,
});
/** One value of a line; its currency may stand on the record it belongs to. */
const lineKnown = CompiledKnownSchema.extend({
  currency: z
    .union([
      z.strictObject({ code: PLAIN_CONDITION_SCALARS.currencyCode }),
      z.strictObject({ fieldId: id }),
      z.strictObject({ parentFieldId: id }),
    ])
    .optional(),
});
export type CompiledLineKnown = Omit<CompiledKnown, 'currency'> & {
  readonly currency?: z.infer<typeof lineKnown>['currency'];
};

const compiledShape = z.strictObject({
  when: AskedWhenSchema,
  words: z.string().min(1).max(4_000),
  /** Whether each record belongs to a company, which has a day of its own. */
  ofCompany: z.boolean(),
  /** Whether the condition needs that day. */
  dated: z.literal(true).optional(),
  known: z.array(CompiledKnownSchema).max(40),
  lines: z
    .array(
      z.strictObject({
        /** The line table's link to the record. */
        relationId: id,
        entityId: id,
        known: z.array(lineKnown).min(1).max(40),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
  /** OUTSIDE-1-A3: what has to name the record, each question once. */
  namers: z.array(CompiledLinkedHasAsked).min(1).max(40).optional(),
});
export type CompiledAskedWhen = Omit<
  z.infer<typeof compiledShape>,
  'known' | 'lines' | 'namers'
> & {
  readonly namers?: readonly ({ readonly key: string } & CompiledLinkedHas)[];
  readonly known: readonly CompiledKnown[];
  readonly lines?: readonly {
    readonly relationId: string;
    readonly entityId: string;
    readonly known: readonly CompiledLineKnown[];
  }[];
};
export const CompiledAskedWhenSchema =
  compiledShape as unknown as z.ZodType<CompiledAskedWhen>;

/** A guard rule of a move that is asked only of some records. */
export const CompiledGuardAsked = z
  .array(z.strictObject({ ruleId: id, askedWhen: CompiledAskedWhenSchema }))
  .min(1)
  .max(100);
export type CompiledGuardAsked = readonly {
  readonly ruleId: string;
  readonly askedWhen: CompiledAskedWhen;
}[];
