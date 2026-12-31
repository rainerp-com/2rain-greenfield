/**
 * ROUTES-2B: which work goes with whom, and in what order. It tries orders and
 * runners and hands each to `checkRoute`; it never decides by itself that
 * something fits. It counts its steps and reads no clock, so the same input
 * gives the same answer, in whatever order it was given.
 *
 * It begins with the most urgent work, each piece where it costs least. Then it
 * takes some pieces out and puts them back another way, and keeps what is
 * better, until its steps are used up or nothing gets better any more. That is
 * a search and no proof: "no room" means that none was found.
 */
import {
  checkRoute,
  type CheckedRoute,
  type RouteInput,
  type RouteProblem,
  type RouteStop,
  type RouteStopTimes,
  type RouteTravel,
  type RouteWindow,
} from './route-check.js';
import {
  routeDistinct,
  RouteInputError,
  routeWhole,
  type RouteCarrier,
  type RouteLimit,
  type RouteLoad,
} from './route-load.js';
import {
  readShared,
  readTurns,
  routeCrowded,
  routeFull,
  type RouteShared,
  type RouteTurn,
} from './route-turns.js';

export const ROUTE_SEARCH_RUNNERS = 20;
export const ROUTE_SEARCH_STOPS = 100;
export const ROUTE_SEARCH_WISHES = 100;
/** One step is one stop or load looked at in one check, or one order thought
 * of: some 3 to 4 s of work.
 * A caller that can wait may give more, and gets a better plan for it. */
export const ROUTE_SEARCH_STEPS = 1_500_000;
/** The most orders thought of, and the most checked, for one piece of work with
 * one runner. The simplest and shortest come first. */
const ORDERS = 4_000;
const CHECKS = 400;
/** What several share: how many places for one piece of work are tried with
 * new turns for all, and how often the turns are given out anew for each. */
const SEATED = 4;
const ROUNDS = 3;
export class RouteSearchTooLarge extends Error {
  constructor() {
    super('This plan has more to try than one plan may.');
  }
}

/** Something that goes along with the work. */
export interface RouteGoods extends Omit<RouteLoad, 'carrierId'> {
  /** A stop of the same work, the base, or on board already. */
  readonly from: { readonly stopId: string } | 'base' | 'aboard';
  /** `end`: it stays on board to the end of the route. */
  readonly to: { readonly stopId: string } | 'base' | 'end';
  /** It stands on this one; none: on any that has room for it. */
  readonly carrierId?: string;
}

export interface RouteShares {
  /** What it uses while it is there; none: nothing that others wait for. */
  readonly sharedId?: string | null;
}

/** Placed whole or not at all, with one runner. */
export interface RouteWork {
  readonly id: string;
  readonly name: string;
  /** The higher, the sooner it is placed. */
  readonly priority: number;
  /** In the order they have to be made. */
  readonly stops: readonly (Omit<
    RouteStop,
    'on' | 'off' | 'after' | 'full' | 'open' | 'at'
  > &
    RouteShares)[];
  readonly goods: readonly RouteGoods[];
  /** Stays with this runner, each stop at its time; its windows hold as ever. */
  readonly keep: {
    readonly runnerId: string;
    readonly begins: readonly number[];
  } | null;
}

export interface RouteRunner {
  readonly id: string;
  readonly name: string;
  readonly from: number;
  readonly until: number;
  readonly startPlaceId: string | null;
  readonly end: RouteInput['end'];
  /** Where it loads and unloads, as often as it has to; null: it does not. */
  readonly base:
    | (Pick<
        RouteStop,
        'placeId' | 'windows' | 'within' | 'mayBeLate' | 'seconds'
      > &
        RouteShares & {
          /** It loads there before it goes out, and never comes back for more
           * on the way. */
          readonly once?: true;
        })
    | null;
  readonly carriers: readonly RouteCarrier[];
  readonly limits: readonly RouteLimit[];
  readonly onBoard: readonly RouteLoad[];
}

/** What a company says matters, in one unit of its own. */
export interface RoutePrices {
  /** For each second. */
  readonly travel: number;
  readonly wait: number;
  readonly aside: number;
  readonly late: number;
  /** For each second the longest day is longer than the shortest. Who could go
   * out and does not has a day of nothing. */
  readonly uneven: number;
  /** For each runner that goes out. */
  readonly runner: number;
}

/** Kept where that leaves no work out; whatever it costs. */
export type RouteWish =
  /** Of all stops of its runner's day; the base does not count. */
  | { readonly kind: 'first' | 'last'; readonly workId: string }
  /** Finished before the other begins, whoever does them. */
  | {
      readonly kind: 'before';
      readonly workId: string;
      readonly otherId: string;
    };

export interface RouteSearchInput {
  readonly runners: readonly RouteRunner[];
  readonly work: readonly RouteWork[];
  readonly prices: RoutePrices;
  readonly travel: (from: string, to: string) => RouteTravel | null;
  /** What it costs beside that when this runner does this work; null: may not. */
  readonly suits: (workId: string, runnerId: string) => number | null;
  readonly shared?: readonly RouteShared[];
  readonly wishes?: readonly RouteWish[];
  readonly steps?: number;
}

/** One runner's day, as it is kept: enough to check it again. */
export interface RouteOrder {
  readonly runnerId: string;
  /** Stops by ID; null: back to the base. */
  readonly stops: readonly (string | null)[];
  /** By goods, the carrier it stands on. */
  readonly carriers: ReadonlyMap<string, string>;
  /** When it is at its stops; one that is not named is worked out anew. The
   * base goes by "base 1" for loading first, "base 2" after that, and so on. */
  readonly times?: readonly RouteTimeAt[];
}
export type RouteTimeAt = Pick<RouteStopTimes, 'stopId' | 'begins' | 'leaves'>;
export interface PlannedRoute extends RouteOrder {
  readonly times: readonly RouteTimeAt[];
  /** When it uses what it shares. */
  readonly turns: readonly RouteTurn[];
  /** What was checked, the stops at the base included. */
  readonly input: RouteInput;
  readonly checked: CheckedRoute;
  readonly cost: number;
}

export type RouteNotPlaced =
  /** Nobody may do it. */
  | { readonly kind: 'suitsNobody' }
  /** Somebody may do it who only lacks a base for what it brings or takes back;
   * or all who may have nothing to put it on. */
  | { readonly kind: 'noBase' | 'noCarrier' }
  /** Not even with nothing else to do; why, for each who may. Said only where
   * every way was tried. */
  | {
      readonly kind: 'notEvenAlone';
      readonly because: readonly {
        readonly runnerId: string;
        readonly problems: readonly RouteProblem[];
      }[];
    }
  /** No way was found to keep it at its time with this runner. Without the plan
   * it had (`standing`) that is what a search says, never a proof. */
  | { readonly kind: 'keptButFails'; readonly runnerId: string }
  /** There is room with somebody, but no turn was found at what they share. */
  | { readonly kind: 'noTurnFound' }
  | { readonly kind: 'noRoomFound' };

export interface RoutePlan {
  readonly routes: readonly PlannedRoute[];
  readonly notPlaced: readonly {
    readonly workId: string;
    readonly reason: RouteNotPlaced;
  }[];
  /** They get nothing new: something they have to keep does not work. */
  readonly leftAlone: readonly string[];
  /** Wishes about work that is placed, but not as wished. */
  readonly notKept: readonly RouteWish[];
  readonly cost: number;
  /** False: it stopped because its steps were used up. */
  readonly settled: boolean;
  readonly steps: number;
}

export interface RoutePlace {
  readonly route: PlannedRoute;
  /** What the whole plan costs more than before. */
  readonly added: number;
  /** Of all wishes, the ones not kept then. */
  readonly notKept: readonly RouteWish[];
}

