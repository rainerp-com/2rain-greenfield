/**
 * FORMULAS-1: the evaluator as it stood at packet/BATCH-286 20055a1c5b, copied
 * word for word with the helpers this packet touched. It is read by
 * `formula-before-after.test.ts` alone, which works out every formula of the
 * repository with both.
 */
import {
  calendarCountBetween,
  civilDateText,
  durationBetween,
  readTemporal,
  shiftTemporal,
  type TemporalRead,
} from '../../packages/canonical-model/src/date-maths.js';
import {
  compareExact,
  comparisonHolds,
  countDays,
} from '../../packages/canonical-model/src/derived-calculation.js';
import {
  priceLine,
  type Ratio,
} from '../../packages/canonical-model/src/line-pricing.js';
import type {
  CalculationRounding,
  DerivedCondition,
} from '../../packages/canonical-model/src/line-totals-schema.js';
import {
  canonicalDecimalText,
  exactOf,
  pathOperandKey,
  roundHalfAwayFromZero,
  type CompiledDerivedField,
  type DerivedOutcome,
  type DerivedTerm,
  type Exact,
} from '../../packages/canonical-model/src/line-totals.js';

type ExactValue = Exact;
const alignTo = align;

function align(value: Exact, scale: number): bigint {
  return value.coefficient * 10n ** BigInt(scale - value.scale);
}

function exactQuotient(
  left: Exact,
  right: Exact,
  scale: number,
  mode: CalculationRounding = 'halfAwayFromZero',
): Exact | null {
  if (right.coefficient === 0n) return null;
  // left/right = (lc / 10^ls) / (rc / 10^rs) = lc * 10^rs / (rc * 10^ls);
  // at `scale` digits the coefficient is that times 10^scale.
  const numerator = left.coefficient * 10n ** BigInt(right.scale + scale);
  const denominator = right.coefficient * 10n ** BigInt(left.scale);
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let quotient = n / d;
  const remainder = n % d;
  // UNIVERSAL-CALCULATIONS-1 fix round (S1): the exact remainder decides the
  // owner's mode in one step; a tie is exactly twice the remainder.
  if (remainder !== 0n) {
    const twice = remainder * 2n;
    const up =
      mode === 'ceiling'
        ? !negative
        : mode === 'floor'
          ? negative
          : mode === 'halfAwayFromZero'
            ? twice >= d
            : twice > d || (twice === d && quotient % 2n === 1n);
    if (up) quotient += 1n;
  }
  return { coefficient: negative ? -quotient : quotient, scale };
}

