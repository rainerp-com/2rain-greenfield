import { z } from 'zod';

import type { DisplayArithmetic } from './calculated-display.js';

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

export interface RollupDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly relationId: string;
  readonly operator: 'sum';
  readonly aggregandFieldId: string;
  readonly maximumLines: number;
  readonly materialize: 'onRead' | 'stored';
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
) {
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
    operator: z.literal('sum'),
    aggregandFieldId: canonicalId,
    maximumLines: z.int().min(1).max(100_000),
    materialize: z.enum(['onRead', 'stored']),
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
