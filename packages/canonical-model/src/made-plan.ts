import {
  BUYING_ORDER_LIST,
  exactDecimal,
  exactUnits,
  proposedQuantity,
} from './buying-orders.js';
import {
  coveredBy,
  dayAfter,
  enoughNeed,
  inSizes,
  NO_SIZES,
  type BeingMade,
  type Coming,
  type EnoughSum,
  type ItemEnough,
  type Sizes,
} from './enough.js';
import { compareCodeUnits } from './diagnostics.js';
import {
  laidOut,
  timeOf,
  type ExpectedPiece,
  type ExpectedTime,
} from './expected-need.js';
import { itemFlowsOf, type ItemFlowRead } from './item-flow.js';
import { STRUCTURE_MAXIMUM_DEPTH, structureBindings } from './structure.js';

/**
 * MADE-PLAN-1: what the open orders of a company still need to be made and
 * bought, through every level of the parts lists. This file is the arithmetic
 * and the declaration's one reader; what is read and written is in
 * `postgres-provider/src/made-plan-read.ts`.
 *
 * Missing = needed for what is made + promised - on hand - on the way - on
 * drafts, never below zero. Only what is missing of a made item is opened into
 * its parts, so stock at every level is taken off once.
 */
export const MADE_PLAN_SURFACE_READER = 232;

/** Fields and links of a record that makes something, and of its lines. */
export interface MadePlanDeclaration {
  /** The demand flow of its lines: the parts it takes. */
  readonly figure: string;
  /** Its link to the item it makes, and how many. */
  readonly makes: string;
  readonly quantity: string;
  readonly name: string;
  /** The day it is to be ready. */
  readonly due?: string | undefined;
  readonly place?: string | undefined;
  /** Its link to a parts list, filled with the one the parts came from. */
  readonly partsList?: string | undefined;
  readonly lineNumber: string;
  readonly description?: string | undefined;
  readonly unit?: string | undefined;
  /** The stage a new one starts in, where its lines are not promised yet: a
   * record there is on the way. One in any other stage the design does not
   * name is not counted, whatever the lifecycle looks like. */
  readonly draft?: string | undefined;
  /** A date of an order whose lines are promised, or of those lines. */
  readonly neededOn?: string | undefined;
}
export interface MadePlan extends MadePlanDeclaration {
  readonly flow: ItemFlowRead;
}
type Json = Readonly<Record<string, unknown>>;

export function madePlanDeclared(
  application: unknown,
): MadePlanDeclaration | null {
  const { surfaces } = (application ?? {}) as { surfaces?: readonly Json[] };
  const list = surfaces?.find((s) =>
    String(s.surfaceId).endsWith(`:surface.${BUYING_ORDER_LIST}`),
  )?.list as { madePlan?: MadePlanDeclaration } | undefined;
  return list?.madePlan ?? null;
}
/** The declaration with its flow; null when the release has none. */
export function madePlanOf(application: unknown): MadePlan | null {
  const declared = madePlanDeclared(application);
  const flow =
    declared &&
    itemFlowsOf(application).find(
      (f) => f.figureId === declared.figure && f.direction === 'demand',
    );
  return declared && flow ? { ...declared, flow } : null;
}
/** The parts lists that say what they make. */
export const makingLists = (application: unknown) =>
  structureBindings(application).filter(
    ({ binding }) => binding.makes !== undefined && binding.item !== undefined,
  );

/** A quantity can have nine places; one that needs more is rounded up. */
const PLACES = 9;

/** One item with the Buying worklist's own figures, in its own unit. */
export interface PlanItem {
  readonly itemId: string;
  readonly name: string;
  readonly usable: string;
  readonly onOrder: string;
  /** Open lines of orders and of records that take it. */
  readonly promised: string;
  /** On draft orders to a supplier. */
  readonly drafted: string;
  readonly leadDays: number | null;
  /** A line that cannot be counted in the item's own unit, in words. */
  readonly uncounted: string | null;
  /** Kept in stock; work and services are not, and are not planned. */
  readonly stocked?: boolean;
  /** BUY-ENOUGH-1: what of `onOrder` comes on a day that is known. */
  readonly comes?: readonly Coming[];
  /** Use and a spare amount count for it; what comes too late then does not. */
  readonly enough?: ItemEnough;
  /** What it is bought or made in. */
  readonly sizes?: Sizes;
  /** Its minimum and level count as well, by what will really be there. */
  readonly level?: ItemLevel;
}
/** The Buying worklist's own rule, over figures that count every unit right. */
export interface ItemLevel {
  readonly minimum: string | null;
  readonly upTo: string | null;
  /** What will be there, but for what is being made. */
  readonly projected: string;
}
/** What brings an item up to its level, once it is at its minimum or orders ask
 * for more than there will be; the worklist lists it at the same point. */
