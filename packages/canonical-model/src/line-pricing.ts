import { CURRENCY_MINOR_UNITS_V0 } from './constants.js';
import { STORED_CURRENCY_CODES } from './logical-field.js';

/**
 * BILLING-RULES-REDO-1: pricing rules on a priced line, as an optional
 * `pricing` member of a stored derived money value (`derivedDecimals`). The
 * derivation's own expression is the line's gross (a list amount, or
 * quantity x unit price); the rules then apply, in this order:
 *
 * 1. No charge: a yes/no field of the line; ticked, the value is 0.
 * 2. Percent off: a plain-number field of the line, 0 to 100 (blank is 0).
 * 3. Amount off: a money field of the line in the same currency (blank is 0).
 *
 * The result is computed exactly from the UNROUNDED gross and rounded ONCE,
 * half to even, to the value's scale, which the binder requires to be the
 * document currency's minor unit. A percent outside 0..100, a negative
 * amount off, or a discount larger than the line refuses the line write
 * with a plain reason (`MODULE_DERIVED_PRICING_INVALID`), on every document,
 * never clamped. A negative gross (a credit line) keeps its sign. A gross
 * that divides is carried as an exact ratio, so it is rounded once.
 *
 * The value is stored on the line like every derived value, recomputed only
 * when the line is written and one of its inputs changed. The open-item core
 * freezes a document's lines at issue (the draft-only header guard), and
 * issue and posting read the STORED line amounts, so what posts is exactly
 * what was stored and a later rule change never rewrites a posted document.
 *
 * Operation catalog reader 127: a runtime below it would refuse (or worse,
 * ignore) the `pricing` member and the half-even rounding in a line's
 * `derivedFields`, so a release declaring any pricing takes this rung.
 */
export const LINE_PRICING_OPERATION_READER = 127;

/** The rounding a priced line uses (and only a priced line). */
export const LINE_PRICING_ROUNDING = 'halfEven' as const;

/** The largest percent scale a percent-off field may declare. */
export const MAXIMUM_PERCENT_SCALE = 6;

export interface LinePricing {
  readonly noChargeFieldId?: string | undefined;
  readonly percentOffFieldId?: string | undefined;
  readonly amountOffFieldId?: string | undefined;
}

const PRICING_KEYS = [
  'amountOffFieldId',
  'noChargeFieldId',
  'percentOffFieldId',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The package declares a priced line anywhere. */
export function declaresLinePricing(revision: unknown): boolean {
  return (
    isRecord(revision) &&
    Array.isArray(revision.derivedDecimals) &&
    (revision.derivedDecimals as unknown[]).some(
      (declaration) =>
        isRecord(declaration) && declaration.pricing !== undefined,
    )
  );
}

/**
 * Fix lane: the line types whose amounts a pricing rule computes. A supplier
 * that writes line amounts directly (a bill generation, a billing plan's
 * drafts) never runs the rules, so it refuses such a line type by name
 * (`PRICED_LINES_NOT_SUPPLIED`) instead of storing an unpriced amount.
 */
export function pricedLineEntities(revision: unknown): ReadonlySet<string> {
  const out = new Set<string>();
  if (isRecord(revision) && Array.isArray(revision.derivedDecimals))
    for (const declaration of revision.derivedDecimals as unknown[])
      if (
        isRecord(declaration) &&
        declaration.pricing !== undefined &&
        typeof declaration.entityId === 'string'
      )
        out.add(declaration.entityId);
  return out;
}

export const PRICED_LINES_NOT_SUPPLIED =
  'Its lines are priced by pricing rules, which a supplied line would skip; choose a document type whose line amount is entered.';

/** The field IDs a pricing member reads, in a stable order. */
export function pricingFieldIds(pricing: LinePricing): readonly string[] {
  return PRICING_KEYS.map((key) => pricing[key]).filter(
    (id): id is string => typeof id === 'string',
  );
}

/**
 * A pinned pricing member read exactly: at least one rule, known keys only,
 * three distinct field IDs. `null` when malformed.
 */
export function parseLinePricing(
  value: unknown,
  isId: (id: unknown) => boolean,
): LinePricing | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  if (
    keys.length === 0 ||
    keys.some((key) => !(PRICING_KEYS as readonly string[]).includes(key)) ||
    keys.some((key) => !isId(value[key]))
  )
    return null;
  const ids = keys.map((key) => String(value[key]));
  if (new Set(ids).size !== ids.length) return null;
  return Object.freeze(
    Object.fromEntries(keys.sort().map((key) => [key, String(value[key])])),
  ) as LinePricing;
}

/**
 * The minor unit of the currency a money value reads (its binding, as
 * `currencyBindingOf` spells it), or null when it has none: a fixed currency
 * has its registered minor unit; every stored currency code has two.
 */
export function bindingMinorUnit(binding: string | null): number | null {
  if (binding === null) return null;
  if (binding.startsWith('fixed:')) {
    const code = binding.slice('fixed:'.length);
    return Object.hasOwn(CURRENCY_MINOR_UNITS_V0, code)
      ? CURRENCY_MINOR_UNITS_V0[code as keyof typeof CURRENCY_MINOR_UNITS_V0]
      : null;
  }
  if (binding.startsWith('stored:')) {
    const units = new Set(
      STORED_CURRENCY_CODES.map((code) => STORED_MINOR_UNITS[code]),
    );
    return units.size === 1 ? [...units][0]! : null;
  }
  return null;
}

