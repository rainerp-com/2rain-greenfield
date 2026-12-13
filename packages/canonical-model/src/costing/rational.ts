/**
 * INV-ENGINE-1: exact rationals for the costing engine. Quantities are
 * numeric(38,18) decimals and money is integer minor units; nothing here is a
 * float. New code on purpose (amendment 6): P4A deletes the duplicate in
 * document-stock-cost.ts once the kernel calls this engine.
 */
export interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
}

export function rational(n: bigint, d = 1n): Rational {
  if (d === 0n) throw new RangeError('COSTING_DIVISION_BY_ZERO');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

export const ZERO: Rational = rational(0n);
export const plus = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.d + b.n * a.d, a.d * b.d);
export const minus = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.d - b.n * a.d, a.d * b.d);
export const times = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.n, a.d * b.d);
export const over = (a: Rational, b: Rational): Rational =>
  rational(a.n * b.d, a.d * b.n);
export const negate = (a: Rational): Rational => rational(-a.n, a.d);
export const sign = (a: Rational): -1 | 0 | 1 =>
  a.n === 0n ? 0 : a.n < 0n ? -1 : 1;
export const compare = (a: Rational, b: Rational): -1 | 0 | 1 =>
  sign(minus(a, b));
export const equal = (a: Rational, b: Rational): boolean =>
  a.n === b.n && a.d === b.d;
export const fromMinor = (minor: bigint): Rational => rational(minor);
export const min = (a: Rational, b: Rational): Rational =>
  compare(a, b) <= 0 ? a : b;

/** Floor of a non-negative rational. */
export function floorOf(a: Rational): bigint {
  if (a.n < 0n) throw new RangeError('COSTING_NEGATIVE_FLOOR');
  return a.n / a.d;
}

/** Half up on magnitude (X9-S3's one rounding rule, kept). */
export function roundHalfUp(a: Rational): bigint {
  const magnitude = a.n < 0n ? -a.n : a.n;
  const rounded = (2n * magnitude + a.d) / (2n * a.d);
  return a.n < 0n ? -rounded : rounded;
}

const DECIMAL = /^(-?)(\d{1,20})(?:\.(\d{1,18}))?$/u;

/** A numeric(38,18) decimal string, exactly. */
export function decimal(text: string): Rational {
  const match = DECIMAL.exec(text);
  if (!match) throw new RangeError(`COSTING_DECIMAL_INVALID: ${text}`);
  const fractionDigits = match[3] ?? '';
  const units = BigInt(`${match[2]}${fractionDigits}`);
  return rational(
    match[1] === '-' ? -units : units,
    10n ** BigInt(fractionDigits.length),
  );
}