function roundExact(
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

function evaluateCondition<T>(
  condition: DerivedCondition<T>,
  evaluate: (term: T) => ExactValue | null,
): boolean | null {
  if (condition.kind === 'compare') {
    const left = evaluate(condition.left);
    const right = evaluate(condition.right);
    if (!left || !right) return null;
    return comparisonHolds(condition.operator, compareExact(left, right));
  }
  // The conditions of before had no other shape.
  if (condition.kind === 'not' || condition.kind === 'yes')
    throw new TypeError('no condition of before');
  let unknown = false;
  for (const entry of condition.terms) {
    const result = evaluateCondition(entry, evaluate);
    if (result === null) unknown = true;
    else if (condition.kind === 'all' && !result) return false;
    else if (condition.kind === 'any' && result) return true;
  }
  return unknown ? null : condition.kind === 'all';
}

export function evaluateBefore(
  field: Pick<
    CompiledDerivedField,
    'expression' | 'precision' | 'scale' | 'absentAs' | 'valueType'
  > &
    Partial<Pick<CompiledDerivedField, 'pricing'>>,
  values: Readonly<Record<string, unknown>>,
): DerivedOutcome {
  let overflow = false;
  let zoneMismatch = false;
  const read = (
    key: string,
    fieldId: string = key,
  ): Exact | null | undefined => {
    const raw = values[key];
    const value =
      raw === null || raw === undefined ? field.absentAs?.[fieldId] : raw;
    if (value === null || value === undefined) return null;
    const text =
      typeof value === 'number' && Number.isSafeInteger(value)
        ? String(value)
        : value;
    return typeof text === 'string' ? (exactOf(text) ?? undefined) : undefined;
  };
  const temporal = (term: DerivedTerm): TemporalRead => {
    if (term.kind === 'field') return readTemporal(values[term.fieldId]);
    if (term.kind === 'path')
      return readTemporal(
        values[pathOperandKey(term.relationIds[0], term.fieldId)],
      );
    if (term.kind !== 'shift')
      throw new TypeError('a date operand is not a date or date-time');
    const from = temporal(term.from);
    const amount = evaluate(term.amount);
    let whole: bigint | null = null;
    if (amount) {
      const unit = 10n ** BigInt(amount.scale);
      if (amount.coefficient % unit !== 0n)
        throw new TypeError('a shift moves by a whole number');
      whole = amount.coefficient / unit;
    }
    const shifted = shiftTemporal(from, term.unit, whole);
    if (shifted.kind === 'overflow') overflow = true;
    return shifted.kind === 'value'
      ? readTemporal(shifted.value)
      : { kind: 'absent' };
  };
  const evaluate = (term: DerivedTerm): Exact | null => {
    switch (term.kind) {
      case 'field': {
        const value = read(term.fieldId);
        if (value === undefined)
          throw new TypeError(
            `derived operand ${term.fieldId} is not a decimal`,
          );
        return value;
      }
      case 'decimalLiteral':
        return exactOf(term.value);
      // G16-LINKED-READS-S2: the header's value, read under the header lock.
      // UNIVERSAL-CALCULATIONS-2 fix (S1): keyed by the LINK and the field
      // (`pathOperandKey`), so two links to one record type, a link to the
      // header's own type and a link to the record's own type each read
      // their own record, never another link's value or the record's own.
      case 'path': {
        const value = read(
          pathOperandKey(term.relationIds[0], term.fieldId),
          term.fieldId,
        );
        if (value === undefined)
          throw new TypeError(
            `derived operand ${term.fieldId} is not a decimal`,
          );
        return value;
      }
      case 'shift':
        throw new TypeError('a shifted date is not a decimal');
      // UNIVERSAL-CALCULATIONS-1: exact, absent when an operand is absent.
      case 'least':
      case 'greatest': {
        const left = evaluate(term.left);
        const right = evaluate(term.right);
        if (!left || !right) return null;
        const scale = Math.max(left.scale, right.scale);
        const a = align(left, scale);
        const b = align(right, scale);
        return {
          coefficient: (term.kind === 'least' ? a <= b : a >= b) ? a : b,
          scale,
        };
      }
      case 'round': {
        const coefficient = roundedTo(term.operand, term.scale, term.rounding);
        return coefficient === null ? null : { coefficient, scale: term.scale };
      }
      case 'conditional': {
        const holds = evaluateCondition(term.when, evaluate);
        return holds === null ? null : evaluate(holds ? term.then : term.else);
      }
      case 'dayCount': {
        const from = temporal(term.from);
        const to = temporal(term.to);
        if (from.kind !== 'date' || to.kind !== 'date') {
          if (from.kind === 'absent' || to.kind === 'absent') return null;
          throw new TypeError('a day count reads two dates');
        }
        return {
          coefficient: BigInt(countDays(from.day, to.day, term.days)),
          scale: 0,
        };
      }
      case 'calendarCount': {
        const outcome = calendarCountBetween(
          temporal(term.from),
          temporal(term.to),
        );
        if (outcome.kind === 'zoneMismatch') zoneMismatch = true;
        return outcome.kind === 'value'
          ? { coefficient: BigInt(outcome.count[term.count]), scale: 0 }
          : null;
      }
      case 'duration': {
        const outcome = durationBetween(
          temporal(term.from),
          temporal(term.to),
          term.unit,
          term.scale,
          term.rounding,
        );
        if (outcome.kind === 'zoneMismatch') zoneMismatch = true;
        return outcome.kind === 'value'
          ? { coefficient: outcome.coefficient, scale: term.scale }
          : null;
      }
      case 'arithmetic': {
        const left = evaluate(term.left);
        const right = evaluate(term.right);
        if (!left || !right) return null;
        if (term.operator === 'divide')
          return exactQuotient(left, right, term.scale ?? 0);
        if (term.operator === 'multiply')
          return {
            coefficient: left.coefficient * right.coefficient,
            scale: left.scale + right.scale,
          };
        const scale = Math.max(left.scale, right.scale);
        const a = align(left, scale);
        const b = align(right, scale);
        return {
          coefficient: term.operator === 'add' ? a + b : a - b,
          scale,
        };
      }
      default:
        throw new TypeError('no term of before');
    }
  };
  /**
   * UNIVERSAL-CALCULATIONS-1 fix round (S1): `round(x, scale, mode)` as a
   * coefficient at `scale`. A quotient in the rounded position (the operand,
   * or a branch of an if/else or min/max under it) is computed straight to
   * the round's places by the round's mode from the exact operands: it is
   * never first rounded half away from zero (`round([A] / 8, 2, half_even)`
   * of 1.00 is 0.12, not 0.13). Every mode is monotone, so rounding the
   * smaller or larger value equals the smaller or larger rounded value. A
   * quotient declared coarser than the round keeps its own places. The
   * binder refuses a quotient anywhere else under a round
   * (`roundsAQuotientTwice`).
   */
  const roundedTo = (
    term: DerivedTerm,
    scale: number,
    mode: CalculationRounding,
  ): bigint | null => {
    if (
      term.kind === 'arithmetic' &&
      term.operator === 'divide' &&
      (term.scale ?? 0) >= scale
    ) {
      const left = evaluate(term.left);
      const right = evaluate(term.right);
      if (!left || !right) return null;
      return exactQuotient(left, right, scale, mode)?.coefficient ?? null;
    }
    if (term.kind === 'conditional') {
      const holds = evaluateCondition(term.when, evaluate);
      return holds === null
        ? null
        : roundedTo(holds ? term.then : term.else, scale, mode);
    }
    if (term.kind === 'least' || term.kind === 'greatest') {
      const left = roundedTo(term.left, scale, mode);
      const right = roundedTo(term.right, scale, mode);
      if (left === null || right === null) return null;
      return (term.kind === 'least' ? left <= right : left >= right)
        ? left
        : right;
    }
    const value = evaluate(term);
    return value ? roundExact(value, scale, mode) : null;
  };
  if (field.valueType) {
    const result = temporal(field.expression);
    if (zoneMismatch) return { kind: 'zoneMismatch' };
    if (overflow) return { kind: 'overflow' };
    if (result.kind === 'absent') return { kind: 'absent' };
    if (result.kind !== field.valueType)
      throw new TypeError('a derived date has the wrong logical type');
    if (result.kind === 'dateTime')
      return { kind: 'value', value: result.value, coefficient: null };
    const text = civilDateText(result.day);
    return text === null
      ? { kind: 'overflow' }
      : { kind: 'value', value: text, coefficient: null };
  }
  // BILLING-RULES-REDO-1 fix lane: a priced gross is carried as an exact
  // ratio, so a quotient in it is never rounded before the line is.
  const ratio = (term: DerivedTerm): Ratio | null => {
    if (term.kind !== 'arithmetic') {
      const value = evaluate(term);
      return value
        ? {
            numerator: value.coefficient,
            denominator: 10n ** BigInt(value.scale),
          }
        : null;
    }
    const left = ratio(term.left);
    const right = ratio(term.right);
    if (!left || !right) return null;
    let numerator: bigint;
    let denominator: bigint;
    if (term.operator === 'divide') {
      if (right.numerator === 0n) return null;
      numerator = left.numerator * right.denominator;
      denominator = left.denominator * right.numerator;
    } else if (term.operator === 'multiply') {
      numerator = left.numerator * right.numerator;
      denominator = left.denominator * right.denominator;
    } else {
      const a = left.numerator * right.denominator;
      const b = right.numerator * left.denominator;
      numerator = term.operator === 'add' ? a + b : a - b;
      denominator = left.denominator * right.denominator;
    }
    if (denominator < 0n) {
      numerator = -numerator;
      denominator = -denominator;
    }
    let a = numerator < 0n ? -numerator : numerator;
    let b = denominator;
    while (b) [a, b] = [b, a % b];
    return a > 1n
      ? { numerator: numerator / a, denominator: denominator / a }
      : { numerator, denominator };
  };
  const exact = field.pricing ? null : evaluate(field.expression);
  const gross = field.pricing ? ratio(field.expression) : null;
  if (zoneMismatch) return { kind: 'zoneMismatch' };
  if (overflow) return { kind: 'overflow' };
  let coefficient: bigint;
  if (field.pricing) {
    // BILLING-RULES-REDO-1: the rules read the exact gross and round once,
    // half to even (line-pricing.ts); a blank input counts as no rule.
    const priced = priceLine(
      gross,
      field.pricing,
      (fieldId) => {
        const value = read(fieldId);
        if (value === undefined)
          throw new TypeError(`pricing operand ${fieldId} is not a decimal`);
        return value;
      },
      (fieldId) => {
        const value = values[fieldId];
        if (value === null || value === undefined || value === false)
          return false;
        if (value === true) return true;
        throw new TypeError(`pricing operand ${fieldId} is not yes or no`);
      },
      field.scale,
    );
    if (priced.kind === 'absent') return { kind: 'absent' };
    if (priced.kind === 'invalid')
      return { kind: 'pricingInvalid', reason: priced.reason };
    coefficient = priced.coefficient;
  } else {
    if (!exact) return { kind: 'absent' };
    coefficient = roundHalfAwayFromZero(exact, field.scale);
  }
  const magnitude = coefficient < 0n ? -coefficient : coefficient;
  if (magnitude >= 10n ** BigInt(field.precision)) return { kind: 'overflow' };
  return {
    kind: 'value',
    value: canonicalDecimalText(coefficient, field.scale),
    coefficient,
  };
}
