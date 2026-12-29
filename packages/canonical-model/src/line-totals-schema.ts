import { z } from 'zod';

import type { DisplayArithmetic } from './calculated-display.js';
import {
  FORMULA_FUNCTION_NAMES,
  MAXIMUM_CASES,
  MAXIMUM_FUNCTION_SCALE,
  MAXIMUM_FUNCTION_VALUES,
  type FormulaFunction,
} from './formula-functions.js';
import type { ValidationPredicate } from './formula-validation.js';
import { startingValueSchemas } from './starting-value-schema.js';

/**
 * FAB-GAPS-2: a derived value may divide. A quotient is exact decimal
 * division rounded ONCE, half away from zero, to its own declared `scale`
 * (the only shape that carries `scale` and `rounding`); a zero divisor makes
 * the value absent, never an error or an infinity.
 */
export type DerivedArithmetic = DisplayArithmetic | 'divide';
export const DERIVED_ARITHMETIC = [
  'add',
  'subtract',
  'multiply',
  'divide',
] as const satisfies readonly DerivedArithmetic[];
/** FORMULAS-1: the letters a text worked out at the look may have. */
export const MAXIMUM_SHOWN_TEXT = 400;
/** The finest scale a quotient may declare. */
export const MAXIMUM_QUOTIENT_SCALE = 18;
export const QUOTIENT_ROUNDINGS = ['halfAwayFromZero'] as const;

/**
 * UNIVERSAL-CALCULATIONS-1: the calculation terms every derived value and
 * derived total shares, over its own operand term `T` (one language, not a
 * second one). Each is exact and side-effect free:
 *
 * - `least` / `greatest`: the smaller or larger of two numbers of the same
 *   currency and unit (a minimum rental duration, a floor of zero).
 * - `round`: the operand rounded ONCE to `scale` places by an explicit mode;
 *   `halfEven` is banker's rounding. Places no finer than the value it fills.
 * - `conditional`: `then` when `when` holds, otherwise `else`; both branches
 *   have the same currency and unit. An absent operand in `when` makes the
 *   value absent (three-valued, never a silent false).
 */
export type CalculationRounding =
  | 'halfEven'
  | 'halfAwayFromZero'
  | 'ceiling'
  | 'floor'
  /** FORMULAS-1: ROUNDUP and ROUNDDOWN, by size whatever the sign. */
  | 'awayFromZero'
  | 'towardZero';
export const CALCULATION_ROUNDINGS = [
  'halfEven',
  'halfAwayFromZero',
  'ceiling',
  'floor',
  'awayFromZero',
  'towardZero',
] as const satisfies readonly CalculationRounding[];
/** The finest places an explicit rounding may declare. */
export const MAXIMUM_ROUND_SCALE = 18;
export const CONDITION_COMPARISONS = [
  'equal',
  'notEqual',
  'lessThan',
  'lessThanOrEqual',
  'greaterThan',
  'greaterThanOrEqual',
] as const;
export type ConditionComparison = (typeof CONDITION_COMPARISONS)[number];
/** The most terms an `all` or `any` condition joins. */
export const MAXIMUM_CONDITION_TERMS = 8;
export type DerivedCondition<T> =
  | {
      readonly kind: 'compare';
      readonly operator: ConditionComparison;
      readonly left: T;
      readonly right: T;
    }
  | {
      readonly kind: 'all' | 'any';
      readonly terms: readonly DerivedCondition<T>[];
    }
  /** FORMULAS-1: the condition does not hold. */
  | { readonly kind: 'not'; readonly term: DerivedCondition<T> }
  /** FORMULAS-1: this yes/no is yes; an empty one is not. */
  | { readonly kind: 'yes'; readonly of: T };
/**
 * FORMULAS-1: what a formula says beyond numbers and dates, over its own
 * operand term `T`. A number still goes through the terms above.
 */