function toLevel(
  { level, stocked, drafted }: PlanItem,
  making: bigint,
): bigint {
  if (!level || stocked === false) return 0n;
  const there = exactUnits(level.projected) + making;
  const due =
    there < 0n ||
    (level.minimum !== null && there <= exactUnits(level.minimum));
  return due
    ? exactUnits(
        proposedQuantity({ ...level, projected: exactDecimal(there), drafted }),
      )
    : 0n;
}
/** What of `promised` is needed on which day; the rest has no day. */
export interface PlanNeed {
  readonly itemId: string;
  readonly quantity: string;
  readonly day: string | null;
  /** A part of a record that makes this item: needed when that starts, its
   * lead time before the day. */
  readonly makes?: string;
  readonly written?: WrittenIn;
}
/** DEMAND-1: the first day of the week or month in which what a record takes was
 * written; null: before those that are looked at; left out: it is written now. */
type WrittenIn = string | null | undefined;
/** A record that makes an item and has not finished. */
export interface PlanMake {
  readonly itemId: string;
  /** How many of it are still to come. */
  readonly left: string;
  readonly draft?: boolean;
  /** What it is called. */
  readonly name?: string;
  readonly day: string | null;
  readonly written?: WrittenIn;
  /** Its own lines count as promised already; or they are these; or it has
   * none yet, and the item's parts list stands for them. */
  readonly parts:
    | 'promised'
    | 'fromList'
    | readonly {
        readonly itemId: string;
        readonly quantity: string;
        /** The line it stands on. */
        readonly line?: string;
        readonly written?: WrittenIn;
      }[];
}
export interface PlanList {
  readonly listId: string;
  readonly name: string;
  /** The item it makes; null when it only stands inside other lists. */
  readonly makes: string | null;
  readonly batch: string | null;
  /** Null when lists have no such mark. */
  readonly isDefault: boolean | null;
  readonly lines: readonly {
    readonly itemId: string | null;
    readonly quantity: string | null;
    /** Another list on the line. */
    readonly childId: string | null;
    /** That list is built inside this one, not taken from the shelf. */
    readonly inside: boolean;
  }[];
}
export interface PlanInput {
  readonly items: readonly PlanItem[];
  readonly needs: readonly PlanNeed[];
  /** DEMAND-1: whole lines, open or finished, of the orders that expected
   * numbers stand for, by the same day as `needs`. They eat up what was
   * expected and are never wanted a second time. */
  readonly real?: readonly PlanNeed[];
  readonly makes: readonly PlanMake[];
  readonly lists: readonly PlanList[];
}
export interface PlanRow {
  readonly itemId: string;
  readonly needed: string;
  readonly promised: string;
  readonly onHand: string;
  /** Ordered, and being made. */
  readonly onTheWay: string;
  readonly drafted: string;
  readonly missing: string;
  /** What is missing, up to the smallest order and whole packs. */
  readonly proposed: string;
  /** How it came about, where a company says what is enough. */
  readonly sum: EnoughSum | null;
  readonly act: 'make' | 'buy';
  /** What its minimum or level asks for, where that is more than the rest. */
  readonly level: string | null;
  /** The first day something that is missing is needed. */
  readonly neededBy: string | null;
  /** The day a record that makes all of it is due: that one, or the first day
   * it can be ready, where some of it is wanted without a day. */
  readonly due: string | null;
  /** The latest day to order or start it. */
  readonly latest: string | null;
  /** Why no latest day is known. */
  readonly noDay: 'noNeed' | 'noLead' | null;
  /** Of what is missing, how much has no day at all. */
  readonly undated: string;
  /** Why nothing is proposed for it. */
  readonly unclear:
    | { readonly kind: 'lists'; readonly names: readonly string[] }
    | { readonly kind: 'unit'; readonly line: string }
    | { readonly kind: 'notStocked' }
    | null;
  /** Its list, and what one of it takes; for a made item. */
  readonly listId: string | null;
}

