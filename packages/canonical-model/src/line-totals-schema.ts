import { z } from 'zod';

import type { DisplayArithmetic } from './calculated-display.js';
import type { ValidationPredicate } from './formula-validation.js';

/**
 * X12's number-only term: what a derived total reads (totals, stored
 * decimals and literals under add, subtract and multiply).
 */
export type NumberTerm =
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: DisplayArithmetic;
      readonly left: NumberTerm;
      readonly right: NumberTerm;
    };

/** ADR-0094 declarations (see line-totals.ts). */
export type DerivedTerm =
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: DisplayArithmetic;
      readonly left: DerivedTerm;
      readonly right: DerivedTerm;
    }
  // X7: date-time maths. A duration from one date or date-time to another, a
  // decimal in its declared unit, rounded ONCE to its declared scale; a
  // date or date-time moved by a whole number of days, hours or minutes.
  | {
      readonly kind: 'duration';
      readonly unit: DateMathsUnit;
      readonly from: DerivedTerm;
      readonly to: DerivedTerm;
      readonly scale: number;
      readonly rounding: DurationRounding;
    }
  | {
      readonly kind: 'shift';
      readonly unit: DateMathsUnit;
      readonly from: DerivedTerm;
      readonly amount: DerivedTerm;
    };
export type DateMathsUnit = 'days' | 'hours' | 'minutes';
export type DurationRounding = 'halfAwayFromZero' | 'ceiling' | 'floor';
export const DATE_MATHS_UNITS = ['days', 'hours', 'minutes'] as const;
export const DURATION_ROUNDINGS = [
  'halfAwayFromZero',
  'ceiling',
  'floor',
] as const;
/** The largest scale a duration may declare. */
export const MAXIMUM_DURATION_SCALE = 6;

export interface DerivedDecimalDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly expression: DerivedTerm;
  readonly rounding: 'halfAwayFromZero';
  readonly absentAs?:
    | readonly {
        readonly fieldId: string;
        readonly value: string;
      }[]
    | undefined;
}

/** G13: what an aggregate computes over its counted children. */
export type AggregateOperator = 'sum' | 'count' | 'min' | 'max';
export const AGGREGATE_OPERATORS = ['sum', 'count', 'min', 'max'] as const;
/** G13: the largest whole-number shift a window bound may declare. */
export const MAXIMUM_WINDOW_SHIFT = 527_040;

/**
 * G13: one end of a window: a date or date-time field of the record that
 * holds the aggregate, optionally moved by a whole number of days (a date)
 * or hours or minutes (a date-time), and whether the end itself counts.
 */
export interface AggregateWindowBound {
  readonly fieldId: string;
  readonly shift?:
    { readonly unit: DateMathsUnit; readonly amount: number } | undefined;
  readonly inclusive: boolean;
}

/** G13: a child counts only when its date or date-time is inside the window. */
export interface AggregateWindow {
  readonly fieldId: string;
  readonly from?: AggregateWindowBound | undefined;
  readonly to?: AggregateWindowBound | undefined;
}

export interface RollupDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  /**
   * The children: the lines of one parent-scoped relation, or (G13) the
   * records that point at this one through a declared link.
   */
  readonly relationId: string;
  readonly operator: AggregateOperator;
  /** The child field summed or compared; a count names none (G13). */
  readonly aggregandFieldId?: string | undefined;
  readonly maximumLines: number;
  readonly materialize: 'onRead' | 'stored';
  /** G13: a child counts only when this holds on its own fields. */
  readonly filter?: ValidationPredicate | undefined;
  /** G13: a child counts only when its date is inside this window. */
  readonly window?: AggregateWindow | undefined;
}

/**
 * X12: a header value computed on read from its totals, its stored decimals
 * and its other derived totals (subtotal less discount plus freight). It has
 * no column: like a total, it is computed in the get that reads it.
 */
export interface DerivedTotalDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly expression: NumberTerm;
  readonly rounding: 'halfAwayFromZero';
  readonly precision: number;
  readonly scale: number;
  readonly absentAs?:
    | readonly {
        readonly fieldId: string;
        readonly value: string;
      }[]
    | undefined;
}

export interface CreateOnlyFieldDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
}

export function lineTotalsSchemas(
  canonicalId: z.ZodType<string>,
  label: z.ZodType<string>,
  decimal: z.ZodType<string>,
  predicate: z.ZodType<ValidationPredicate>,
) {
  // G13: one end of a window over a child date or date-time.
  const windowBound = z.strictObject({
    fieldId: canonicalId,
    shift: z
      .strictObject({
        unit: z.enum(DATE_MATHS_UNITS),
        amount: z.int().min(-MAXIMUM_WINDOW_SHIFT).max(MAXIMUM_WINDOW_SHIFT),
      })
      .optional(),
    inclusive: z.boolean(),
  });
  const window = z
    .strictObject({
      fieldId: canonicalId,
      from: windowBound.optional(),
      to: windowBound.optional(),
    })
    .refine((value) => value.from !== undefined || value.to !== undefined);
  // X12's number-only term: a derived total reads numbers only.
  const numberTerm: z.ZodType<NumberTerm> = z.lazy(() =>
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
      z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
      z.strictObject({
        kind: z.literal('arithmetic'),
        operator: z.enum(['add', 'subtract', 'multiply']),
        left: numberTerm,
        right: numberTerm,
      }),
    ]),
  );
  // X7: a stored derived value's term also reads and moves dates.
  const term: z.ZodType<DerivedTerm> = z.lazy(() =>
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
      z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
      z.strictObject({
        kind: z.literal('arithmetic'),
        operator: z.enum(['add', 'subtract', 'multiply']),
        left: term,
        right: term,
      }),
      z.strictObject({
        kind: z.literal('duration'),
        unit: z.enum(DATE_MATHS_UNITS),
        from: term,
        to: term,
        scale: z.int().min(0).max(MAXIMUM_DURATION_SCALE),
        rounding: z.enum(DURATION_ROUNDINGS),
      }),
      z.strictObject({
        kind: z.literal('shift'),
        unit: z.enum(DATE_MATHS_UNITS),
        from: term,
        amount: term,
      }),
    ]),
  );
  const derivedDecimal: z.ZodType<DerivedDecimalDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    expression: term,
    rounding: z.literal('halfAwayFromZero'),
    absentAs: z
      .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
      .min(1)
      .max(16)
      .optional(),
  });
  const rollup: z.ZodType<RollupDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    label,
    relationId: canonicalId,
    operator: z.enum(AGGREGATE_OPERATORS),
    aggregandFieldId: canonicalId.optional(),
    maximumLines: z.int().min(1).max(100_000),
    materialize: z.enum(['onRead', 'stored']),
    filter: predicate.optional(),
    window: window.optional(),
  });
  const derivedTotal: z.ZodType<DerivedTotalDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    label,
    expression: numberTerm,
    rounding: z.literal('halfAwayFromZero'),
    precision: z.int().min(1).max(38),
    scale: z.int().min(0).max(36),
    absentAs: z
      .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
      .min(1)
      .max(16)
      .optional(),
  });
  const createOnly: z.ZodType<CreateOnlyFieldDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
  });
  return {
    derivedDecimals: z.array(derivedDecimal).min(1).max(128).optional(),
    rollups: z.array(rollup).min(1).max(64).optional(),
    derivedTotals: z.array(derivedTotal).min(1).max(64).optional(),
    createOnlyFields: z.array(createOnly).min(1).max(256).optional(),
  };
}