/** One function by its name (`formula-functions.ts`), with its values. */
export interface CallTerm<T> {
  readonly kind: 'call';
  readonly name: FormulaFunction;
  readonly args: readonly T[];
  /** The places a root, a power or an average is rounded to. */
  readonly scale?: number | undefined;
}
/** The first case that holds (IFS, SWITCH); `else` where none does. */
export interface ChooseTerm<T> {
  readonly kind: 'choose';
  readonly cases: readonly {
    readonly when: DerivedCondition<T>;
    readonly then: T;
  }[];
  readonly else?: T | undefined;
  readonly emptyIs?: 'no' | undefined;
}
/** Whether a condition holds, as a yes/no value; about nothing it is "no". */
export interface TestTerm<T> {
  readonly kind: 'test';
  readonly when: DerivedCondition<T>;
}
/** A text, yes/no or date written in the formula; a choice's option by ID. */
export interface WrittenTextTerm {
  readonly kind: 'textLiteral';
  readonly value: string;
}
export interface WrittenDateTerm {
  readonly kind: 'dateLiteral';
  readonly value: string;
}
export interface WrittenYesNoTerm {
  readonly kind: 'yesNoLiteral';
  readonly value: boolean;
}
export type FormulaTerm<T> =
  | CallTerm<T>
  | ChooseTerm<T>
  | TestTerm<T>
  | WrittenTextTerm
  | WrittenDateTerm
  | WrittenYesNoTerm;
/**
 * What a field read as a value holds. Absent for a number, and for a date
 * where only a date can stand (a duration, a moved date): those terms keep
 * the bytes they always had.
 */
export const READ_AS = ['text', 'yesNo', 'choice', 'date'] as const;
export type ReadAs = (typeof READ_AS)[number];

export type CalculationTerm<T> =
  | {
      readonly kind: 'least';
      readonly left: T;
      readonly right: T;
    }
  | {
      readonly kind: 'greatest';
      readonly left: T;
      readonly right: T;
    }
  | {
      readonly kind: 'round';
      readonly operand: T;
      readonly scale: number;
      readonly rounding: CalculationRounding;
    }
  | {
      readonly kind: 'conditional';
      readonly when: DerivedCondition<T>;
      readonly then: T;
      readonly else: T;
      /** FORMULAS-1: a comparison with an empty value is "no". */
      readonly emptyIs?: 'no' | undefined;
    };
/**
 * UNIVERSAL-CALCULATIONS-1: the days from one date up to (not including)
 * another that fall on a weekday (Monday to Friday) or a weekend day
 * (Saturday, Sunday); a whole number, zero when `to` is not after `from`.
 */
export const DAY_COUNT_KINDS = ['weekdays', 'weekendDays'] as const;
export type DayCountKind = (typeof DAY_COUNT_KINDS)[number];

/**
 * FACTS-OF-DATES-1: the time from one date to another as whole months by the
 * calendar, then whole weeks of what is left, then the days left; one term
 * gives one of the three (`civil-calendar.ts`, the price block's own count).
 */
export const CALENDAR_COUNTS = ['months', 'weeks', 'days'] as const;
export type CalendarCountPart = (typeof CALENDAR_COUNTS)[number];

/**
 * X12's number-only term: what a derived total reads (totals, stored
 * decimals and literals under add, subtract, multiply and divide).
 */
export type NumberTerm =
  | {
      readonly kind: 'least';
      readonly left: NumberTerm;
      readonly right: NumberTerm;
    }
  | {
      readonly kind: 'greatest';
      readonly left: NumberTerm;
      readonly right: NumberTerm;
    }
  | {
      readonly kind: 'round';
      readonly operand: NumberTerm;
      readonly scale: number;
      readonly rounding: CalculationRounding;
    }
  | {
      readonly kind: 'conditional';
      readonly when: DerivedCondition<NumberTerm>;
      readonly then: NumberTerm;
      readonly else: NumberTerm;
      /** FORMULAS-1: a comparison with an empty value is "no". */
      readonly emptyIs?: 'no' | undefined;
    }
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: DerivedArithmetic;
      readonly left: NumberTerm;
      readonly right: NumberTerm;
      /** A quotient's declared scale and rounding (divide only). */
      readonly scale?: number | undefined;
      readonly rounding?: (typeof QUOTIENT_ROUNDINGS)[number] | undefined;
    };