const BASE = -1;
const NONE: ReadonlyMap<number, RouteWindow> = new Map();
/** One runner's day inside the search. */
interface Day {
  /** Stops by number; BASE: back to the base. */
  readonly order: readonly number[];
  /** By number of the goods, the number of the carrier. */
  readonly on: ReadonlyMap<number, number>;
  readonly cost: number;
  /** Its length, for `uneven`; null: it does not go out. */
  readonly length: number | null;
  readonly turns: readonly RouteTurn[];
  /** The latest it can begin; who has the least time goes first. */
  readonly latest: number;
  /** Wishes that its order alone does not keep. */
  readonly broken: number;
  /** When the work is done that comes before or after other work. */
  readonly times: ReadonlyMap<number, RouteWindow>;
  /** What it was told of the others; the same day without them, if that is not
   * this one. */
  readonly around: Around;
  readonly alone: Day | null;
}
/** What the others leave to a day. */
interface Around {
  /** By what is shared, when it is full. */
  readonly shared: ReadonlyMap<string, readonly RouteWindow[]>;
  /** Between which work has to lie that comes before or after work of others. */
  readonly cuts: readonly Cut[];
  /** By stop, or by round for the base (-1 is the first): it begins at the
   * beginning of this, and is done by the end. */
  readonly at?: ReadonlyMap<number, RouteWindow>;
}
interface Cut extends RouteWindow {
  readonly work: number;
}
const keepsTo = (day: Day, { work, from, until }: Cut) => {
  const time = day.times.get(work);
  return !time || (time.from >= from && time.until <= until);
};
type Worth = Pick<Day, 'broken' | 'cost'>;
/** Below 0: `a` is better. No cost buys off a wish. */
const dearer = (a: Worth, b: Worth) => a.broken - b.broken || a.cost - b.cost;
interface Place {
  readonly at: number;
  readonly day: Day;
  readonly broken: number;
  readonly cost: number;
}
interface Plan {
  readonly days: readonly Day[];
  readonly open: readonly number[];
  /** How much is placed: what is kept, then by priority, the highest first;
   * then below 0 the wishes not kept. */
  readonly placed: readonly number[];
  readonly broken: number;
  readonly cost: number;
  readonly used: number;
}
type Tried = Pick<Day, 'order' | 'on'>;

/** In order, and none over another. */
const joinedUp = (windows: readonly RouteWindow[]): readonly RouteWindow[] => {
  const out: RouteWindow[] = [];
  for (const one of [...windows].sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && one.from <= last.until)
      out[out.length - 1] = {
        from: last.from,
        until: Math.max(last.until, one.until),
      };
    else out.push(one);
  }
  return out;
};

const turnsOf = (days: readonly Day[], but = -1) =>
  days.flatMap(({ turns }, at) => (at === but ? [] : turns));

const byNameThenId = (
  a: { readonly name: string; readonly id: string },
  b: { readonly name: string; readonly id: string },
) =>
  a.name < b.name
    ? -1
    : a.name > b.name
      ? 1
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;

/** No base at the ends, and never two in a row. */
const tidy = (order: readonly number[]) =>
  order.filter(
    (one, n) =>
      one !== BASE ||
      (n > 0 &&
        order[n - 1] !== BASE &&
        order.slice(n + 1).some((later) => later !== BASE)),
  );

class Search {
  readonly runners: readonly RouteRunner[];
  /** The most urgent first, then the hardest to place. */
  readonly work: readonly RouteWork[];
  readonly stops: readonly {
    readonly work: number;
    readonly stop: RouteWork['stops'][number] & { readonly at?: number };
  }[];
  readonly goods: readonly {
    readonly work: number;
    readonly goods: RouteGoods;
  }[];
  readonly stopsOf: readonly (readonly number[])[];
  readonly goodsOf: readonly (readonly number[])[];
  readonly suits: readonly (readonly (number | null)[])[];
  /** Work that somebody may do who lacks something for it. */
  readonly lacks = new Map<number, 'noBase' | 'noCarrier'>();
  /** Runners who may do any of the work. */
  private readonly able: readonly boolean[];
  /** 0: kept; then by priority. */
  readonly rank: readonly number[];
  private readonly ranks: number;
  readonly budget: number;
  readonly travel: RouteInput['travel'];
  readonly blocked = new Set<number>();
  readonly shared: readonly RouteShared[];
  /** Turns of runners that are left alone: nobody else gets them. */
  readonly held: RouteTurn[] = [];
  private readonly always: Around;
  private readonly wishes: readonly {
    /** Its place in the input. */
    readonly n: number;
    readonly wish: RouteWish;
    readonly work: number;
    /** The work that comes after it; -1: none. */
    readonly other: number;
  }[];
  /** The ones that two runners can have between them. */
  private readonly pairs: Search['wishes'];
  steps = 0;
  private readonly best = new Map<string, readonly Day[]>();

