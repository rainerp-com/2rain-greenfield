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
  lessPercent,
  optionalPriceSlots,
  selectTable,
  type ListAssignment,
} from '../../../canonical-model/src/billing-selection.js';
import { decimal, integer } from './fraction.js';
import { capValue } from './cover.js';

export { selectTable, type ListAssignment };

export const digest = (v: unknown) => canonicalizeAndHash(v).contentHash;

/**
 * CHARGE-FAST-1: plans that can never change again, each with what was worked
 * out of it. A page of charges rates one plan for every record, several times
 * each; its compilation and its fingerprint depend on nothing but the plan.
 * Only a plan frozen through and through is kept, by itself and not by its ID:
 * another release's plan is another object.
 */
const settled = new WeakMap<
  object,
  { compiled?: CompiledRatePlan; pricing?: string }
>();
export interface CompiledRatePlan {
  readonly plan: BillingPlan;
  readonly digest: string;
}
function freezeAll(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  Object.freeze(value);
  Object.values(value).forEach(freezeAll);
}
export function settledPlan<T extends object>(plan: T): T {
  if (!settled.has(plan)) {
    freezeAll(plan);
    settled.set(plan, {});
  }
  return plan;
}
const settledOf = (plan: unknown) =>
  typeof plan === 'object' && plan !== null ? settled.get(plan) : undefined;
const pricingDigest = (plan: BillingPlan): string => {
  const known = settledOf(plan);
  if (!known) return digest(billingPricingPlan(plan));
  return (known.pricing ??= digest(billingPricingPlan(plan)));
};

export function compileRatePlan(input: unknown): CompiledRatePlan {
  const known = settledOf(input);
  if (!known) return compile(input);
  if (!known.compiled) {
    const { plan, digest } = compile(input);
    known.compiled = { plan: settledPlan(plan), digest };
  }
  return known.compiled;
}
function compile(input: unknown): CompiledRatePlan {
  const p = normalizeBillingPlan(BillingPlanSchema.parse(input));
  p.slots.sort((a, b) => (a.id < b.id ? -1 : 1));
  p.components.sort((a, b) => (a.id < b.id ? -1 : 1));
  return { plan: p, digest: pricingDigest(p) };
}
// Validate the whole immutable price version before it can be selected. A
// caller publishing new prices can append this value without editing its predecessor.
export function publishRateTable(plan: BillingPlan, input: unknown) {
  const t = BillingRateTableSchema.parse(input);
  if (t.planDigest !== pricingDigest(plan) || t.currency !== plan.currency)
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
      if (was === undefined || is === undefined) return was !== is;
      // It is off the prices; the rate of a fee stays what it was.
      const agreed =
        slot.kind === 'money' ? lessPercent(was, percentOff, slot.scale) : was;
      return decimal(agreed).compare(decimal(is)) !== 0;
    })
  )
    throw new Error('The agreed percentage does not give these prices');
}
