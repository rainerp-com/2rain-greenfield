/**
 * UNIVERSAL-CALCULATIONS-1: the calculation terms of the ONE derived-value
 * language (line-totals-schema.ts `DerivedTerm` / `NumberTerm`). There is no
 * second expression language: a calculated field on a record or a line, a
 * document total, and the price and quantity inputs billing and document
 * generation read are all derived values or derived totals, declared through
 * Customize's `addDerivedValue` (the visual builder and the AI drafter alike)
 * and typed, ordered and cycle-checked by `bindLineTotals` at compile.
 *
 * This module holds the pure parts the parser, the evaluator and the binder
 * share: the pinned-shape parser of the new terms, explicit rounding modes,
 * the weekday and weekend-day count, and the owner-facing type rules.
 *
 * Operation catalog reader 134: a runtime below it cannot parse these terms
 * in a contract's `derivedFields` or a query's derived totals, so a release
 * that declares one anywhere takes this rung.
 */
import type { DisplayDecimalType } from './calculated-display.js';
import {
  CALCULATION_ROUNDINGS,
  CALENDAR_COUNTS,
  CONDITION_COMPARISONS,
  DAY_COUNT_KINDS,
  MAXIMUM_CONDITION_TERMS,
  MAXIMUM_ROUND_SCALE,
  type CalculationRounding,
  type CalculationTerm,
  type CalendarCountPart,
  type ConditionComparison,
  type DayCountKind,
  type DerivedCondition,
} from './line-totals-schema.js';

export const CALCULATION_OPERATION_READER = 134;
/** FACTS-OF-DATES-1: months, weeks and days (`calendarCount`), or a date read
 * from the header or a linked record. A lower runtime cannot parse the first
 * and refuses the second. Provisional: renumbered at merge. */
export const CALENDAR_COUNT_OPERATION_READER = 256;

const CALCULATION_KINDS = new Set([
  'least',
  'greatest',
  'round',
  'conditional',
  'dayCount',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const exactly = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));

/**
 * The operand terms (and conditions) one pinned term holds, by key, for the
 * shape-only scanners (header reads, division, calculation rungs). A
 * condition's `terms` array is flattened.
 */
const SUBTERM_KEYS = [
  'left',
  'right',
  'from',
  'to',
  'amount',
  'operand',
  'when',
  'then',
  'else',
  'terms',
] as const;
export function pinnedSubterms(term: Record<string, unknown>): unknown[] {
  return SUBTERM_KEYS.flatMap((key) => {
    const value = term[key];
    return Array.isArray(value) ? (value as unknown[]) : [value];
  });
}

/** The term (or a term it holds) is a calculation term. */
export function termCalculates(term: unknown, depth = 0): boolean {
  if (depth > 24) return false;
  if (Array.isArray(term))
    return term.some((entry) => termCalculates(entry, depth + 1));
  if (!isRecord(term)) return false;
  if (typeof term.kind === 'string' && CALCULATION_KINDS.has(term.kind))
    return true;
  return Object.values(term).some((entry) => termCalculates(entry, depth + 1));
}

/** The package declares a derived value or derived total that calculates. */
export function declaresCalculation(revision: unknown): boolean {
  if (!isRecord(revision)) return false;
  return ['derivedDecimals', 'derivedTotals'].some(
    (key) =>
      Array.isArray(revision[key]) &&
      (revision[key] as unknown[]).some(
        (declaration) =>
          isRecord(declaration) && termCalculates(declaration.expression),
      ),
  );
}

/** FACTS-OF-DATES-1: the package counts months, weeks or days, or a stored
 * value reads a date through a link. */
