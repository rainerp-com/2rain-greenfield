/**
 * APPROVAL-STEPS-1: the shape of the steps of an approval, as a design holds it
 * and as a release carries it. Apart from `approval-steps.ts`, which works them
 * out: the schema of a design needs the shape alone.
 */
import { z } from 'zod';

import type { CompiledApprovalAmount } from './approval-amount.js';
import { conditionSchema, PLAIN_CONDITION_SCALARS } from './condition.js';

export const MAX_STEPS_IN_ORDER = 5;

const role = z.strictObject({
  kind: z.literal('role'),
  roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
});
export const StepInOrderSchema = z.strictObject({
  approver: z.discriminatedUnion('kind', [
    role,
    z.strictObject({ kind: z.literal('owner') }),
  ]),
  /** Asked unless this plainly does not hold; absent, always. */
  when: conditionSchema(PLAIN_CONDITION_SCALARS).optional(),
  /** The yes stays when something else than what `when` reads changes. Left
   * out, as today: any change of the record, its lines or files asks again. */
  onlyWhatItReads: z.literal(true).optional(),
  /** At the same time as the step before it. */
  withPrevious: z.literal(true).optional(),
});
export const ApprovalInOrderSchema = z.strictObject({
  steps: z.array(StepInOrderSchema).min(1).max(MAX_STEPS_IN_ORDER),
  /** The company lets one person give more than one step. */
  severalByOne: z.literal(true).optional(),
});
export type ApprovalInOrder = z.infer<typeof ApprovalInOrderSchema>;

const id = PLAIN_CONDITION_SCALARS.canonicalId;
const amount = z.strictObject({
  kind: z.enum(['field', 'total', 'orderTotal', 'lines']),
  fieldId: id,
  queryId: id,
  currencyCode: PLAIN_CONDITION_SCALARS.currencyCode.optional(),
  currencyFieldId: id.optional(),
  totalIds: z.array(id).optional(),
  of: z
    .strictObject({
      entityId: id,
      relationId: id,
      fieldId: id,
      queryId: id,
    })
    .optional(),
});
/** One value the conditions read: where it stands and what it is. */
export const CompiledKnownSchema = z.strictObject({
  key: z.string().min(1).max(600),
  label: z.string().min(1).max(400),
  kind: z.enum([
    'day',
    'moment',
    'number',
    'money',
    'text',
    'choice',
    'yesNo',
    'link',
  ]),
  options: z
    .array(z.strictObject({ optionId: z.string(), label: z.string() }))
    .optional(),
  currency: z
    .union([
      z.strictObject({ code: PLAIN_CONDITION_SCALARS.currencyCode }),
      z.strictObject({ fieldId: id }),
    ])
    .optional(),
  from: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('own'), fieldId: id }),
    z.strictObject({ kind: z.literal('link'), relationId: id }),
    z.strictObject({
      kind: z.literal('linked'),
      relationId: id,
      entityId: id,
      fieldId: id,
      queryId: id,
    }),
    z.strictObject({ kind: z.literal('total'), amount }),
  ]),
});
export type CompiledKnown = Omit<
  z.infer<typeof CompiledKnownSchema>,
  'from'
> & {
  readonly from:
    | { readonly kind: 'own'; readonly fieldId: string }
    | { readonly kind: 'link'; readonly relationId: string }
    | {
        readonly kind: 'linked';
        readonly relationId: string;
        readonly entityId: string;
        readonly fieldId: string;
        readonly queryId: string;
      }
    | { readonly kind: 'total'; readonly amount: CompiledApprovalAmount };
};

/** What a step in order adds to the step it is (`approval-amount.ts`). */
export const CompiledStepOrderSchema = z.strictObject({
  round: z.int().min(1).max(MAX_STEPS_IN_ORDER),
  /** The staff role's own name; absent for the owner's seat. */
  who: z.string().min(1).max(200).optional(),
  when: conditionSchema(PLAIN_CONDITION_SCALARS).optional(),
  words: z.string().min(1).max(4_000).optional(),
  reads: z.array(z.string().min(1).max(600)).optional(),
  only: z.literal(true).optional(),
});
export type CompiledStepOrder = z.infer<typeof CompiledStepOrderSchema>;

export const CompiledInOrderSchema = z.strictObject({
  /** The read that shows the record itself. */
  queryId: id,
  /** Whether each record belongs to a company, which has a day of its own. */
  ofCompany: z.boolean(),
  /** Whether a condition needs that day. */
  dated: z.literal(true).optional(),
  known: z.array(CompiledKnownSchema).max(40),
  severalByOne: z.literal(true).optional(),
});
export type CompiledInOrder = Omit<
  z.infer<typeof CompiledInOrderSchema>,
  'known'
> & { readonly known: readonly CompiledKnown[] };
