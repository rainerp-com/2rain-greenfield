import type {
  AuthoredBillingPlan,
  BillingPeriod,
  BillingRateTable,
} from './billing.js';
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
/** PRICE-KIND-1: which published prices a line was charged at. */
export interface PriceSource {
  readonly componentId: string;
  readonly occurrence: string;
  readonly selector: BillingRateTable['selector'];
  /** The percentage agreed on this record, when its prices were set by one. */
  readonly percentOff?: string;
  /** The time prices the set leaves out, and those the list level supplied. */
  readonly leftOut: readonly BillingPeriod[];
  readonly filled: readonly BillingPeriod[];
}
const scaled = (text: string) => {
  const [whole = '0', part = ''] = text.split('.');
  return { units: BigInt(whole + part), scale: 10n ** BigInt(part.length) };
};
/** One price less a percentage, half up at the price's own scale. */
export function lessPercent(value: string, percent: string, scale: number) {
  const price = scaled(value);
  const off = scaled(percent);
  const unit = 10n ** BigInt(scale);
  const top = price.units * (100n * off.scale - off.units) * unit;
  const bottom = price.scale * 100n * off.scale;
  const n = (2n * top + bottom) / (2n * bottom);
  return scale
    ? `${String(n / unit)}.${String(n % unit).padStart(scale, '0')}`
    : String(n);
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
  /** When it was handed over: the prices found then stay. Prices published
   * since count only when there were none, or on the record itself. */
  readonly frozenAt?: string | undefined;
}

/** The closest price wins: agreed on this record; then the customer's, first a
 * price of their own for this item or its group, then the price list given to
 * them (its price for the group before its price for everything); then the
 * item's own; its group's; and the price for everyone. A plan without
 * `pricedBy` has only `customer`, `priceList` and `base`, in the order they
 * always had. */
const RANKS: Record<Selector['kind'], number> = {
  record: 7,
  customerItem: 6,
  customerGroup: 5,
  customer: 4,
  listGroup: 3,
  priceList: 3,
  item: 2,
  group: 1,
  base: 0,
};

function isFor(s: Selector, customer: string, thing: PricedThing | undefined) {
  switch (s.kind) {
    case 'customer':
      return s.customerId === customer;
    case 'record':
      return s.recordId === thing?.recordId;
    case 'item':
      return s.itemId === thing?.itemId;
    case 'group':
    case 'listGroup':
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
          readonly frozenAt?: string | undefined;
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
  /** The set for everyone, when it filled prices this one leaves out. */
  readonly fill?: Pick<SelectedPrices, 'table'>;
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
 * What a term pin says of the prices it holds. Of a set whose gaps the set for
 * everyone filled it names both, so that a program that knows only one set per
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
  assignment,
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

/** The sets published on one record, the one that holds last first: by the
 * moment they count from, then by when they were published. */
const recordSets = (tables: readonly PublishedTable[]) =>
  tables
    .filter((t) => t.selector.kind === 'record')
    .sort(
      (a, b) =>
        instant(b.effectiveFrom) - instant(a.effectiveFrom) ||
        instant(b.publishedAt) - instant(a.publishedAt),
    );
/** The price agreed on a record at an instant, or null: none was, or it was
 * taken back by then. */
export function agreedOnRecord(
  tables: readonly PublishedTable[],
  at: number,
): PublishedTable | null {
  const head = recordSets(tables).find((t) => instant(t.effectiveFrom) <= at);
  return head && !head.takenBack ? head : null;
}
/** The moments after `opening` from which a price agreed on the record counts,
 * or no longer does. Time before them is billed at what it was billed at. */
export const agreedSince = (
  tables: readonly PublishedTable[],
  thing: PricedThing | undefined,
  opening: number,
  publishedThrough: number,
): readonly number[] =>
  [
    ...new Set(
      recordSets(tables)
        .filter(
          (t) =>
            t.selector.kind === 'record' &&
            t.selector.recordId === thing?.recordId &&
            instant(t.publishedAt) <= publishedThrough &&
            instant(t.effectiveFrom) > opening,
        )
        .map((t) => instant(t.effectiveFrom)),
    ),
  ].sort((a, b) => a - b);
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
  if (thing?.frozenAt !== undefined) {
    const { frozenAt, ...rest } = thing;
    const then = <T extends { publishedAt: string }>(rows: readonly T[]) =>
      rows.filter((row) => instant(row.publishedAt) <= instant(frozenAt));
    const select = (
      from: readonly PublishedTable[],
      given: readonly ListAssignment[],
    ) => selectTable(from, customer, given, opening, publishedThrough, rest);
    try {
      return select(
        [
          ...then(tables.filter((t) => t.selector.kind !== 'record')),
          ...tables.filter((t) => t.selector.kind === 'record'),
        ],
        then(assignments),
      );
    } catch (error) {
      // None was found at the hand-over, so there is nothing to keep.
      if ((error as Error).message !== MISSING) throw error;
      return select(tables, assignments);
    }
  }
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
    if (!isFor(s, customer, thing) || t.takenBack) continue;
    const matches =
      s.kind === 'priceList' || s.kind === 'listGroup'
        ? (assignmentHeads.get(s.listId) ?? []).filter(
            (a) => !a.effectiveEnd || opening < instant(a.effectiveEnd),
          )
        : [null];
    for (const assignment of matches) {
      const rank = RANKS[s.kind];
      const candidate = {
        rank,
        // Of one list its price for the group is closer than its general one.
        priority:
          2 * (assignment?.priority ?? 0) + (s.kind === 'listGroup' ? 1 : 0),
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
  const everyone = tables.filter((t) => t.selector.kind === 'base');
  if (
    !gaps.length ||
    chosen!.table.selector.kind === 'base' ||
    !everyone.length
  )
    return chosen!;
  let table: PublishedTable;
  try {
    ({ table } = selectTable(
      everyone,
      customer,
      [],
      opening,
      publishedThrough,
    ));
  } catch (error) {
    // No price for everyone that day fills nothing; two that tie are refused.
    if ((error as Error).message === MISSING) return chosen!;
    throw error;
  }
  return gaps.some((slot) => table.values[slot] !== undefined)
    ? { ...chosen!, fill: { table } }
    : chosen!;
}