export function declaresCalendarCount(revision: unknown): boolean {
  if (!isRecord(revision) || !Array.isArray(revision.derivedDecimals))
    return false;
  const dates = new Set<unknown>();
  for (const field of Array.isArray(revision.fields)
    ? (revision.fields as unknown[])
    : [])
    if (
      isRecord(field) &&
      isRecord(field.fieldType) &&
      field.fieldType.kind === 'dateFieldType'
    )
      dates.add(field.fieldId);
  for (const field of Array.isArray(revision.dateTimeFields)
    ? (revision.dateTimeFields as unknown[])
    : [])
    if (isRecord(field)) dates.add(field.fieldId);
  const counts = (term: unknown, depth = 0): boolean =>
    isRecord(term) &&
    depth <= 24 &&
    (term.kind === 'calendarCount' ||
      (term.kind === 'path' && dates.has(term.fieldId)) ||
      pinnedSubterms(term).some((sub) => counts(sub, depth + 1)));
  return (revision.derivedDecimals as unknown[]).some(
    (declaration) => isRecord(declaration) && counts(declaration.expression),
  );
}

type Parse<T> = (value: unknown, depth: number) => T | null;

function parseCondition<T>(
  value: unknown,
  depth: number,
  parse: Parse<T>,
  maximumDepth: number,
): DerivedCondition<T> | null {
  if (!isRecord(value) || depth > maximumDepth) return null;
  if (value.kind === 'compare') {
    if (
      !exactly(value, ['kind', 'operator', 'left', 'right']) ||
      !(CONDITION_COMPARISONS as readonly unknown[]).includes(value.operator)
    )
      return null;
    const left = parse(value.left, depth + 1);
    const right = parse(value.right, depth + 1);
    return left && right
      ? Object.freeze({
          kind: 'compare',
          operator: value.operator as ConditionComparison,
          left,
          right,
        })
      : null;
  }
  if (
    (value.kind !== 'all' && value.kind !== 'any') ||
    !exactly(value, ['kind', 'terms']) ||
    !Array.isArray(value.terms) ||
    value.terms.length < 2 ||
    value.terms.length > MAXIMUM_CONDITION_TERMS
  )
    return null;
  const terms: DerivedCondition<T>[] = [];
  for (const entry of value.terms as unknown[]) {
    const parsed = parseCondition(entry, depth + 1, parse, maximumDepth);
    if (!parsed) return null;
    terms.push(parsed);
  }
  return Object.freeze({ kind: value.kind, terms: Object.freeze(terms) });
}

/**
 * The pinned shape of one calculation term, read exactly; `undefined` when
 * `value` is not a calculation term at all, `null` when it is one but
 * malformed. `parse` reads the operand terms (one level deeper).
 */
export function parseCalculationTerm<T>(
  value: Record<string, unknown>,
  depth: number,
  parse: Parse<T>,
  maximumDepth: number,
): CalculationTerm<T> | null | undefined {
  if (value.kind === 'least' || value.kind === 'greatest') {
    if (!exactly(value, ['kind', 'left', 'right'])) return null;
    const left = parse(value.left, depth + 1);
    const right = parse(value.right, depth + 1);
    return left && right
      ? Object.freeze({ kind: value.kind, left, right })
      : null;
  }
  if (value.kind === 'round') {
    if (
      !exactly(value, ['kind', 'operand', 'scale', 'rounding']) ||
      !Number.isSafeInteger(value.scale) ||
      Number(value.scale) < 0 ||
      Number(value.scale) > MAXIMUM_ROUND_SCALE ||
      !(CALCULATION_ROUNDINGS as readonly unknown[]).includes(value.rounding)
    )
      return null;
    const operand = parse(value.operand, depth + 1);
    return operand
      ? Object.freeze({
          kind: 'round',
          operand,
          scale: Number(value.scale),
          rounding: value.rounding as CalculationRounding,
        })
      : null;
  }
  if (value.kind === 'conditional') {
    if (!exactly(value, ['kind', 'when', 'then', 'else'])) return null;
    const when = parseCondition(value.when, depth + 1, parse, maximumDepth);
    const then = parse(value.then, depth + 1);
    const otherwise = parse(value.else, depth + 1);
    return when && then && otherwise
      ? Object.freeze({ kind: 'conditional', when, then, else: otherwise })
      : null;
  }
  return undefined;
}

