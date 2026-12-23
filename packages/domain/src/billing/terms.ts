import {
  billingPricingPlan,
  normalizeBillingPlan,
} from '../../../canonical-model/src/billing-normalization.js';
import { canonicalizeAndHash } from '../../../canonical-model/src/canonicalize.js';
import {
  BillingPlanSchema,
  BillingRateTableSchema,
  type BillingPlan,
  type BillingRateTable,
} from '../../../canonical-model/src/billing.js';
import {
  FILLED,
  instant,
  optionalPriceSlots,
  selectTable,
  type ListAssignment,
} from '../../../canonical-model/src/billing-selection.js';
import { decimal, Fraction, integer } from './fraction.js';
import { capValue } from './cover.js';

export { selectTable, type ListAssignment };

export const digest = (v: unknown) => canonicalizeAndHash(v).contentHash;
export function compileRatePlan(input: unknown) {
  const p = normalizeBillingPlan(BillingPlanSchema.parse(input));
  p.slots.sort((a, b) => (a.id < b.id ? -1 : 1));
  p.components.sort((a, b) => (a.id < b.id ? -1 : 1));
  return { plan: p, digest: digest(billingPricingPlan(p)) };
}
// Validate the whole immutable price version before it can be selected. A
// caller publishing new prices can append this value without editing its predecessor.
export function publishRateTable(plan: BillingPlan, input: unknown) {
  const t = BillingRateTableSchema.parse(input);
  if (
    t.planDigest !== digest(billingPricingPlan(plan)) ||
    t.currency !== plan.currency
  )
    throw new Error('Rate table plan version or currency mismatch');
  if (t.effectiveEnd && instant(t.effectiveEnd) <= instant(t.effectiveFrom))
    throw new Error('Empty rate validity');
  instant(t.effectiveFrom);
  selectorFits(plan, t.selector);
  if (
    plan.bindings?.pricedBy
      ? t.version.includes(FILLED)
      : t.agreed || t.agreedFor || t.takenBack
  )
    throw new Error('A set of prices this rule cannot hold');
  if ((t.agreedFor || t.takenBack) && t.selector.kind !== 'record')
    throw new Error('Only a record’s own price is agreed for something');
  const optional = optionalPriceSlots(plan);
  const left = plan.slots.filter(
    (slot) => optional.has(slot.id) && t.values[slot.id] === undefined,
  );
  if (Object.keys(t.values).length !== plan.slots.length - left.length)
    throw new Error('Rate table requires exactly the declared slots');
  for (const c of plan.components)
    if (
      c.kind === 'time' &&
      Object.values(c.rates).every((slot) => t.values[slot] === undefined)
    )
      throw new Error('A set of prices needs at least one price for time');
  for (const slot of plan.slots) {
    const value = t.values[slot.id];
    if (value === undefined && optional.has(slot.id)) continue;
    if (value === undefined || (value.split('.')[1]?.length ?? 0) > slot.scale)
      throw new Error('Missing or unrepresentable price slot ' + slot.id);
    decimal(value);
    // A percentage above 100 would make a discount's net negative. Checked
    // here, the one validator every publish, override and quote shares.
    if (slot.kind === 'percentage' && decimal(value).compare(integer(100)) > 0)
      throw new Error('A percentage above 100 in slot ' + slot.id);
  }
  for (const c of plan.components)
    if (
      c.kind === 'time' &&
      c.minimumMoney &&
      c.cap &&
      decimal(t.values[c.minimumMoney]!).compare(capValue(c, t.values)!) > 0
    )
      throw new Error('Billing minimum exceeds cap');
  if (t.agreed) percentageAgrees(plan, t, t.agreed);
  return { table: t, digest: digest(t) };
}

/** PRICE-KIND-1: a price is for something this plan prices by. */
function selectorFits(
  plan: BillingPlan,
  { kind }: BillingRateTable['selector'],
) {
  const by = plan.bindings?.pricedBy;
  const fits =
    kind === 'base' || kind === 'priceList'
      ? true
      : kind === 'customer'
        ? !by
        : kind === 'record'
          ? !!by
          : kind === 'item' || kind === 'customerItem'
            ? !!by?.item
            : !!by?.group;
  if (!fits)
    throw new Error(
      by && kind === 'customer'
        ? 'A customer’s price under this rule names what it is for'
        : 'This rule has no prices of that kind',
    );
}

/** One price less a percentage, half up at the price's own scale. */
export function lessPercent(value: string, percent: string, scale: number) {
  const kept = integer(100).minus(decimal(percent)).over(integer(100));
  const unit = 10n ** BigInt(scale);
  const exact = decimal(value).times(kept).times(new Fraction(unit));
  const n = (2n * exact.n + exact.d) / (2n * exact.d);
  return scale
    ? `${String(n / unit)}.${String(n % unit).padStart(scale, '0')}`
    : String(n);
}
/** An agreed percentage says exactly what its prices are, or is refused. */
function percentageAgrees(
  plan: BillingPlan,
  t: BillingRateTable,
  { percentOff, before }: NonNullable<BillingRateTable['agreed']>,
) {
  if (
    t.selector.kind !== 'record' ||
    decimal(percentOff).compare(integer(100)) > 0 ||
    Object.keys(before).length !== Object.keys(t.values).length ||
    plan.slots.some((slot) => {
      const was = before[slot.id],
        is = t.values[slot.id];
      return was === undefined || is === undefined
        ? was !== is
        : slot.kind !== 'money' ||
            decimal(lessPercent(was, percentOff, slot.scale)).compare(
              decimal(is),
            ) !== 0;
    })
  )
    throw new Error('The agreed percentage does not give these prices');
}
