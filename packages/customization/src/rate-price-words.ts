import {
  BillingListAssignmentSchema,
  BillingPlansSchema,
  BillingRateTableSchema,
  type AuthoredBillingPlan,
  type BillingRateTable,
} from '../../canonical-model/src/billing.js';
import {
  selectTable,
  type ListAssignment,
} from '../../canonical-model/src/billing-selection.js';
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

export type PublishedPrice = BillingRateTable & { publishedAt: string };
/** What can apply to one customer: the rows the quote reads for them. */
export interface CustomerTerms {
  readonly plan: AuthoredBillingPlan;
  readonly zone: string;
  readonly customerId: string;
  readonly tables: readonly PublishedPrice[];
  readonly given: readonly ListAssignment[];
  /** A list about to be given whose prices this person cannot see yet. */
  readonly unseen?: string;
}
const LATEST = Number.MAX_SAFE_INTEGER;
/** Every change is said up to this many; the page's table has them all. */
const CHANGES_SAID = 5;

const select = (terms: CustomerTerms, at: number) => {
  try {
    return selectTable(terms.tables, terms.customerId, terms.given, at, LATEST)
      .table;
  } catch (error) {
    return (error as Error).message === 'Ambiguous rate table selection'
      ? 'equal'
      : 'none';
  }
};
/** Whether a list is in force for the customer at one instant. */
const holds = (terms: CustomerTerms, listId: string, at: number) => {
  const [latest] = terms.given
    .filter(
      (row) => row.listId === listId && Date.parse(row.effectiveFrom) <= at,
    )
    .sort(laterFirst);
  return (
    !!latest && (!latest.effectiveEnd || at < Date.parse(latest.effectiveEnd))
  );
};
const laterFirst = (
  x: { effectiveFrom: string; publishedAt: string },
  y: { effectiveFrom: string; publishedAt: string },
) =>
  Date.parse(y.effectiveFrom) - Date.parse(x.effectiveFrom) ||
  Date.parse(y.publishedAt) - Date.parse(x.publishedAt);

function priceAt(terms: CustomerTerms, at: number): string {
  const best = select(terms, at);
  if (best === 'equal')
    return 'two prices of equal standing, so nothing can be charged until a new one follows them';
  const kind = best === 'none' ? 'none' : best.selector.kind;
  const plain = best === 'none' ? '' : priceWords(terms.plan, best).join(', ');
  if (kind === 'customer')
    return `${plain}, because a price of their own comes before any price list and before the price for everyone`;
  const otherwise =
    best === 'none'
      ? 'no price, so nothing can be charged'
      : best.selector.kind === 'priceList'
        ? `${plain}, because they have no price of their own on that day and price list ${best.selector.listId} is the last list given to them that has a price`
        : `${plain}, because they have no price of their own and no price list with a price on that day, so the price for everyone applies`;
  return terms.unseen !== undefined && holds(terms, terms.unseen, at)
    ? `the price on price list ${terms.unseen} if it has one for this rule; if it has none, ${plain || 'nothing can be charged'}`
    : otherwise;
}

/**
 * PRICE-FORMS-2: which price a customer is charged for a period that starts
 * at one instant, why, and what each later change makes of it. The engine's
 * own selection decides every instant; this only words it. The later changes
 * are where the money is: a price with a last day does not give way to the
 * one before it, and a later price takes over on its own day.
 */
export function customerPriceWords(terms: CustomerTerms, at: number): string {
  const { zone } = terms;
  const day = (instant: number) => dayIn(new Date(instant).toISOString(), zone);
  let last = priceAt(terms, at);
  const later: string[] = [];
  for (const instant of changesAfter([...terms.tables, ...terms.given], at)) {
    const next = priceAt(terms, instant);
    if (next === last) continue;
    last = next;
    later.push(`From ${day(instant)}: ${next}.`);
  }
  return [
    `For a period that starts on ${day(at)}, this customer’s price is ${priceAt(terms, at)}.`,
    ...later.slice(0, CHANGES_SAID),
    ...(later.length > CHANGES_SAID
      ? ['More changes follow; the table on the record’s page has them all.']
      : []),
  ].join(' ');
}

