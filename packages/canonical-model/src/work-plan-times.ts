/**
 * SHOP-PLAN-2: places work that needs several machines and people at once, or
 * that is not cut by the end of a shift. `planWork` keeps the order, the links
 * between work and every word about a start; this file only finds the time.
 *
 * Every piece of work placed here has a time of day. It goes on only while all
 * it still needs are free together, and each of them is taken for just that
 * time. The first moment at which it can begin wins, then the earliest end,
 * then the order of the candidates (name, then ID). It reads no clock, tries
 * each moment once, and counts its steps: over the limit there is no plan.
 */
import type {
  PlannedWork,
  WorkGap,
  WorkItem,
  WorkNotPlanned,
  WorkResource,
} from './work-plan.js';

/** A machine or person one piece of work needs beside its first one. */
export interface WorkPlace {
  /** The one a person chose: it stays. */
  readonly resourceId: string | null;
  /** Where nobody is chosen, those who can do it, in the order they are asked;
   * null: the plan does not choose. */
  readonly of: readonly string[] | null;
  /** Seconds from the beginning of the work; null: as long as the work. */
  readonly needed: number | null;
  /** SHOP-PLAN-3: the work stands there afterwards. */
  readonly stands?: WorkStand;
  /** ... and it is not needed before: a place for only after the work. */
  readonly only?: true;
}
/** SHOP-PLAN-3: how long the work stands in a place after its end, round the
 * clock, and how many places of it that takes. */
export interface WorkStand {
  readonly seconds: number;
  readonly places: number;
}
/** Work that is done and still stands somewhere, until then. */
export interface WorkStanding {
  readonly id: string;
  /** Null: the plan had chosen the place, and nothing says which it was. */
  readonly resourceId: string | null;
  readonly of: readonly string[] | null;
  readonly until: number;
  readonly places: number;
  /** Its own bookings of such places, uncut; they count once. */
  readonly around?: readonly WorkAround[];
}
export interface WorkAround {
  readonly resourceId: string;
  readonly from: number;
  readonly until: number;
}
/** Where one piece of work stands. */
export interface StandsAt {
  readonly resourceId: string;
  /** The plan chose the place. */
  readonly chosen: boolean;
  readonly from: number;
  readonly until: number;
  readonly places: number;
}
export interface WorkStands {
  readonly at: readonly StandsAt[];
  /** No place for it afterwards, or not all it needs: it has begun, or it is
   * booked, so it does not wait for one. */
  readonly missing: boolean;
  /** It begins later than it could, so that there is a place afterwards. */
  readonly waited: boolean;
}
/** Whose hours the clock of the work adds up. */
export type WorkClockedBy = 'first' | 'also' | 'all';

/** Steps one plan may take: some 3 s of work; then it says so. */
export const WORK_PLAN_STEPS = 120_000_000;
export class WorkPlanTooLarge extends Error {
  constructor() {
    super('This work plan has more to try than one plan may.');
  }
}

const QUARTER = 900;

interface Stretch {
  readonly from: number;
  readonly until: number;
}
const length = (list: readonly Stretch[]) =>
  list.reduce((sum, s) => sum + s.until - s.from, 0);
/** In order, stretches that touch joined. */
function joined(list: readonly Stretch[]): Stretch[] {
  const out: Stretch[] = [];
  for (const s of [...list].sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && s.from <= last.until)
      out[out.length - 1] = {
        from: last.from,
        until: Math.max(last.until, s.until),
      };
    else out.push(s);
  }
  return out;
}
/** The first `seconds` of these stretches, in the order given. */
function firstOf(list: readonly Stretch[], seconds: number): Stretch[] {
  let open = seconds;
  return list.flatMap((s) => {
    const take = Math.min(open, s.until - s.from);
    open -= take;
    return take > 0 ? [{ from: s.from, until: s.from + take }] : [];
  });
}
const outside = (list: readonly Stretch[], cut: readonly Stretch[]) =>
  cut.reduce<readonly Stretch[]>(
    (left, c) =>
      left.flatMap((s) =>
        c.until <= s.from || c.from >= s.until
          ? [s]
          : [
              { from: s.from, until: Math.max(s.from, c.from) },
              { from: Math.min(s.until, c.until), until: s.until },
            ].filter((x) => x.until > x.from),
      ),
    list,
  );

/** What the days of a resource still give, where its own hours a day are less
 * than its shift: seconds by day. Null: a day gives all its free time. */
type Budget = ReadonlyMap<number, number> | null;