/** The pinned shape of a day count; `null` when malformed. */
export function parseDayCount<T>(
  value: Record<string, unknown>,
  depth: number,
  parse: Parse<T>,
): {
  readonly kind: 'dayCount';
  readonly days: DayCountKind;
  readonly from: T;
  readonly to: T;
} | null {
  if (
    !exactly(value, ['kind', 'days', 'from', 'to']) ||
    !(DAY_COUNT_KINDS as readonly unknown[]).includes(value.days)
  )
    return null;
  const from = parse(value.from, depth + 1);
  const to = parse(value.to, depth + 1);
  return from && to
    ? Object.freeze({
        kind: 'dayCount',
        days: value.days as DayCountKind,
        from,
        to,
      })
    : null;
}

/** FACTS-OF-DATES-1: the pinned shape of months, weeks or days; `null` when
 * malformed. Its two ends nest no level: they are dates, not a calculation. */
export function parseCalendarCount<T>(
  value: Record<string, unknown>,
  depth: number,
  parse: Parse<T>,
): {
  readonly kind: 'calendarCount';
  readonly count: CalendarCountPart;
  readonly from: T;
  readonly to: T;
} | null {
  if (
    !exactly(value, ['kind', 'count', 'from', 'to']) ||
    !(CALENDAR_COUNTS as readonly unknown[]).includes(value.count)
  )
    return null;
  const from = parse(value.from, depth);
  const to = parse(value.to, depth);
  return from && to
    ? Object.freeze({
        kind: 'calendarCount',
        count: value.count as CalendarCountPart,
        from,
        to,
      })
    : null;
}

/** The operand terms a calculation term or a condition holds. */
export function calculationChildren<T>(
  term:
    | CalculationTerm<T>
    | { readonly kind: 'dayCount' | 'calendarCount'; from: T; to: T },
): readonly T[] {
  switch (term.kind) {
    case 'least':
    case 'greatest':
      return [term.left, term.right];
    case 'round':
      return [term.operand];
    case 'dayCount':
    case 'calendarCount':
      return [term.from, term.to];
    case 'conditional':
      return [...conditionOperands(term.when), term.then, term.else];
  }
}

export function conditionOperands<T>(
  condition: DerivedCondition<T>,
): readonly T[] {
  return condition.kind === 'compare'
    ? [condition.left, condition.right]
    : condition.terms.flatMap((entry) => conditionOperands(entry));
}

// ---------------------------------------------------------------------------
// Exact evaluation helpers
// ---------------------------------------------------------------------------

export interface ExactValue {
  readonly coefficient: bigint;
  readonly scale: number;
}

const alignTo = (value: ExactValue, scale: number): bigint =>
  value.coefficient * 10n ** BigInt(scale - value.scale);

/**
 * `value` rounded to `scale` places by `mode`, as a coefficient AT `scale`.
 * `halfEven` rounds a tie to the even neighbour (2.345 -> 2.34, 2.355 ->
 * 2.36); `halfAwayFromZero` rounds a tie away from zero; `ceiling` and
 * `floor` round toward positive and negative infinity.
 */
export function roundExact(
  value: ExactValue,
  scale: number,
  mode: CalculationRounding,
): bigint {
  if (value.scale <= scale) return alignTo(value, scale);
  const divisor = 10n ** BigInt(value.scale - scale);
  const negative = value.coefficient < 0n;
  const magnitude = negative ? -value.coefficient : value.coefficient;
  let quotient = magnitude / divisor;
  const remainder = magnitude % divisor;
  if (remainder !== 0n) {
    const twice = remainder * 2n;
    const up =
      mode === 'ceiling'
        ? !negative
        : mode === 'floor'
          ? negative
          : mode === 'halfAwayFromZero'
            ? twice >= divisor
            : twice > divisor || (twice === divisor && quotient % 2n === 1n);
    if (up) quotient += 1n;
  }
  return negative ? -quotient : quotient;
}

/** -1, 0 or 1 as `left` is below, equal to or above `right`. */
export function compareExact(left: ExactValue, right: ExactValue): number {
  const scale = Math.max(left.scale, right.scale);
  const a = alignTo(left, scale);
  const b = alignTo(right, scale);
  return a < b ? -1 : a > b ? 1 : 0;
}

export function comparisonHolds(
  operator: ConditionComparison,
  ordering: number,
): boolean {
  switch (operator) {
    case 'equal':
      return ordering === 0;
    case 'notEqual':
      return ordering !== 0;
    case 'lessThan':
      return ordering < 0;
    case 'lessThanOrEqual':
      return ordering <= 0;
    case 'greaterThan':
      return ordering > 0;
    case 'greaterThanOrEqual':
      return ordering >= 0;
  }
}