/** Every code a stored currency field allows, with its minor unit. */
export const STORED_MINOR_UNITS: Readonly<
  Record<(typeof STORED_CURRENCY_CODES)[number], number>
> = Object.freeze({ CAD: 2, USD: 2, EUR: 2 });

interface Exact {
  readonly coefficient: bigint;
  readonly scale: number;
}

/**
 * Half to even, to `scale`: `0.125` -> `0.12`, `0.135` -> `0.14`,
 * `-0.125` -> `-0.12`. The result is a coefficient AT the target scale.
 */
export function roundHalfEven(value: Exact, scale: number): bigint {
  if (value.scale <= scale)
    return value.coefficient * 10n ** BigInt(scale - value.scale);
  const divisor = 10n ** BigInt(value.scale - scale);
  const negative = value.coefficient < 0n;
  const magnitude = negative ? -value.coefficient : value.coefficient;
  let quotient = magnitude / divisor;
  const twice = (magnitude % divisor) * 2n;
  if (twice > divisor || (twice === divisor && quotient % 2n === 1n))
    quotient += 1n;
  return negative ? -quotient : quotient;
}

/**
 * Fix lane: an exact rational `numerator / denominator` (denominator > 0).
 * A priced gross that divides is carried this way, never rounded first, so
 * the line is rounded exactly once (`100.05 / 2` at 50% off is `25.0125`,
 * stored as `25.01`, never `25.02` from a pre-rounded `50.03`).
 */
export interface Ratio {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const ratioOf = (value: Exact | Ratio): Ratio =>
  'numerator' in value
    ? value
    : { numerator: value.coefficient, denominator: 10n ** BigInt(value.scale) };

/** Half to even, `value` at `scale` digits: a coefficient at that scale. */
export function roundRatioHalfEven(value: Ratio, scale: number): bigint {
  const n = value.numerator * 10n ** BigInt(scale);
  const d = value.denominator;
  const negative = n < 0n !== d < 0n;
  const magnitude = n < 0n ? -n : n;
  const divisor = d < 0n ? -d : d;
  let quotient = magnitude / divisor;
  const twice = (magnitude % divisor) * 2n;
  if (twice > divisor || (twice === divisor && quotient % 2n === 1n))
    quotient += 1n;
  return negative ? -quotient : quotient;
}

/** Fix lane: why a priced line's rule inputs cannot price it, in a sentence. */
export const PRICING_INVALID = Object.freeze({
  percent: 'Percent off is a number from 0 to 100.',
  amountOff: 'Amount off cannot be negative.',
  larger: 'The discount is larger than the line amount.',
});

export type PricedOutcome =
  | { readonly kind: 'value'; readonly coefficient: bigint }
  | { readonly kind: 'absent' }
  /** A rule input no price can come from: the write is refused by name. */
  | { readonly kind: 'invalid'; readonly reason: string };

/**
 * Price one line: `gross` is the derivation's exact, unrounded value (an
 * exact decimal, or a ratio when it divides; null when absent); `read`
 * returns a pricing operand as an exact decimal, null when blank, or throws
 * when it is not a decimal; `checked` is the no-charge field's value. The
 * result is a coefficient at `scale`, rounded once, half to even.
 *
 * A negative gross (a credit line) keeps its sign: the discounts reduce its
 * size (`-10` at 10% off less 1 is `-8`) and the rounding is symmetric. A
 * percent outside 0..100, a negative amount off, or a discount larger than
 * the line is `invalid` with a plain reason, never clamped.
 */
export function priceLine(
  gross: Exact | Ratio | null,
  pricing: LinePricing,
  read: (fieldId: string) => Exact | null,
  checked: (fieldId: string) => boolean,
  scale: number,
): PricedOutcome {
  if (pricing.noChargeFieldId !== undefined && checked(pricing.noChargeFieldId))
    return { kind: 'value', coefficient: 0n };
  const percent =
    pricing.percentOffFieldId === undefined
      ? null
      : read(pricing.percentOffFieldId);
  const off =
    pricing.amountOffFieldId === undefined
      ? null
      : read(pricing.amountOffFieldId);
  const p = percent ?? { coefficient: 0n, scale: 0 };
  const hundred = 100n * 10n ** BigInt(p.scale);
  if (p.coefficient < 0n || p.coefficient > hundred)
    return { kind: 'invalid', reason: PRICING_INVALID.percent };
  if (off && off.coefficient < 0n)
    return { kind: 'invalid', reason: PRICING_INVALID.amountOff };
  if (!gross) return { kind: 'absent' };
  const g = ratioOf(gross);
  const negative = g.numerator < 0n !== g.denominator < 0n;
  const gn = g.numerator < 0n ? -g.numerator : g.numerator;
  const gd = g.denominator < 0n ? -g.denominator : g.denominator;
  // |gross| x (100 - p) / 100 - off, exactly, over one denominator:
  // gn (hundred - pc) 10^os - oc gd hundred, over gd hundred 10^os.
  const os = off?.scale ?? 0;
  const denominator = gd * hundred * 10n ** BigInt(os);
  const numerator =
    gn * (hundred - p.coefficient) * 10n ** BigInt(os) -
    (off ? off.coefficient * gd * hundred : 0n);
  if (numerator < 0n)
    return { kind: 'invalid', reason: PRICING_INVALID.larger };
  return {
    kind: 'value',
    coefficient: roundRatioHalfEven(
      { numerator: negative ? -numerator : numerator, denominator },
      scale,
    ),
  };
}
