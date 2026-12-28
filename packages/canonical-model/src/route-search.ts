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
  type RouteTravel,
} from './route-check.js';
import {
  routeDistinct,
  RouteInputError,
  routeWhole,
  type RouteCarrier,
  type RouteLimit,
  type RouteLoad,
} from './route-load.js';

export const ROUTE_SEARCH_RUNNERS = 20;
export const ROUTE_SEARCH_STOPS = 100;
/** One step is one stop or load looked at in one check: some 3 to 4 s of work.
 * A caller that can wait may give more, and gets a better plan for it. */
export const ROUTE_SEARCH_STEPS = 1_500_000;
export class RouteSearchTooLarge extends Error {
  constructor() {
    super('This plan has more to try than one plan may.');
  }
}

/** Something that goes along with the work. */
export interface RouteGoods extends Omit<RouteLoad, 'carrierId'> {
  /** A stop of the same work, the base, or on board already. */
  readonly from: { readonly stopId: string } | 'base' | 'aboard';
  readonly to: { readonly stopId: string } | 'base';
}

/** Placed whole or not at all, with one runner. */
export interface RouteWork {
  readonly id: string;
  readonly name: string;
  /** The higher, the sooner it is placed. */
  readonly priority: number;
  /** In the order they have to be made. */
  readonly stops: readonly Omit<RouteStop, 'on' | 'off' | 'after'>[];
  readonly goods: readonly RouteGoods[];
  /** Stays with this runner, each stop at its time. */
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
  readonly base: Pick<
    RouteStop,
    'placeId' | 'windows' | 'within' | 'mayBeLate' | 'seconds'
  > | null;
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
  /** For each second the longest day is longer than the shortest. */
  readonly uneven: number;
  /** For each runner that goes out. */
  readonly runner: number;
}

export interface RouteSearchInput {
  readonly runners: readonly RouteRunner[];
  readonly work: readonly RouteWork[];
  readonly prices: RoutePrices;
  readonly travel: (from: string, to: string) => RouteTravel | null;
  /** What it costs beside that when this runner does this work; null: may not. */
  readonly suits: (workId: string, runnerId: string) => number | null;
  readonly steps?: number;
}

/** One runner's day, as it is kept: enough to check it again. */
export interface RouteOrder {
  readonly runnerId: string;
  /** Stops by ID; null: back to the base. */
  readonly stops: readonly (string | null)[];
  /** By goods, the carrier it stands on. */
  readonly carriers: ReadonlyMap<string, string>;
}
export interface PlannedRoute extends RouteOrder {
  /** What was checked, the stops at the base included. */
  readonly input: RouteInput;
  readonly checked: CheckedRoute;
  readonly cost: number;
}

export type RouteNotPlaced =
  /** Nobody may do it. */
  | { readonly kind: 'suitsNobody' }
  /** Not even with nothing else to do; why, for each who may. */
  | {
      readonly kind: 'notEvenAlone';
      readonly because: readonly {
        readonly runnerId: string;
        readonly problems: readonly RouteProblem[];
      }[];
    }
  /** Its own time or runner no longer works. */
  | { readonly kind: 'keptButFails'; readonly runnerId: string }
  | { readonly kind: 'noRoomFound' };

export interface RoutePlan {
  readonly routes: readonly PlannedRoute[];
  readonly notPlaced: readonly {
    readonly workId: string;
    readonly reason: RouteNotPlaced;
  }[];
  /** Runners left out: what they have to keep does not work. */
  readonly leftAlone: readonly string[];
  readonly cost: number;
  /** False: it stopped because its steps were used up. */
  readonly settled: boolean;
  readonly steps: number;
}

export interface RoutePlace {
  readonly route: PlannedRoute;
  /** What the whole plan costs more than before. */
  readonly added: number;
}

