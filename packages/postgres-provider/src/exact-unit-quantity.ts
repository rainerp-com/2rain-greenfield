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