/** What the plan is worked out from, beside the worklist's own figures. */
export type MadePlanRead =
  | {
      readonly needs: readonly PlanNeed[];
      readonly makes: readonly (PlanMake & {
        readonly recordId: string;
        readonly name: string;
      })[];
      readonly lists: readonly PlanList[];
      /** Items with a line nobody can count, and that line in words. */
      readonly uncounted: ReadonlyMap<string, string>;
      /** What promised lines in another unit are more than the worklist reads. */
      readonly promisedMore: ReadonlyMap<string, string>;
      /** Something the lists are worked out from is hidden from this person: a
       * refusal then says that one is to be corrected, never which or what. */
      readonly unsaid: boolean;
    }
  | 'withheld'
  | { readonly refused: string };

/** One draft that makes something, as a person confirmed it. */
export interface WorkToMake {
  readonly itemId: string;
  readonly name: string;
  readonly quantity: string;
  readonly due: string | null;
  readonly placeId: string | null;
  readonly listId: string;
  readonly parts: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly unit: string;
    readonly quantity: string;
  }[];
}

/** A sentence a person reads instead of a plan that would be wrong. */
export class MadePlanRefusal extends Error {}

export interface Part {
  readonly itemId: string;
  /** Exact: `n / d` of the part for one of the made item. */
  readonly n: bigint;
  readonly d: bigint;
}
/** What thirds leave behind the eighteenth place is no quantity: three thirds
 * are one, on whatever days they fall. */
const settled = (units: bigint) => {
  const step = 10n ** 12n;
  return ((units + step / 2n) / step) * step;
};
const gcd = (a: bigint, b: bigint): bigint => {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
};
/** Rounded up to `places`, in units as `exactUnits` counts. */
function up(n: bigint, d: bigint, places = PLACES): bigint {
  const step = 10n ** BigInt(30 - places) * d;
  return ((n + step - 1n) / step) * 10n ** BigInt(30 - places);
}

/** The parts of one list, every list built inside it opened, summed by item.
 * SETS-1: `opened` names the list an item is opened by as well, at any level;
 * the plan opens none, for there a made item is made first. */
export function partsOfList(
  lists: ReadonlyMap<string, PlanList>,
  listId: string,
  opened: (itemId: string) => string | null = () => null,
): Part[] {
  const parts = new Map<string, Part>();
  const walk = (
    id: string,
    n: bigint,
    d: bigint,
    path: readonly PlanList[],
  ) => {
    const list = lists.get(id);
    if (!list)
      throw new MadePlanRefusal(
        `“${path.at(-1)?.name ?? 'A parts list'}” names a list that is archived or cannot be read. Restore it, or change that line.`,
      );
    const names = [...path, list].map((l) => l.name).join(' → ');
    if (path.some((l) => l.listId === id))
      throw new MadePlanRefusal(`A parts list contains itself: ${names}.`);
    if (path.length >= STRUCTURE_MAXIMUM_DEPTH)
      throw new MadePlanRefusal(
        `Parts lists stand more than ${String(STRUCTURE_MAXIMUM_DEPTH)} levels inside each other: ${names}.`,
      );
    const batch = exactUnits(list.batch ?? '1');
    if (batch <= 0n)
      throw new MadePlanRefusal(
        `“${list.name}” does not say how many it makes. Fill in a number above zero.`,
      );
    for (const line of list.lines) {
      if (line.itemId === null && line.childId === null) continue;
      if (line.quantity === null || exactUnits(line.quantity) < 0n)
        throw new MadePlanRefusal(
          `A line of “${list.name}” has no quantity, or one below zero. Correct it first.`,
        );
      let [top, bottom] = [n * exactUnits(line.quantity), d * batch];
      const common = gcd(top, bottom) || 1n;
      [top, bottom] = [top / common, bottom / common];
      if (line.childId !== null && line.inside) {
        walk(line.childId, top, bottom, [...path, list]);
        continue;
      }
      const itemId = line.itemId ?? lists.get(line.childId!)?.makes ?? null;
      if (itemId === null)
        throw new MadePlanRefusal(
          `A line of “${list.name}” names a list that does not say which item it makes. Say it there, or build that list inside.`,
        );
      const own = opened(itemId);
      if (own !== null) {
        walk(own, top, bottom, [...path, list]);
        continue;
      }
      const known = parts.get(itemId);
      parts.set(
        itemId,
        known
          ? {
              itemId,
              n: known.n * bottom + top * known.d,
              d: known.d * bottom,
            }
          : { itemId, n: top, d: bottom },
      );
    }
  };
  walk(listId, 1n, 1n, []);
  return [...parts.values()].filter((p) => p.n > 0n);
}