/** The free time of one resource: stretches in order, each with its places. */
class Free {
  constructor(
    readonly gaps: readonly WorkGap[],
    private readonly budget: Budget,
    private readonly dayAt: (t: number) => number,
    private readonly count: () => void,
  ) {}
  /** The first stretch that ends after `t`. */
  private at(t: number): number {
    let [low, high] = [0, this.gaps.length];
    while (low < high) {
      this.count();
      const middle = (low + high) >> 1;
      if (this.gaps[middle]!.until > t) high = middle;
      else low = middle + 1;
    }
    return low;
  }
  /** Seconds that the day of `t` still gives. */
  gives(t: number): number {
    return this.budget?.get(this.dayAt(t)) ?? (this.budget ? 0 : Infinity);
  }
  /** Until when this many places stay free from `t` on; null: not free then.
   * `used`: what the same work had of this day already. */
  until(t: number, places = 1, used = 0): number | null {
    let n = this.at(t);
    let end: number | null = null;
    for (; n < this.gaps.length; n += 1) {
      this.count();
      const g = this.gaps[n]!;
      if (g.places < places || g.from > (end ?? t)) break;
      end = g.until;
      // The next day has hours of its own.
      if (this.budget) break;
    }
    if (end === null || !this.budget) return end;
    const last = Math.min(end, t + this.gives(t) - used);
    return last > t ? last : null;
  }
  /** The first moment from `t` on with this many places; null: never. */
  next(t: number, places = 1, used = 0): number | null {
    for (let n = this.at(t); n < this.gaps.length; n += 1) {
      this.count();
      const g = this.gaps[n]!;
      const from = Math.max(t, g.from);
      const had = this.budget && this.dayAt(from) === this.dayAt(t) ? used : 0;
      if (g.places >= places && this.gives(from) > had) return from;
    }
    return null;
  }
  /** The first stretch that begins after `t`: only there can more be free. */
  change(t: number): number | null {
    let n = this.at(t);
    if (n < this.gaps.length && this.gaps[n]!.from <= t) n += 1;
    return this.gaps[n]?.from ?? null;
  }
  /** Whether one place is free in all of these stretches. */
  covers(list: readonly Stretch[]): boolean {
    const days = new Map<number, number>();
    for (const s of list) {
      let t = s.from;
      for (let n = this.at(t); t < s.until; n += 1) {
        this.count();
        const g = this.gaps[n];
        if (!g || g.from > t) return false;
        t = g.until;
      }
      const day = this.dayAt(s.from);
      days.set(day, (days.get(day) ?? 0) + s.until - s.from);
    }
    return (
      this.budget === null ||
      [...days].every(([day, seconds]) => seconds <= this.budget!.get(day)!)
    );
  }
  /** The first moment from `t` on from which this many places are free without
   * a break for so many seconds; null: never. */
  fits(from: number, seconds: number, places: number): number | null {
    for (let t: number | null = from; t !== null;) {
      const until = this.until(t, places);
      if (until !== null && until >= t + seconds) return t;
      t = this.next(until ?? t, places);
    }
    return null;
  }
  private spend(list: readonly Stretch[], sign: 1 | -1): Budget {
    if (!this.budget) return null;
    const budget = new Map(this.budget);
    for (const s of list) {
      const day = this.dayAt(s.from);
      budget.set(day, (budget.get(day) ?? 0) + sign * (s.until - s.from));
    }
    return budget;
  }
  /** One place less in each of these stretches, or so many. What stands there
   * takes none of the hours a day that the resource itself has. */
  without(taken: readonly Stretch[], places = 1, stands = false): Free {
    let out: WorkGap[] = [];
    let n = 0;
    const cuts = joined(taken);
    for (const g of this.gaps) {
      this.count();
      while (n < cuts.length && cuts[n]!.until <= g.from) n += 1;
      let from = g.from;
      for (let m = n; m < cuts.length && cuts[m]!.from < g.until; m += 1) {
        const c = cuts[m]!;
        const [a, b] = [Math.max(from, c.from), Math.min(g.until, c.until)];
        if (a > from) out.push({ ...g, from, until: a });
        if (b > a && g.places > places)
          out.push({ from: a, until: b, places: g.places - places });
        from = Math.max(from, b);
      }
      if (from < g.until) out.push({ ...g, from });
    }
    out = out.filter((g) => g.until > g.from);
    return new Free(
      out,
      stands ? this.budget : this.spend(taken, -1),
      this.dayAt,
      this.count,
    );
  }
  /** One place more in these stretches, which the work itself has booked. */
  more(own: readonly Stretch[]): Free {
    if (!own.length) return this;
    const cuts = joined(own);
    const edges = [
      ...new Set([...this.gaps, ...cuts].flatMap((s) => [s.from, s.until])),
    ].sort((a, b) => a - b);
    const out: WorkGap[] = [];
    for (let n = 1; n < edges.length; n += 1) {
      this.count();
      const [from, until] = [edges[n - 1]!, edges[n]!];
      const has = this.gaps[this.at(from)];
      const places =
        (has && has.from <= from ? has.places : 0) +
        (cuts.some((c) => c.from <= from && c.until >= until) ? 1 : 0);
      if (places) out.push({ from, until, places });
    }
    return new Free(out, null, this.dayAt, this.count);
  }
  /** With the work's own booked time free as well. */
  with(own: readonly Stretch[]): Free {
    if (!own.length) return this;
    const added = own.flatMap((s) =>
      outside([s], this.gaps).map((x) => ({ ...x, places: 1 })),
    );
    return new Free(
      [...this.gaps, ...added].sort((a, b) => a.from - b.from),
      this.spend(added, 1),
      this.dayAt,
      this.count,
    );
  }
}

/** The free stretches of a resource over all days. */
function freeOf(
  resource: WorkResource,
  dayAt: (t: number) => number,
  count: () => void,
): Free {
  const gaps = resource.days.flatMap((day) => day.free ?? []);
  const less = resource.days.some(
    (day) =>
      (day.free ?? []).reduce(
        (sum, g) => sum + (g.until - g.from) * g.places,
        0,
      ) >
      day.left + 1,
  );
  return new Free(
    gaps,
    less
      ? new Map(resource.days.map((day, at) => [at, day.left] as const))
      : null,
    dayAt,
    count,
  );
}

/** One place as it is searched: named, or among several. */
interface Place {
  /** Where it stands: 0 is the work's first machine or person. */
  readonly at: number;
  readonly named: string | null;
  readonly of: readonly string[];
  /** Seconds still needed, from where the work stands now. */
  readonly length: number;
}
interface Chosen {
  readonly place: Place;
  readonly id: string;
  /** Its time, where that is not the first part of the run (a booking). */
  readonly time?: readonly Stretch[];
}
interface Found {
  readonly start: number;
  readonly chosen: readonly Chosen[];
  /** The time the work goes on, in the order it is worked. */
  readonly run: readonly Stretch[];
}
/** Work with a booking of its own: that time stands, and who else it needs
 * is held for it. Agreed work does this before anything is placed. */
interface Held {
  readonly booked: readonly Stretch[];
  readonly chosen: readonly Chosen[];
  /** Places whose machine or person is not free then, and those with nobody. */
  readonly missing: readonly Place[];
}
const timeOf = (c: Chosen, run: readonly Stretch[]) =>
  c.time ?? firstOf(run, c.place.length);

/** What the plan says of the machines and people of one piece of work. */
export interface WorkPlaces {
  /** When it begins and ends, on the clock of `WorkDayRoom.free`. */
  readonly starts: number;
  readonly ends: number;
  /** The plan chose the first machine or person. */
  readonly chosen: boolean;
  readonly also: readonly {
    readonly resourceId: string;
    readonly chosen: boolean;
    readonly days: PlannedWork['days'];
    /** The part of `days` that lies in the work's own bookings. */
    readonly booked: PlannedWork['days'];
  }[];
  /** It began later than one of them could have. */
  readonly waited: boolean;
  /** Those the others had to wait for; none where each was free before, only
   * never all at one moment. */
  readonly heldBy: readonly string[];
  /** Named, and not free at its booked time. */
  readonly missing: readonly string[];
  /** How many places nobody was free for at its booked time. */
  readonly short: number;
}