const BASE = -1;
/** One runner's day inside the search. */
interface Day {
  /** Stops by number; BASE: back to the base. */
  readonly order: readonly number[];
  /** By number of the goods, the number of the carrier. */
  readonly on: ReadonlyMap<number, number>;
  readonly cost: number;
  /** Its length, for `uneven`; null: it does not go out. */
  readonly length: number | null;
}
interface Plan {
  readonly days: readonly Day[];
  readonly open: readonly number[];
  /** How much work of each priority is placed, the highest first. */
  readonly placed: readonly number[];
  readonly cost: number;
  readonly used: number;
}
type Tried = Pick<Day, 'order' | 'on'>;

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
    readonly stop: RouteWork['stops'][number];
  }[];
  readonly goods: readonly {
    readonly work: number;
    readonly goods: RouteGoods;
  }[];
  readonly stopsOf: readonly (readonly number[])[];
  readonly goodsOf: readonly (readonly number[])[];
  readonly suits: readonly (readonly (number | null)[])[];
  readonly priorities: readonly number[];
  readonly travel: RouteInput['travel'];
  readonly blocked = new Set<number>();
  steps = 0;
  private readonly best = new Map<string, readonly Day[]>();

  constructor(readonly input: RouteSearchInput) {
    this.runners = [...input.runners].sort(byNameThenId);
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
        stop: one.keep
          ? {
              ...stop,
              windows: [
                { from: one.keep.begins[n]!, until: one.keep.begins[n]! },
              ],
              within: 'begin' as const,
              mayBeLate: false,
            }
          : stop,
      })),
    );
    this.goods = this.work.flatMap((one, work) =>
      one.goods.map((goods) => ({ work, goods })),
    );
    const of = (list: readonly { readonly work: number }[]) =>
      this.work.map((_, work) =>
        list.flatMap((one, n) => (one.work === work ? [n] : [])),
      );
    this.stopsOf = of(this.stops);
    this.goodsOf = of(this.goods);
    this.readable();
    this.after = this.stops.map(({ work }, n) =>
      this.stopsOf[work]!.filter((other) => other < n).map(
        (other) => this.stops[other]!.stop.id,
      ),
    );
    const number = new Map(this.stops.map(({ stop }, n) => [stop.id, n]));
    this.moves = this.goods.map(({ work, goods: { from, to } }) => {
      const own = this.stopsOf[work]!;
      const off = to === 'base' ? own.at(-1)! : number.get(to.stopId)!;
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
    this.priorities = [...new Set(this.work.map((one) => one.priority))];
    this.suits = this.work.map((work) =>
      this.runners.map((runner) => {
        if (work.keep && work.keep.runnerId !== runner.id) return null;
        const aboard = work.goods.filter((one) => one.from === 'aboard');
        if (
          aboard.some(({ id }) => !runner.onBoard.some((one) => one.id === id))
        )
          return null;
        if (
          !runner.base &&
          work.goods.some((one) => one.from === 'base' || one.to === 'base')
        )
          return null;
        const costs = input.suits(work.id, runner.id);
        return costs === null ? null : routeWhole(costs, 'a price');
      }),
    );
    const known = new Map<string, Map<string, RouteTravel | null>>();
    this.travel = (from, to) => {
      let row = known.get(from);
      if (!row) known.set(from, (row = new Map()));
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
      for (const { from, to } of one.goods) {
        const comes = typeof from === 'object' ? at(from.stopId) : -1;
        const goes = to === 'base' ? one.stops.length : at(to.stopId);
        if (comes >= goes || (from === 'base' && to === 'base'))
          throw new RouteInputError('goods come off before they go on');
      }
    }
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
  route(at: number, day: Tried): RouteInput {
    const runner = this.runners[at]!;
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
    const stops: RouteStop[] = [];
    const base = (round: number) => {
      const [loads, comes] = [on.get(-1 - round), off.get(-1 - round)];
      const asked = round > 0 && round <= last;
      if (runner.base && (asked || loads || comes))
        stops.push({
          ...runner.base,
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
      stops.push({
        ...this.stops[one]!.stop,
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
  day(at: number, tried: Tried): Day | null {
    if (!tried.order.length) return { ...tried, cost: 0, length: null };
    const input = this.route(at, tried);
    const { times, loading } = this.check(input);
    if (!times) return null;
    const { prices } = this.input;
    let aside = 0;
    for (const stop of loading.stops)
      for (const id of stop.aside) aside += this.asides.get(id)!;
    return {
      ...tried,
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

  /** Every way to put this work into that order. */
  *ways(at: number, day: Tried, work: number): Generator<Tried> {
    const parts = this.stopsOf[work]!;
    const goods = this.goodsOf[work]!;
    const runner = this.runners[at]!;
    const seen = new Set<string>();
    const loads = goods.some((n) => {
      const { from, to } = this.goods[n]!.goods;
      return from === 'base' || to === 'base';
    });
    const orders: number[][] = [];
    const put = (order: readonly number[], n: number, from: number) => {
      if (n === parts.length) {
        const clean = tidy(order);
        const key = clean.join();
        if (!seen.has(key)) orders.push(clean);
        seen.add(key);
        return;
      }
      // From the end, so that of two that cost the same the later is behind.
      for (let p = order.length; p >= from; p -= 1) {
        const [head, tail] = [order.slice(0, p), order.slice(p)];
        const one = parts[n]!;
        put([...head, one, ...tail], n + 1, p + 1);
        if (loads) {
          put([...head, BASE, one, ...tail], n + 1, p + 2);
          put([...head, one, BASE, ...tail], n + 1, p + 1);
          put([...head, BASE, one, BASE, ...tail], n + 1, p + 2);
        }
      }
    };
    put(day.order, 0, 0);
    const stands = this.standings(runner, goods);
    for (const order of orders)
      for (const on of stands) yield { order, on: new Map([...day.on, ...on]) };
  }

  /** On which carriers the goods may stand: each by itself while that is few,
   * else all of them on one. */
  private standings(
    runner: RouteRunner,
    goods: readonly number[],
  ): (readonly (readonly [number, number])[])[] {
    const each = goods.map((n) => {
      const { id, from } = this.goods[n]!.goods;
      if (from !== 'aboard') return runner.carriers.map((_, c) => c);
      const { carrierId } = runner.onBoard.find((one) => one.id === id)!;
      return [runner.carriers.findIndex((one) => one.id === carrierId)];
    });
    if (each.reduce((sum, list) => sum * list.length, 1) <= 16)
      return each.reduce<(readonly (readonly [number, number])[])[]>(
        (all, list, n) =>
          all.flatMap((head) =>
            list.map((c) => [...head, [goods[n]!, c] as const]),
          ),
        [[]],
      );
    return runner.carriers.map((_, c) =>
      goods.map(
        (n, i) => [n, each[i]!.includes(c) ? c : each[i]![0]!] as const,
      ),
    );
  }

  /** The cheapest ways to add this work to that day, at most three. */
  added(at: number, day: Day, work: number): readonly Day[] {
    if (this.suits[work]![at] === null || this.blocked.has(at)) return [];
    const key = `${at}|${work}|${day.order.join()}|${[...day.on]
      .sort((a, b) => a[0] - b[0])
      .join(';')}`;
    const known = this.best.get(key);
    if (known) return known;
    let best: Day[] = [];
    // The shortest way first: once three are cheaper than the way alone of the
    // next, no later one can be among them.
    const ways = [...this.ways(at, day, work)].map((way) => ({
      way,
      least: this.least(at, way.order),
    }));
    ways.sort((a, b) => a.least - b.least);
    for (const { way, least } of ways) {
      if (best[2] && least >= best[2].cost) break;
      const got = this.day(at, way);
      if (got)
        best = [...best, got].sort((a, b) => a.cost - b.cost).slice(0, 3);
    }
    // Enough for one plan; a day asked for again is worked out again.
    if (this.best.size > 200_000) this.best.clear();
    this.best.set(key, best);
    return best;
  }

  /** All days together, and how many runners go out. */
  total(days: readonly Day[]): Pick<Plan, 'cost' | 'used'> {
    let [sum, used, longest, shortest] = [0, 0, 0, Infinity];
    for (const { cost, length } of days) {
      sum += cost;
      if (length === null) continue;
      used += 1;
      longest = Math.max(longest, length);
      shortest = Math.min(shortest, length);
    }
    const uneven = used ? longest - shortest : 0;
    return {
      cost: routeWhole(sum + uneven * this.input.prices.uneven, 'the cost'),
      used,
    };
  }
  plan(days: readonly Day[], open: readonly number[]): Plan {
    const left = new Set(open);
    return {
      days,
      open,
      placed: this.priorities.map(
        (priority) =>
          this.work.filter(
            (one, n) => one.priority === priority && !left.has(n),
          ).length,
      ),
      ...this.total(days),
    };
  }

  /** Puts these in, one by one, each where the whole plan costs least; or,
   * where `other` says so, at the next best place: the best one may stand in
   * the way of what comes after. */
  fill(
    days: readonly Day[],
    work: readonly number[],
    other: () => number = () => 0,
  ): Plan {
    const now = [...days];
    const open: number[] = [];
    for (const one of work) {
      const places = now
        .flatMap((_, at) =>
          this.added(at, now[at]!, one).map((day) => ({
            at,
            day,
            ...this.total(now.with(at, day)),
          })),
        )
        .sort((a, b) => a.cost - b.cost || a.used - b.used);
      const place = places[Math.min(other(), places.length - 1)];
      if (place) now[place.at] = place.day;
      else open.push(one);
    }
    return this.plan(now, open);
  }

  planned(at: number, day: Day): PlannedRoute {
    const input = this.route(at, day);
    return {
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
      checked: checkRoute(input),
      cost: day.cost,
    };
  }

  readonly nothing: Day = {
    order: [],
    on: new Map(),
    cost: 0,
    length: null,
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

export function planRoutes(input: RouteSearchInput): RoutePlan {
  sized(input);
  const search = new Search(input);
  const { work, runners } = search;
  const all = work.map((_, n) => n);

  // What is kept comes first. One that finds no place is tried again before
  // the others: they may only have stood where it has to.
  let base: Day[] = runners.map(() => search.nothing);
  const failed: number[] = [];
  for (const [at, runner] of runners.entries()) {
    let kept = all.filter((n) => work[n]!.keep?.runnerId === runner.id);
    const first = new Set<number>();
    for (;;) {
      let day = search.nothing;
      const stuck = kept.find((one) => {
        const [next] = search.added(at, day, one);
        day = next ?? day;
        return !next;
      });
      if (stuck === undefined) {
        base = base.with(at, day);
        break;
      }
      if (first.has(stuck)) {
        search.blocked.add(at);
        failed.push(...kept);
        break;
      }
      first.add(stuck);
      kept = [stuck, ...kept.filter((one) => one !== stuck)];
    }
  }
  const free = all.filter((n) => !work[n]!.keep);

  let now = search.fill(base, free);
  let best = now;
  const budget = input.steps ?? ROUTE_SEARCH_STEPS;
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
      for (const n of day.order)
        if (n !== BASE && !work[search.stops[n]!.work]!.keep)
          out.add(search.stops[n]!.work);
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
      const less = search.day(at, {
        order: tidy(
          day.order.filter(
            (n) => n === BASE || !out.has(search.stops[n]!.work),
          ),
        ),
        on: new Map(
          [...day.on].filter(([n]) => !out.has(search.goods[n]!.work)),
        ),
      });
      if (!less) break;
      days.push(less);
    }
    // Without one stop the rest may not work any more; then not this way.
    if (days.length < now.days.length) continue;
    const back = [...now.open, ...out].map((n) => [n, roll(1_000)] as const);
    // Mostly the most urgent first; at times not, as another order may let
    // both in. What is better is still judged by what is urgent.
    const urgent = roll(4) > 0;
    back.sort(
      (a, b) =>
        (urgent ? work[b[0]]!.priority - work[a[0]]!.priority : 0) ||
        a[1] - b[1] ||
        a[0] - b[0],
    );
    const next = search.fill(
      days,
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
    if (!may.length) return { kind: 'suitsNobody' };
    const because = [];
    for (const at of may) {
      const tries = [...search.ways(at, search.nothing, one)].map((way) =>
        search.check(search.route(at, way)),
      );
      if (tries.some(({ times }) => times)) return { kind: 'noRoomFound' };
      const least = tries.reduce((a, b) =>
        b.problems.length < a.problems.length ? b : a,
      );
      because.push({
        runnerId: runners[at]!.id,
        problems: least.problems,
      });
    }
    return { kind: 'notEvenAlone', because };
  };
  return {
    routes: best.days.flatMap((day, at) =>
      day.order.length ? [search.planned(at, day)] : [],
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
    cost: best.cost,
    settled,
    steps: search.steps,
  };
}

/** The best place for one new piece of work with each runner, the cheapest
 * first; everything else stays as it is. A runner whose day does not work as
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
  const taken = new Set<number>([work]);
  const days = runners.map((runner, at): Day => {
    const one = standing.find(({ runnerId }) => runnerId === runner.id);
    if (!one) return search.nothing;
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
    const day = search.day(at, tried);
    if (!day) search.blocked.add(at);
    return day ?? search.nothing;
  });
  const before = search.total(days).cost;
  const places = runners
    .flatMap((_, at) => {
      const [day] = search.added(at, days[at]!, work);
      return day
        ? [
            {
              route: search.planned(at, day),
              added: search.total(days.with(at, day)).cost - before,
            },
          ]
        : [];
    })
    .sort((a, b) => a.added - b.added);
  return {
    places,
    leftAlone: [...search.blocked].map((at) => runners[at]!.id),
  };
}