/** What `quantity` made by this list takes, each part rounded up once. */
export function partsFor(
  lists: readonly PlanList[],
  listId: string,
  quantity: string,
  places = PLACES,
): { readonly itemId: string; readonly quantity: string }[] {
  const byId = new Map(lists.map((l) => [l.listId, l]));
  return partsOfList(byId, listId).map(({ itemId, n, d }) => ({
    itemId,
    quantity: exactDecimal(up(exactUnits(quantity) * n, d, places)),
  }));
}

/** A quantity rounded up to what its field can hold. */
export const roundedUp = (quantity: string, places: number): string =>
  exactDecimal(up(exactUnits(quantity), 1n, Math.min(places, PLACES)));

const before = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
/** The earliest day first, and what has none last. */
const byDay = (a: { day: string | null }, b: { day: string | null }) =>
  a.day === b.day
    ? 0
    : a.day === null
      ? 1
      : b.day === null
        ? -1
        : compareCodeUnits(a.day, b.day);

/** The list that makes an item: the one marked, else the only one. */
export function listOf(lists: readonly PlanList[], itemId: string) {
  const all = lists.filter((l) => l.makes === itemId);
  const marked = all.filter((l) => l.isDefault === true);
  const chosen = marked.length ? marked : all;
  return chosen.length > 1
    ? { names: chosen.map((l) => l.name).sort() }
    : (chosen[0] ?? null);
}

