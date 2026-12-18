import { parseExact } from './commercial-amounts.js';

export type QuantityRefusal =
  | 'UNIT_CONVERSION_UNAVAILABLE'
  | 'UNIT_CONVERSION_NOT_EXACT'
  | 'UNIT_QUANTITY_OUT_OF_RANGE';

export type QuantityResult =
  { readonly base: string } | { readonly refusal: QuantityRefusal };

export interface QuantityPrecision {
  readonly enteredPlaces: number;
  readonly basePlaces: number;
  readonly precision: number;
  readonly scale: number;
}

export function positiveFactor(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,37}$/u.test(value);
}

/** The database must never round a measured quantity to make it fit. */
export function exactUnitQuantity(
  entered: unknown,
  numerator: unknown,
  denominator: unknown,
  { enteredPlaces, basePlaces, precision, scale }: QuantityPrecision,
): QuantityResult {
  if (!positiveFactor(numerator) || !positiveFactor(denominator))
    return { refusal: 'UNIT_CONVERSION_UNAVAILABLE' };
  if (
    typeof entered !== 'string' ||
    !/^-?[0-9]{1,38}(?:\.[0-9]{1,18})?$/u.test(entered)
  )
    return { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' };
  const value = parseExact(entered)!;
  if (
    value.scale > enteredPlaces &&
    value.units % 10n ** BigInt(value.scale - enteredPlaces) !== 0n
  )
    return { refusal: 'UNIT_CONVERSION_NOT_EXACT' };
  const places = Math.min(basePlaces, scale, 18);
  const dividend = value.units * BigInt(numerator) * 10n ** BigInt(places);
  const divisor = 10n ** BigInt(value.scale) * BigInt(denominator);
  if (dividend % divisor !== 0n)
    return { refusal: 'UNIT_CONVERSION_NOT_EXACT' };
  const result = dividend / divisor;
  const magnitude = result < 0n ? -result : result;
  if (magnitude >= 10n ** BigInt(Math.min(precision - scale, 20) + places))
    return { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' };
  const digits = String(magnitude).padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  const fraction = digits.slice(digits.length - places).replace(/0+$/u, '');
  return {
    base: (result < 0n ? '-' : '') + whole + (fraction ? '.' + fraction : ''),
  };
}

export type CostRefusal = 'UNIT_COST_NOT_EXACT' | 'UNIT_QUANTITY_OUT_OF_RANGE';
export type CostResult =
  { readonly baseCost: string } | { readonly refusal: CostRefusal };

function halfEven(dividend: bigint, divisor: bigint): bigint {
  const negative = dividend < 0n !== divisor < 0n;
  const a = dividend < 0n ? -dividend : dividend;
  const b = divisor < 0n ? -divisor : divisor;
  let quotient = a / b;
  const twice = (a % b) * 2n;
  if (twice > b || (twice === b && quotient % 2n === 1n)) quotient += 1n;
  return negative ? -quotient : quotient;
}

function scaled(units: bigint, scale: number): string {
  const magnitude = units < 0n ? -units : units;
  const digits = String(magnitude).padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(/0+$/u, '');
  return (units < 0n ? '-' : '') + whole + (fraction ? '.' + fraction : '');
}

/**
 * The cost of one stock unit from a price per entered unit. A conversion
 * multiplies the entered quantity by n/d, so the price divides by n/d:
 * one case of 24 at 24.00 is 1.00 each. The result is rounded half-even to
 * the stored cost's scale and accepted only while the line keeps its value:
 * stock quantity x stock cost, rounded half-even to the entered price's
 * scale, must equal entered quantity x entered price at that scale. A
 * three-pack at 10.00 stored at two places (3.33 each, 9.99) refuses
 * instead of losing a cent; at nine places it keeps 10.00.
 */
/** The most minor-unit places any ISO 4217 currency uses. */
const MINOR_UNIT_LIMIT = 4;

export function exactUnitCost(
  enteredPrice: unknown,
  enteredQuantity: string,
  baseQuantity: string,
  numerator: string,
  denominator: string,
  bounds: {
    readonly enteredScale: number;
    readonly precision: number;
    readonly scale: number;
  },
): CostResult {
  const price = parseExact(enteredPrice);
  const entered = parseExact(enteredQuantity);
  const base = parseExact(baseQuantity);
  if (
    !price ||
    !entered ||
    !base ||
    !positiveFactor(numerator) ||
    !positiveFactor(denominator) ||
    price.scale > bounds.enteredScale ||
    bounds.scale > 18 ||
    bounds.enteredScale > 18
  )
    return { refusal: 'UNIT_COST_NOT_EXACT' };
  const s = bounds.scale;
  const baseCost = halfEven(
    price.units * BigInt(denominator) * 10n ** BigInt(s),
    10n ** BigInt(price.scale) * BigInt(numerator),
  );
  const magnitude = baseCost < 0n ? -baseCost : baseCost;
  if (magnitude >= 10n ** BigInt(bounds.precision))
    return { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' };
  // The line value is compared at least as finely as any currency's minor
  // unit (four places at most, ISO 4217) that the stock cost can hold, so a
  // coarse entered price field cannot hide a lost cent; an entered price
  // finer still is compared at its own places.
  const p = Math.max(bounds.enteredScale, Math.min(s, MINOR_UNIT_LIMIT));
  const kept = halfEven(
    base.units * baseCost * 10n ** BigInt(p),
    10n ** BigInt(base.scale + s),
  );
  const owed = halfEven(
    entered.units * price.units * 10n ** BigInt(p),
    10n ** BigInt(entered.scale + price.scale),
  );
  if (kept !== owed) return { refusal: 'UNIT_COST_NOT_EXACT' };
  return { baseCost: scaled(baseCost, s) };
}
