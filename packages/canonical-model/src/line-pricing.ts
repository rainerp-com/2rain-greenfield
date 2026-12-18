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
 * amount off, a negative gross, or a discount larger than the line leaves
 * the value blank, never clamped: the open-item issue then refuses the line
 * by name (`openItem.lineAmountMissing`), so nothing guessed is ever posted.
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

export type PricedOutcome =
  | { readonly kind: 'value'; readonly coefficient: bigint }
  | { readonly kind: 'absent' };

/**
 * Price one line: `gross` is the derivation's exact, unrounded value (null
 * when absent); `read` returns a pricing operand as an exact decimal, null
 * when blank, or throws when it is not a decimal; `checked` is the no-charge
 * field's value. The result is a coefficient at `scale`, rounded once.
 */
export function priceLine(
  gross: Exact | null,
  pricing: LinePricing,
  read: (fieldId: string) => Exact | null,
  checked: (fieldId: string) => boolean,
  scale: number,
): PricedOutcome {
  if (pricing.noChargeFieldId !== undefined && checked(pricing.noChargeFieldId))
    return { kind: 'value', coefficient: 0n };
  if (!gross || gross.coefficient < 0n) return { kind: 'absent' };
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
  if (p.coefficient < 0n || p.coefficient > hundred) return { kind: 'absent' };
  if (off && off.coefficient < 0n) return { kind: 'absent' };
  // gross x (100 - p) / 100, exact: the coefficient at gross.scale + p.scale
  // + 2 (dividing by 100 adds two places and never rounds).
  const netScale = Math.max(gross.scale + p.scale + 2, off?.scale ?? 0);
  let net =
    gross.coefficient *
    (hundred - p.coefficient) *
    10n ** BigInt(netScale - (gross.scale + p.scale + 2));
  if (off) net -= off.coefficient * 10n ** BigInt(netScale - off.scale);
  if (net < 0n) return { kind: 'absent' };
  return {
    kind: 'value',
    coefficient: roundHalfEven({ coefficient: net, scale: netScale }, scale),
  };
}