  constructor(readonly input: RouteSearchInput) {
    this.budget = routeWhole(
      input.steps ?? ROUTE_SEARCH_STEPS,
      'how many steps',
    );
    this.runners = [...input.runners].sort(byNameThenId);
    this.shared = [...(input.shared ?? [])].sort((a, b) =>
      a.id < b.id ? -1 : 1,
    );
    const room = (work: RouteWork) =>
      Math.min(
        ...work.stops.map((stop) =>
          stop.windows.length
            ? stop.windows.reduce((sum, w) => sum + w.until - w.from, 0)
            : Infinity,
        ),
      );
    this.work = [...input.work].sort(
      (a, b) =>
        b.priority - a.priority ||
        (room(a) === room(b) ? 0 : room(a) - room(b)) ||
        byNameThenId(a, b),
    );
    this.stops = this.work.flatMap((one, work) =>
      one.stops.map((stop, n) => ({
        work,
        stop: one.keep ? { ...stop, at: one.keep.begins[n]! } : stop,
      })),
    );
    this.goods = this.work.flatMap((one, work) =>
      [...one.goods]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((goods) => ({ work, goods })),
    );
    const of = (list: readonly { readonly work: number }[]) =>
      this.work.map((_, work) =>
        list.flatMap((one, n) => (one.work === work ? [n] : [])),
      );
    this.stopsOf = of(this.stops);
    this.goodsOf = of(this.goods);
    this.readable();
    const known = (id: string) => {
      const n = this.work.findIndex((one) => one.id === id);
      if (n < 0) throw new RouteInputError('a wish for work that is not there');
      return n;
    };
    // Each once, and in one order, whatever order they came in.
    const said = new Map<string, Search['wishes'][number]>();
    for (const [n, wish] of (input.wishes ?? []).entries()) {
      const work = known(wish.workId);
      const other = wish.kind === 'before' ? known(wish.otherId) : -1;
      const key = [wish.kind, work, other].join();
      if (!said.has(key)) said.set(key, { n, wish, work, other });
    }
    if (said.size > ROUTE_SEARCH_WISHES) throw new RouteSearchTooLarge();
    this.wishes = [...said]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, one]) => one);
    if (this.wishes.some(({ work, other }) => work === other))
      throw new RouteInputError('work that comes before itself');
    this.pairs = this.wishes.filter(({ other }) => other >= 0);
    this.always = this.around([]);
    this.after = this.stops.map(({ work }, n) =>
      this.stopsOf[work]!.filter((other) => other < n).map(
        (other) => this.stops[other]!.stop.id,
      ),
    );
    const number = new Map(this.stops.map(({ stop }, n) => [stop.id, n]));
    this.moves = this.goods.map(({ work, goods: { from, to } }) => {
      const own = this.stopsOf[work]!;
      const off = typeof to === 'object' ? number.get(to.stopId)! : own.at(-1)!;
      const on = typeof from === 'object' ? number.get(from.stopId)! : off;
      if (from === 'base') this.fromBase.add(on);
      // It goes back with the base that comes next after it went on.
      if (to === 'base') this.toBase.add(typeof from === 'object' ? on : off);
      return {
        on,
        off: to === 'base' && typeof from === 'object' ? on : off,
        loads: new Map<string, RouteLoad>(),
      };
    });
    this.asides = new Map(
      [
        ...this.goods.map(({ goods }) => goods),
        ...this.runners.flatMap(({ onBoard }) => onBoard),
      ].map((load) => [load.id, load.aside ?? 0]),
    );
    const priorities = [...new Set(this.work.map((one) => one.priority))];
    this.rank = this.work.map((one) =>
      one.keep ? 0 : 1 + priorities.indexOf(one.priority),
    );
    this.ranks = priorities.length + 1;
    this.suits = this.work.map((work, n) =>
      this.runners.map((runner) => {
        const costs = input.suits(work.id, runner.id);
        if (costs === null) return null;
        if (work.keep && work.keep.runnerId !== runner.id) return null;
        const aboard = work.goods.filter((one) => one.from === 'aboard');
        if (
          aboard.some(({ id }) => !runner.onBoard.some((one) => one.id === id))
        )
          return null;
        const has = (end: string) =>
          work.goods.some((one) => one.from === end || one.to === end);
        if (
          work.goods.some(
            ({ from, carrierId }) =>
              from !== 'aboard' &&
              !runner.carriers.some(
                ({ id }) => carrierId === undefined || id === carrierId,
              ),
          )
        ) {
          if (!this.lacks.has(n)) this.lacks.set(n, 'noCarrier');
          return null;
        }
        if (!runner.base && has('base')) {
          this.lacks.set(n, 'noBase');
          return null;
        }
        return routeWhole(costs, 'a price');
      }),
    );
    this.able = this.runners.map((_, at) =>
      this.suits.some((row) => row[at] !== null),
    );
    const ways = new Map<string, Map<string, RouteTravel | null>>();
    this.travel = (from, to) => {
      let row = ways.get(from);
      if (!row) ways.set(from, (row = new Map()));
      let way = row.get(to);
      if (way === undefined) row.set(to, (way = input.travel(from, to)));
      return way;
    };
  }

  private readable() {
    const { runners, work, stops, goods } = this;
    routeDistinct(
      runners.map(({ id }) => id),
      'a runner',
    );
    routeDistinct(
      work.map(({ id }) => id),
      'a piece of work',
    );
    routeDistinct(
      stops.map(({ stop }) => stop.id),
      'a stop',
    );
    routeDistinct(
      [
        ...goods.flatMap((one) =>
          one.goods.from === 'aboard' ? [] : [one.goods.id],
        ),
        ...runners.flatMap((runner) => runner.onBoard.map(({ id }) => id)),
      ],
      'a load',
    );
    routeDistinct(
      goods.map((one) => one.goods.id),
      'a load',
    );
    readShared(this.shared);
    for (const { sharedId } of [
      ...stops.map(({ stop }) => stop),
      ...runners.flatMap(({ base }) => base ?? []),
    ])
      if (sharedId != null) this.isShared(sharedId);
    for (const price of Object.values(this.input.prices))
      routeWhole(price as number, 'a price');
    if (stops.some(({ stop }) => /^base \d+$/u.test(stop.id)))
      throw new RouteInputError('a stop has the name of a base');
    for (const one of work) {
      if (!one.stops.length) throw new RouteInputError('work has no stop');
      if (!Number.isSafeInteger(one.priority))
        throw new RouteInputError('a priority is not a whole number');
      if (one.keep && one.keep.begins.length !== one.stops.length)
        throw new RouteInputError('kept work has no time for a stop');
      if (one.keep && !runners.some(({ id }) => id === one.keep!.runnerId))
        throw new RouteInputError('work is kept with nobody');
      const at = (id: string) => {
        const n = one.stops.findIndex((stop) => stop.id === id);
        if (n < 0) throw new RouteInputError('goods name a stop of other work');
        return n;
      };
      for (const { id, from, to } of one.goods) {
        const comes = typeof from === 'object' ? at(from.stopId) : -1;
        const goes = typeof to === 'object' ? at(to.stopId) : one.stops.length;
        if (comes >= goes || (from === 'base' && to === 'base'))
          throw new RouteInputError('goods come off before they go on');
        if (
          from === 'aboard' &&
          !runners.some((runner) => runner.onBoard.some((on) => on.id === id))
        )
          throw new RouteInputError('goods are on board of nobody');
      }
    }
    // Every number once, here: from now on nothing is read again.
    const once = (route: Omit<RouteInput, 'travel'>) =>
      checkRoute({ ...route, travel: () => null });
    const bare = { after: [], on: [], off: [] };
    for (const { base, ...runner } of runners)
      once({
        ...runner,
        stops: base ? [{ ...base, ...bare, id: 'base 1' }] : [],
      });
    once({
      from: 0,
      until: 0,
      startPlaceId: null,
      end: 'atLastStop',
      carriers: [{ id: 'any', reach: 'anywhere' }],
      limits: [],
      onBoard: goods.map((one) => ({ ...one.goods, carrierId: 'any' })),
      stops: stops.map(({ stop }) => ({ ...stop, ...bare })),
    });
  }

  isShared(sharedId: string) {
    if (!this.shared.some(({ id }) => id === sharedId))
      throw new RouteInputError('a stop shares something that is not there');
  }

  /** By number: the stop as it is checked, and where the goods go on and off. */
  private readonly after: readonly (readonly string[])[];
  private readonly moves: readonly {
    readonly on: number;
    readonly off: number;
    /** By carrier ID, made once. */
    readonly loads: Map<string, RouteLoad>;
  }[];
  /** Stops that need the base before them, or after. */
  private readonly fromBase = new Set<number>();
  private readonly toBase = new Set<number>();
  /** Seconds to move it out of the way, by load. */
  private readonly asides: ReadonlyMap<string, number>;

  /** The whole route, with the stops at the base that the goods ask for. */
  route(
    at: number,
    day: Tried,
    around = this.always,
  ): Omit<RouteInput, 'stops'> & {
    readonly stops: readonly (RouteStop & RouteShares)[];
  } {
    const runner = this.runners[at]!;
    const when = ({ sharedId }: RouteShares) =>
      sharedId == null ? {} : { full: around.shared.get(sharedId)! };
    const held = (n: number, open?: RouteWindow) => {
      const time = around.at?.get(n);
      if (!time) return open ? { open } : {};
      const until = Math.min(time.until, open?.until ?? time.until);
      return { at: time.from, open: { from: open?.from ?? 0, until } };
    };
    const opens = new Map<number, RouteWindow>();
    for (const { work, from, until } of around.cuts) {
      const had = opens.get(work) ?? { from, until };
      opens.set(work, {
        from: Math.max(from, had.from),
        until: Math.min(until, had.until),
      });
    }
    // Between two bases lies one round; the first base is before all of them.
    const roundOf = new Map<number, number>();
    let last = 0;
    for (const one of day.order)
      if (one === BASE) last += 1;
      else roundOf.set(one, last);
    const on = new Map<number, RouteLoad[]>();
    const off = new Map<number, string[]>();
    // The base before round 0 is -1, before round 1 is -2, and so on.
    const put = <V>(map: Map<number, V[]>, key: number, value: V) => {
      const list = map.get(key);
      if (list) list.push(value);
      else map.set(key, [value]);
    };
    for (const [n, carrier] of day.on) {
      const { goods } = this.goods[n]!;
      const move = this.moves[n]!;
      if (goods.to !== 'end')
        put(
          off,
          goods.to === 'base' ? -2 - roundOf.get(move.off)! : move.off,
          goods.id,
        );
      if (goods.from === 'aboard') continue;
      const { id: carrierId } = runner.carriers[carrier]!;
      let load = move.loads.get(carrierId);
      if (!load) {
        const { id, amounts, aside } = goods;
        load = { id, amounts, aside, on: goods.on, off: goods.off, carrierId };
        move.loads.set(carrierId, load);
      }
      put(
        on,
        goods.from === 'base' ? -1 - roundOf.get(move.on)! : move.on,
        load,
      );
    }
    const stops: (RouteStop & RouteShares)[] = [];
    const base = (round: number) => {
      const [loads, comes] = [on.get(-1 - round), off.get(-1 - round)];
      const asked = round > 0 && round <= last;
      if (runner.base && (asked || loads || comes))
        stops.push({
          ...runner.base,
          ...when(runner.base),
          ...held(-1 - round),
          id: `base ${round + 1}`,
          after: [],
          on: loads ?? [],
          off: comes ?? [],
        });
    };
    base(0);
    let round = 0;
    for (const one of day.order) {
      if (one === BASE) {
        round += 1;
        base(round);
        continue;
      }
      const { stop, work } = this.stops[one]!;
      stops.push({
        ...stop,
        ...when(stop),
        ...held(one, opens.get(work)),
        after: this.after[one]!,
        on: on.get(one) ?? [],
        off: off.get(one) ?? [],
      });
    }
    base(last + 1);
    return {
      from: runner.from,
      until: runner.until,
      startPlaceId: runner.startPlaceId,
      end: runner.end,
      carriers: runner.carriers,
      limits: runner.limits,
      onBoard: runner.onBoard,
      stops,
      travel: this.travel,
    };
  }

  /** What its ways, its runner and who does it cost: no day costs less. */
  private least(at: number, order: readonly number[]): number {
    const { startPlaceId, end, base } = this.runners[at]!;
    let sum = 0;
    let from = startPlaceId;
    const go = (to: string | null) => {
      if (from !== null && to !== null && from !== to)
        sum += this.travel(from, to)?.seconds ?? 0;
      from = to;
    };
    const first = order.indexOf(BASE);
    const head = first < 0 ? order : order.slice(0, first);
    const tail = order.slice(order.lastIndexOf(BASE) + 1);
    if (base && head.some((n) => this.fromBase.has(n))) go(base.placeId);
    for (const n of order)
      go(n === BASE ? base!.placeId : this.stops[n]!.stop.placeId);
    if (base && tail.some((n) => this.toBase.has(n))) go(base.placeId);
    if (end !== 'atLastStop') go(end.placeId);
    return sum * this.input.prices.travel + this.fixed(at, order);
  }
  private fixed(at: number, order: readonly number[]): number {
    let sum = this.input.prices.runner;
    for (const n of order) {
      if (n === BASE) continue;
      const { work } = this.stops[n]!;
      // Once for each piece of work: at its first stop.
      if (this.stopsOf[work]![0] === n) sum += this.suits[work]![at] ?? 0;
    }
    return sum;
  }

  check(input: RouteInput): CheckedRoute {
    this.steps += input.stops.reduce(
      (sum, stop) => sum + 1 + stop.on.length + stop.off.length,
      1,
    );
    return checkRoute({ ...input, read: true });
  }

  /** The day with its cost, or null where it does not work. */
  day(
    at: number,
    tried: Tried,
    around = this.always,
    early = false,
  ): Day | null {
    const { order, on } = tried;
    if (!order.length) return this.nothing;
    const input = this.route(at, tried, around);
    const { times, loading } = this.check({ ...input, early });
    if (!times) return null;
    const turns = input.stops.flatMap(({ sharedId }, n) => {
      const { begins, leaves } = times.stops[n]!;
      return sharedId == null || leaves === begins
        ? []
        : [{ sharedId, from: begins, until: leaves }];
    });
    const { prices } = this.input;
    let aside = 0;
    for (const stop of loading.stops)
      for (const id of stop.aside) aside += this.asides.get(id)!;
    return {
      order,
      on,
      turns,
      latest: times.latest,
      around,
      broken: this.misses(order).length,
      times: this.pairs.length
        ? this.timesOf(order, input.stops, times.stops)
        : NONE,
      alone: null,
      cost: routeWhole(
        times.travels * prices.travel +
          times.waits * prices.wait +
          aside * prices.aside +
          times.late * prices.late +
          this.fixed(at, tried.order),
        'the cost of a day',
      ),
      length: times.ends - times.begins,
    };
  }

  /** The wishes this order does not keep, whatever the others do. */
  private misses(order: readonly number[]): Search['wishes'] {
    if (!this.wishes.length) return [];
    const works = order.flatMap((n) =>
      n === BASE ? [] : [this.stops[n]!.work],
    );
    const ends = new Map<number, { first: number; last: number }>();
    for (const [n, work] of works.entries())
      ends.set(work, { first: ends.get(work)?.first ?? n, last: n });
    return this.wishes.filter(({ wish, work, other }) => {
      const one = ends.get(work);
      if (!one) return false;
      if (wish.kind === 'first') return one.first > 0;
      if (wish.kind === 'last') return one.last < works.length - 1;
      const two = ends.get(other);
      return !!two && one.last > two.first;
    });
  }
  private timesOf(
    order: readonly number[],
    stops: readonly RouteStop[],
    times: readonly RouteStopTimes[],
  ): Day['times'] {
    const out = new Map<number, RouteWindow>();
    const when = new Map(stops.map(({ id }, n) => [id, times[n]!]));
    for (const n of order) {
      if (n === BASE) continue;
      const { work, stop } = this.stops[n]!;
      if (!this.pairs.some((one) => one.work === work || one.other === work))
        continue;
      const { begins, leaves } = when.get(stop.id)!;
      out.set(work, { from: out.get(work)?.from ?? begins, until: leaves });
    }
    return out;
  }
  /** The wishes between two runners that they have the wrong way round. */
  private crossed(days: readonly Day[]): Search['wishes'] {
    if (!this.pairs.length) return [];
    this.steps += this.pairs.length;
    const when = new Map<number, RouteWindow & { readonly at: number }>();
    for (const [at, { times }] of days.entries())
      for (const [work, time] of times) when.set(work, { ...time, at });
    return this.pairs.filter(({ work, other }) => {
      const [one, two] = [when.get(work), when.get(other)];
      return !!one && !!two && one.at !== two.at && one.until > two.from;
    });
  }
  notKept(days: readonly Day[]): readonly RouteWish[] {
    return [
      ...days.flatMap(({ order }) => this.misses(order)),
      ...this.crossed(days),
    ]
      .sort((a, b) => a.n - b.n)
      .map(({ wish }) => wish);
  }

  /** What these days leave to one more. */
  around(days: readonly Day[], but = -1): Around {
    const all = [...turnsOf(days, but), ...this.held];
    this.steps += all.length + this.pairs.length;
    for (const { taken } of this.shared) this.steps += taken.length;
    const when = new Map<number, RouteWindow>();
    for (const [at, { times }] of days.entries())
      if (at !== but) for (const [work, time] of times) when.set(work, time);
    return {
      shared: new Map(this.shared.map((one) => [one.id, routeFull(one, all)])),
      cuts: this.pairs.flatMap(({ work, other }) => {
        const [one, two] = [when.get(work), when.get(other)];
        const end = Number.MAX_SAFE_INTEGER;
        return [
          ...(two ? [{ work, from: 0, until: two.from }] : []),
          ...(one ? [{ work: other, from: one.until, until: end }] : []),
        ];
      }),
    };
  }
  /** Whether more use something than may, these days among them. What others
   * crowd elsewhere is nothing to this plan. */
  crowded(days: readonly Day[]): boolean {
    if (!this.shared.length) return false;
    const turns = turnsOf(days);
    return routeCrowded(this.shared, [...turns, ...this.held]).some((over) =>
      turns.some(
        ({ sharedId, from, until }) =>
          sharedId === over.sharedId && from < over.until && over.from < until,
      ),
    );
  }

  /** The day beside the others. Where not all wishes between them can be kept,
   * one after the other is taken in, as long as it still works. */
  beside(at: number, tried: Tried, around: Around, early = false): Day | null {
    if (!around.cuts.length) return this.day(at, tried, around, early);
    const works = new Set(
      tried.order.map((n) => (n === BASE ? BASE : this.stops[n]!.work)),
    );
    const cuts = around.cuts.filter(({ work }) => works.has(work));
    const all = this.day(at, tried, { ...around, cuts }, early);
    if (all || !cuts.length) return all;
    let got = this.day(at, tried, { ...around, cuts: [] }, early);
    if (got && cuts.length > 1)
      for (const cut of cuts)
        got =
          this.day(
            at,
            tried,
            { ...around, cuts: [...got.around.cuts, cut] },
            early,
          ) ?? got;
    return got;
  }

  /** The same day beside what the others leave; null: it finds no turn. */
  again(at: number, day: Day, around: Around, early = false): Day | null {
    const alone = day.alone ?? day;
    const stands =
      !around.at &&
      alone.turns.every(({ sharedId, from, until }) =>
        around.shared
          .get(sharedId)!
          .every((taken) => taken.until <= from || until <= taken.from),
      ) &&
      around.cuts.every((cut) => keepsTo(alone, cut));
    // With its own best times still free, nothing else could be better.
    if (stands && !early) return alone;
    const got = this.beside(at, alone, around, early);
    return got && { ...got, alone };
  }

  /** The same days, with turns that go together; null: none were found. Where
   * only one day is new, first the others stay as they are. */
  seated(days: readonly Day[], fresh?: number): readonly Day[] | null {
    const crowded = this.crowded(days);
    if (!crowded && !this.crossed(days).length) return days;
    // A wish not kept is no reason to have no plan.
    let best: ({ readonly days: readonly Day[] } & Worth) | null = crowded
      ? null
      : { days, ...this.total(days) };
    const alone = this.total(
      days.map((day) => day.alone ?? day),
      false,
    );
    const found = (next: readonly Day[]) => {
      const worth = this.total(next);
      if (!best || dearer(worth, best) < 0) best = { days: next, ...worth };
      return dearer(worth, alone) <= 0;
    };
    if (fresh !== undefined) {
      const day = this.again(fresh, days[fresh]!, this.around(days, fresh));
      if (day && found(days.with(fresh, day))) return days.with(fresh, day);
    }
    // One after the other, who has the least time first; then who found none,
    // or paid most for it, before all others. As late as may be, and only if
    // that fails as early as may be: then no gap is left that nobody can use.
    const list = [...days.keys()]
      .filter((at) => {
        const { turns, times } = days[at]!.alone ?? days[at]!;
        return turns.length || times.size;
      })
      .sort((a, b) => days[a]!.latest - days[b]!.latest || a - b);
    for (const early of [false, true]) {
      const enough = best as Worth | null;
      // To move everybody for one new day is dear, and no plan was better for it.
      if (enough && (fresh !== undefined || enough.broken <= alone.broken))
        break;
      let order = list;
      for (let round = 0; round < ROUNDS; round += 1) {
        const next = [...days];
        for (const at of order) next[at] = this.nothing;
        let first = -1;
        let most = 0;
        for (const at of order) {
          const day = this.again(at, days[at]!, this.around(next), early);
          if (!day) {
            first = at;
            break;
          }
          next[at] = day;
          const more = day.cost - (day.alone ?? day).cost;
          if (more > most) [first, most] = [at, more];
        }
        const all = order.every((at) => next[at]!.order.length);
        if (all && found(this.settled(next, early))) return best!.days;
        if (first < 0 || first === order[0]) break;
        order = [first, ...order.filter((at) => at !== first)];
      }
    }
    return best && (best as { days: readonly Day[] }).days;
  }

  /** Each in turn beside the others as they are now: it begins as late as it
   * can, and what has become free since is used. */
  settled(days: readonly Day[], early = false): readonly Day[] {
    let next = days;
    for (const at of days.keys()) {
      const day = next[at]!;
      if (!day.alone) continue;
      const got = this.again(at, day, this.around(next, at));
      if (!got) continue;
      const other = next.with(at, got);
      if (early || dearer(this.total(other), this.total(next)) < 0)
        next = other;
    }
    return next;
  }

  /** Orders with this work in it, the simplest first, and whether that is all
   * there are. `wide`: with a trip to the base anywhere, not only beside it. */
  private orders(
    day: Tried,
    work: number,
    wide: boolean,
    once: boolean,
  ): { list: number[][]; all: boolean } {
    const parts = this.stopsOf[work]!;
    // Also for what the others in it bring or take back: to unload on the way
    // to this one may be shorter than after it.
    const loads =
      !once &&
      [...parts, ...day.order].some(
        (n) => this.fromBase.has(n) || this.toBase.has(n),
      );
    // Once its steps are used up it only finishes what it has to.
    const most = this.steps < this.budget ? ORDERS : ORDERS / 10;
    const list: number[][] = [];
    const seen = new Set<string>();
    let all = true;
    const add = (order: readonly number[]) => {
      if (list.length >= most) return void (all = false);
      const clean = tidy(order);
      const key = clean.join();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
      this.steps += 1;
    };
    // From the end, so that of two that cost the same the later is behind.
    const end = day.order.length;
    const bare: number[][] = [];
    const one = (order: number[]) => {
      if (bare.length < most) bare.push(order);
      else all = false;
    };
    if (parts.length < 3)
      for (let q = end; q >= 0; q -= 1)
        for (let p = parts.length === 1 ? 0 : q; p >= 0; p -= 1)
          one(
            parts.length === 1
              ? day.order.toSpliced(q, 0, ...parts)
              : day.order.toSpliced(q, 0, parts[1]!).toSpliced(p, 0, parts[0]!),
          );
    else {
      // Many stops: together, or in two groups.
      if (end > 0 || loads) all = false;
      for (let q = end; q >= 0; q -= 1)
        one(day.order.toSpliced(q, 0, ...parts));
      for (let q = end; q >= 0; q -= 1)
        for (let p = q - 1; p >= 0; p -= 1)
          for (let n = 1; n < parts.length; n += 1)
            one(
              day.order
                .toSpliced(q, 0, ...parts.slice(n))
                .toSpliced(p, 0, ...parts.slice(0, n)),
            );
    }
    bare.forEach(add);
    if (!loads) return { list, all };
    // Back to the base right beside its stops: before and after each of two in
    // every way there is; of more, between all of them.
    for (const order of bare) {
      const beside = (choice: number) =>
        add(
          order.flatMap((n) => {
            const at = parts.indexOf(n);
            if (at < 0) return [n];
            const bits = parts.length < 3 ? choice >> (2 * at) : 1;
            return [
              ...(bits & 1 ? [BASE] : []),
              n,
              ...(bits & 2 ? [BASE] : []),
            ];
          }),
        );
      const choices = parts.length < 3 ? 4 ** parts.length : 2;
      for (let choice = 1; choice < choices; choice += 1) beside(choice);
    }
    // Then once anywhere else.
    if (!wide) return { list, all: all && !day.order.length };
    for (const order of bare)
      for (let q = order.length - 1; q > 0; q -= 1)
        add(order.toSpliced(q, 0, BASE));
    return { list, all };
  }

  /** Every way it tries to add this work to that day. */
  ways(
    at: number,
    day: Tried,
    work: number,
    wide = true,
  ): { readonly list: readonly Tried[]; readonly all: boolean } {
    const once = this.runners[at]!.base?.once === true;
    const orders = this.orders(day, work, wide, once);
    const stands = this.standings(this.runners[at]!, this.goodsOf[work]!);
    return {
      list: orders.list.flatMap((order) =>
        stands.list.map((on) => ({ order, on: new Map([...day.on, ...on]) })),
      ),
      all: orders.all && stands.all,
    };
  }

  /** On which carriers the goods may stand. In every way while those are few;
   * else all on one, or each on the first where there is still room. */
  private standings(
    runner: RouteRunner,
    goods: readonly number[],
  ): {
    readonly list: readonly (readonly (readonly [number, number])[])[];
    readonly all: boolean;
  } {
    const carriers = runner.carriers
      .map(({ id }, c) => ({ id, c }))
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map(({ c }) => c);
    const each = goods.map((n) => {
      const { id, from, carrierId: own } = this.goods[n]!.goods;
      if (from !== 'aboard')
        return own === undefined
          ? carriers
          : [runner.carriers.findIndex((one) => one.id === own)];
      const { carrierId } = runner.onBoard.find((one) => one.id === id)!;
      return [runner.carriers.findIndex((one) => one.id === carrierId)];
    });
    if (each.reduce((product, list) => product * list.length, 1) <= 16)
      return {
        list: each.reduce<(readonly (readonly [number, number])[])[]>(
          (all, list, n) =>
            all.flatMap((head) =>
              list.map((c) => [...head, [goods[n]!, c] as const]),
            ),
          [[]],
        ),
        all: true,
      };
    const amount = (n: number, measureId: string) =>
      this.goods[n]!.goods.amounts.get(measureId) ?? 0;
    const own = runner.limits.filter(
      (limit) => limit.kind === 'sum' && limit.carrierIds.length === 1,
    );
    const measure = own[0]?.measureId ?? '';
    const heavy = [...goods.keys()].sort(
      (a, b) =>
        amount(goods[b]!, measure) - amount(goods[a]!, measure) || a - b,
    );
    const found = new Map<string, readonly (readonly [number, number])[]>();
    const keep = (chosen: readonly number[]) =>
      found.set(
        chosen.join(),
        chosen.map((c, i) => [goods[i]!, c] as const),
      );
    for (const c of carriers)
      keep(each.map((list) => (list.includes(c) ? c : list[0]!)));
    for (const [turn] of carriers.entries())
      for (const list of [[...goods.keys()], heavy]) {
        const room = own.map(
          (limit) => (limit.most ?? 0) - (limit.counts ?? 0),
        );
        const chosen: number[] = [];
        for (const i of list) {
          const from = each[i]!;
          const turned = [...from.slice(turn), ...from.slice(0, turn)];
          const fits = turned.find((c) =>
            own.every(
              (limit, l) =>
                limit.carrierIds[0] !== runner.carriers[c]!.id ||
                amount(goods[i]!, limit.measureId) <= room[l]!,
            ),
          );
          const c = fits ?? turned[0]!;
          chosen[i] = c;
          own.forEach((limit, l) => {
            if (limit.carrierIds[0] === runner.carriers[c]!.id)
              room[l]! -= amount(goods[i]!, limit.measureId);
          });
        }
        keep(chosen);
      }
    return { list: [...found.values()], all: false };
  }

  /** The days with this work added, the shortest way first. */
  private *tried(
    at: number,
    day: Day,
    work: number,
    enough: (least: Worth) => boolean,
    most: number,
    wide: boolean,
    around: Around,
  ): Generator<Day> {
    const ways = this.ways(at, day, work, wide).list.map((way) => ({
      way,
      least: {
        broken: this.misses(way.order).length,
        cost: this.least(at, way.order),
      },
    }));
    ways.sort((a, b) => dearer(a.least, b.least));
    for (const { way, least } of ways.slice(0, most)) {
      // No later one can cost less than its way alone.
      if (enough(least)) return;
      const got = this.beside(at, way, around);
      if (got) yield got;
    }
  }

  /** The cheapest ways to add this work to that day; where it matters how even
   * the days are, the shortest day as well. */
  added(
    at: number,
    day: Day,
    work: number,
    wide = false,
    most = 3,
    around = this.always,
  ): readonly Day[] {
    if (this.suits[work]![at] === null || this.blocked.has(at)) return [];
    const key = `${at}|${work}|${wide}|${most}|${day.order.join()}|${[...day.on]
      .sort((a, b) => a[0] - b[0])
      .join(';')}${
      around === this.always
        ? ''
        : JSON.stringify([[...around.shared.values()], around.cuts])
    }`;
    const known = this.best.get(key);
    if (known) return known;
    let best: Day[] = [];
    let short: Day | null = null;
    const checks =
      this.steps < this.budget && around === this.always ? CHECKS : CHECKS / 10;
    for (const got of this.tried(
      at,
      day,
      work,
      (least) => best.length >= most && dearer(least, best[most - 1]!) >= 0,
      checks,
      wide,
      around,
    )) {
      best = [...best, got].sort(dearer).slice(0, most);
      if (!short || got.length! < short.length!) short = got;
    }
    if (this.input.prices.uneven && short && !best.includes(short))
      best.push(short);
    // Enough for one plan; a day asked for again is worked out again.
    if (this.best.size > 200_000) this.best.clear();
    this.best.set(key, best);
    return best;
  }

  /** The one way with which the whole plan costs least. */
  place(days: readonly Day[], at: number, work: number): Day | null {
    if (this.suits[work]![at] === null || this.blocked.has(at)) return null;
    const others = this.total(days.with(at, this.nothing), false);
    let best: ({ readonly day: Day } & Worth) | null = null;
    for (const day of this.tried(
      at,
      days[at]!,
      work,
      ({ broken, cost }) =>
        best !== null &&
        dearer(
          { broken: others.broken + broken, cost: others.sum + cost },
          best,
        ) >= 0,
      ORDERS,
      true,
      this.around(days, at),
    )) {
      const worth = this.total(days.with(at, day));
      if (!best || dearer(worth, best) < 0) best = { day, ...worth };
    }
    return (best as { readonly day: Day } | null)?.day ?? null;
  }

  /** The day of what this runner has to keep. Many ways are held open, as the
   * cheapest for one may stand in the way of the next. What fails is named. */
  kept(
    at: number,
    works: readonly number[],
    around = this.always,
  ): { day: Day; fails: number[] } {
    const fails: number[] = [];
    let list = [...works];
    const first = new Set<number>();
    for (;;) {
      let days: readonly Day[] = [this.nothing];
      const stuck = list.find((work) => {
        const next = days
          .flatMap((day) => this.added(at, day, work, true, 24, around))
          .sort(dearer)
          .slice(0, 24);
        if (next.length) days = next;
        return !next.length;
      });
      if (stuck === undefined) return { day: days[0]!, fails };
      // Once more with that one first; then without it.
      list = list.filter((work) => work !== stuck);
      if (first.has(stuck)) fails.push(stuck);
      else list.unshift(stuck);
      first.add(stuck);
    }
  }

  /** The day without this work, and without trips to the base that it does
   * not need any more; null: the rest does not work alone. */
  without(at: number, day: Tried, out: ReadonlySet<number>): Day | null {
    const on = new Map(
      [...day.on].filter(([n]) => !out.has(this.goods[n]!.work)),
    );
    const order = tidy(
      day.order.filter((n) => n === BASE || !out.has(this.stops[n]!.work)),
    );
    let less = this.day(at, { order, on });
    for (let n = order.length - 1; n > 0; n -= 1) {
      if (order[n] !== BASE) continue;
      const fewer = this.day(at, { order: order.toSpliced(n, 1), on });
      if (!fewer || (less && fewer.cost > less.cost)) continue;
      less = fewer;
      order.splice(n, 1);
    }
    return less;
  }

  /** All days together, and how many runners go out. `between`: with the wishes
   * between two runners, which other times might still keep. */
  total(
    days: readonly Day[],
    between = true,
  ): Pick<Plan, 'broken' | 'cost' | 'used'> & { readonly sum: number } {
    let [sum, used, longest, shortest] = [0, 0, 0, Infinity];
    let broken = between ? this.crossed(days).length : 0;
    for (const [at, { cost, length, broken: own }] of days.entries()) {
      sum += cost;
      broken += own;
      if (length === null) {
        if (this.able[at] && !this.blocked.has(at)) shortest = 0;
        continue;
      }
      used += 1;
      longest = Math.max(longest, length);
      shortest = Math.min(shortest, length);
    }
    const uneven = used ? longest - shortest : 0;
    return {
      broken,
      sum,
      cost: routeWhole(sum + uneven * this.input.prices.uneven, 'the cost'),
      used,
    };
  }
  plan(days: readonly Day[], open: readonly number[]): Plan {
    const placed = Array.from({ length: this.ranks }, () => 0);
    for (const rank of this.rank) placed[rank]! += 1;
    for (const one of open) placed[this.rank[one]!]! -= 1;
    const { broken, cost, used } = this.total(days);
    return { days, open, placed: [...placed, -broken], broken, cost, used };
  }

  /** Puts these in, one by one, each where the whole plan costs least; or,
   * where `other` says so, at the next best place: the best one may stand in
   * the way of what comes after. */
  fill(
    days: readonly Day[],
    work: readonly number[],
    other: () => number = () => 0,
  ): Plan {
    let now = days;
    const open: number[] = [];
    for (const one of work) {
      const pick = other();
      let next: readonly Day[] | null = null;
      // The wide look is dear: only where nothing simple works with anybody.
      for (const wide of [false, true]) {
        if (next) break;
        const places = now
          .flatMap((_, at) =>
            this.added(at, now[at]!, one, wide).map((day) => ({
              at,
              day,
              ...this.total(now.with(at, day), false),
            })),
          )
          .sort((a, b) => dearer(a, b) || a.used - b.used);
        const place = places[Math.min(pick, places.length - 1)];
        if (place) next = this.withTurns(now, one, place, places);
      }
      if (next) now = next;
      else open.push(one);
    }
    return this.plan(now, open);
  }

  /** The days with this work at that place, or where that finds no turn, or a
   * dear one, at another. */
  private withTurns(
    now: readonly Day[],
    work: number,
    place: Place,
    places: readonly Place[],
  ): readonly Day[] | null {
    if (!this.shared.length && !this.pairs.length)
      return now.with(place.at, place.day);
    let best: ({ readonly days: readonly Day[] } & Worth) | null = null;
    const found = (days: readonly Day[]) => {
      const worth = this.total(days);
      if (!best || dearer(worth, best) < 0) best = { days, ...worth };
    };
    for (const one of [
      place,
      ...places.filter((other) => other !== place),
    ].slice(0, SEATED)) {
      const enough = best as Worth | null;
      if (enough && dearer(enough, one) <= 0) break;
      const days = this.seated(now.with(one.at, one.day), one.at);
      if (days) found(days);
    }
    // Else another order for one of them, beside the others as they are. On a
    // large day this is what finds the last turns.
    if (!best)
      for (const at of new Set(places.map((one) => one.at))) {
        const around = this.around(now, at);
        const [day] = this.added(at, now[at]!, work, false, 1, around);
        if (day) {
          const alone = this.day(at, day);
          if (alone) found(now.with(at, { ...day, alone }));
        }
      }
    return best && (best as { days: readonly Day[] }).days;
  }

  /** The route as it is shown: with what it was told when it was worked out, and
   * with what the others now have. That changes none of its times, only how
   * late it could begin. */
  planned(at: number, days: readonly Day[]): PlannedRoute {
    const day = days[at]!;
    const now = this.around(days, at);
    const input = this.route(at, day, {
      ...day.around,
      shared: new Map(
        [...now.shared].map(([id, full]) => [
          id,
          joinedUp([...full, ...day.around.shared.get(id)!]),
        ]),
      ),
      cuts: [
        ...day.around.cuts,
        ...now.cuts.filter(
          (cut) => keepsTo(day, cut) && day.times.has(cut.work),
        ),
      ],
    });
    const checked = checkRoute(input);
    return {
      times: checked.times!.stops.map(({ stopId, begins, leaves }) => ({
        stopId,
        begins,
        leaves,
      })),
      turns: day.turns,
      runnerId: this.runners[at]!.id,
      stops: day.order.map((one) =>
        one === BASE ? null : this.stops[one]!.stop.id,
      ),
      carriers: new Map(
        [...day.on].map(([n, c]) => [
          this.goods[n]!.goods.id,
          this.runners[at]!.carriers[c]!.id,
        ]),
      ),
      input,
      checked,
      cost: day.cost,
    };
  }

  readonly nothing: Day = {
    order: [],
    on: new Map(),
    cost: 0,
    length: null,
    turns: [],
    latest: 0,
    broken: 0,
    times: NONE,
    around: { shared: new Map(), cuts: [] },
    alone: null,
  };
}

