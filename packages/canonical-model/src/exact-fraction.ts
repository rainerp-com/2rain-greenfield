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

/**
 * The one limit: no exact number has more than about 4,000 digits above or
 * below the line. It is seen from the lengths alone, BEFORE the large number
 * is made; what makes a number answers `null` beyond it ("A number in it is
 * too large."). Without it a short formula could hold up the whole server.
 */
export const MAXIMUM_EXACT_DIGITS = 4_000;
/** 10^4000 is 13,289 bits; a length is read in fours. */
const MAXIMUM_BITS = 13_296;
const HALF = ten(MAXIMUM_EXACT_DIGITS / 2);
const isShort = (value: bigint) => value <= HALF && value >= -HALF;
const bitsOf = (value: bigint) => magnitude(value).toString(16).length * 4;
/** Whether `left * right` keeps to the limit, without working it out. */
const fits = (left: bigint, right: bigint): boolean =>
  (isShort(left) && isShort(right)) ||
  bitsOf(left) + bitsOf(right) <= MAXIMUM_BITS;

const WORD = 1n << 64n;
/** The bits that a cofactor below may have: half of the leading ones read. */
const COFACTOR = 2 ** 25;
/**
 * What both can be divided by (Lehmer): many steps of Euclid are worked out on
 * the leading 50 bits alone and done to the long numbers at once, ten times as
 * fast. Such steps only swap and take away, which never changes what is
 * shared; so a leading bit that misleads costs a step, not the answer.
 */
export function shared(left: bigint, right: bigint): bigint {
  let [a, b] = [magnitude(left), magnitude(right)];
  if (a < b) [a, b] = [b, a];
  for (let bits = b < WORD ? 0 : bitsOf(a); b >= WORD;) {
    // The top of `a`, as a number that no longer needs its full length.
    const cut = Math.max(0, bits - 900);
    const top = Number(a >> BigInt(cut));
    if (cut && top < 2 ** 64) {
      // It became much shorter: read it again, further down.
      bits = cut + 64;
      continue;
    }
    const high = Math.floor(Math.log2(top));
    bits = cut + high + 2;
    const unit = 2 ** (high - 50);
    let x = Math.floor(top / unit);
    let y = Math.floor(Number(b >> BigInt(cut)) / unit);
    let [p, q, r, s] = [1, 0, 0, 1];
    while (y > 0) {
      const goes = Math.floor(x / y);
      const [next, last] = [p - goes * r, q - goes * s];
      if (Math.abs(next) > COFACTOR || Math.abs(last) > COFACTOR) break;
      [x, y, p, q, r, s] = [y, x - goes * y, r, s, next, last];
    }
    [a, b] =
      q === 0
        ? [b, a % b]
        : [
            magnitude(BigInt(p) * a + BigInt(q) * b),
            magnitude(BigInt(r) * a + BigInt(s) * b),
          ];
    if (a < b) [a, b] = [b, a];
  }
  while (b) [a, b] = [b, a % b];
  return a;
}

/** `value` without its factors of `prime`, and how many they were. */
function without(value: bigint, prime: bigint): [bigint, number] {
  let count = 0;
  if (value % prime) return [value, count];
  // By many at once, where there can be many.
  for (const step of value < WORD ? [1] : [1024, 128, 16, 1])
    for (const many = prime ** BigInt(step); value % many === 0n; count += step)
      value /= many;
  return [value, count];
}

/** `numerator / denominator` (not nought), exactly, with no more than needed. */
export function fractionOf(
  numerator: bigint,
  denominator: bigint,
): ExactNumber | null {
  if (numerator === 0n) return { coefficient: 0n, scale: 0 };
  const a = shared(numerator, denominator);
  const above = (denominator < 0n ? -numerator : numerator) / a;
  const [odd, twos] = without(magnitude(denominator) / a, 2n);
  const [rest, fives] = without(odd, 5n);
  const scale = Math.max(twos, fives);
  // 1 / 2^9000 is short below the line, but not as a decimal.
  if (scale > MAXIMUM_EXACT_DIGITS || !fits(rest, ten(scale))) return null;
  const missing = 2n ** BigInt(scale - twos) * 5n ** BigInt(scale - fives);
  if (!fits(above, missing)) return null;
  const coefficient = above * missing;
  return rest === 1n
    ? { coefficient, scale }
    : { coefficient, scale, over: rest };
}

/** `(a / b) * (c / d)`: shortened crosswise first where it would be too long. */
function productOf(
  a: bigint,
  b: bigint,
  c: bigint,
  d: bigint,
): ExactNumber | null {
  if (!fits(a, c) || !fits(b, d)) {
    const [one, other] = [shared(a, d), shared(c, b)];
    [a, d, c, b] = [a / one, d / one, c / other, b / other];
    if (!fits(a, c) || !fits(b, d)) return null;
  }
  return fractionOf(a * c, b * d);
}

export function plus(
  left: ExactNumber,
  right: ExactNumber,
): ExactNumber | null {
  if (left.over === undefined && right.over === undefined) {
    const { scale } = left.scale > right.scale ? left : right;
    if (left.scale === right.scale)
      return { coefficient: left.coefficient + right.coefficient, scale };
    const [a, b] = [ten(scale - left.scale), ten(scale - right.scale)];
    return fits(left.coefficient, a) && fits(right.coefficient, b)
      ? { coefficient: left.coefficient * a + right.coefficient * b, scale }
      : null;
  }
  let [a, b] = [denominatorOf(left), denominatorOf(right)];
  const below = a;
  const fit = () =>
    fits(below, b) && fits(left.coefficient, b) && fits(right.coefficient, a);
  if (!fit()) {
    const both = shared(a, b);
    [a, b] = [a / both, b / both];
    if (!fit()) return null;
  }
  return fractionOf(left.coefficient * b + right.coefficient * a, below * b);
}

export const negated = (value: ExactNumber): ExactNumber => ({
  ...value,
  coefficient: -value.coefficient,
});

export const times = (
  left: ExactNumber,
  right: ExactNumber,
): ExactNumber | null =>
  left.over === undefined &&
  right.over === undefined &&
  left.scale + right.scale <= MAXIMUM_EXACT_DIGITS &&
  fits(left.coefficient, right.coefficient)
    ? {
        coefficient: left.coefficient * right.coefficient,
        scale: left.scale + right.scale,
      }
    : productOf(
        left.coefficient,
        denominatorOf(left),
        right.coefficient,
        denominatorOf(right),
      );

/** `left / right`, exactly; `right` is not nought. */
export const dividedBy = (
  left: ExactNumber,
  right: ExactNumber,
): ExactNumber | null =>
  productOf(
    left.coefficient,
    denominatorOf(left),
    denominatorOf(right),
    right.coefficient,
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