/** Every item the open orders need or have, the made ones before their parts. */
export function planMade(input: PlanInput): PlanRow[] {
  const items = new Map(input.items.map((i) => [i.itemId, i]));
  const lists = new Map(input.lists.map((l) => [l.listId, l]));
  const made = new Map<string, ReturnType<typeof listOf>>();
  const parts = new Map<string, readonly Part[]>();
  /** What something needs of an item beside what is promised of it. */
  const needed = new Map<string, Map<string, Wanted>>();
  const need = (
    itemId: string,
    quantity: bigint,
    day: string | null,
    { ahead = false, written }: Pick<Wanted, 'ahead' | 'written'> = {},
  ) => {
    // One sum for each day: a part can stand in thousands of things.
    const days = needed.get(itemId) ?? new Map<string, Wanted>();
    needed.set(itemId, days);
    const key = `${day ?? ''}${ahead ? ' ahead' : ''} ${String(written)}`;
    days.set(key, {
      quantity: (days.get(key)?.quantity ?? 0n) + quantity,
      day,
      ...(ahead && { ahead }),
      written,
    });
  };
  const nameOf = (id: string) => items.get(id)?.name ?? 'An item';

  // Parents before their parts: only then is all that is needed of a part known.
  const order: string[] = [];
  const state = new Map<string, 'open' | 'done'>();
  const visit = (itemId: string, path: readonly string[]) => {
    if (state.get(itemId) === 'done') return;
    if (state.get(itemId) === 'open')
      throw new MadePlanRefusal(
        `What is made needs itself: ${[...path.slice(path.indexOf(itemId)), itemId].map(nameOf).join(' → ')}. Correct one of these parts lists.`,
      );
    if (!items.has(itemId))
      throw new MadePlanRefusal(
        `A parts list${path.length ? ` of ${nameOf(path.at(-1)!)}` : ''} names an item that is archived or cannot be read. Restore it, or change that line.`,
      );
    state.set(itemId, 'open');
    const list = listOf(input.lists, itemId);
    made.set(itemId, list);
    const own = list && 'listId' in list ? partsOfList(lists, list.listId) : [];
    parts.set(itemId, own);
    for (const part of own) visit(part.itemId, [...path, itemId]);
    state.set(itemId, 'done');
    order.unshift(itemId);
  };
  const makes = Map.groupBy(input.makes, (m) => m.itemId);
  const needOf = (item: PlanItem) =>
    item.enough ? enoughNeed(item.enough, item.leadDays) : null;
  const dated = Map.groupBy(input.needs, (n) => n.itemId);
  const reals = Map.groupBy(input.real ?? [], (n) => n.itemId);
  for (const one of input.items)
    if (
      exactUnits(one.promised) !== 0n ||
      exactUnits(one.usable) < 0n ||
      makes.has(one.itemId) ||
      toLevel(one, 0n) > 0n ||
      (one.enough &&
        (needOf(one)!.used > 0n ||
          needOf(one)!.spare > 0n ||
          one.enough.expected?.times.some((t) => exactUnits(t.likely) > 0n)))
    )
      visit(one.itemId, []);
  for (const make of input.makes)
    if (typeof make.parts !== 'string')
      for (const part of make.parts) visit(part.itemId, [make.itemId]);

  const start = (item: PlanItem, day: string | null) =>
    day === null || item.leadDays === null ? null : before(day, item.leadDays);
  const dayOf = (one: PlanNeed) => {
    if (one.makes === undefined) return one.day;
    const made = items.get(one.makes);
    return made ? start(made, one.day) : null;
  };
  // Drafts to make something need their parts now; so does an open one that
  // nobody gave any lines.
  const waiting = new Map<string, PlanMake[]>();
  for (const make of input.makes) {
    const item = items.get(make.itemId);
    if (!item || make.parts === 'promised') continue;
    waiting.set(make.itemId, [...(waiting.get(make.itemId) ?? []), make]);
  }

  // `order` puts every item before its parts when read from the front, except
  // where a draft's own lines name something its list does not.
  const rows: PlanRow[] = [];
  const extra = new Map<string, Set<string>>();
  for (const [itemId, drafts] of waiting)
    for (const draft of drafts)
      if (typeof draft.parts !== 'string')
        for (const part of draft.parts)
          extra.set(itemId, (extra.get(itemId) ?? new Set()).add(part.itemId));
  /** The longest way from ordering the last part to having the item, in days:
   * so far ahead what is expected of it has to be known for its parts. */
  const chains = new Map<string, number>();
  const chainOf = (itemId: string): number => {
    const known = chains.get(itemId);
    if (known !== undefined) return known;
    const below = (parts.get(itemId) ?? []).map((p) => chainOf(p.itemId));
    const chain = (items.get(itemId)!.leadDays ?? 0) + Math.max(0, ...below);
    chains.set(itemId, chain);
    return chain;
  };
  /** What stands below an item without delivery days: how far ahead its parts
   * must be looked at is then not known. */
  const noLeadBelow = (itemId: string): readonly string[] => {
    const found = new Set<string>();
    const seen = new Set<string>();
    const walk = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (items.get(id)!.leadDays === null) found.add(nameOf(id));
      for (const part of parts.get(id) ?? []) walk(part.itemId);
    };
    walk(itemId);
    return [...found];
  };
  /** The numbers end before the last day that is looked at. */
  const endOf = (times: readonly LikelyTime[], last: string) => {
    const end = times.at(-1)?.time.to;
    return end !== undefined && end <= last ? { ends: end } : {};
  };
  for (const itemId of sorted(order, parts, extra, nameOf)) {
    const item = items.get(itemId)!;
    const list = made.get(itemId) ?? null;
    const own = parts.get(itemId) ?? [];
    const enough = needOf(item);
    const making = (makes.get(itemId) ?? []).reduce(
      (sum, m) => sum + exactUnits(m.left),
      0n,
    );
    for (const draft of waiting.get(itemId) ?? []) {
      const day = start(item, draft.day);
      if (typeof draft.parts === 'string')
        for (const part of own)
          need(part.itemId, up(exactUnits(draft.left) * part.n, part.d), day, {
            written: draft.written,
          });
      else
        for (const part of draft.parts)
          need(part.itemId, exactUnits(part.quantity), day, {
            written: part.written,
          });
    }
    const every = [...(needed.get(itemId)?.values() ?? [])];
    const promised = exactUnits(item.promised);
    // DEMAND-1: of what is made of it for later, only that much is wanted now as
    // its own delivery time allows.
    const today = item.enough?.today ?? null;
    const reach = enough?.by ?? today;
    const inside = every.filter(
      (one) =>
        !one.ahead || (reach !== null && one.day !== null && one.day <= reach),
    );
    // The days of what is promised; what no line dated has none.
    let open = promised > 0n ? promised : 0n;
    const neededTotal = settled(
      inside.reduce((sum, n) => sum + n.quantity, 0n),
    );
    const wanted = inside.map(({ quantity, day }) => ({ quantity, day }));
    const expects = item.enough?.expected;
    /** What a record takes uses up the number of the week or month it should
     * begin in. Where that is over, or no day is known, only the one it was
     * written in, a draft like an open one: it never uses up each new week. */
    const eatenOn = (
      quantity: bigint,
      day: string | null,
      written: WrittenIn,
    ) =>
      day !== null && day >= timeOf(today!, expects!.every)
        ? [{ quantity, day }]
        : written === null
          ? []
          : [{ quantity, day: written ?? null }];
    /** What eats up the expected numbers; needs of made parts only where those
     * stand for everything that goes out. */
    const real = !expects
      ? []
      : [
          ...(reals.get(itemId) ?? []).flatMap((one) =>
            one.makes === undefined
              ? [{ quantity: exactUnits(one.quantity), day: one.day }]
              : eatenOn(exactUnits(one.quantity), dayOf(one), one.written),
          ),
          ...(expects.everything
            ? every.flatMap(({ quantity, day, written }) =>
                eatenOn(quantity, day, written),
              )
            : []),
        ];
    for (const one of [...(dated.get(itemId) ?? [])].sort((a, b) =>
      byDay({ day: dayOf(a) }, { day: dayOf(b) }),
    )) {
      const quantity = min(exactUnits(one.quantity), open);
      if (quantity <= 0n) continue;
      wanted.push({ quantity, day: dayOf(one) });
      open -= quantity;
    }
    if (open > 0n) wanted.push({ quantity: open, day: null });
    const onTheWay = exactUnits(item.onOrder) + making;
    const drafted = exactUnits(item.drafted);
    // Goods ordered today are here on this day at the earliest: what comes or
    // is wanted before it is looked at then, and what has no day too.
    const from = enough?.by ?? null;
    const tooLate = (one: Coming): one is Coming & { readonly day: string } =>
      from !== null &&
      one.day !== null &&
      compareCodeUnits(one.day, from) > 0 &&
      exactUnits(one.quantity) > 0n;
    // A draft counts whatever its day: nobody promised one yet.
    const ready = (makes.get(itemId) ?? []).map((m) => ({
      quantity: m.left,
      day: m.draft ? null : m.day,
      draft: m.draft === true,
      made: m.name,
    }));
    const late = [
      ...(item.comes ?? []),
      ...ready.map(({ quantity, day, made }) => ({
        quantity,
        day,
        ...(made !== undefined && { made }),
      })),
    ]
      .filter(tooLate)
      .sort(byDay);
    const inTime = ready.flatMap((one): BeingMade[] =>
      tooLate(one) || one.made === undefined
        ? []
        : [{ quantity: one.quantity, made: one.made, draft: one.draft }],
    );
    const lateTotal = late.reduce(
      (sum, one) => sum + exactUnits(one.quantity),
      0n,
    );
    const at = (day: string | null) =>
      from === null || (day !== null && compareCodeUnits(day, from) > 0)
        ? day
        : from;
    /** So much of these is wanted on the first day goods can be here. */
    const now = (list: readonly { quantity: bigint; day: string | null }[]) =>
      list
        .filter(({ day }) => from === null || at(day) === from)
        .reduce((sum, one) => sum + one.quantity, 0n);
    const [insideNow, wantedNow] = [now(inside), now(wanted)];
    const times = likelyTimes(item, real);
    const horizon = today === null ? '' : dayAfter(today, chainOf(itemId));
    const pieces = times.flatMap((one) => one.pieces);
    const soon = pieces.filter(({ day }) => day <= reach!);
    const later = pieces.filter(({ day }) => day > reach! && day <= horizon);
    wanted.push(...soon);
    let against = wantedNow;
    if (enough) {
      // What was used went out for orders like those that are promised now, so
      // the larger of the two counts, never both: use fills up what is promised
      // by that day, and covers what is promised after it as far as it goes.
      // Neither is looked at on a day that an expected number covers.
      const { expected } = item.enough!;
      const covered = ({ day }: { readonly day: string | null }) =>
        coveredBy(expected, day === null || day < today! ? today! : day);
      if (expected) against = now(wanted.filter((one) => !covered(one)));
      let beyond = enough.used > against ? enough.used - against : 0n;
      const fill = beyond;
      for (const one of wanted.sort(byDay)) {
        if (from === null || at(one.day) === from || covered(one)) continue;
        const used = min(beyond, one.quantity);
        one.quantity -= used;
        beyond -= used;
      }
      for (const quantity of [fill, enough.spare])
        if (quantity > 0n) wanted.push({ quantity, day: from });
    }
    let there =
      exactUnits(item.usable) +
      onTheWay +
      drafted -
      lateTotal -
      (promised < 0n ? promised : 0n);
    // Less than nothing on the shelf is missing itself.
    if (there < 0n) {
      wanted.push({ quantity: -there, day: null });
      there = 0n;
    }
    /** What of these is not there on its day, the earliest first. */
    const missingOf = (all: readonly Wanted[]) => {
      const missing: { quantity: bigint; day: string | null }[] = [];
      const coming = [...late];
      let left = there;
      for (const one of [...all].sort(
        (a, b) => byDay({ day: at(a.day) }, { day: at(b.day) }) || byDay(a, b),
      )) {
        while (coming[0] && byDay(coming[0], { day: at(one.day) }) <= 0)
          left += exactUnits(coming.shift()!.quantity);
        const covered = min(left, one.quantity);
        left -= covered;
        if (one.quantity > covered)
          missing.push({ quantity: one.quantity - covered, day: one.day });
      }
      return missing;
    };
    const missing = missingOf(wanted);
    const unclear: PlanRow['unclear'] =
      item.stocked === false
        ? { kind: 'notStocked' }
        : item.uncounted !== null
          ? { kind: 'unit', line: item.uncounted }
          : list && 'names' in list
            ? { kind: 'lists', names: list.names }
            : null;
    const short = up(
      settled(missing.reduce((sum, m) => sum + m.quantity, 0n)),
      1n,
    );
    const missingNow = up(settled(now(missing)), 1n);
    // Its minimum is wanted now, and what is missing already counts for it.
    const level = toLevel(item, making);
    const total = level > short ? level : short;
    if (total > short) {
      missing.push({ quantity: total - short, day: from });
      missing.sort(byDay);
    }
    const proposed = exactUnits(
      inSizes(exactDecimal(total), item.sizes ?? NO_SIZES),
    );
    if (!unclear) {
      let rounded = 0n;
      let sum = 0n;
      for (const [index, one] of missing.entries()) {
        // Round what is to be made once, over all its days; what is made beyond
        // it, to make whole packs, needs its parts as well.
        sum += one.quantity;
        const quantity =
          (index === missing.length - 1 ? proposed : up(settled(sum), 1n)) -
          rounded;
        rounded += quantity;
        for (const part of own)
          need(
            part.itemId,
            // Exact here; a part is rounded up when its own total is known.
            up(quantity * part.n, part.d, 24),
            start(item, one.day),
          );
      }
      // DEMAND-1: what will be started later is not proposed now, but a part of
      // it may take so long that it is.
      const ahead = [...every.filter((one) => !inside.includes(one)), ...later];
      if (ahead.length && own.length) {
        let made = proposed;
        for (const one of missingOf([...wanted, ...ahead])) {
          const known = min(made, one.quantity);
          made -= known;
          if (one.quantity > known)
            for (const part of own)
              need(
                part.itemId,
                up((one.quantity - known) * part.n, part.d, 24),
                item.leadDays === null ? one.day : start(item, one.day),
                { ahead: true },
              );
        }
      }
    }
    const [first] = missing.filter((m) => m.day !== null);
    const undated = missing
      .filter((m) => m.day === null)
      .reduce((sum, m) => sum + m.quantity, 0n);
    const latest = first ? start(item, first.day) : null;
    // What has no day is wanted now. Made later than it can be, all of it would
    // be too late for that, and the same would be made again.
    const due =
      from !== null &&
      settled(undated) > 0n &&
      (!first || compareCodeUnits(from, first.day!) < 0)
        ? from
        : (first?.day ?? null);
    rows.push({
      itemId,
      needed: exactDecimal(up(neededTotal, 1n)),
      promised: exactDecimal(promised),
      onHand: exactDecimal(exactUnits(item.usable)),
      onTheWay: exactDecimal(onTheWay),
      drafted: exactDecimal(drafted),
      missing: exactDecimal(total),
      proposed: exactDecimal(proposed),
      sum: enough && {
        by: from,
        inStock: exactDecimal(exactUnits(item.usable)),
        inTime: exactDecimal(onTheWay - lateTotal),
        making: inTime,
        late,
        promised: exactDecimal(wantedNow - insideNow),
        parts: exactDecimal(up(settled(insideNow), 1n)),
        used: exactDecimal(enough.used),
        spare: exactDecimal(enough.spare),
        drafted: exactDecimal(drafted),
        ...(item.enough!.expected && {
          expected: {
            every: item.enough!.expected.every,
            times: times
              .filter(({ time }) => time.from <= reach!)
              .map(({ time, real: ordered, pieces: laid }) => ({
                from: time.from,
                likely: time.likely,
                real: exactDecimal(ordered),
                wanted: exactDecimal(
                  up(
                    laid
                      .filter(({ day }) => day <= reach!)
                      .reduce((sum, one) => sum + one.quantity, 0n),
                    1n,
                  ),
                ),
                ...(time.whose !== undefined && { whose: time.whose }),
              })),
            more: exactDecimal(
              up(
                soon.reduce((sum, one) => sum + one.quantity, 0n),
                1n,
              ),
            ),
            usedDays: enough.usedDays,
            against: exactDecimal(up(settled(against), 1n)),
            ...endOf(times, own.length ? horizon : reach!),
            ...(own.length && {
              noLead: noLeadBelow(itemId),
            }),
          },
        }),
        missing: exactDecimal(missingNow),
        later: exactDecimal(short - missingNow),
      },
      act: list ? 'make' : 'buy',
      level: total > short ? exactDecimal(level) : null,
      neededBy: first?.day ?? null,
      due,
      latest,
      noDay: total === 0n || latest ? null : first ? 'noLead' : 'noNeed',
      undated: exactDecimal(up(settled(undated), 1n)),
      unclear,
      listId: list && 'listId' in list ? list.listId : null,
    });
  }
  return rows;
}
const min = (a: bigint, b: bigint) => (a < b ? a : b);
/** So many are wanted on a day; `ahead`: of what will be made only later. */
interface Wanted {
  readonly quantity: bigint;
  readonly day: string | null;
  readonly ahead?: boolean;
  readonly written?: WrittenIn;
}
/** What was expected of one week or month, and what of it is wanted. */
interface LikelyTime {
  readonly time: ExpectedTime;
  readonly real: bigint;
  readonly pieces: readonly ExpectedPiece[];
}
/**
 * DEMAND-1: real orders eat up the expected ones. In each week or month the
 * larger of the two counts, so what is likely adds only what is more than what
 * is really ordered, laid out over the days still to come.
 */