/** ADR-0094 declarations (see line-totals.ts). */
export type DerivedTerm =
  // FORMULAS-1: `FormulaTerm`, written out (an alias cannot name itself).
  | {
      readonly kind: 'call';
      readonly name: FormulaFunction;
      readonly args: readonly DerivedTerm[];
      readonly scale?: number | undefined;
    }
  | {
      readonly kind: 'choose';
      readonly cases: readonly {
        readonly when: DerivedCondition<DerivedTerm>;
        readonly then: DerivedTerm;
      }[];
      readonly else?: DerivedTerm | undefined;
      readonly emptyIs?: 'no' | undefined;
    }
  | { readonly kind: 'test'; readonly when: DerivedCondition<DerivedTerm> }
  | { readonly kind: 'textLiteral'; readonly value: string }
  | { readonly kind: 'dateLiteral'; readonly value: string }
  | { readonly kind: 'yesNoLiteral'; readonly value: boolean }
  | {
      readonly kind: 'least';
      readonly left: DerivedTerm;
      readonly right: DerivedTerm;
    }
  | {
      readonly kind: 'greatest';
      readonly left: DerivedTerm;
      readonly right: DerivedTerm;
    }
  | {
      readonly kind: 'round';
      readonly operand: DerivedTerm;
      readonly scale: number;
      readonly rounding: CalculationRounding;
    }
  | {
      readonly kind: 'conditional';
      readonly when: DerivedCondition<DerivedTerm>;
      readonly then: DerivedTerm;
      readonly else: DerivedTerm;
      /** FORMULAS-1: a comparison with an empty value is "no". */
      readonly emptyIs?: 'no' | undefined;
    }
  | {
      readonly kind: 'dayCount';
      readonly days: DayCountKind;
      readonly from: DerivedTerm;
      readonly to: DerivedTerm;
    }
  | {
      readonly kind: 'calendarCount';
      readonly count: CalendarCountPart;
      readonly from: DerivedTerm;
      readonly to: DerivedTerm;
    }
  | {
      readonly kind: 'field';
      readonly fieldId: string;
      readonly as?: ReadAs | undefined;
    }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: DerivedArithmetic;
      readonly left: DerivedTerm;
      readonly right: DerivedTerm;
      /** A quotient's declared scale and rounding (divide only). */
      readonly scale?: number | undefined;
      readonly rounding?: (typeof QUOTIENT_ROUNDINGS)[number] | undefined;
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
    }
  // G16-LINKED-READS-S2: a field of the line's own header, through the line
  // table's parent relation (one hop). Stored and re-derived when the header
  // changes; the binder admits nothing else (`headerReadRefusal`).
  | {
      readonly kind: 'path';
      readonly relationIds: readonly [string];
      readonly fieldId: string;
      readonly as?: ReadAs | undefined;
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
  /** FORMULAS-1: the formula as the person typed it. */
  readonly typed?: string | undefined;
  /**
   * BILLING-RULES-REDO-1: `halfEven` only with `pricing` (line-pricing.ts),
   * and `pricing` only with `halfEven`.
   */
  readonly rounding: 'halfAwayFromZero' | 'halfEven';
  readonly absentAs?:
    | readonly {
        readonly fieldId: string;
        readonly value: string;
      }[]
    | undefined;
  /** PRICE-LIST-ANY-1: `KeepsSaved`. */
  readonly keepsSaved?: true | undefined;
  /** BILLING-RULES-REDO-1: the line's pricing rules (line-pricing.ts). */
  readonly pricing?:
    | {
        readonly noChargeFieldId?: string | undefined;
        readonly percentOffFieldId?: string | undefined;
        readonly amountOffFieldId?: string | undefined;
      }
    | undefined;
}

