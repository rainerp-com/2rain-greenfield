import { z } from 'zod';

import type { Condition } from './condition.js';
import { STRUCTURAL_LIMITS_V0 } from './constants.js';
import { derivedTermSchema } from './line-totals-schema.js';
import {
  VALIDATION_NODE_VERSION,
  type RulePredicate,
  type ValidationPredicate,
} from './formula-validation.js';

export interface CanonicalValidationScalars {
  readonly canonicalId: z.ZodType<string>;
  readonly currencyCode: z.ZodType<string>;
  readonly date: z.ZodType<string>;
  readonly decimal: z.ZodType<string>;
  readonly integer: z.ZodType<string>;
}

/**
 * The language's operands and its two leaves. `condition.ts` widens the same
 * nodes with operands of its own, so there is one language and not two.
 */
export function validationLeaves(
  {
    canonicalId,
    currencyCode,
    date,
    decimal,
    integer,
  }: CanonicalValidationScalars,
  widened: readonly z.ZodObject<z.ZodRawShape>[] = [],
) {
  const schemaVersion = z.literal(VALIDATION_NODE_VERSION);
  const scalar = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('text'), value: z.string().max(4_000) }),
    z.strictObject({ kind: z.literal('boolean'), value: z.boolean() }),
    z.strictObject({ kind: z.literal('integer'), value: integer }),
    z.strictObject({ kind: z.literal('date'), value: date }),
    z
      .strictObject({
        kind: z.literal('decimal'),
        value: decimal,
        precision: z.int().min(1).max(38),
        scale: z.int().min(0).max(18),
        currency: currencyCode.nullable(),
        unit: canonicalId.nullable(),
      })
      .refine(
        ({ precision, scale, currency, unit }) =>
          scale <= precision && (currency === null || unit === null),
      ),
  ]);
  const operand = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('literal'), schemaVersion, scalar }),
    z.strictObject({
      kind: z.literal('field'),
      schemaVersion,
      fieldId: canonicalId,
      select: z.enum(['value', 'textLength']),
    }),
    z.strictObject({
      kind: z.literal('path'),
      schemaVersion,
      fieldId: canonicalId,
      relationIds: z
        .array(canonicalId)
        .min(1)
        .max(STRUCTURAL_LIMITS_V0.maximumExpressionDepth),
    }),
    z.strictObject({
      kind: z.literal('link'),
      schemaVersion,
      relationId: canonicalId,
    }),
    ...(widened as unknown as readonly never[]),
  ]);
  const required = z.strictObject({
    kind: z.literal('required'),
    schemaVersion,
    operand,
  });
  const comparison = z.strictObject({
    kind: z.literal('comparison'),
    schemaVersion,
    operator: z.enum([
      'equal',
      'notEqual',
      'lessThan',
      'lessThanOrEqual',
      'greaterThan',
      'greaterThanOrEqual',
    ]),
    left: operand,
    right: operand,
  });
  return { schemaVersion, required, comparison };
}

/** Leaves joined with not, all and any, as deep as an expression may be. */
function predicateOver<P>({
  schemaVersion,
  required,
  comparison,
}: ReturnType<typeof validationLeaves>): z.ZodType<P> {
  const at = (depth: number): z.ZodType<P> => {
    if (depth === STRUCTURAL_LIMITS_V0.maximumExpressionDepth)
      return z.discriminatedUnion('kind', [
        required,
        comparison,
      ]) as unknown as z.ZodType<P>;
    const child = z.lazy(() => at(depth + 1));
    const terms = z.array(child).min(1).max(24);
    return z.discriminatedUnion('kind', [
      required,
      comparison,
      z.strictObject({ kind: z.literal('not'), schemaVersion, term: child }),
      z.strictObject({ kind: z.literal('all'), schemaVersion, terms }),
      z.strictObject({ kind: z.literal('any'), schemaVersion, terms }),
    ]) as unknown as z.ZodType<P>;
  };
  return at(1);
}

/** The conditions that ask no formula: what a total counts, what a workflow
 * waits for, how a list is shown. */
export const validationPredicateSchema = (
  scalars: CanonicalValidationScalars,
): z.ZodType<ValidationPredicate> => predicateOver(validationLeaves(scalars));

export function formulaValidationRuleSchema(
  scalars: CanonicalValidationScalars,
  /** Given by the caller: `condition.ts` is made of the nodes above. */
  askedWhen: z.ZodType<Condition>,
) {
  const { canonicalId, decimal } = scalars;
  const leaves = validationLeaves(scalars, [
    z.strictObject({
      kind: z.literal('worked'),
      schemaVersion: z.literal(VALIDATION_NODE_VERSION),
      expression: derivedTermSchema(canonicalId, decimal),
    }),
  ]);
  const { schemaVersion } = leaves;
  // FORMULAS-1: the values a formula reads, once as a record that passes and
  // once as one that is refused, where a person had to say them.
  const example = z.record(
    canonicalId,
    z.union([z.string().max(400), z.boolean(), z.null()]),
  );

  return z.strictObject({
    kind: z.literal('validationRule'),
    schemaVersion,
    ruleId: canonicalId,
    targetId: canonicalId,
    boundOperationIds: z.array(canonicalId).min(1).max(16),
    trigger: z.strictObject({
      kind: z.literal('afterDefaultsOrChangedFields'),
      schemaVersion,
    }),
    absence: z.strictObject({
      kind: z.literal('validationThreeValued'),
      schemaVersion,
    }),
    effect: z.literal('refuse'),
    existingRecords: z.literal('grandfather'),
    message: z.string().min(1).max(240),
    fieldAnchors: z.array(canonicalId).min(1).max(24),
    predicate: predicateOver<RulePredicate>(leaves),
    /** TOTALS-RULE-1: a limit on what other records take from this one: "this
     * total is at most this field or other total". It is asked when either
     * side changes, so also when one of the records it adds up is written. */
    taken: z.literal(true).optional(),
    /** OUTSIDE-1-A1: of what an action asks: of which records it is asked at
     * all. Absent: of every one. The runtime reads it from the action. */
    askedWhen: askedWhen.optional(),
    examples: z.strictObject({ passes: example, refused: example }).optional(),
  });
}

export type FormulaValidationRule = z.infer<
  ReturnType<typeof formulaValidationRuleSchema>
>;