/** The same with days counted from today. */
interface PlacedDay {
  readonly at: number;
  readonly seconds: number;
}
type PlacedPlaces = Omit<WorkPlaces, 'also'> & {
  readonly also: readonly (Omit<
    WorkPlaces['also'][number],
    'days' | 'booked'
  > & {
    readonly days: readonly PlacedDay[];
    readonly booked: readonly PlacedDay[];
  })[];
};

/** What `planWork` lends: its order, its words, and what it knows already. */
export interface TimedHost {
  readonly items: ReadonlyMap<string, WorkItem>;
  readonly resources: ReadonlyMap<string, WorkResource>;
  /** Where each day begins (0 is today), and where the last one ends. */
  readonly midnights: readonly number[];
  readonly clockedBy: (w: WorkItem) => WorkClockedBy;
  /** SHOP-PLAN-3: now, as today's hours are counted. */
  readonly now: number;
  refuse(id: string, reason: WorkNotPlanned, of?: readonly string[]): void;
  /** Refuses all of them where one is; true when that was so. */
  holdBack(ids: readonly string[]): boolean;
  /** The moments that decide the start, the latest of them last. */
  floorsOf(
    free: readonly WorkItem[],
    booked: readonly WorkItem[],
  ): readonly Floor[];
  finish(
    w: WorkItem,
    result: {
      readonly resourceId: string;
      readonly days: readonly {
        readonly at: number;
        readonly seconds: number;
      }[];
      readonly first: number;
      readonly last: number;
      readonly booked: readonly {
        readonly at: number;
        readonly seconds: number;
      }[];
      readonly promised: number | null;
      readonly remaining: number;
      readonly places: PlacedPlaces | null;
    },
    stands: WorkStands | undefined,
    /** The moment all of them begin, and who could not begin before. */
    moment: { readonly t: number; readonly slow: readonly string[] } | null,
  ): void;
}
export interface Floor {
  readonly id: string;
  /** On the clock of the free stretches. */
  readonly t: number;
}

/** How far the work is, when its clock adds up the hours of these places. */
function progress(done: number, lengths: readonly number[]): number {
  let [left, at, running] = [done, 0, lengths.length];
  for (const end of [...lengths].sort((a, b) => a - b)) {
    const step = (end - at) * running;
    if (left < step) return at + Math.floor(left / running);
    left -= step;
    at = end;
    running -= 1;
  }
  return at;
}

/** The day (0 is today) of a moment; `midnights`: where each day begins, and
 * where the last one ends. */
export function dayIn(midnights: readonly number[], t: number): number {
  let [low, high] = [0, midnights.length - 1];
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (midnights[middle]! <= t) low = middle;
    else high = middle;
  }
  return low;
}