/** Below 0: `a` is the better plan. */
function compare(a: Plan, b: Plan): number {
  for (const [n, placed] of a.placed.entries())
    if (placed !== b.placed[n]) return b.placed[n]! - placed;
  return a.cost - b.cost || a.used - b.used;
}

const sized = (input: RouteSearchInput) => {
  const stops = input.work.reduce((sum, one) => sum + one.stops.length, 0);
  if (input.runners.length > ROUTE_SEARCH_RUNNERS || stops > ROUTE_SEARCH_STOPS)
    throw new RouteSearchTooLarge();
};

interface Given {
  /** As in `Around`. */
  readonly at: ReadonlyMap<number, RouteWindow>;
  readonly turns: readonly RouteTurn[];
}

/** A plan that stands, read against the input: each piece of work whole and
 * once, and what is on board where it is. Whether it works is not asked. */
function standingDays(
  search: Search,
  standing: readonly RouteOrder[],
): {
  readonly tried: readonly Tried[];
  readonly taken: ReadonlySet<number>;
  /** The times it says it has; null: it says nothing of them. */
  readonly given: readonly (Given | null)[];
} {
  const { runners } = search;
  if (standing.some((one) => !runners.some(({ id }) => id === one.runnerId)))
    throw new RouteInputError('the plan names a runner that is not there');
  routeDistinct(
    standing.map(({ runnerId }) => runnerId),
    'a runner',
  );
  const stops = new Map(search.stops.map(({ stop }, n) => [stop.id, n]));
  const goods = new Map(search.goods.map((one, n) => [one.goods.id, n]));
  const read = (n: number | undefined) => {
    if (n === undefined || n < 0)
      throw new RouteInputError('the plan names something that is not there');
    return n;
  };
  const taken = new Set<number>();
  const all = runners.map((runner): Tried => {
    const one = standing.find(({ runnerId }) => runnerId === runner.id);
    if (!one) return search.nothing;
    if (!runner.base && one.stops.includes(null))
      throw new RouteInputError('the plan goes to a base that is not there');
    const tried: Tried = {
      order: tidy(
        one.stops.map((id) => (id === null ? BASE : read(stops.get(id)))),
      ),
      on: new Map(
        [...one.carriers].map(([id, carrier]) => [
          read(goods.get(id)),
          read(runner.carriers.findIndex((other) => other.id === carrier)),
        ]),
      ),
    };
    // Work stands there whole, once, or the plan was not read right.
    const made = tried.order.filter((n) => n !== BASE);
    const works = new Set(made.map((n) => search.stops[n]!.work));
    const parts = [...works].flatMap((n) => search.stopsOf[n]!);
    const goodsOn = [...works].flatMap((n) => search.goodsOf[n]!);
    if (
      [...works].some((n) => taken.has(n)) ||
      parts.length !== made.length ||
      new Set(made).size !== made.length ||
      goodsOn.length !== tried.on.size ||
      goodsOn.some((n) => !tried.on.has(n))
    )
      throw new RouteInputError('work stands in the plan in part or twice');
    for (const n of works) taken.add(n);
    for (const [n, c] of tried.on) {
      const { id, from } = search.goods[n]!.goods;
      const aboard = runner.onBoard.find((load) => load.id === id);
      if (from === 'aboard' && aboard?.carrierId !== runner.carriers[c]!.id)
        throw new RouteInputError('goods on board stand somewhere else');
    }
    return tried;
  });
  const given = runners.map(({ id, base }, at): Given | null => {
    const times = standing.find(({ runnerId }) => runnerId === id)?.times;
    if (!times) return null;
    const { order } = all[at]!;
    const rounds = order.filter((n) => n === BASE).length + 2;
    const turns: RouteTurn[] = [];
    const begins = times.map(({ stopId, begins: from, leaves: until }) => {
      readTurns([{ from, until }]);
      const n = stops.get(stopId);
      const round = Number(/^base (\d+)$/u.exec(stopId)?.[1]);
      const known =
        n === undefined
          ? base && order.length && round >= 1 && round <= rounds
          : order.includes(n);
      if (!known)
        throw new RouteInputError('a time for a stop that is not in the plan');
      const { sharedId }: RouteShares =
        n === undefined ? base! : search.stops[n]!.stop;
      if (sharedId != null && until > from)
        turns.push({ sharedId, from, until });
      return [n ?? -round, { from, until }] as const;
    });
    routeDistinct(
      begins.map(([n]) => String(n)),
      'a time',
    );
    return { at: new Map(begins), turns };
  });
  return { tried: all, taken, given };
}