/**
 * Three-valued: `true`, `false`, or `null` when an operand it needs is
 * absent. `all` is false when any term is false, `any` true when any term is
 * true, otherwise absent wins over the remaining answer.
 */
export function evaluateCondition<T>(
  condition: DerivedCondition<T>,
  evaluate: (term: T) => ExactValue | null,
): boolean | null {
  if (condition.kind === 'compare') {
    const left = evaluate(condition.left);
    const right = evaluate(condition.right);
    if (!left || !right) return null;
    return comparisonHolds(condition.operator, compareExact(left, right));
  }
  let unknown = false;
  for (const entry of condition.terms) {
    const result = evaluateCondition(entry, evaluate);
    if (result === null) unknown = true;
    else if (condition.kind === 'all' && !result) return false;
    else if (condition.kind === 'any' && result) return true;
  }
  return unknown ? null : condition.kind === 'all';
}

/**
 * The days in `[from, to)` (civil day numbers, day 0 = 1970-01-01, a
 * Thursday) that are weekdays (Monday-Friday) or weekend days. Zero when `to`
 * is not after `from`. Exact, constant time.
 */
export function countDays(
  from: number,
  to: number,
  days: DayCountKind,
): number {
  if (to <= from) return 0;
  const total = to - from;
  const weeks = Math.floor(total / 7);
  let weekend = weeks * 2;
  // ISO weekday of day 0 (Thursday) is 4; Saturday 6, Sunday 7.
  for (let day = from + weeks * 7; day < to; day += 1) {
    const iso = ((((day + 3) % 7) + 7) % 7) + 1;
    if (iso >= 6) weekend += 1;
  }
  return days === 'weekendDays' ? weekend : total - weekend;
}

// ---------------------------------------------------------------------------
// Owner-facing type rules
// ---------------------------------------------------------------------------

const sameMeasure = (left: DisplayDecimalType, right: DisplayDecimalType) =>
  left.currency === right.currency && left.unit === right.unit;

/**
 * The type of the smaller or larger of two numbers, of a conditional's two
 * branches, or why it has none: both sides read the same currency (through
 * the same field) and the same unit.
 */
export function unifiedType(
  left: DisplayDecimalType,
  right: DisplayDecimalType,
  what: 'least' | 'greatest' | 'conditional',
): DisplayDecimalType | string {
  if (!sameMeasure(left, right))
    return what === 'conditional'
      ? 'Both results of an if/else have the same currency (read through the same field) and the same unit.'
      : 'The smaller or larger of two values compares amounts of the same currency and quantities of the same unit.';
  const scale = Math.max(left.scale, right.scale);
  const whole = Math.max(
    left.precision - left.scale,
    right.precision - right.scale,
  );
  if (whole + scale > 76 || scale > 36)
    return 'The exact intermediate result is larger than 76 digits or scale 36.';
  return {
    precision: Math.max(whole + scale, 1),
    scale,
    currency: left.currency,
    unit: left.unit,
  };
}

/** Why a comparison of these two operands has no meaning, or null. */
export function comparisonRefusal(
  left: DisplayDecimalType,
  right: DisplayDecimalType,
): string | null {
  return sameMeasure(left, right)
    ? null
    : 'A condition compares amounts of the same currency and quantities of the same unit.';
}

/** The type of an explicit rounding: its operand's measure at `scale`. */
export function roundedType(
  operand: DisplayDecimalType,
  scale: number,
): DisplayDecimalType | string {
  const whole = operand.precision - operand.scale + 1;
  if (whole + scale > 76)
    return 'The exact intermediate result is larger than 76 digits or scale 36.';
  return {
    precision: Math.max(whole + scale, 1),
    scale,
    currency: operand.currency,
    unit: operand.unit,
  };
}

/** A day count is a whole number of at most nine digits. */
export const DAY_COUNT_TYPE: DisplayDecimalType = Object.freeze({
  precision: 9,
  scale: 0,
  currency: null,
  unit: null,
});
