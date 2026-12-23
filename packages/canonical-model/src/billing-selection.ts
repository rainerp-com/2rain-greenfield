import type { AuthoredBillingPlan, BillingRateTable } from './billing.js';
import { canonicalizeAndHash } from './canonicalize.js';

/**
 * Which published price applies (ADR-0083): the billing engine's one rule,
 * moved here unchanged by PRICE-FORMS-2 so that a page that says which price
 * applies, and why, asks the rule that charges it.
 */
const MISSING = 'Missing effective rate table';
const digest = (v: unknown) => canonicalizeAndHash(v).contentHash;

export function instant(text: string) {
  if (
    typeof text !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/u.test(text)
  )
    throw new Error('Billing requires UTC instants at millisecond precision');
  const value = Date.parse(text);
  if (
    !Number.isSafeInteger(value) ||
    new Date(value).toISOString() !== text.replace(/(?<!\.\d{3})Z$/u, '.000Z')
  )
    throw new Error('Invalid billing instant');
  return value;
}
export interface ListAssignment {
  publishedAt: string;
  listId: string;
  priority: number;
  effectiveFrom: string;
  effectiveEnd?: string | undefined;
  revision: string;
}
// Effective time orders a selector's versions. Publication time orders
// corrections with the same effective time within the visible snapshot.
function headsAt<T extends { effectiveFrom: string; publishedAt: string }>(
  rows: readonly T[],
  keyFor: (row: T) => string,
  opening: number,
  publishedThrough: number,
) {
  const heads = new Map<string, T[]>();
  for (const row of rows) {
    const effective = instant(row.effectiveFrom),
      published = instant(row.publishedAt);
    if (effective > opening || published > publishedThrough) continue;
    const key = keyFor(row),
      head = heads.get(key);
    const order = head
      ? effective - instant(head[0]!.effectiveFrom) ||
        published - instant(head[0]!.publishedAt)
      : 1;
    if (order > 0) heads.set(key, [row]);
    else if (order === 0) head!.push(row);
  }
  return heads;
}
type PublishedTable = BillingRateTable & { publishedAt: string };
type Selector = BillingRateTable['selector'];

/** PRICE-KIND-1: what a record's own prices may be for, besides its customer.
 * Only a plan with `bindings.pricedBy` has it. */
export interface PricedThing {
  readonly recordId?: string | undefined;
  readonly itemId?: string | undefined;
  readonly groupId?: string | undefined;
  /** The prices a set may leave out and the list level then supplies. */
  readonly fill?: readonly string[] | undefined;
}

/** The closest price wins: agreed on this record, then the customer's for this
 * item or its group, the item's own, its group's, and the list level: the
 * customer's price list, then everyone. A plan without `pricedBy` has only
 * `customer`, `priceList` and `base`, in the order they always had. */
const RANKS: Record<Selector['kind'], number> = {
  record: 7,
  customerItem: 6,
  customerGroup: 5,
  customer: 4,
  item: 3,
  group: 2,
  priceList: 1,
  base: 0,
};
export const isListLevel = (selector: Selector) => RANKS[selector.kind] <= 1;

function isFor(s: Selector, customer: string, thing: PricedThing | undefined) {
  switch (s.kind) {
    case 'customer':
      return s.customerId === customer;
    case 'record':
      return s.recordId === thing?.recordId;
    case 'item':
      return s.itemId === thing?.itemId;
    case 'group':
      return s.groupId === thing?.groupId;
    case 'customerItem':
      return s.customerId === customer && s.itemId === thing?.itemId;
    case 'customerGroup':
      return s.customerId === customer && s.groupId === thing?.groupId;
    default:
      return true;
  }
}

/**
 * The time prices a set of this plan may leave out: only of a plan that says
 * what it prices by, and only prices the engine merely offers (the cheapest
 * combination of whole blocks), which nothing else of the plan names.
 */
export function optionalPriceSlots(plan: {
  readonly bindings?: { readonly pricedBy?: unknown } | undefined;
  readonly components: AuthoredBillingPlan['components'];
}): ReadonlySet<string> {
  const named = new Set<string>();
  if (plan.bindings?.pricedBy === undefined) return named;
  const uses = plan.components.flatMap((c) =>
    c.kind === 'time'
      ? [
          ...Object.values(c.rates),
          ...(c.minimumMoney ? [c.minimumMoney] : []),
          ...(typeof c.cap === 'string' ? [c.cap] : []),
        ]
      : c.kind === 'fixed'
        ? [c.amount]
        : c.kind === 'meter'
          ? [c.overageRate]
          : [c.rate],
  );
  for (const c of plan.components) {
    if (
      c.kind !== 'time' ||
      Object.keys(c.rates).length < 2 ||
      (c.combination && c.combination.rule !== 'bestPrice') ||
      c.partial ||
      c.partialTime === 'prorateShortestTail' ||
      typeof c.cap === 'object' ||
      c.minimumDuration ||
      plan.components.some(
        (m) =>
          m.kind === 'meter' &&
          m.allowanceBasis.kind === 'perBilledPeriod' &&
          m.allowanceBasis.timeComponent === c.id,
      )
    )
      continue;
    for (const slot of Object.values(c.rates))
      if (uses.filter((use) => use === slot).length === 1) named.add(slot);
  }
  return named;
}

/** What the prices of one billed record may be for, from its evidence. */
export function pricedThing(
  plan: Pick<AuthoredBillingPlan, 'components' | 'bindings'>,
  evidence: {
    readonly serviceId: string;
    readonly priced?:
      | {
          readonly itemId?: string | undefined;
          readonly groupId?: string | undefined;
        }
      | undefined;
  },
): PricedThing | undefined {
  const by = plan.bindings?.pricedBy;
  return (
    by && {
      recordId: evidence.serviceId,
      ...evidence.priced,
      ...(by.gaps && { fill: [...optionalPriceSlots(plan)] }),
    }
  );
}