/** G13: what an aggregate computes over its counted children. */
export type AggregateOperator = 'sum' | 'count' | 'min' | 'max';
export const AGGREGATE_OPERATORS = ['sum', 'count', 'min', 'max'] as const;
/** TIME-TOTALS-1: an hours total keeps at most four decimal places. */
export const MAXIMUM_TIME_TOTAL_SCALE = 4;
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
   * records that point at this one through a declared link. Absent only for
   * a total over the record's own clocked time (`source`, TIME-TOTALS-1).
   */
  readonly relationId?: string | undefined;
  /**
   * TIME-TOTALS-1 (FAB-GAPS-3 F4): the closed time entries clocked on this
   * record, in place of `relationId`; `sum` is hours, `count` is entries.
   */
  readonly source?:
    | { readonly kind: 'timeEntries' }
    /** MADE-PLAN-1: the records of this type that this record's button made. */
    | { readonly kind: 'made'; readonly entityId: string }
    /** FACTS-OF-DATES-1: the time of the record's own booking in one role. */
    | {
        readonly kind: 'booking';
        readonly slotId: string;
        readonly count: CalendarCountPart;
      }
    | undefined;
  /** TIME-TOTALS-1: the hours' decimal places (0-4); a time source only. */
  readonly scale?: number | undefined;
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
  readonly expression: DerivedTerm;
  readonly rounding: 'halfAwayFromZero';
  /** FORMULAS-1: what it gives, where that is no number. Its scale is then 0
   * and its precision 1, or of a text the most letters it shows. */
  readonly gives?: 'text' | 'yesNo' | 'date' | undefined;
  /** FORMULAS-1: the formula as the person typed it. */
  readonly typed?: string | undefined;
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
  /** PRICE-LIST-ANY-1: `KeepsSaved`. */
  readonly keepsSaved?: true | undefined;
}
/**
 * PRICE-LIST-ANY-1 (ADR-0094, amendment on gap b): the owner said, and the
 * approver read, that records saved before the rule keep what a person typed
 * on them. Only with it may such a rule begin or end over saved records.
 */
const keepsSaved = z.literal(true).optional();

export function rankedSourceSchemas(id: z.ZodType<string>) {
  /**
   * A source field chosen by the value a header field holds, such as the item
   * price in the order's currency. With none matching there is no value -- a
   * price in another currency is never offered in its place.
   */
  const sourceByHeader = z.strictObject({
    headerFieldId: id,
    cases: z
      .array(
        z.strictObject({
          value: z.string().min(1).max(64),
          sourceFieldId: id,
        }),
      )
      .min(1)
      .max(8),
  });
  /**
   * A value read from the best of the ranked tables a header party is assigned
   * to, ahead of the declaration's own source -- a customer's price lists and
   * their quantity breaks (SALES-EXTRAS). The tables are the records of a List
   * that an assignment record ties to the header's party, matching header values
   * or fixed values, highest rank first; in each, the rows for the reference's
   * selection whose minimum is at or below the row's quantity (an empty quantity
   * is 1), the largest minimum winning and, among equal minimums, the lowest
   * value. The first table with such a row supplies the value -- or, with
   * `pick: 'table'`, that table's record id. With none, the declaration's own
   * source applies; a withheld read states no value. Optional v6 key (ADR-0047
   * §7).
   */
  const tieredSource = z.strictObject({
    tables: z.strictObject({
      queryId: id,
      assignment: z.strictObject({
        queryId: id,
        relationId: id,
        fieldId: id,
        headerFieldId: id,
      }),
      match: z
        .array(
          z.union([
            z.strictObject({
              fieldId: id,
              headerFieldId: id,
            }),
            z.strictObject({
              fieldId: id,
              value: z.string().min(1).max(180),
            }),
          ]),
        )
        .max(3),
      rankFieldId: id,
      /** How a picked table is named: its exact get and the field it shows. */
      getQueryId: id.optional(),
      labelFieldId: id.optional(),
    }),
    rows: z.strictObject({
      queryId: id,
      relationId: id,
      referenceFieldId: id,
      minimumFieldId: id,
      quantityFieldId: id,
      valueFieldId: id,
    }),
    pick: z.literal('table').optional(),
  });
  return { sourceByHeader, tieredSource };
}

