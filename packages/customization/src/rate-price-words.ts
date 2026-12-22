import {
  BillingListAssignmentSchema,
  BillingPlansSchema,
  BillingRateTableSchema,
  type AuthoredBillingPlan,
  type BillingRateTable,
} from '../../canonical-model/src/billing.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';
import { planPriceWords } from './booked-record-draft.js';

/**
 * PRICE-FORMS-2: a price in words, pure. One wording for the price forms,
 * their confirmations, the published prices and the stored proposal shown
 * among a record's fields (moved here from RENTAL-FORMS-1's price form).
 */
type Slot = AuthoredBillingPlan['slots'][number];

/** What one slot's amount buys. A plan with other terms is not described by
 * one price: its slot is named by its ID, and the words say there is more. */
export const slotWords = (plan: AuthoredBillingPlan, slot: Slot) =>
  (plan.slots.length === 1 ? planPriceWords(plan) : null) ??
  `for ${slot.id.replace(/[_-]+/gu, ' ')}, with the rule’s other terms`;
export const slotUnit = (slot: Slot) =>
  slot.kind === 'money'
    ? slot.currency
    : slot.kind === 'quantity'
      ? slot.unit
      : '%';

/** The stored decimal, never rounded, with at least the slot's cents. */
const amountText = (value: string, slot: Slot) => {
  if (slot.kind !== 'money') return value;
  const [whole = '0', fraction = ''] = value.split('.');
  return `${whole}.${fraction.padEnd(Math.min(slot.scale, 2), '0')}`;
};
export const priceWords = (
  plan: AuthoredBillingPlan,
  table: Pick<BillingRateTable, 'values'>,
) =>
  plan.slots.map((slot) => {
    const value = amountText(table.values[slot.id] ?? '', slot);
    const amount =
      slot.kind === 'money'
        ? `${slot.currency} ${value}`
        : `${value} ${slotUnit(slot)}`;
    return `${amount} ${slotWords(plan, slot)}`;
  });

/** The calendar day an instant falls on in the plan's zone. */
export const dayIn = (instant: string, zone: string) => {
  const at = Date.parse(instant);
  return new Date(at + zoneOffsetSeconds(zone, at) * 1000)
    .toISOString()
    .slice(0, 10);
};
/** An end is stored as the first instant after the last day. */
export const lastDayIn = (end: string, zone: string) =>
  dayIn(new Date(Date.parse(end) - 1).toISOString(), zone);

const proposalPlans = new WeakMap<
  object,
  ReadonlyMap<string, AuthoredBillingPlan>
>();
/** The fields that hold a price rule's stored proposal, with their rule. */
export function priceProposalFields(
  surfacePayload: unknown,
): ReadonlyMap<string, AuthoredBillingPlan> {
  if (
    !surfacePayload ||
    typeof surfacePayload !== 'object' ||
    !('billingPlans' in surfacePayload)
  )
    return new Map();
  let fields = proposalPlans.get(surfacePayload);
  if (!fields) {
    fields = new Map(
      BillingPlansSchema.parse(surfacePayload.billingPlans).flatMap((plan) =>
        plan.bindings?.agreedInterval
          ? [[plan.bindings.termsFieldId, plan] as const]
          : [],
      ),
    );
    proposalPlans.set(surfacePayload, fields);
  }
  return fields;
}

/**
 * The text stored in a proposal field, in words. It is what somebody last
 * entered on this record, published or not, and the words say so.
 */
export function priceProposalWords(
  plan: AuthoredBillingPlan,
  text: string,
): string {
  const zone = plan.bindings?.agreedInterval?.zone;
  const unreadable = 'Text that is not a price for this rule.';
  if (!zone) return unreadable;
  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return unreadable;
  }
  const span = (row: {
    effectiveFrom: string;
    effectiveEnd?: string | undefined;
  }) =>
    `from ${dayIn(row.effectiveFrom, zone)}${row.effectiveEnd ? ` until ${lastDayIn(row.effectiveEnd, zone)}` : ''}`;
  const seen = 'Published prices are under Show prices.';
  const given = BillingListAssignmentSchema.safeParse(stored);
  if (given.success)
    return `Last entered here: price list ${given.data.listId} for one customer, ${span(given.data)}. ${seen}`;
  const table = BillingRateTableSchema.safeParse(stored);
  if (
    !table.success ||
    table.data.currency !== plan.currency ||
    plan.slots.some((slot) => table.data.values[slot.id] === undefined)
  )
    return unreadable;
  const { selector } = table.data;
  const whom =
    selector.kind === 'base'
      ? 'everyone'
      : selector.kind === 'customer'
        ? 'one customer'
        : `price list ${selector.listId}`;
  return `Last entered here: ${priceWords(plan, table.data).join(', ')} for ${whom}, ${span(table.data)}. ${seen}`;
}