export interface SelectedPrices {
  readonly rank: number;
  readonly priority: number;
  readonly table: PublishedTable;
  readonly assignment: ListAssignment | null;
  /** The list level's set, when it filled prices this one leaves out. */
  readonly fill?: Pick<SelectedPrices, 'table' | 'assignment'>;
}
/** The prices that are charged: the set's own, then those that filled it. */
export const selectedValues = ({
  table,
  fill,
}: Pick<SelectedPrices, 'table' | 'fill'>): Readonly<Record<string, string>> =>
  fill ? { ...fill.table.values, ...table.values } : table.values;

/** A set as its pin digests it: without its publication instant. */
const setDigest = ({ publishedAt, ...body }: PublishedTable) => {
  void publishedAt;
  return digest(body);
};
/**
 * What a term pin says of the prices it holds. Of a set whose gaps the list
 * level filled it names both, so that a program that knows only one set per
 * pin finds none and refuses in words, instead of charging the one alone.
 */
export const FILLED = '+';
export const pinnedSet = ({
  table,
  assignment,
  fill,
}: Pick<SelectedPrices, 'table' | 'assignment' | 'fill'>) => ({
  publishedAt: table.publishedAt,
  tableDigest: fill
    ? digest([setDigest(table), setDigest(fill.table)])
    : setDigest(table),
  version: fill ? table.version + FILLED + fill.table.version : table.version,
  // Only the list level goes by an assignment, and it is never itself filled.
  assignment: fill ? fill.assignment : assignment,
});
/** The sets a pin names, among those still published; null when one is not. */
export function pinnedTables<T extends PublishedTable>(
  tables: readonly T[],
  version: string,
): { readonly table: T; readonly fill?: T } | null {
  const of = (name: string) => tables.find((t) => t.version === name);
  const whole = of(version);
  if (whole) return { table: whole };
  const [own = '', list, ...more] = version.split(FILLED);
  const table = of(own),
    fill = list === undefined ? undefined : of(list);
  return table && fill && !more.length ? { table, fill } : null;
}

/** The price agreed on a record now, or null: its newest set, unless that one
 * takes the price back. */
export function agreedOnRecord(
  tables: readonly PublishedTable[],
): PublishedTable | null {
  const [head] = tables
    .filter((t) => t.selector.kind === 'record')
    .sort((a, b) => instant(b.publishedAt) - instant(a.publishedAt));
  return head && !head.effectiveEnd ? head : null;
}
/** Whether a record's price was agreed for another thing than it has now. */
const agreedForAnother = (
  { agreedFor }: PublishedTable,
  thing: PricedThing | undefined,
) =>
  agreedFor !== undefined &&
  ((agreedFor.groupId ?? thing?.groupId) !== undefined
    ? agreedFor.groupId !== thing?.groupId
    : agreedFor.itemId !== thing?.itemId);
export const AGREED_FOR_ANOTHER =
  'The agreed price was for something else than the record has';

export function selectTable(
  tables: readonly PublishedTable[],
  customer: string,
  assignments: readonly ListAssignment[],
  opening: number,
  publishedThrough: number,
  thing?: PricedThing,
): SelectedPrices {
  let best: SelectedPrices[] = [];
  // A successor ends only the series with the identical selector. An ended
  // successor never revives an older override.
  const assignmentHeads = headsAt(
    assignments,
    (a) => a.listId,
    opening,
    publishedThrough,
  );
  const series = headsAt(
    tables,
    (t) => digest(t.selector),
    opening,
    publishedThrough,
  );
  for (const t of [...series.values()].flat()) {
    if (t.effectiveEnd && instant(t.effectiveEnd) <= opening) continue;
    const s = t.selector;
    if (!isFor(s, customer, thing)) continue;
    const matches =
      s.kind === 'priceList'
        ? (assignmentHeads.get(s.listId) ?? []).filter(
            (a) => !a.effectiveEnd || opening < instant(a.effectiveEnd),
          )
        : [null];
    for (const assignment of matches) {
      const rank = RANKS[s.kind];
      const candidate = {
        rank,
        priority: assignment?.priority ?? 0,
        table: t,
        assignment,
      };
      const first = best[0];
      if (
        !first ||
        rank > first.rank ||
        (rank === first.rank && candidate.priority > first.priority)
      )
        best = [candidate];
      else if (rank === first.rank && candidate.priority === first.priority)
        best.push(candidate);
    }
  }
  if (best.length !== 1)
    throw new Error(best.length ? 'Ambiguous rate table selection' : MISSING);
  const [chosen] = best;
  // Never another price instead: the person agrees it again, or takes it back.
  if (agreedForAnother(chosen!.table, thing))
    throw new Error(AGREED_FOR_ANOTHER);
  const gaps = (thing?.fill ?? []).filter(
    (slot) => chosen!.table.values[slot] === undefined,
  );
  const list = tables.filter((t) => isListLevel(t.selector));
  if (!gaps.length || isListLevel(chosen!.table.selector) || !list.length)
    return chosen!;
  let fill: SelectedPrices;
  try {
    fill = selectTable(list, customer, assignments, opening, publishedThrough);
  } catch (error) {
    // No list price that day fills nothing; two that tie are still refused.
    if ((error as Error).message === MISSING) return chosen!;
    throw error;
  }
  return gaps.some((slot) => fill.table.values[slot] !== undefined)
    ? {
        ...chosen!,
        fill: { table: fill.table, assignment: fill.assignment },
      }
    : chosen!;
}