export function resolvedValueParts(id: z.ZodType<string>) {
  const { sourceByHeader, tieredSource } = rankedSourceSchemas(id);
  const [byHeader, byValue] =
    tieredSource.shape.tables.shape.match.element.options;
  const allowedValues = z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(64)
    .optional();
  const storedMatch = z
    .array(z.union([byHeader.extend({ allowedValues }), byValue]))
    .max(3);
  const range = z.strictObject({ fromFieldId: id, toFieldId: id });
  const refusal = z.string().regex(/^[A-Z][A-Z0-9_]{1,79}$/u);
  const fields = {
    selectionPolicy: z
      .strictObject({
        headerDateFieldId: id,
        frozenDateFieldId: id,
        sourceRevisionFieldId: id.optional(),
        rowRange: range,
        assignmentRange: range,
        companyEntityId: id,
        restrictFallbackFieldId: id,
        overridePermissionId: id,
        maximumReductionPercent: z.int().min(0).max(100),
        refusals: z.strictObject({
          overlap: refusal,
          ambiguous: refusal,
          belowFloor: refusal,
          unresolved: refusal,
        }),
      })
      .optional(),
    fieldId: id,
    referenceFieldId: id,
    parentRelationId: id,
    sourceByHeader,
    basisFieldId: id,
    sourceRowFieldId: id,
    referenceValueFieldId: id,
    tableFieldId: id,
    actorFieldId: id,
    basis: z.strictObject({
      ranked: z.string().min(1),
      fallback: z.string().min(1),
      override: z.string().min(1),
    }),
  };
  const declared = z.strictObject({
    ...fields,
    schemaVersion: z.literal('v6'),
    entityId: id,
    referenceQueryId: id,
    tiers: tieredSource.omit({ pick: true }).extend({
      tables: tieredSource.shape.tables
        .omit({ getQueryId: true, labelFieldId: true })
        .extend({ match: storedMatch }),
    }),
  });
  const match = z.union([
    z.strictObject({ fieldId: id, value: z.string() }),
    z.strictObject({
      fieldId: id,
      headerFieldId: id,
      allowedValues,
      options: z
        .array(z.strictObject({ label: z.string(), optionId: id }))
        .optional(),
    }),
  ]);
  const compiled = z.strictObject({
    ...fields,
    referenceEntityId: id,
    tables: z.strictObject({
      entityId: id,
      rankFieldId: id,
      match: z.array(match),
      assignment: tieredSource.shape.tables.shape.assignment
        .omit({ queryId: true })
        .extend({ entityId: id }),
    }),
    rows: tieredSource.shape.rows
      .omit({ queryId: true })
      .extend({ entityId: id }),
  });
  return { declared, compiled };
}

export const compiledResolvedValuesSchema = z
  .array(
    z.union([
      resolvedValueParts(z.string().min(1)).compiled,
      // LOOKUP-KEEP-1: a value that starts from a linked record.
      startingValueSchemas(z.string().min(1)).compiled,
    ]),
  )
  .min(1)
  .max(128);
export type CompiledResolvedValue = z.infer<
  typeof compiledResolvedValuesSchema
>[number];
/** LOOKUP-KEEP-1: the kind that is looked up in price lists. */
export type CompiledPricedValue = Exclude<
  CompiledResolvedValue,
  { kind: 'start' }
>;

// FAB-GAPS-2: a quotient (and only a quotient) declares its scale and
// rounding.
const arithmetic = <T>(operand: z.ZodType<T>) =>
  z
    .strictObject({
      kind: z.literal('arithmetic'),
      operator: z.enum(DERIVED_ARITHMETIC),
      left: operand,
      right: operand,
      scale: z.int().min(0).max(MAXIMUM_QUOTIENT_SCALE).optional(),
      rounding: z.enum(QUOTIENT_ROUNDINGS).optional(),
    })
    .refine(
      (value) =>
        (value.operator === 'divide') ===
          (value.scale !== undefined && value.rounding !== undefined) &&
        (value.scale === undefined) === (value.rounding === undefined),
      'A division declares its scale and rounding; no other operator does.',
    );