/** The same for one list alone, for every customer it is given to. */
export function listPriceWords(
  terms: CustomerTerms,
  listId: string,
  at: number,
): string {
  const { plan, zone } = terms;
  const rows = terms.tables.filter(
    ({ selector }) =>
      selector.kind === 'priceList' && selector.listId === listId,
  );
  const list = {
    ...terms,
    tables: rows,
    given: [
      {
        listId,
        revision: 'list',
        priority: 0,
        effectiveFrom: '1970-01-01T00:00:00.000Z',
        publishedAt: '1970-01-01T00:00:00.000Z',
      },
    ],
  };
  const words = (instant: number) => {
    const best = select(list, instant);
    return typeof best === 'string'
      ? 'no price, so the next price that applies to each customer is charged'
      : priceWords(plan, best).join(', ');
  };
  let last = '';
  const said: string[] = [];
  for (const instant of [at, ...changesAfter(rows, at)]) {
    const next = words(instant);
    if (next === last) continue;
    last = next;
    said.push(`from ${dayIn(new Date(instant).toISOString(), zone)} ${next}`);
  }
  return `On price list ${listId}: ${said.slice(0, CHANGES_SAID).join('; ')}.`;
}

/** Every instant after `at` at which some row starts or ends, in order. */
const changesAfter = (
  rows: readonly {
    effectiveFrom: string;
    effectiveEnd?: string | undefined;
  }[],
  at: number,
) =>
  [
    ...new Set(
      rows.flatMap((row) =>
        [row.effectiveFrom, row.effectiveEnd].flatMap((value) =>
          value && Date.parse(value) > at ? [Date.parse(value)] : [],
        ),
      ),
    ),
  ].sort((x, y) => x - y);

/**
 * The days an entry is really in force among its own series, newest first: a
 * later entry replaces it for good, whether or not that one has a last day.
 */
export function entriesInForce<
  T extends {
    effectiveFrom: string;
    effectiveEnd?: string | undefined;
    publishedAt: string;
  },
>(
  rows: readonly T[],
  seriesOf: (row: T) => string,
  zone: string,
): readonly {
  readonly row: T;
  readonly from: string;
  readonly until: string | null;
}[] {
  const sorted = [...rows].sort(laterFirst);
  return sorted.map((row, index) => {
    const next = sorted
      .slice(0, index)
      .reverse()
      .find((other) => seriesOf(other) === seriesOf(row));
    const from = dayIn(row.effectiveFrom, zone);
    if (next && next.effectiveFrom === row.effectiveFrom)
      return { row, from, until: 'Replaced' };
    const ends = [row.effectiveEnd, next?.effectiveFrom].flatMap((value) =>
      value ? [Date.parse(value)] : [],
    );
    return {
      row,
      from,
      until: ends.length
        ? lastDayIn(new Date(Math.min(...ends)).toISOString(), zone)
        : null,
    };
  });
}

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
  /** The record it is stored on, to say whether the customer is its own. */
  record?: {
    readonly values: Readonly<Record<string, unknown>>;
    readonly relationLabels?:
      | Readonly<Record<string, { readonly recordId: string | null }>>
      | undefined;
  },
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
  const source = plan.bindings?.agreedInterval?.customerFieldId;
  const own =
    source === undefined
      ? undefined
      : (record?.relationLabels?.[source]?.recordId ??
        record?.values[source] ??
        undefined);
  const customer = (id: string) =>
    own === undefined
      ? 'one customer'
      : own === id
        ? 'this record’s customer'
        : 'another customer than this record’s';
  const seen = 'Published prices are under Show prices.';
  const given = BillingListAssignmentSchema.safeParse(stored);
  if (given.success)
    return `Last entered here: price list ${given.data.listId} for ${customer(given.data.customerId)}, ${span(given.data)}. ${seen}`;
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
        ? customer(selector.customerId)
        : `price list ${selector.listId}`;
  return `Last entered here: ${priceWords(plan, table.data).join(', ')} for ${whom}, ${span(table.data)}. ${seen}`;
}
