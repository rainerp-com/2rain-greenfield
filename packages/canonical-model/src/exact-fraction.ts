/**
 * FORMULAS-1: exact numbers. A decimal is a whole number and its places; what
 * no decimal can hold (a third) keeps the rest of its denominator in `over`,
 * so a division, an average and all that is worked out from them stay exact
 * until the one rounding. Only a formula that says something new makes one:
 * the numbers of every formula that stood before have no `over`.
 */
import type { CalculationRounding } from './line-totals-schema.js';

/** The value `coefficient / (10^scale * over)`; `over` shares nothing with 10. */
export interface ExactNumber {
  readonly coefficient: bigint;
  readonly scale: number;
  readonly over?: bigint;
}

export const ten = (power: number): bigint => 10n ** BigInt(power);
export const magnitude = (value: bigint): bigint =>
  value < 0n ? -value : value;
/** What the coefficient is divided by. */
export const denominatorOf = (value: ExactNumber): bigint =>
  ten(value.scale) * (value.over ?? 1n);

/** `numerator / denominator` (not nought), exactly, with no more than needed. */
export function fractionOf(
  numerator: bigint,
  denominator: bigint,
): ExactNumber {
  if (numerator === 0n) return { coefficient: 0n, scale: 0 };
  let a = magnitude(numerator);
  let b = magnitude(denominator);
  while (b) [a, b] = [b, a % b];
  let rest = magnitude(denominator) / a;
  const above =
    (denominator < 0n ? -numerator : numerator) / a;
  let twos = 0;
  let fives = 0;
  for (; rest % 2n === 0n; rest /= 2n) twos += 1;
  for (; rest % 5n === 0n; rest /= 5n) fives += 1;
  const scale = Math.max(twos, fives);
  const coefficient =
    above * 2n ** BigInt(scale - twos) * 5n ** BigInt(scale - fives);
  return rest === 1n
    ? { coefficient, scale }
    : { coefficient, scale, over: rest };
}

export function plus(left: ExactNumber, right: ExactNumber): ExactNumber {
  if (left.over === undefined && right.over === undefined) {
    const scale = Math.max(left.scale, right.scale);
    return {
      coefficient:
        left.coefficient * ten(scale - left.scale) +
        right.coefficient * ten(scale - right.scale),
      scale,
    };
  }
  const [a, b] = [denominatorOf(left), denominatorOf(right)];
  return fractionOf(left.coefficient * b + right.coefficient * a, a * b);
}

export const negated = (value: ExactNumber): ExactNumber => ({
  ...value,
  coefficient: -value.coefficient,
});

export const times = (left: ExactNumber, right: ExactNumber): ExactNumber =>
  left.over === undefined && right.over === undefined
    ? {
        coefficient: left.coefficient * right.coefficient,
        scale: left.scale + right.scale,
      }
    : fractionOf(
        left.coefficient * right.coefficient,
        denominatorOf(left) * denominatorOf(right),
      );

/** `left / right`, exactly; `right` is not nought. */
export const dividedBy = (
  left: ExactNumber,
  right: ExactNumber,
): ExactNumber =>
  fractionOf(
    left.coefficient * denominatorOf(right),
    denominatorOf(left) * right.coefficient,
  );

/** -1, 0 or 1 as `left` is below, equal to or above `right`. */
export function compared(left: ExactNumber, right: ExactNumber): number {
  const a = left.coefficient * denominatorOf(right);
  const b = right.coefficient * denominatorOf(left);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Rounded once, by `mode`: a coefficient at `scale`. */
export function roundedTo(
  value: ExactNumber,
  scale: number,
  mode: CalculationRounding = 'halfAwayFromZero',
): bigint {
  const above = magnitude(value.coefficient) * ten(scale);
  const below = denominatorOf(value);
  const negative = value.coefficient < 0n;
  const quotient = above / below;
  const rest = above % below;
  const twice = rest * 2n;
  const up =
    rest !== 0n &&
    {
      ceiling: !negative,
      floor: negative,
      awayFromZero: true,
      towardZero: false,
      halfAwayFromZero: twice >= below,
      halfEven: twice > below || (twice === below && quotient % 2n === 1n),
    }[mode];
  const result = up ? quotient + 1n : quotient;
  return negative ? -result : result;
}

/** Cut off after the whole number, as Excel does with a count. */
export const wholeOf = (value: ExactNumber): bigint =>
  value.coefficient / denominatorOf(value);