// UNIVERSAL-CALCULATIONS-1: the shared calculation terms over `operand`.
// FORMULAS-1: `whole` for the language of stored and shown values; a price
// that is collected keeps to numbers.
const calculation = <T>(operand: z.ZodType<T>, whole = false) => {
  const condition: z.ZodType<DerivedCondition<T>> = z.lazy(() =>
    z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('compare'),
        operator: z.enum(CONDITION_COMPARISONS),
        left: operand,
        right: operand,
      }),
      z.strictObject({
        kind: z.enum(['all', 'any']),
        terms: z.array(condition).min(2).max(MAXIMUM_CONDITION_TERMS),
      }),
      ...(whole
        ? [
            z.strictObject({ kind: z.literal('not'), term: condition }),
            z.strictObject({ kind: z.literal('yes'), of: operand }),
          ]
        : []),
    ]),
  ) as z.ZodType<DerivedCondition<T>>;
  const emptyIs = z.literal('no').optional();
  return [
    z.strictObject({
      kind: z.enum(['least', 'greatest']),
      left: operand,
      right: operand,
    }),
    z.strictObject({
      kind: z.literal('round'),
      operand,
      scale: z.int().min(0).max(MAXIMUM_ROUND_SCALE),
      rounding: z.enum(
        whole ? CALCULATION_ROUNDINGS : CALCULATION_ROUNDINGS.slice(0, 4),
      ),
    }),
    z.strictObject({
      kind: z.literal('conditional'),
      when: condition,
      then: operand,
      else: operand,
      ...(whole ? { emptyIs } : {}),
    }),
    ...(whole
      ? [
          z.strictObject({
            kind: z.literal('call'),
            name: z.enum(FORMULA_FUNCTION_NAMES),
            args: z.array(operand).max(MAXIMUM_FUNCTION_VALUES),
            scale: z.int().min(0).max(MAXIMUM_FUNCTION_SCALE).optional(),
          }),
          z.strictObject({
            kind: z.literal('choose'),
            cases: z
              .array(z.strictObject({ when: condition, then: operand }))
              .min(1)
              .max(MAXIMUM_CASES),
            else: operand.optional(),
            emptyIs,
          }),
          z.strictObject({ kind: z.literal('test'), when: condition }),
          z.strictObject({
            kind: z.literal('textLiteral'),
            value: z.string().max(400),
          }),
          z.strictObject({
            kind: z.literal('dateLiteral'),
            value: z.iso.date(),
          }),
          z.strictObject({
            kind: z.literal('yesNoLiteral'),
            value: z.boolean(),
          }),
        ]
      : []),
  ];
};
// X12's number-only term: what a derived total reads, and (RATED-SOURCES-1)
// what a collected record's calculated price reads. One schema for both.
export function numberTermSchema(
  canonicalId: z.ZodType<string>,
  decimal: z.ZodType<string>,
): z.ZodType<NumberTerm> {
  const numberTerm: z.ZodType<NumberTerm> = z.lazy(() =>
    z.union([
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
        z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
        arithmetic(numberTerm),
      ]),
      ...calculation(numberTerm),
    ]),
  ) as z.ZodType<NumberTerm>;
  return numberTerm;
}

/**
 * RATED-SOURCES-2: a collected record's price term: the number terms, plus a
 * number of a record the billed record links to (one hop), read when the
 * collect button is pressed. Derived totals keep `NumberTerm` (no link).
 */
export type CollectPriceTerm =
  | {
      readonly kind: 'least' | 'greatest';
      readonly left: CollectPriceTerm;
      readonly right: CollectPriceTerm;
    }
  | {
      readonly kind: 'round';
      readonly operand: CollectPriceTerm;
      readonly scale: number;
      readonly rounding: CalculationRounding;
    }
  | {
      readonly kind: 'conditional';
      readonly when: DerivedCondition<CollectPriceTerm>;
      readonly then: CollectPriceTerm;
      readonly else: CollectPriceTerm;
      /** FORMULAS-1: a comparison with an empty value is "no". */
      readonly emptyIs?: 'no' | undefined;
    }
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: DerivedArithmetic;
      readonly left: CollectPriceTerm;
      readonly right: CollectPriceTerm;
      readonly scale?: number | undefined;
      readonly rounding?: (typeof QUOTIENT_ROUNDINGS)[number] | undefined;
    }
  | {
      readonly kind: 'path';
      readonly relationIds: readonly [string];
      readonly fieldId: string;
    };

export function collectPriceTermSchema(
  canonicalId: z.ZodType<string>,
  decimal: z.ZodType<string>,
): z.ZodType<CollectPriceTerm> {
  const priceTerm: z.ZodType<CollectPriceTerm> = z.lazy(() =>
    z.union([
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
        z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
        arithmetic(priceTerm),
        z.strictObject({
          kind: z.literal('path'),
          relationIds: z.tuple([canonicalId]),
          fieldId: canonicalId,
        }),
      ]),
      ...calculation(priceTerm),
    ]),
  ) as z.ZodType<CollectPriceTerm>;
  return priceTerm;
}