/** Full whenever it is not one of these: a day with it keeps its turns. */
const onlyThen = (turns: readonly RouteTurn[], around: Around): Around => ({
  ...around,
  shared: new Map(
    [...around.shared].map(([id, windows]) => {
      const own = turns
        .filter(({ sharedId }) => sharedId === id)
        .sort((a, b) => a.from - b.from);
      if (!own.length) return [id, windows];
      const out: RouteWindow[] = [];
      let from = 0;
      for (const turn of own) {
        if (turn.from > from) out.push({ from, until: turn.from });
        from = Math.max(from, turn.until);
      }
      return [id, [...out, { from, until: Number.MAX_SAFE_INTEGER }]];
    }),
  ),
});

/** A whole day. `standing`: the plan it had, where there was one; what is kept
 * then begins from what worked, its carriers and trips to the base with it. */
export function planRoutes(
  input: RouteSearchInput,
  standing: readonly RouteOrder[] = [],
): RoutePlan {
  sized(input);
  const search = new Search(input);
  const { work, runners } = search;
  const all = work.map((_, n) => n);

  // What is kept comes first.
  const failed: number[] = [];
  const { tried: before, given } = standingDays(search, standing);
  const keeps = runners.map(({ id }) =>
    all
      .filter((n) => work[n]!.keep?.runnerId === id)
      .sort((a, b) => work[a]!.keep!.begins[0]! - work[b]!.keep!.begins[0]!),
  );
  const worksOf = ({ order }: Tried) =>
    new Set(order.flatMap((n) => (n === BASE ? [] : [search.stops[n]!.work])));
  type Start = { readonly day: Day; readonly fails: readonly number[] };
  const lone = runners.map((_, at): Start => {
    const works = keeps[at]!;
    if (!works.length) return { day: search.nothing, fails: [] };
    const stood = worksOf(before[at]!);
    const out = new Set([...stood].filter((n) => !works.includes(n)));
    const suits = (n: number) => search.suits[n]![at] !== null;
    // Without what is not kept; or with it, where that had made the room.
    const day = works.every((n) => stood.has(n) && suits(n))
      ? (search.without(at, before[at]!, out) ??
        ([...stood].every(suits) ? search.day(at, before[at]!) : null))
      : null;
    return day ? { day, fails: [] } : search.kept(at, works);
  });
  /** With the turns it had. */
  const asBefore = (at: number, day: Day, days: readonly Day[]) => {
    if (!given[at] || !day.order.length) return null;
    const around = onlyThen(given[at].turns, search.around(days));
    const got = search.again(at, day, around);
    return got && !search.crowded(days.with(at, got)) ? got : null;
  };
  /** One after the other: first who can have the turns they had, then the
   * others beside them. Who finds none is named. */
  const oneByOne = (): readonly Start[] => {
    let days: readonly Day[] = lone.map(() => search.nothing);
    const starts = [...lone];
    const set = (at: number, day: Day, fails = lone[at]!.fails) => {
      days = days.with(at, day);
      starts[at] = { day, fails };
    };
    const later: number[] = [];
    for (const [at, { day }] of lone.entries()) {
      const got = asBefore(at, day, days);
      if (got) set(at, got);
      else if (day.order.length) later.push(at);
    }
    for (const at of later) {
      const { day, fails } = lone[at]!;
      const around = search.around(days);
      const got = search.again(at, day, around);
      if (got) {
        set(at, got);
        continue;
      }
      const kept = search.kept(
        at,
        keeps[at]!.filter((n) => !fails.includes(n)),
        around,
      );
      const alone = kept.day.alone ?? search.day(at, kept.day);
      set(at, { ...kept.day, alone }, [...fails, ...kept.fails]);
    }
    return starts;
  };
  const together = (): readonly Start[] | null =>
    search
      .seated(lone.map(({ day }) => day))
      ?.map((day, at) => ({ day, fails: lone[at]!.fails })) ?? null;
  const failing = (starts: readonly Start[]) =>
    starts.reduce((sum, { fails }) => sum + fails.length, 0);
  let starts = given.some((one) => one)
    ? oneByOne()
    : (together() ?? oneByOne());
  // Rather new turns for all than work that is kept and has none.
  if (failing(starts) > failing(lone)) starts = together() ?? starts;
  for (const [at, { fails }] of starts.entries()) {
    if (fails.length) search.blocked.add(at);
    failed.push(...fails);
  }
  const base = starts.map(({ day }) => day);
  // Kept work may change its order and carrier like any other, if only it
  // stays: that counts before everything else.
  const stands = new Set(
    base.flatMap((day) =>
      day.order.flatMap((n) => (n === BASE ? [] : [search.stops[n]!.work])),
    ),
  );
  const blocked = (n: number) =>
    [...search.blocked].some(
      (at) => runners[at]!.id === work[n]!.keep?.runnerId,
    );
  const free = all.filter((n) => !blocked(n));

  let now = search.fill(
    base,
    free.filter((n) => !stands.has(n)),
  );
  let best = now;
  const { budget } = search;
  // The same numbers on every run.
  let state = 20_261_228;
  const roll = (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
  const far = (a: number, b: number) => {
    const [from, to] = [a, b].map(
      (n) => search.stops[search.stopsOf[n]![0]!]!.stop.placeId,
    );
    if (!from || !to) return Number.MAX_SAFE_INTEGER;
    return from === to
      ? 0
      : (search.travel(from, to)?.seconds ?? Number.MAX_SAFE_INTEGER);
  };
  let idle = 0;
  const patience = 300 + 6 * free.length;
  while (free.length && idle < patience && search.steps < budget) {
    idle += 1;
    const placed = free.filter((n) => !now.open.includes(n));
    if (!placed.length) break;
    const some = 1 + roll(Math.min(placed.length, 6));
    const first = placed[roll(placed.length)]!;
    const out = new Set<number>();
    const way = roll(3);
    if (way === 0) {
      // One runner's whole day.
      const day = now.days.find((one) =>
        one.order.some((n) => n !== BASE && search.stops[n]!.work === first),
      )!;
      for (const n of day.order) if (n !== BASE) out.add(search.stops[n]!.work);
    } else if (way === 1)
      // What lies near one another.
      for (const n of [...placed]
        .sort((a, b) => far(first, a) - far(first, b) || a - b)
        .slice(0, some))
        out.add(n);
    else
      for (let n = 0; n < some; n += 1) out.add(placed[roll(placed.length)]!);
    const days: Day[] = [];
    for (const [at, day] of now.days.entries()) {
      if (
        !day.order.some((n) => n !== BASE && out.has(search.stops[n]!.work))
      ) {
        days.push(day);
        continue;
      }
      const less = search.without(at, day, out);
      if (!less) break;
      days.push(less);
    }
    // Without one stop the rest may not work any more; then not this way.
    if (days.length < now.days.length) continue;
    const clear = search.seated(days);
    if (!clear) continue;
    const back = [...now.open, ...out].map((n) => [n, roll(1_000)] as const);
    // Mostly the most urgent first; at times not, as another order may let
    // both in. What is better is still judged by what is urgent.
    const urgent = roll(4) > 0;
    back.sort(
      (a, b) =>
        (urgent ? search.rank[a[0]]! - search.rank[b[0]]! : 0) ||
        a[1] - b[1] ||
        a[0] - b[0],
    );
    const next = search.fill(
      clear,
      back.map(([n]) => n),
      () => (roll(6) ? 0 : 1 + roll(3)),
    );
    if (compare(next, best) < 0) {
      best = next;
      idle = 0;
    }
    // A little worse is let through, so as not to stay in one corner.
    const same = next.placed.every((n, i) => n === best.placed[i]);
    if (compare(next, now) <= 0 || (same && next.cost <= best.cost * 1.03))
      now = next;
  }

  const settled = !free.length || search.steps < budget;
  const reason = (one: number): RouteNotPlaced => {
    const may = runners.flatMap((_, at) =>
      search.suits[one]![at] === null ? [] : [at],
    );
    if (
      search.shared.length &&
      best.days.some((day, at) => search.added(at, day, one).length)
    )
      return { kind: 'noTurnFound' };
    if (!may.length) return { kind: search.lacks.get(one) ?? 'suitsNobody' };
    const because = [];
    let sure = true;
    for (const at of may) {
      const ways = search.ways(at, search.nothing, one);
      const tries = ways.list
        .slice(0, CHECKS)
        .map((way) => search.check(search.route(at, way)));
      if (tries.some(({ times }) => times)) return { kind: 'noRoomFound' };
      const { problems } = tries.reduce((a, b) =>
        b.problems.length < a.problems.length ? b : a,
      );
      // What is not known stops it in any case. Else it is sure only where all
      // was tried, and nothing on board or in the way had a part in it.
      sure &&=
        problems.some(({ kind }) => kind.endsWith('NotKnown')) ||
        (ways.all &&
          tries.length === ways.list.length &&
          !runners[at]!.onBoard.length &&
          !problems.some(({ kind }) => kind === 'inTheWay'));
      because.push({ runnerId: runners[at]!.id, problems });
    }
    return sure ? { kind: 'notEvenAlone', because } : { kind: 'noRoomFound' };
  };
  return {
    routes: best.days.flatMap((day, at) =>
      day.order.length ? [search.planned(at, best.days)] : [],
    ),
    notPlaced: [
      ...failed.map((one) => ({
        workId: work[one]!.id,
        reason: {
          kind: 'keptButFails',
          runnerId: work[one]!.keep!.runnerId,
        } as const,
      })),
      ...best.open.map((one) => ({
        workId: work[one]!.id,
        reason: reason(one),
      })),
    ],
    leftAlone: [...search.blocked].map((at) => runners[at]!.id),
    notKept: search.notKept(best.days),
    cost: best.cost,
    settled,
    steps: search.steps,
  };
}

/** The best place for one new piece of work with each runner, the one that
 * keeps the most wishes first, then the cheapest; everything else stays as it is. A runner whose day does not work as
 * it stands gets nothing new, and is named. */
export function fitInRoutes(
  input: RouteSearchInput,
  standing: readonly RouteOrder[],
  workId: string,
): {
  readonly places: readonly RoutePlace[];
  readonly leftAlone: readonly string[];
} {
  sized(input);
  const search = new Search(input);
  const { runners } = search;
  const work = search.work.findIndex(({ id }) => id === workId);
  if (work < 0) throw new RouteInputError('the new work is not there');
  const { tried, taken, given } = standingDays(search, standing);
  if (taken.has(work))
    throw new RouteInputError('the new work stands in the plan already');
  const lone = runners.map((_, at): Day => {
    const one = tried[at]!;
    if (!one.order.length) return search.nothing;
    // Nor does it stand where somebody has work that is not for them.
    const works = one.order.flatMap((n) =>
      n === BASE ? [] : [search.stops[n]!.work],
    );
    const day = works.some((n) => search.suits[n]![at] === null)
      ? null
      : search.day(at, one);
    // Nor at another time than the one it is kept at.
    const moved = one.order.some((n) => {
      const kept = n === BASE ? undefined : search.stops[n]!.stop.at;
      return (
        kept !== undefined && kept !== (given[at]?.at.get(n)?.from ?? kept)
      );
    });
    if (!day || moved) {
      search.blocked.add(at);
      // It is still there at its time, whatever is wrong with its day.
      search.held.push(...(given[at]?.turns ?? []));
      return search.nothing;
    }
    return day;
  });
  // Times that are given stay; the others find theirs beside them.
  const asGiven = lone.map((day, at) => day.order.length > 0 && !!given[at]);
  let days = asGiven.includes(true) ? null : search.seated(lone);
  if (!days) {
    days = lone.map(() => search.nothing);
    for (const pass of [true, false])
      for (const [at, day] of lone.entries()) {
        if (asGiven[at] !== pass || !day.order.length) continue;
        const around = search.around(days);
        const got = search.again(
          at,
          day,
          pass ? { ...around, at: given[at]!.at } : around,
        );
        if (got && !search.crowded(days.with(at, got)))
          days = days.with(at, got);
        else {
          search.blocked.add(at);
          search.held.push(...(given[at]?.turns ?? []));
        }
      }
  }
  const stand = days;
  if (search.work.some((one, n) => one.keep && n !== work && !taken.has(n)))
    throw new RouteInputError('kept work is not in the plan');
  const before = search.total(stand).cost;
  const places = runners
    .flatMap((_, at) => {
      const day = search.place(stand, at, work);
      if (!day) return [];
      const then = stand.with(at, day);
      return [
        {
          route: search.planned(at, then),
          added: search.total(then).cost - before,
          notKept: search.notKept(then),
        },
      ];
    })
    .sort((a, b) => a.notKept.length - b.notKept.length || a.added - b.added);
  return {
    places,
    leftAlone: [...search.blocked].map((at) => runners[at]!.id),
  };
}

/** Of these wishes the ones that go round in a circle: not all of them can be
 * kept, whatever the plan. */
export function routeWishCircle(
  wishes: readonly RouteWish[],
): readonly RouteWish[] {
  const after = new Map<string, string[]>();
  for (const one of wishes)
    if (one.kind === 'before')
      after.set(one.workId, [...(after.get(one.workId) ?? []), one.otherId]);
  return wishes.filter((one) => {
    if (one.kind !== 'before') return false;
    const seen = new Set([one.otherId]);
    for (const id of seen)
      for (const next of after.get(id) ?? []) seen.add(next);
    return seen.has(one.workId);
  });
}