export function timedPlacer(host: TimedHost, most = WORK_PLAN_STEPS) {
  let steps = 0;
  const count = () => {
    steps += 1;
    if (steps > most) throw new WorkPlanTooLarge();
  };
  const { midnights } = host;
  const dayAt = (t: number) => dayIn(midnights, t);
  let free = new Map(
    [...host.resources.values()].map((r) => [r.id, freeOf(r, dayAt, count)]),
  );
  /** SHOP-PLAN-3: the same round the clock, only bookings taken out: what
   * stands in a place knows no working hours, no closed day and no end of the
   * plan's days. */
  let round = new Map(
    [...host.resources.values()].map((r) => {
      const end = midnights.at(-1)!;
      const known = r.round ?? [
        { from: midnights[0]!, until: end, places: r.atOnce },
      ];
      const later = { from: end, until: Infinity, places: r.atOnce };
      return [r.id, new Free([...known, later], null, dayAt, count)] as const;
    }),
  );
  const stand = (
    id: string,
    window: Stretch,
    places: number,
    own: readonly Stretch[],
  ) => {
    const other = outside([window], own);
    const mine = outside([window], other);
    for (const [list, n] of [
      [other, places],
      [mine, places - 1],
    ] as const)
      if (list.length && n > 0) {
        free.set(id, free.get(id)!.without(list, n, true));
        round.set(id, round.get(id)!.without(list, n, true));
      }
  };
  const usable = (id: string) => host.resources.get(id)?.down === false;
  const bookedOf = (w: WorkItem) => {
    const own = new Map<string, Stretch[]>();
    for (const b of w.booked ?? []) {
      const id = b.resourceId ?? w.resourceId;
      if (id === null || b.from === undefined || b.seconds <= 0) continue;
      own.set(id, [
        ...(own.get(id) ?? []),
        { from: b.from, until: b.from + b.seconds },
      ]);
    }
    for (const [id, list] of own) own.set(id, joined(list));
    return own;
  };

  /** Its places with the seconds each still needs, and how long it all is. */
  const needs = new Map<string, readonly Place[]>();
  const placesOf = (w: WorkItem): readonly Place[] => {
    const known = needs.get(w.id);
    if (known) return known;
    const own = bookedOf(w);
    const all = [
      { resourceId: w.resourceId, of: w.of ?? null, needed: w.needed },
      ...(w.also ?? []),
    ].flatMap((p, at) => {
      if ('only' in p) return [];
      const seconds = p.needed ?? w.needed!;
      // A place with nobody chosen counts only where the plan may choose, and
      // a further one only where its own hours say that it is needed.
      const open =
        p.resourceId === null &&
        (p.of === null || (at > 0 && p.needed === null));
      return seconds > 0 && (at === 0 || !open) ? [{ ...p, at, seconds }] : [];
    });
    const by = host.clockedBy(w);
    const clocked = all.filter((p) =>
      by === 'all' ? true : by === 'also' ? p.at > 0 : p.at === 0,
    );
    const done = progress(
      w.done,
      (clocked.length ? clocked : all.slice(0, 1)).map((p) => p.seconds),
    );
    const names = all.flatMap((p) => (p.resourceId ? [p.resourceId] : []));
    // Whom the work itself booked is the one it means.
    const taken = new Set(names);
    const places = all.map((p): Place => {
      let named = p.resourceId;
      if (named === null) {
        named = p.of!.find((id) => own.has(id) && !taken.has(id)) ?? null;
        if (named !== null) taken.add(named);
      }
      return {
        at: p.at,
        named,
        of: [],
        length: Math.max(0, p.seconds - done),
      };
    });
    const result = places.map((p, n) =>
      p.named === null
        ? { ...p, of: all[n]!.of!.filter((id) => usable(id) && !taken.has(id)) }
        : p,
    );
    needs.set(w.id, result);
    return result;
  };
  const openPlaces = (w: WorkItem) => placesOf(w).filter((p) => p.length > 0);
  const remaining = (w: WorkItem) =>
    Math.max(0, ...placesOf(w).map((p) => p.length));

  /** Each open place to somebody of its own, or null: Kuhn's matching. */
  const matched = (
    places: readonly (readonly string[])[],
  ): (string | null)[] => {
    const holder = new Map<string, number>();
    const give = (n: number, seen: Set<string>): boolean =>
      places[n]!.some((id) => {
        count();
        if (seen.has(id)) return false;
        seen.add(id);
        const other = holder.get(id);
        if (other !== undefined && !give(other, seen)) return false;
        holder.set(id, n);
        return true;
      });
    places.forEach((_, n) => give(n, new Set()));
    const out: (string | null)[] = places.map(() => null);
    for (const [id, n] of holder) out[n] = id;
    return out;
  };
  /** How often each machine or person is named in one piece of work. */
  const times = (chosen: readonly Chosen[], id: string, at: number) =>
    chosen.filter((c) => c.id === id && c.place.length > at).length;

  /** Goes on from `t` while all it still needs are free together. */
  const runFrom = (
    chosen: readonly Chosen[],
    roomOf: (id: string) => Free,
    t: number,
    whole: boolean,
  ): Stretch[] | null => {
    const ends = [...new Set(chosen.map((c) => c.place.length))].sort(
      (a, b) => a - b,
    );
    const run: Stretch[] = [];
    let [at, done] = [t, 0];
    let [day, today] = [dayAt(t), 0];
    for (const end of ends) {
      const ids = [
        ...new Set(
          chosen.filter((c) => c.place.length > done).map((c) => c.id),
        ),
      ];
      const need = ids.map(
        (id) => [roomOf(id), times(chosen, id, done)] as const,
      );
      while (done < end) {
        let until = Infinity;
        let moved = at;
        for (const [room, places] of need) {
          const stop = room.until(at, places, today);
          if (stop !== null) {
            until = Math.min(until, stop);
            continue;
          }
          const next = room.next(at, places, today);
          if (next === null) return null;
          moved = Math.max(moved, next);
        }
        if (moved > at) {
          // It begins at `t` or not at all, and `whole` has no break.
          if (!run.length || whole) return null;
          at = moved;
          if (dayAt(at) !== day) [day, today] = [dayAt(at), 0];
          continue;
        }
        const stop = Math.min(until, at + end - done);
        run.push({ from: at, until: stop });
        done += stop - at;
        today += stop - at;
        at = stop;
        if (dayAt(at) !== day) [day, today] = [dayAt(at), 0];
      }
    }
    return joined(run);
  };

  /** Everybody the work needs from exactly `t` on, or null. */
  const startAt = (
    places: readonly Place[],
    t: number,
    whole: boolean,
    roomOf: (id: string) => Free = (id) => free.get(id)!,
    /** Those already tried for a place, as `place id`. */
    tried?: ReadonlySet<string>,
  ): Found | null => {
    const ready = (id: string, seconds: number, n = 1) => {
      const until = roomOf(id).until(t, n);
      return until !== null && (!whole || until >= t + seconds);
    };
    let chosen: Chosen[] = places.flatMap((place) =>
      place.named === null ? [] : [{ place, id: place.named }],
    );
    if (
      !chosen.every((c) => ready(c.id, c.place.length, times(chosen, c.id, 0)))
    )
      return null;
    // The longest first: whoever can stay longest is not given a short part.
    const open = places
      .filter((p) => p.named === null)
      .sort((a, b) => b.length - a.length || a.at - b.at);
    let able = open.map((p) =>
      p.of.filter((id) => !tried?.has(`${p.at} ${id}`) && ready(id, p.length)),
    );
    if (matched(able).includes(null)) return null;
    for (const [n, place] of open.entries()) {
      let best: { id: string; end: number } | null = null;
      for (const id of able[n]!) {
        // Only one who leaves enough people for the places after this one.
        const rest = able
          .slice(n + 1)
          .map((list) => list.filter((x) => x !== id));
        if (matched(rest).includes(null)) continue;
        const run = runFrom([...chosen, { place, id }], roomOf, t, whole);
        const end = run?.at(-1)?.until;
        if (end !== undefined && (!best || end < best.end)) best = { id, end };
        // Nobody can be ready before the work alone is long.
        if (best && best.end === t + place.length && chosen.length === 0) break;
      }
      if (!best) return null;
      const { id } = best;
      chosen = [...chosen, { place, id }];
      able = able.map((list) => list.filter((x) => x !== id));
    }
    const run = runFrom(chosen, roomOf, t, whole);
    return run && { start: t, chosen, run };
  };

  const take = (id: string, stretches: readonly Stretch[]) => {
    if (!stretches.length) return;
    free.set(id, free.get(id)!.without(stretches));
    round.set(id, round.get(id)!.without(stretches));
  };
  const reserve = (found: Found) => {
    for (const one of found.chosen) take(one.id, timeOf(one, found.run));
  };

  /** SHOP-PLAN-3: every place in which this work stands afterwards. `at` is that
   * of its place among those of the work; `only`: it is not needed before. */
  interface Standing {
    readonly at: number;
    readonly only: boolean;
    readonly named: string | null;
    readonly of: readonly string[];
    readonly seconds: number;
    readonly places: number;
  }
  const standings = new Map<string, readonly Standing[]>();
  const standsOf = (w: WorkItem): readonly Standing[] => {
    const known = standings.get(w.id);
    if (known) return known;
    const all = [
      { resourceId: w.resourceId, of: w.of ?? null, stands: w.stands },
      ...(w.also ?? []),
    ].flatMap((p, at): Standing[] => {
      const { stands, resourceId: named } = p;
      if (!stands || stands.seconds <= 0 || stands.places <= 0) return [];
      const only = 'only' in p;
      const { places } = stands;
      // One that goes with the work is there only where the work needs it.
      if (only ? !named && !p.of : !placesOf(w).some((x) => x.at === at))
        return [];
      const of = (p.of ?? []).filter(
        (id) => usable(id) && host.resources.get(id)!.atOnce >= places,
      );
      return [{ at, only, named, of: named ? [] : of, ...stands }];
    });
    standings.set(w.id, all);
    return all;
  };
  const aroundOf = (list: readonly WorkAround[] | undefined, id: string) =>
    joined((list ?? []).filter((s) => s.resourceId === id));
  /** The first moment from `from` on at which the work may stand there. */
  const standsFrom = (
    w: Pick<WorkItem, 'around'>,
    id: string,
    from: number,
    seconds: number,
    places: number,
  ) => round.get(id)!.more(aroundOf(w.around, id)).fits(from, seconds, places);
  interface Put extends StandsAt {
    readonly at: number;
  }
  /** When each place that goes with the work is left by the work itself. */
  const leaves = (found: Found, at: number) => {
    const c = found.chosen.find((x) => x.place.at === at)!;
    return { id: c.id, from: timeOf(c, found.run).at(-1)!.until };
  };
  const endOf = (found: Found) => found.run.at(-1)!.until;
  /** Where the work stands when it is done so; or by which moments its places
   * would have to be left, so that there is one (null: never). */
  const standAfter = (
    w: WorkItem,
    found: Found,
  ): { readonly put: readonly Put[]; readonly until: Until[] } => {
    const put: Put[] = [];
    const until: Until[] = [];
    const end = endOf(found);
    for (const s of standsOf(w)) {
      if (s.only) continue;
      const { id, from } = leaves(found, s.at);
      const last = end + s.seconds;
      const first = standsFrom(w, id, from, last - from, s.places);
      if (first !== from) until.push({ at: s.at, by: first });
      else
        put.push({
          at: s.at,
          resourceId: id,
          chosen: s.named === null,
          from,
          until: last,
          places: s.places,
        });
    }
    const only = standsOf(w).filter((s) => s.only);
    // One place is never counted for two of what it needs.
    const kept = standsOf(w).flatMap((s) =>
      s.only ? [] : [leaves(found, s.at).id],
    );
    const who = only.map((s) =>
      s.named === null ? s.of.filter((id) => !kept.includes(id)) : [s.named],
    );
    for (let t = end; only.length;) {
      const firsts = only.map((s, n) =>
        who[n]!.map((id) => standsFrom(w, id, t, s.seconds, s.places)),
      );
      const got = matched(
        who.map((ids, n) => ids.filter((_, m) => firsts[n]![m] === t)),
      );
      if (!got.includes(null)) {
        if (t > end) until.push({ at: null, by: t });
        else
          only.forEach((s, n) =>
            put.push({
              at: s.at,
              resourceId: got[n]!,
              chosen: s.named === null,
              from: end,
              until: end + s.seconds,
              places: s.places,
            }),
          );
        break;
      }
      const next = firsts.flat().filter((x) => x !== null && x > t);
      if (!next.length) {
        until.push({ at: null, by: null });
        break;
      }
      t = Math.min(...(next as number[]));
    }
    return { put, until };
  };
  /** The place that has to be left later (null: the end of the work). */
  interface Until {
    readonly at: number | null;
    readonly by: number | null;
  }
  const putDown = (w: Pick<WorkItem, 'around'>, put: readonly Put[]) => {
    for (const s of put)
      stand(s.resourceId, s, s.places, aroundOf(w.around, s.resourceId));
  };
  /** Work that cannot wait stands where it can; what is full stays full. */
  const standAnyway = (w: WorkItem, found: Found): WorkStands | undefined => {
    const all = standsOf(w);
    if (!all.length) return undefined;
    const { put, until } = standAfter(w, found);
    const end = endOf(found);
    const at = [...put];
    let missing = until.length > 0;
    for (const s of all) {
      if (put.some((p) => p.at === s.at)) continue;
      const kept = s.only ? null : leaves(found, s.at);
      const id =
        kept?.id ??
        s.named ??
        s.of.find(
          (one) =>
            !at.some((p) => p.resourceId === one) &&
            standsFrom(w, one, end, s.seconds, s.places) === end,
        );
      if (!id || !usable(id)) {
        missing = true;
        continue;
      }
      at.push({
        at: s.at,
        resourceId: id,
        chosen: s.named === null,
        from: kept?.from ?? end,
        until: end + s.seconds,
        places: s.places,
      });
    }
    putDown(w, at);
    return told(at, missing, false);
  };
  const told = (
    put: readonly Put[],
    missing: boolean,
    waited: boolean,
  ): WorkStands => ({
    at: [...put]
      .sort((a, b) => a.at - b.at)
      .map(({ resourceId, chosen, from, until, places }) => ({
        resourceId,
        chosen,
        from,
        until,
        places,
      })),
    missing,
    waited,
  });

  /** The first moment after its start at which the same machines and people
   * would leave the places late enough, or at which one of them is no longer
   * free; null: not before anybody has more free time. In a stretch without
   * such a change a later start never gives an earlier end, and the end moves
   * at least as much as the start; so one step mostly finds it, else halving. */
  const laterStart = (
    found: Found,
    until: readonly Until[],
    whole: boolean,
  ): number | null => {
    if (until.some((u) => u.by === null)) return null;
    const { start } = found;
    const left = (one: Found, u: Until) =>
      u.at === null ? endOf(one) : leaves(one, u.at).from;
    const change = nextChange(
      [...new Set(found.chosen.map((c) => c.id))].map((id) => free.get(id)!),
      start,
    );
    const last = (change ?? midnights.at(-1)!) - 1;
    const runAt = (t: number): Found | null => {
      const run = runFrom(found.chosen, (id) => free.get(id)!, t, whole);
      return run && { ...found, start: t, run };
    };
    const late = (t: number) => {
      const one = runAt(t);
      return !one || until.every((u) => left(one, u) >= u.by!);
    };
    const step = Math.max(...until.map((u) => u.by! - left(found, u)));
    let high = Math.min(start + step, last);
    if (high <= start || !late(high)) return null;
    for (let low = start; low + 1 < high;) {
      if (!late(high - 1)) break;
      // Seconds since 1970: twice as many no longer fit in 32 bits.
      const middle = Math.floor((low + high) / 2);
      if (late(middle)) high = middle;
      else low = middle;
    }
    const one = runAt(high);
    if (!one || until.some((u) => left(one, u) === u.by)) return high;
    // It ends behind that moment, over the end of a shift: any later start
    // would do, however little later, so it begins at a whole quarter.
    const quarter = Math.ceil(high / QUARTER) * QUARTER;
    return quarter <= last ? quarter : null;
  };
  /** Everybody the work needs from exactly `t` on, and a place afterwards; or
   * the first later moment worth asking before anybody has more free time. */
  const beginAt = (
    w: WorkItem,
    t: number,
  ):
    { readonly found: Found; readonly put: readonly Put[] } | number | null => {
    const places = openPlaces(w);
    const whole = w.whole === true;
    const tried = new Set<string>();
    let next: number | null = null;
    for (;;) {
      const found = startAt(places, t, whole, undefined, tried);
      if (!found) return next;
      const { put, until } = standAfter(w, found);
      if (!until.length) return { found, put };
      const later = laterStart(found, until, whole);
      if (later !== null && (next === null || later < next)) next = later;
      // Somebody else may take longer, or leave a place that is free.
      const other = found.chosen.find((c) => c.place.named === null);
      if (!other) return next;
      tried.add(`${other.place.at} ${other.id}`);
    }
  };

  const daysOf = (stretches: readonly Stretch[]) => {
    const days = new Map<number, number>();
    for (const s of stretches)
      for (let from = s.from; from < s.until;) {
        const at = dayAt(from);
        const until = Math.min(s.until, midnights[at + 1] ?? Infinity);
        days.set(at, (days.get(at) ?? 0) + until - from);
        from = until > from ? until : s.until;
      }
    return [...days]
      .map(([at, seconds]) => ({ at, seconds }))
      .sort((a, b) => a.at - b.at);
  };
  const report = (
    w: WorkItem,
    found: Found,
    more: {
      readonly waited?: boolean;
      readonly heldBy?: readonly string[];
      readonly missing?: readonly string[];
      readonly short?: number;
      readonly booked?: readonly Stretch[];
      readonly stands?: WorkStands | undefined;
    },
    moment: Parameters<TimedHost['finish']>[3],
  ) => {
    const first = found.chosen.find((c) => c.place.at === 0);
    const mainId = first?.id ?? w.resourceId ?? found.chosen[0]!.id;
    const mainTime = first ? timeOf(first, found.run) : [];
    const own = bookedOf(w);
    /** The part of a place's time that is the work's own booking of it. */
    const mine = (id: string, time: readonly Stretch[]) =>
      daysOf(outside(time, outside(time, own.get(id) ?? [])));
    const wasNamed = (at: number) =>
      at === 0 ? w.resourceId !== null : w.also![at - 1]!.resourceId !== null;
    const ends = joined(found.run).at(-1)!.until;
    host.finish(
      w,
      {
        resourceId: mainId,
        days: daysOf(mainTime),
        first: dayAt(found.start),
        last: dayAt(ends - 1),
        booked: mine(mainId, mainTime),
        promised: more.booked?.length ? dayAt(found.start) : null,
        remaining: remaining(w),
        places: {
          starts: found.start,
          ends,
          chosen: !wasNamed(0),
          also: found.chosen
            .filter((c) => c !== first)
            .sort((a, b) => a.place.at - b.place.at)
            .map((c) => ({
              resourceId: c.id,
              chosen: !wasNamed(c.place.at),
              days: daysOf(timeOf(c, found.run)),
              booked: mine(c.id, timeOf(c, found.run)),
            })),
          waited: more.waited ?? false,
          heldBy: more.heldBy ?? [],
          missing: more.missing ?? [],
          short: more.short ?? 0,
        },
      },
      more.stands,
      moment,
    );
  };

  const held = new Map<string, Held | null>();
  const holdBooked = (w: WorkItem): Held | null => {
    const known = held.get(w.id);
    if (known !== undefined) return known;
    const own = bookedOf(w);
    const places = openPlaces(w);
    const leading = places.find((p) => p.named !== null && own.has(p.named));
    let result: Held | null = null;
    if (leading) {
      const booked = firstOf(own.get(leading.named!)!, remaining(w));
      const during = (id: string, place: Place) =>
        free
          .get(id)!
          .covers(outside(firstOf(booked, place.length), own.get(id) ?? []));
      const chosen: Chosen[] = [];
      const missing: Place[] = [];
      for (const place of places) {
        if (place.named === null) continue;
        if (
          place === leading ||
          (during(place.named, place) &&
            !chosen.some((c) => c.id === place.named))
        )
          chosen.push({ place, id: place.named });
        else missing.push(place);
      }
      const open = places.filter((p) => p.named === null);
      const got = matched(open.map((p) => p.of.filter((id) => during(id, p))));
      open.forEach((place, n) => {
        if (got[n]) chosen.push({ place, id: got[n] });
        else missing.push(place);
      });
      for (const { id, place } of chosen)
        take(id, outside(firstOf(booked, place.length), own.get(id) ?? []));
      result = { booked, chosen, missing };
    }
    held.set(w.id, result);
    return result;
  };
  /** SHOP-PLAN-3: where booked work stands whose booking holds all its hours,
   * and work with no hours left: known before anything else is placed. */
  const stood = new Map<string, WorkStands | undefined>();
  const standBooked = (w: WorkItem) => {
    const h = holdBooked(w);
    if (!h || h.missing.length || remaining(w) > length(h.booked)) return;
    const chosen = h.chosen.map((c) => ({
      ...c,
      time: firstOf(h.booked, c.place.length),
    }));
    stood.set(
      w.id,
      standAnyway(w, { start: h.booked[0]!.from, chosen, run: h.booked }),
    );
  };
  const standIdle = (w: WorkItem) => {
    if (remaining(w) > 0) return;
    // Which machine or person it was is known only where one is chosen.
    const run = [{ from: host.now, until: host.now }];
    const taken = new Set<string>();
    const chosen = standsOf(w).flatMap((s): Chosen[] => {
      if (s.only) return [];
      const place = placesOf(w).find((p) => p.at === s.at)!;
      const id =
        place.named ??
        s.of.find(
          (one) =>
            !taken.has(one) &&
            standsFrom(w, one, host.now, s.seconds, s.places) === host.now,
        );
      if (id === undefined) return [];
      taken.add(id);
      return [{ place, id, time: run }];
    });
    const lost = standsOf(w).some(
      (s) => !s.only && !chosen.some((c) => c.place.at === s.at),
    );
    if (lost)
      standings.set(
        w.id,
        standsOf(w).filter(
          (s) => s.only || chosen.some((c) => c.place.at === s.at),
        ),
      );
    const result = standAnyway(w, { start: host.now, chosen, run });
    stood.set(
      w.id,
      lost ? { at: result?.at ?? [], missing: true, waited: false } : result,
    );
  };
  /** Done work that still stands: before anything is placed. Where nothing
   * says in which place, it takes the first that suits. */
  const standDone = (all: readonly WorkStanding[]) => {
    const order = (one: WorkStanding) =>
      `${one.resourceId === null ? 1 : 0} ${one.id}`;
    return [...all]
      .filter((one) => one.until > host.now && one.places > 0)
      .sort((a, b) =>
        order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : a.until - b.until,
      )
      .map((one) => {
        const could = (one.of ?? []).filter(usable);
        const seconds = one.until - host.now;
        const free = (id: string, long: number) =>
          standsFrom(one, id, host.now, long, one.places) === host.now;
        const id =
          one.resourceId ??
          could.find((x) => free(x, seconds)) ??
          could.find((x) => free(x, 1)) ??
          null;
        if (id !== null && host.resources.has(id))
          stand(
            id,
            { from: host.now, until: one.until },
            one.places,
            aroundOf(one.around, id),
          );
        return {
          id: one.id,
          resourceId: id,
          until: one.until,
          ...(one.resourceId === null && { unknown: true as const }),
        };
      });
  };
  const placeBooked = (w: WorkItem, floor: number): void => {
    const h = holdBooked(w)!;
    const start = h.booked[0]!.from;
    const done = length(h.booked);
    const own = bookedOf(w);
    // Behind the beginning of its booking the work needs all its places again:
    // the rest of those who were there, and all the hours of whoever was not.
    const there = h.chosen.map((c) => ({
      ...c,
      time: firstOf(h.booked, c.place.length),
    }));
    const names = new Set(h.chosen.map((c) => c.id));
    const open = [
      ...h.chosen.map((c): Place => ({
        ...c.place,
        named: c.id,
        length: c.place.length - done,
      })),
      ...h.missing.map((p): Place => ({
        ...p,
        of: p.of.filter((id) => !names.has(id)),
      })),
    ].filter((p) => p.length > 0);
    let rest: Found | null = null;
    if (open.length) {
      const roomOf = (id: string) =>
        free.get(id)!.with(outside(own.get(id) ?? [], h.booked));
      rest = firstStart(open, Math.max(start, floor), false, roomOf);
      if (!rest) {
        host.refuse(w.id, open.length > 1 ? 'placesNever' : 'noRoom');
        return;
      }
    }
    const chosen = [
      ...there.map((c): Chosen => {
        const later = rest?.chosen.find((x) => x.place.at === c.place.at);
        return later
          ? { ...c, time: [...c.time, ...timeOf(later, rest!.run)] }
          : c;
      }),
      ...(rest?.chosen ?? [])
        .filter((x) => !there.some((c) => c.place.at === x.place.at))
        .map((x): Chosen => ({ ...x, time: timeOf(x, rest!.run) })),
    ];
    for (const c of rest?.chosen ?? [])
      take(c.id, outside(timeOf(c, rest!.run), own.get(c.id) ?? []));
    const found = { start, chosen, run: [...h.booked, ...(rest?.run ?? [])] };
    report(
      w,
      found,
      {
        stands: stood.has(w.id) ? stood.get(w.id) : standAnyway(w, found),
        booked: h.booked,
        missing: h.missing.flatMap((p) => (p.named === null ? [] : [p.named])),
        short: h.missing.filter((p) => p.named === null).length,
      },
      null,
    );
  };

  /** Why the work cannot be placed at all, whatever the time. */
  function refusalOf(w: WorkItem): WorkNotPlanned | null {
    if (w.needed === null) return 'noHours';
    if (w.resourceId === null && !w.of) return 'noResource';
    const places = openPlaces(w);
    for (const { named } of places) {
      if (named === null) continue;
      if (!host.resources.has(named)) return 'noResource';
      if (!usable(named)) return 'resourceDown';
    }
    const names = places.flatMap((p) => (p.named ? [p.named] : []));
    if (
      names.some(
        (id) =>
          names.filter((x) => x === id).length > host.resources.get(id)!.atOnce,
      )
    )
      return 'sameTwice';
    if (
      matched(places.filter((p) => p.named === null).map((p) => p.of)).includes(
        null,
      )
    )
      return 'nobodyCan';
    // SHOP-PLAN-3: work that can still wait does not begin without a place.
    const own = bookedOf(w);
    const isBooked = places.some((p) => p.named !== null && own.has(p.named));
    if (w.phase === 'started' || isBooked || !places.length) return null;
    const after = standsOf(w);
    for (const { named, places: n } of after) {
      if (named === null) continue;
      if (!host.resources.has(named)) return 'noResource';
      if (!usable(named)) return 'resourceDown';
      if (host.resources.get(named)!.atOnce < n) return 'tooFewPlaces';
    }
    const twice = after.flatMap((s) => (s.named ? [s.named] : []));
    if (new Set(twice).size < twice.length) return 'sameTwice';
    const open = after.filter((s) => s.only && s.named === null);
    if (!matched(open.map((s) => s.of)).includes(null))
      return after.some((s) => !s.only && !s.named && !s.of.length)
        ? 'tooFewPlaces'
        : null;
    const all = [w, ...(w.also ?? [])];
    return open.some(
      (s) => !s.of.length && all[s.at]!.of?.some((id) => usable(id)),
    )
      ? 'tooFewPlaces'
      : 'nobodyCan';
  }

  /** The first moment from `t` at which one of these alone could begin. */
  const alone = (
    place: Place,
    whole: boolean,
    t: number,
    roomOf: (id: string) => Free = (id) => free.get(id)!,
  ): number | null => {
    let best: number | null = null;
    for (const id of place.named === null ? place.of : [place.named]) {
      const room = roomOf(id);
      let at = room.next(t);
      while (at !== null && whole && room.until(at)! < at + place.length) {
        const later = room.change(at);
        at = later === null ? null : room.next(later);
      }
      if (at !== null && (best === null || at < best)) best = at;
    }
    return best;
  };
  /** The next moment after `t` at which any of these has more free time. */
  const nextChange = (rooms: readonly Free[], t: number) => {
    let next: number | null = null;
    for (const room of rooms) {
      const change = room.change(t);
      if (change !== null && (next === null || change < next)) next = change;
    }
    return next;
  };
  const whoOf = (places: readonly Place[]) => [
    ...new Set(places.flatMap((p) => (p.named === null ? p.of : [p.named]))),
  ];
  /** The first moment from `t` at which all of these places begin together. */
  const firstStart = (
    places: readonly Place[],
    from: number,
    whole: boolean,
    roomOf: (id: string) => Free,
  ): Found | null => {
    const rooms = new Map(whoOf(places).map((id) => [id, roomOf(id)]));
    const room = (id: string) => rooms.get(id)!;
    for (let t: number | null = from; t !== null;) {
      const soonest = places.map((p) => alone(p, whole, t!, room));
      if (soonest.includes(null)) return null;
      const sure = Math.max(...soonest.map((x) => x!));
      if (sure > t) {
        t = sure;
        continue;
      }
      const found = startAt(places, t, whole, room);
      if (found) return found;
      t = nextChange([...rooms.values()], t);
    }
    return null;
  };

  /** Work that begins at one moment: one piece, or several that go together. */
  const place = (all: readonly WorkItem[]) => {
    const idle = all.filter((w) => remaining(w) === 0);
    const booked = all.filter((w) => !idle.includes(w) && holdBooked(w));
    const open = all.filter((w) => !idle.includes(w) && !booked.includes(w));
    const ids = all.map((w) => w.id);
    for (const w of idle) {
      if (!stood.has(w.id)) standIdle(w);
      host.finish(
        w,
        {
          resourceId: w.resourceId ?? '',
          days: [],
          first: -1,
          last: -1,
          booked: [],
          promised: null,
          remaining: 0,
          places: null,
        },
        stood.get(w.id),
        null,
      );
    }
    for (const w of booked)
      placeBooked(w, Math.max(...host.floorsOf([w], []).map((f) => f.t)));
    if (host.holdBack(ids) || !open.length) return;
    const floor = Math.max(...host.floorsOf(open, booked).map((f) => f.t));
    const involved = whoOf(open.flatMap(openPlaces));
    const whole = (w: WorkItem) => w.whole === true;
    // Said afterwards: who of them could not begin as soon as the others.
    const waits = open.map((w) =>
      openPlaces(w).map((p) => ({ p, t: alone(p, whole(w), floor) })),
    );
    const known = waits.flat();
    const owners = open.flatMap((w, n) => waits[n]!.map(() => w));
    /** No start is possible before everybody was free once. */
    let t: number | null = known.some((x) => x.t === null)
      ? null
      : Math.max(...known.map((x) => x.t!));
    let found: Found[] = [];
    let put: (readonly Put[])[] = [];
    /** SHOP-PLAN-3: only a place afterwards was missing at an earlier moment. */
    let waitsForPlace = false;
    while (t !== null) {
      // Nothing is tried before each place alone has somebody.
      const from: number = t;
      const soonest = known.map(({ p }, n) =>
        alone(p, whole(owners[n]!), from),
      );
      if (soonest.includes(null)) {
        t = null;
        break;
      }
      const sure = Math.max(...soonest.map((x) => x!));
      if (sure > from) {
        t = sure;
        continue;
      }
      const before = [free, round] as const;
      [free, round] = [new Map(free), new Map(round)];
      found = [];
      put = [];
      let later: number | null = null;
      for (const w of open) {
        if (!standsOf(w).length || w.phase === 'started') {
          const one = startAt(openPlaces(w), t, whole(w));
          if (!one) break;
          reserve(one);
          found.push(one);
          put.push([]);
          continue;
        }
        const one = beginAt(w, t);
        if (one === null || typeof one === 'number') {
          later = one;
          waitsForPlace ||= startAt(openPlaces(w), t, whole(w)) !== null;
          break;
        }
        reserve(one.found);
        putDown(w, one.put);
        found.push(one.found);
        put.push(one.put);
      }
      if (found.length === open.length) break;
      [free, round] = before;
      const change = nextChange(
        involved.map((id) => free.get(id)!),
        t,
      );
      t =
        later === null || (change !== null && change < later) ? change : later;
    }
    if (t === null) {
      for (const w of open)
        host.refuse(
          w.id,
          open.length > 1
            ? 'togetherNever'
            : w.whole === true
              ? waitsForPlace
                ? 'placeNever'
                : 'noWholeShift'
              : waitsForPlace
                ? 'placeNever'
                : openPlaces(w).length > 1
                  ? 'placesNever'
                  : 'noRoom',
          open.length > 1 ? ids.filter((id) => id !== w.id) : undefined,
        );
      host.holdBack(ids);
      return;
    }
    const last = Math.max(...known.map((x) => x.t!));
    const early = Math.min(...known.map((x) => x.t!));
    const slow = open.filter((_, n) =>
      waits[n]!.some((x) => (t! > last ? true : x.t === last)),
    );
    open.forEach((w, n) => {
      const one = found[n]!;
      const waited = one.chosen.length > 1 && t! > early;
      const heldBy =
        waited && t === last
          ? one.chosen.flatMap(({ place: p, id }) =>
              waits[n]!.find((x) => x.p === p)!.t === last ? [id] : [],
            )
          : [];
      report(
        w,
        one,
        {
          waited,
          heldBy,
          stands:
            w.phase === 'started'
              ? standAnyway(w, one)
              : standsOf(w).length
                ? told(put[n]!, false, waitsForPlace)
                : undefined,
        },
        { t: t!, slow: slow.map((x) => x.id) },
      );
    });
  };
  return {
    refusalOf,
    place,
    holdBooked,
    standBooked,
    standIdle,
    standDone,
    steps: () => steps,
  };
}