function likelyTimes(
  { enough }: PlanItem,
  real: readonly Pick<Wanted, 'quantity' | 'day'>[],
): readonly LikelyTime[] {
  if (!enough?.expected) return [];
  const { today, expected } = enough;
  return expected.times.map((time) => {
    const ordered = real
      .filter(({ day }) => {
        const on = day ?? today;
        return time.from <= on && on < time.to;
      })
      .reduce((sum, one) => sum + one.quantity, 0n);
    return {
      time,
      real: ordered,
      pieces: laidOut(
        time,
        expected.every,
        exactUnits(time.likely) - ordered,
        today,
      ),
    };
  });
}

/** Parents first, over the lists and what drafts name beside them. */
function sorted(
  order: readonly string[],
  parts: ReadonlyMap<string, readonly Part[]>,
  extra: ReadonlyMap<string, ReadonlySet<string>>,
  nameOf: (id: string) => string,
): string[] {
  const under = new Map<string, number>(order.map((id) => [id, 0]));
  const below = (id: string) => [
    ...new Set([
      ...(parts.get(id) ?? []).map((p) => p.itemId),
      ...(extra.get(id) ?? []),
    ]),
  ];
  for (const id of order)
    for (const part of below(id)) under.set(part, under.get(part)! + 1);
  const ready = order.filter((id) => under.get(id) === 0);
  const out: string[] = [];
  for (let id = ready.shift(); id !== undefined; id = ready.shift()) {
    out.push(id);
    for (const part of below(id)) {
      const left = under.get(part)! - 1;
      under.set(part, left);
      if (left === 0) ready.push(part);
    }
  }
  if (out.length !== order.length)
    throw new MadePlanRefusal(
      `A draft takes what it makes: ${order
        .filter((id) => !out.includes(id))
        .map(nameOf)
        .join(', ')}. Correct the lines of that draft.`,
    );
  return out;
}