/** The one formula language of a stored value, of one worked out at the look
 * and of a rule. */
export function derivedTermSchema(
  canonicalId: z.ZodType<string>,
  decimal: z.ZodType<string>,
): z.ZodType<DerivedTerm> {
  // X7: a stored derived value's term also reads and moves dates.
  // FORMULAS-1: and text, yes/no and choices.
  const as = z.enum(READ_AS).optional();
  const term: z.ZodType<DerivedTerm> = z.lazy(() =>
    z.union([
      ...calculation(term, true),
      z.strictObject({
        kind: z.literal('dayCount'),
        days: z.enum(DAY_COUNT_KINDS),
        from: term,
        to: term,
      }),
      z.strictObject({
        kind: z.literal('calendarCount'),
        count: z.enum(CALENDAR_COUNTS),
        from: term,
        to: term,
      }),
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('field'), fieldId: canonicalId, as }),
        z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
        arithmetic(term),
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
        z.strictObject({
          kind: z.literal('path'),
          relationIds: z.tuple([canonicalId]),
          fieldId: canonicalId,
          as,
        }),
      ]),
    ]),
  ) as z.ZodType<DerivedTerm>;
  return term;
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
  const typed = z.string().min(1).max(2_000).optional();
  const term = derivedTermSchema(canonicalId, decimal);
  const derivedDecimal: z.ZodType<DerivedDecimalDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    expression: term,
    typed,
    rounding: z.enum(['halfAwayFromZero', 'halfEven']),
    keepsSaved,
    absentAs: z
      .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
      .min(1)
      .max(16)
      .optional(),
    pricing: z
      .strictObject({
        noChargeFieldId: canonicalId.optional(),
        percentOffFieldId: canonicalId.optional(),
        amountOffFieldId: canonicalId.optional(),
      })
      .optional(),
  });
  const rollup: z.ZodType<RollupDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    label,
    relationId: canonicalId.optional(),
    source: z
      .union([
        z.strictObject({ kind: z.literal('timeEntries') }),
        z.strictObject({ kind: z.literal('made'), entityId: canonicalId }),
        z.strictObject({
          kind: z.literal('booking'),
          slotId: canonicalId,
          count: z.enum(CALENDAR_COUNTS),
        }),
      ])
      .optional(),
    scale: z.int().min(0).max(MAXIMUM_TIME_TOTAL_SCALE).optional(),
    operator: z.enum(AGGREGATE_OPERATORS),
    aggregandFieldId: canonicalId.optional(),
    maximumLines: z.int().min(1).max(100_000),
    materialize: z.enum(['onRead', 'stored']),
    filter: predicate.optional(),
    window: window.optional(),
  });
  const derivedTotal: z.ZodType<DerivedTotalDeclaration> = z
    .strictObject({
      schemaVersion: z.literal('v6'),
      fieldId: canonicalId,
      entityId: canonicalId,
      label,
      expression: term,
      gives: z.enum(['text', 'yesNo', 'date']).optional(),
      typed,
      rounding: z.literal('halfAwayFromZero'),
      precision: z.int().min(1).max(MAXIMUM_SHOWN_TEXT),
      scale: z.int().min(0).max(36),
      absentAs: z
        .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
        .min(1)
        .max(16)
        .optional(),
    })
    .refine(
      // FORMULAS-1: only a text counts letters; a number has 38 digits at most.
      ({ gives, precision }) => gives === 'text' || precision <= 38,
      { path: ['precision'], error: 'A value has at most 38 digits.' },
    );
  const createOnly: z.ZodType<CreateOnlyFieldDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    keepsSaved,
  });
  return {
    resolvedValues: z
      .array(
        z.union([
          resolvedValueParts(canonicalId).declared,
          startingValueSchemas(canonicalId).declared,
        ]),
      )
      .min(1)
      .max(128)
      .optional(),
    derivedDecimals: z.array(derivedDecimal).min(1).max(128).optional(),
    rollups: z.array(rollup).min(1).max(64).optional(),
    derivedTotals: z.array(derivedTotal).min(1).max(64).optional(),
    createOnlyFields: z.array(createOnly).min(1).max(256).optional(),
  };
}
