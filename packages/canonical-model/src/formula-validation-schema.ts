import { z } from 'zod';

import { STRUCTURAL_LIMITS_V0 } from './constants.js';
import {
  VALIDATION_NODE_VERSION,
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

export function formulaValidationRuleSchema(
  scalars: CanonicalValidationScalars,
) {
  const { canonicalId } = scalars;
  const { schemaVersion, required, comparison } = validationLeaves(scalars);

  function predicateAtDepth(depth: number): z.ZodType<ValidationPredicate> {
    if (depth === STRUCTURAL_LIMITS_V0.maximumExpressionDepth) {
      return z.discriminatedUnion('kind', [required, comparison]);
    }
    const child = z.lazy(() => predicateAtDepth(depth + 1));
    const terms = z.array(child).min(1).max(24);
    return z.discriminatedUnion('kind', [
      required,
      comparison,
      z.strictObject({ kind: z.literal('not'), schemaVersion, term: child }),
      z.strictObject({ kind: z.literal('all'), schemaVersion, terms }),
      z.strictObject({ kind: z.literal('any'), schemaVersion, terms }),
    ]);
  }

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
    predicate: predicateAtDepth(1),
    /** TOTALS-RULE-1: a limit on what other records take from this one: "this
     * total is at most this field or other total". It is asked when either
     * side changes, so also when one of the records it adds up is written. */
    taken: z.literal(true).optional(),
  });
}

export type FormulaValidationRule = z.infer<
  ReturnType<typeof formulaValidationRuleSchema>
>;
