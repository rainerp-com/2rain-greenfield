import { roundHalfUp } from '../../canonical-model/src/costing/rational.js';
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

/** The most minor-unit places any ISO 4217 currency uses. */
const MINOR_UNIT_LIMIT = 4;

/**
 * The cost of one stock unit from a price per entered unit. A conversion
 * multiplies the entered quantity by n/d, so the price divides by n/d:
 * one case of 24 at 24.00 is 1.00 each. The cost is rounded once to the
 * stored cost's scale, to the nearest (half-even), and is accepted only
 * while the line keeps its value: stock quantity x stock cost must round
 * exactly as entered quantity x entered price does, half-up as the
 * receipt's posting rounds (`freezeReceiptCosts`), at every minor unit from
 * 0 to 4 places that the stock cost can hold and at the entered price's own
 * places. Only when the nearest cost fails that and the other neighbour at
 * the same scale passes is the other neighbour stored (a three-pack at
 * 10.15 keeps 3.383333333333333334, since ...333 x 3 would round to 10.1).
 *
 * The remainder below the stored cost's last place (one case of 12 at
 * 10.00 is 0.833333333333333333 each, 12 x that = 9.999999999999999996)
 * stays in the exact value fact; the receipt's one rounding per document
 * and currency books 10.00, so no cent moves. A stock cost of 2 to 4
 * places compares at its own places, so a price that does not divide
 * evenly refuses there (a three-pack at 10.00 at two places: 9.99).
 */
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
  const exactUnits = price.units * BigInt(denominator) * 10n ** BigInt(s);
  const divisor = 10n ** BigInt(price.scale) * BigInt(numerator);
  const nearest = halfEven(exactUnits, divisor);
  // The line value is compared at least as finely as any currency's minor
  // unit (four places at most, ISO 4217) that the stock cost can hold, so a
  // coarse entered price field cannot hide a lost cent; an entered price
  // finer still is compared at its own places.
  const p = Math.max(bounds.enteredScale, Math.min(s, MINOR_UNIT_LIMIT));
  const owedAt = (place: number) =>
    roundHalfUp({
      n: entered.units * price.units * 10n ** BigInt(place),
      d: 10n ** BigInt(entered.scale + price.scale),
    });
  const keptAt = (cost: bigint, place: number) =>
    roundHalfUp({
      n: base.units * cost * 10n ** BigInt(place),
      d: 10n ** BigInt(base.scale + s),
    });
  // The first place at which stock quantity x cost rounds away from the
  // entered line value, or undefined when it rounds the same at all.
  const apart = (cost: bigint) => {
    for (let place = 0; place <= p; place++)
      if (keptAt(cost, place) !== owedAt(place)) return place;
    return undefined;
  };
  const other =
    nearest * divisor === exactUnits
      ? nearest
      : nearest * divisor < exactUnits
        ? nearest + 1n
        : nearest - 1n;
  const baseCost =
    apart(nearest) === undefined || apart(other) !== undefined
      ? nearest
      : other;
  const magnitude = baseCost < 0n ? -baseCost : baseCost;
  if (magnitude >= 10n ** BigInt(bounds.precision))
    return { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' };
  const place = apart(baseCost) ?? p;
  const kept = keptAt(baseCost, place);
  const owed = owedAt(place);
  if (kept !== owed) return { refusal: 'UNIT_COST_NOT_EXACT' };
  return { baseCost: scaled(baseCost, s) };
}
