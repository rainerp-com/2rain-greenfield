import {
  billingPricingPlan,
  normalizeBillingPlan,
} from '../../../canonical-model/src/billing-normalization.js';
import { canonicalizeAndHash } from '../../../canonical-model/src/canonicalize.js';
import {
  BillingPlanSchema,
  BillingRateTableSchema,
  type BillingPlan,
} from '../../../canonical-model/src/billing.js';
import {
  instant,
  selectTable,
  type ListAssignment,
} from '../../../canonical-model/src/billing-selection.js';
import { decimal, integer } from './fraction.js';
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
  if (Object.keys(t.values).length !== plan.slots.length)
    throw new Error('Rate table requires exactly the declared slots');
  for (const slot of plan.slots) {
    const value = t.values[slot.id];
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
  return { table: t, digest: digest(t) };
}
