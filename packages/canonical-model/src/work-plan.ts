/**
 * SHOP-PLAN-1: one plan for the work of a machine or person, day by day.
 *
 * One pure function. It reads no clock, no zone and no record: the caller
 * states today, every piece of work and what each resource has left on each
 * day once bookings and days off are taken out. The same input always gives the same plan, whatever order the work
 * arrives in. Hours are whole seconds, so no hour is lost to rounding.
 */
import {
  dayIn,
  timedPlacer,
  type TimedHost,
  type WorkClockedBy,
  type WorkAround,
  type WorkPlace,
  type WorkPlaces,
  type WorkStand,
  type WorkStanding,
  type WorkStands,
} from './work-plan-times.js';

export const WORK_PLAN_HORIZON_DAYS = 366;
/** More open work than this is refused whole; a part is never shown as all. */
export const WORK_PLAN_MAXIMUM = 2_000;

/** SHOP-PLAN-3: more links between open work than this: no plan at all. */
export const WORK_PLAN_LINKS = 20_000;

export type WorkPhase = 'quoted' | 'agreed' | 'started';
/** Work that other work waits for; `finished` when it is done. */
export interface WorkAwaited {
  readonly id: string;
  readonly finished: boolean;
  /** SHOP-PLAN-3: a quote that says itself that it goes into this work. It
   * never holds agreed work. */
  readonly quoteInto?: boolean;
  /** Only for work that is done, and still holds others by the time alone. */
  readonly done?: WorkDone;
}
/** SHOP-PLAN-3: since when work is done, on the clock of `WorkDayRoom.free`,
 * and its two times, in seconds. */
export interface WorkDone {
  readonly since: number;
  readonly pass: number;
  readonly within: number | null;
}
export interface WorkItem {
  readonly id: string;
  readonly phase: WorkPhase;
  readonly resourceId: string | null;
  /** Seconds the work needs; null when nobody said. */
  readonly needed: number | null;
  /** Seconds already worked. */
  readonly done: number;
  /** Somebody worked on it, whatever its stage says, or it is not known. */
  readonly begun?: boolean;
  readonly after: WorkAwaited | null;
  /** SHOP-PLAN-3: all it waits for beside `after`: what a list on it names and
   * what goes into it. Present, also empty, where the plan has such links. */
  readonly waits?: readonly WorkAwaited[];
  /** PLAN-DATES-1: the work it starts together with. */
  readonly with?: { readonly id: string; readonly finished: boolean } | null;
  readonly earliest: string | null;
  readonly fixed: string | null;
  readonly due: string | null;
  readonly priority: number | null;
  /** The date the business counts its age from; the oldest goes first. */
  readonly since: string | null;
  readonly name: string;
  /** Its own bookings of its resource, by day (0 is today): its fixed time.
   * The resource's `left` already leaves this time out, so it counts once. */
  readonly booked?: readonly {
    readonly at: number;
    readonly seconds: number;
    /** When it begins, on the clock of `WorkDayRoom.free`. */
    readonly from?: number;
    /** SHOP-PLAN-2: of which machine or person; absent: its first one. */
    readonly resourceId?: string;
  }[];
  /** SHOP-PLAN-3, only in a plan with times: seconds that must pass after it,
   * and within which what follows must start. Nobody's hours are used. */
  readonly pass?: number | null;
  readonly within?: number | null;
  /** SHOP-PLAN-2: where nobody is chosen, those of whom the plan chooses. */
  readonly of?: readonly string[] | null;
  /** SHOP-PLAN-3: it stands at its first machine or place afterwards. */
  readonly stands?: WorkStand;
  /** Its own bookings of the places in which it stands, uncut. */
  readonly around?: readonly WorkAround[];
  /** What it needs beside its first machine or person, all at once. */
  readonly also?: readonly WorkPlace[];
  /** Whose hours `done` adds up; absent: one at a time. */
  readonly clockedBy?: WorkClockedBy;
  /** It is not cut by the end of a shift: it waits for one that holds it. */
  readonly whole?: boolean;
}
/** A stretch of one day with free places, in seconds of one clock that every
 * resource of the plan shares. */
export interface WorkGap {
  readonly from: number;
  readonly until: number;
  readonly places: number;
}
/** What a resource gives on one day. */
export interface WorkDayRoom {
  /** Seconds left to give, all places together. */
  readonly left: number;
  /** Seconds of the day in which at least one place is free. */
  readonly open: number;
  /** Seconds one piece of work can take of the whole day. */
  readonly most: number;
  /** When its hours begin and where in them places are free, in order. Only
   * work that starts together with other work asks for a time of day. */
  readonly opens?: number;
  readonly free?: readonly WorkGap[];
}
export interface WorkResource {
  readonly id: string;
  /** How many pieces of work it does at once. */
  readonly atOnce: number;
  /** It cannot be used now (its own status says so). */
  readonly down: boolean;
  /** Day `n`, 0 is today. */
  readonly days: readonly WorkDayRoom[];
  /** SHOP-PLAN-3: where places are free round the clock, from the first day's
   * midnight to that after the last: only bookings are taken out. Absent:
   * nothing is booked. Asked only for work that stands there afterwards. */
  readonly round?: readonly WorkGap[];
}
export type WorkNotPlanned =
  /** Nobody said how many hours it needs. */
  | 'noHours'
  /** No machine or person is chosen, or it is gone. */
  | 'noResource'
  /** The machine or person cannot be used now. */
  | 'resourceDown'
  /** It waits for itself, directly or through other work. */
  | 'circle'
  /** The work it waits for is not in this plan. */
  | 'waitsOutside'
  /** The work it waits for could not be planned. */
  | 'waitsUnplanned'
  /** The work it starts together with is not in this plan. */
  | 'togetherOutside'
  /** Work it starts together with could not be planned. */
  | 'togetherUnplanned'
  /** More of what starts together is on its resource than that does at once. */
  | 'togetherSamePlace'
  /** Each has free hours, but never all of them at one moment. */
  | 'togetherNever'
  /** Nothing is left within the horizon. */
  | 'noRoom'
  /** SHOP-PLAN-2: all it needs are never free at one moment. */
  | 'placesNever'
  /** No shift holds it uncut, and it is not to be stretched. */
  | 'noWholeShift'
  /** There are not enough who can do it and can be used now. */
  | 'nobodyCan'
  /** One machine or person is chosen for two places of it. */
  | 'sameTwice'
  /** SHOP-PLAN-3: it takes more places afterwards than there are. */
  | 'tooFewPlaces'
  /** Whenever it could begin, no place is free for it afterwards. */
  | 'placeNever';
export type WorkMark =
  /** All its hours are used and it is not done. */
  | 'hoursUsed'
  /** Its fixed day has passed and it has not started. */
  | 'fixedPassed'
  /** Without a fixed day: its "not before" day has passed and nothing began. */
  | 'earliestPassed'
  /** It cannot start on its fixed day. */
  | 'fixedMissed'
  /** It is booked before the work it waits for ends. */
  | 'bookedTooEarly'
  /** Its own booking stands at the same time as more than there is room for. */
  | 'bookedTwice'
  /** Its own booking lies where there are no working hours. */
  | 'bookedOutside'
  /** SHOP-PLAN-2: not all it needs are free at its booked time. */
  | 'bookedAlone'
  /** Hours are filled in for one it needs, but nobody is chosen, and the plan
   * may not choose. */
  | 'nobodyChosen'
  /** SHOP-PLAN-3: it cannot wait, and no place is free for it afterwards. */
  | 'noPlaceAfter';
/** PLAN-DATES-1: what set the day work starts. */
export type WorkStartsBy =
  /** The day somebody typed: its fixed date, else its "not before" day. */
  | 'day'
  /** The work before it, which ends later than that day. */
  | 'before'
  /** Every day asked for is past: the first day left. */
  | 'today'
  /** Its own booking. */
  | 'booked'
  /** Agreed work that this quote is to start together with. */
  | 'partner';
export interface WorkStart {
  readonly by: WorkStartsBy;
  /** The day that decided it; null when the reader may not know it. */
  readonly on: string | null;
  /** There were no free hours then, only later. */
  readonly waited: boolean;
  /** The later of the days typed for this work, and how many calendar days
   * after it the work starts. */
  readonly asked: string | null;
  /** That day is its fixed date, not its "not before" day. */
  readonly fixed: boolean;
  readonly late: number;
  /** Its fixed date, where a later "not before" day stands instead. */
  readonly gaveWay: string | null;
  /** How many calendar days before `asked` its own booking stands. */
  readonly early: number;
  /** For a late quote: the agreed work that took the hours it would have had. */
  readonly behind: readonly string[];
}
export interface WorkTogether {
  /** The others it is to start with. */
  readonly ids: readonly string[];
  /** Those that have begun, or are done: they hold nobody. */
  readonly begun: readonly string[];
  /** Whose day, earlier work or booking decided. */
  readonly of: readonly string[];
  /** Who had no free hours then, so that all of them wait. */
  readonly room: readonly string[];
  /** The moment, on the clock of `WorkDayRoom.free`; null when none was set. */
  readonly at: number | null;
  /** Of the others, those it does not start with, because one is booked. */
  readonly apart: readonly string[];
  /** And those it does not start with because a quote never holds agreed work. */
  readonly unheld: readonly string[];
}
export interface PlannedWork {
  readonly id: string;
  readonly resourceId: string;
  readonly start: string;
  readonly end: string;
  readonly remaining: number;
  readonly days: readonly { readonly day: string; readonly seconds: number }[];
  /** The part of `days` that lies in its own bookings. */
  readonly booked: readonly {
    readonly day: string;
    readonly seconds: number;
  }[];
  /** Calendar days to spare before the due date; negative when late; null without one. */
  readonly spare: number | null;
  readonly marks: readonly WorkMark[];
  /** Only for work whose typed day stands beside another day, work before it,
   * an earlier booking of its own, or work it starts together with. */
  readonly begins?: WorkStart;
  readonly together?: WorkTogether;
  /** SHOP-PLAN-2: its time of day and all who do it, where the plan knows. */
  readonly places?: WorkPlaces;
  /** SHOP-PLAN-3: where it stands afterwards. */
  readonly stands?: WorkStands;
  /** SHOP-PLAN-3, only for work with `waits`: of all it waits for, that which
   * lets it go last, and that which ends only after its own booking. */
  readonly last?: readonly string[];
  readonly tooEarly?: readonly string[];
  /** And that after which it starts later than it must, both in seconds. */
  readonly tooLate?: readonly {
    readonly id: string;
    readonly within: number;
    readonly after: number;
  }[];
}
export interface WorkPlan {
  readonly planned: readonly PlannedWork[];
  readonly notPlanned: readonly {
    readonly id: string;
    readonly reason: WorkNotPlanned;
    /** The records that wait for each other, or the partners that stop it, or
     * (SHOP-PLAN-3) all it waits for that is outside the plan or not planned. */
    readonly of?: readonly string[];
  }[];
  /** SHOP-PLAN-3: the done work that still stands somewhere, in which place as
   * far as the plan can tell; only where any was given. */
  readonly standing?: readonly {
    readonly id: string;
    readonly resourceId: string | null;
    readonly until: number;
    /** Nothing says where it stands: it is counted here. */
    readonly unknown?: true;
  }[];
}

const DAY = 86_400_000;
const dayNumber = (day: string) => {
  const at = Date.parse(day + 'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/u.test(day) || !Number.isFinite(at))
    throw new Error('A work plan needs whole days: ' + day);
  return at / DAY;
};
/** The civil day `days` after `day`. */
export const workDayAfter = (day: string, days: number) =>
  new Date((dayNumber(day) + days) * DAY).toISOString().slice(0, 10);
/** Whole days from `from` to `to`. */
export const workDaysBetween = (from: string, to: string) =>
  dayNumber(to) - dayNumber(from);

/** Ascending; a missing value goes last. */
function byValue<T extends number | string>(a: T | null, b: T | null) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}
const turn = (work: WorkItem) =>
  work.phase === 'started' ? 0 : work.fixed !== null ? 1 : 2;

/**
 * Who goes first: agreed before quoted, whatever day a quote names; started,
 * then a fixed day; priority (1 first); due date; oldest; then name and ID, so
 * that no two are equal.
 */
export function compareWork(a: WorkItem, b: WorkItem): number {
  return (
    Number(a.phase === 'quoted') - Number(b.phase === 'quoted') ||
    turn(a) - turn(b) ||
    byValue(a.priority, b.priority) ||
    byValue(a.due, b.due) ||
    byValue(a.since, b.since) ||
    byValue(a.name, b.name) ||
    byValue(a.id, b.id)
  );
}

/** The links between open work: what waits, what begins together, circles. */
function workLinks(
  work: readonly WorkItem[],
  items: ReadonlyMap<string, WorkItem>,
) {
  // Started work has started: what it waited for no longer holds it.
  const waits = new Map(
    work.map((w) => {
      const all = w.after ? [w.after, ...(w.waits ?? [])] : (w.waits ?? []);
      const held = all.filter(
        (a) => !a.finished && !(a.quoteInto && w.phase !== 'quoted'),
      );
      const ids = [...new Set(held.map((a) => a.id))].sort();
      return [w.id, w.phase === 'started' ? [] : ids] as const;
    }),
  );
  const awaited = (w: WorkItem) => waits.get(w.id)!;
  /** SHOP-PLAN-3: done work whose own time still counts for this. */
  const passed = (w: WorkItem) =>
    w.phase === 'started'
      ? []
      : [
          ...new Map(
            [...(w.after ? [w.after] : []), ...(w.waits ?? [])].flatMap(
              ({ id, finished, done }) =>
                finished && done ? [[id, done] as const] : [],
            ),
          ),
        ].sort(([a], [b]) => (a < b ? -1 : 1));
  /** Every piece of work to its group; work alone is a group of one. */
  const groupOf = new Map(work.map((w) => [w.id, [w.id]]));
  const begun = new Map<string, string[]>();
  const outside = new Map<string, string>();
  const itself = new Set<string>();
  /** For a quote, the agreed work it is to start with, which it never holds. */
  const leads = new Map<string, string[]>();
  const add = (to: Map<string, string[]>, id: string, other: string) => {
    const list = to.get(id) ?? [];
    if (!list.includes(other)) to.set(id, [...list, other]);
  };
  for (const w of work) {
    if (!w.with) continue;
    const other = items.get(w.with.id);
    if (w.with.finished) {
      if (w.phase !== 'started') add(begun, w.id, w.with.id);
    } else if (other === w) itself.add(w.id);
    else if (!other) {
      if (w.phase !== 'started') outside.set(w.id, w.with.id);
    } else if (w.phase === 'started' || other.phase === 'started') {
      // One of them has begun: it is never moved, and it holds nobody.
      if (w.phase !== 'started') add(begun, w.id, other.id);
      if (other.phase !== 'started') add(begun, other.id, w.id);
    } else if (w.phase !== other.phase) {
      const [quote, agreed] = w.phase === 'quoted' ? [w, other] : [other, w];
      add(leads, quote.id, agreed.id);
    } else {
      const [a, b] = [groupOf.get(w.id)!, groupOf.get(other.id)!];
      if (a === b) continue;
      const all = [...a, ...b];
      for (const id of all) groupOf.set(id, all);
    }
  }
  for (const list of new Set([...groupOf.values(), ...leads.values()]))
    list.sort((a, b) => compareWork(items.get(a)!, items.get(b)!));
  // Done work is no item of the plan, so these go by their IDs.
  for (const list of begun.values()) list.sort();

  // Groups that wait for each other in the end (Tarjan, without recursion).
  const circles = new Map<string, readonly string[]>();
  type Group = string[];
  const order = new Map<Group, number>();
  const low = new Map<Group, number>();
  const stack: Group[] = [];
  const onStack = new Set<Group>();
  const next = (group: Group) =>
    group.flatMap((id) => {
      return [...awaited(items.get(id)!), ...(leads.get(id) ?? [])].flatMap(
        (to) => (groupOf.has(to) ? [groupOf.get(to)!] : []),
      );
    });
  for (const root of new Set(groupOf.values())) {
    if (order.has(root)) continue;
    const open = (group: Group) => {
      order.set(group, order.size);
      low.set(group, order.get(group)!);
      stack.push(group);
      onStack.add(group);
      return { group, to: next(group), at: 0 };
    };
    const path = [open(root)];
    while (path.length) {
      const here = path.at(-1)!;
      const to = here.to[here.at];
      here.at += 1;
      if (to) {
        if (!order.has(to)) path.push(open(to));
        else if (onStack.has(to))
          low.set(here.group, Math.min(low.get(here.group)!, order.get(to)!));
        continue;
      }
      path.pop();
      const before = path.at(-1);
      if (before)
        low.set(
          before.group,
          Math.min(low.get(before.group)!, low.get(here.group)!),
        );
      if (low.get(here.group) !== order.get(here.group)) continue;
      const found = stack.splice(stack.indexOf(here.group));
      for (const group of found) onStack.delete(group);
      if (found.length === 1 && !here.to.includes(here.group)) continue;
      const names = found
        .flat()
        .sort((a, b) => compareWork(items.get(a)!, items.get(b)!));
      for (const id of names) circles.set(id, names);
    }
  }
  for (const id of itself) if (!circles.has(id)) circles.set(id, [id]);
  return { awaited, passed, groupOf, begun, leads, outside, circles };
}

/** Takes these stretches out of the free ones, one place of each. */
function without(
  gaps: readonly WorkGap[],
  taken: readonly { readonly from: number; readonly until: number }[],
): WorkGap[] {
  let left = [...gaps];
  for (const t of taken)
    left = left.flatMap((g) => {
      const [from, until] = [
        Math.max(g.from, t.from),
        Math.min(g.until, t.until),
      ];
      if (until <= from) return [g];
      return [
        { ...g, until: from },
        { from, until, places: g.places - 1 },
        { ...g, from: until },
      ].filter((x) => x.until > x.from && x.places > 0);
    });
  return left;
}
/** Whether each amount fits in the free stretches, none in two places at once. */
function fits(gaps: readonly WorkGap[], amounts: readonly number[]) {
  const sorted = [...amounts].sort((a, b) => b - a);
  let sum = 0;
  return sorted.every((amount, n) => {
    sum += amount;
    return (
      sum <=
      gaps.reduce(
        (room, g) => room + (g.until - g.from) * Math.min(n + 1, g.places),
        0,
      )
    );
  });
}
/** A day (0 is today) and a second of it. */
interface Moment {
  readonly at: number;
  readonly second: number;
}
const later = (a: Moment, b: Moment) =>
  a.at - b.at || (a.second === b.second ? 0 : a.second < b.second ? -1 : 1);
const latest = (a: Moment, b: Moment) => (later(b, a) > 0 ? b : a);

export function planWork(input: {
  readonly today: string;
  readonly work: readonly WorkItem[];
  readonly resources: readonly WorkResource[];
  /** SHOP-PLAN-2: where each day begins and the last one ends, on the clock of
   * `WorkDayRoom.free`. With them every piece of work gets a time of day. */
  readonly midnights?: readonly number[];
  /** Steps that planner may take before it throws `WorkPlanTooLarge`. */
  readonly most?: number;
  /** SHOP-PLAN-3: now, as the hours of today are counted. The time after work
   * with no hours left that is not done begins here. */
  readonly now?: number;
  readonly standing?: readonly WorkStanding[];
}): WorkPlan {
  const { today } = input;
  const resources = new Map(input.resources.map((r) => [r.id, r]));
  const items = new Map(input.work.map((w) => [w.id, w]));
  if (items.size !== input.work.length)
    throw new Error('A work plan names each piece of work once.');
  /** What each resource has left, whole and as days are given out. */
  const left = new Map(
    input.resources.map((r) => [r.id, r.days.map((d) => d.left)]),
  );
  const planned = new Map<string, PlannedWork>();
  /** The last day (0 is today) of each planned piece of work. */
  const lastDay = new Map<string, number>();
  const refused = new Map<
    string,
    { readonly reason: WorkNotPlanned; readonly of?: readonly string[] }
  >();
  const refuse = (
    id: string,
    reason: WorkNotPlanned,
    of?: readonly string[],
  ) => {
    if (!refused.has(id)) refused.set(id, of ? { reason, of } : { reason });
  };
  const links = workLinks(input.work, items);
  const { awaited, passed, groupOf } = links;
  /** Whether any work needs a time of day; without it no such state is kept. */
  const timed =
    links.leads.size > 0 ||
    [...groupOf.values()].some((group) => group.length > 1);

  const placer = input.midnights
    ? timedPlacer(timedHost(input.midnights), input.most)
    : null;
  for (const w of input.work) {
    const circle = links.circles.get(w.id);
    const outside = links.outside.get(w.id);
    const cannot = placer?.refusalOf(w);
    if (circle) refuse(w.id, 'circle', circle);
    else if (placer) {
      if (cannot) refuse(w.id, cannot);
      else if (outside !== undefined)
        refuse(w.id, 'togetherOutside', [outside]);
    } else if (w.needed === null) refuse(w.id, 'noHours');
    else if (w.resourceId === null || !resources.has(w.resourceId))
      refuse(w.id, 'noResource');
    else if (resources.get(w.resourceId)!.down) refuse(w.id, 'resourceDown');
    else if (outside !== undefined) refuse(w.id, 'togetherOutside', [outside]);
  }
  /** Who of a group cannot be planned holds back the others. */
  function holdBack(group: readonly string[]) {
    const stopped = group.filter((id) => refused.has(id));
    if (stopped.length)
      for (const id of group)
        if (!planned.has(id)) refuse(id, 'togetherUnplanned', stopped);
    return stopped.length > 0;
  }
  for (const group of new Set(groupOf.values())) holdBack(group);
  // SHOP-PLAN-3: what is there already keeps its place before anything else.
  const standing = placer?.standDone(input.standing ?? []) ?? [];
  const inOrder = placer ? [...input.work].sort(compareWork) : [];
  if (placer)
    // A quote does not come before agreed work here either: it takes its places
    // when its turn comes.
    for (const w of inOrder)
      if (w.phase !== 'quoted' && !refused.has(w.id)) placer.standIdle(w);
  // A booking stands, so all that agreed work needs then is held for it first,
  // and then the places in which it stands afterwards.
  const promised: WorkItem[] = [];
  if (placer)
    for (const w of inOrder)
      if (w.phase !== 'quoted' && w.booked?.length && !refused.has(w.id))
        promised.push(w);
  for (const w of promised) placer!.holdBooked(w);
  for (const w of promised) placer!.standBooked(w);

  const moment = (t: number): Moment => ({
    at: dayIn(input.midnights!, t),
    second: t,
  });
  /** When it ended, as far as the plan knows; with no hours left, now. */
  const endOf = (w: WorkItem) =>
    planned.get(w.id)!.remaining === 0
      ? (input.now ?? input.midnights![0]!)
      : endsAt.get(w.id)!;
  /** SHOP-PLAN-3: until when nothing may follow this work; null: no time. */
  const passes = (w: WorkItem) =>
    input.midnights && w.pass ? endOf(w) + w.pass : null;
  /** All this waits for, with the moment `resource` may go on after each. */
  const viasOf = (w: WorkItem, resource: string) => [
    ...awaited(w).map((id) => ({
      id,
      go: freeAfter(id, resource),
      until: passes(items.get(id)!),
    })),
    ...passed(w).map(([id, done]) => ({
      id,
      go: moment(done.since + done.pass),
      until: done.pass ? done.since + done.pass : null,
    })),
  ];
  /** When `resource` may go on after `id`: the first day (0 is today), and the
   * second of it where that is known. */
  const ready = new Map<string, Moment>();
  const freeAfter = (id: string, resource: string): Moment => {
    const key = `${resource} ${id}`;
    const known = ready.get(key);
    if (known) return known;
    const before = planned.get(id)!;
    const w = items.get(id)!;
    const same =
      before.resourceId === resource && resources.get(resource)!.atOnce === 1;
    const rule =
      before.remaining === 0
        ? // Nothing is left to do: it holds others only by what it waits for.
          viasOf(w, resource)
            .map((via) => via.go)
            .reduce(latest, { at: from(w), second: -Infinity })
        : same
          ? { at: lastDay.get(id)!, second: endsAt.get(id) ?? -Infinity }
          : { at: lastDay.get(id)! + 1, second: -Infinity };
    // SHOP-PLAN-3: a longer time never gives an earlier start than the rule.
    const until = passes(w);
    const result = until === null ? rule : latest(rule, moment(until));
    ready.set(key, result);
    return result;
  };
  /** The later of the two typed days: "not before" never gives way. */
  const typed = (w: WorkItem) =>
    w.phase === 'started'
      ? null
      : w.fixed !== null && (w.earliest === null || w.fixed >= w.earliest)
        ? w.fixed
        : w.earliest;
  const from = (w: WorkItem) => {
    const day = typed(w);
    return day === null ? 0 : Math.max(0, workDaysBetween(today, day));
  };

  /** Work of a day without a time of its own, by resource and day. */
  const loose = new Map<string, number[]>();
  /** The free stretches of a day in which work stands at a time of its own. */
  const cut = new Map<string, readonly WorkGap[]>();
  /** When work ends that ends on the day it began at a time of its own. */
  const endsAt = new Map<string, number>();
  /** The moment work begins, for the quotes that are to start with it. */
  const beginsAt = new Map<string, Moment>();
  /** What decided each start; the plan says it only where it was asked for. */
  const startsBecause = new Map<string, WorkStart>();
  const dayKey = (resource: string, at: number) => `${resource} ${String(at)}`;
  const gapsOf = (resource: WorkResource, at: number): readonly WorkGap[] => {
    const day = resource.days[at]!;
    return (
      cut.get(dayKey(resource.id, at)) ??
      day.free ?? [{ from: 0, until: day.open, places: resource.atOnce }]
    );
  };
  /** Seconds of the day in which a place is free of work at its own time. */
  const openOf = (resource: WorkResource, at: number) =>
    cut.has(dayKey(resource.id, at))
      ? gapsOf(resource, at).reduce((sum, g) => sum + g.until - g.from, 0)
      : resource.days[at]!.open;

  interface Given {
    readonly at: number;
    readonly seconds: number;
  }
  /** What is known of a start before the work is placed. */
  function beginning(w: WorkItem) {
    const own = from(w);
    // Where the plan chooses, nobody knows yet that it is the same machine.
    const vias = viasOf(w, w.resourceId ?? '');
    const top = vias
      .map((v) => v.go)
      .reduce(latest, { at: 0, second: -Infinity });
    const before = top.at;
    const asked = typed(w);
    return {
      vias,
      own,
      before,
      /** The end of work before it on the same machine, where that counts. */
      end: before >= own ? top.second : -Infinity,
      last: vias.filter((v) => later(v.go, top) === 0).map((v) => v.id),
      asked,
      first: Math.max(own, before),
    };
  }
  function startsBy(b: ReturnType<typeof beginning>): WorkStartsBy {
    return b.before > b.own
      ? 'before'
      : b.asked !== null && b.asked >= today
        ? 'day'
        : 'today';
  }

  /** With times: what is placed on each day of a resource, beside bookings. */
  const used = new Map<string, number>();
  /** Nothing is left of this day; with times, once all that is placed counts. */
  function isFull(resourceId: string, day: string): boolean {
    const at = workDaysBetween(today, day);
    const rest = left.get(resourceId)![at]!;
    return placer ? (used.get(`${resourceId} ${day}`) ?? 0) >= rest : rest <= 0;
  }

  function finish(
    w: WorkItem,
    given: readonly Given[],
    kept: PlannedWork['booked'],
    /** The day of its own booking, when it has one. */
    promised: number | null,
    remaining: number,
    /** What decided the moment of the work it starts with, and that moment. */
    group?: Pick<WorkStart, 'by' | 'on'> &
      Pick<WorkTogether, 'of' | 'room' | 'at'>,
    /** SHOP-PLAN-2: what only the planner with times knows. */
    timed?: {
      readonly resourceId: string;
      readonly first: number;
      readonly last: number;
      readonly places: WorkPlaces | undefined;
      readonly stands: WorkStands | undefined;
    },
  ) {
    const b = beginning(w);
    const resourceId = timed?.resourceId ?? w.resourceId!;
    const days = [...given].sort((x, y) => x.at - y.at);
    const start = timed?.places ? timed.first : (days[0]?.at ?? b.first);
    const last = timed?.places ? timed.last : (days.at(-1)?.at ?? b.first);
    const startDay = workDayAfter(today, start);
    const end = workDayAfter(today, last);
    const begun = links.begun.get(w.id) ?? [];
    const gaveWay =
      w.fixed !== null && b.asked !== null && w.fixed < b.asked
        ? w.fixed
        : null;
    const early =
      promised !== null && b.asked !== null
        ? Math.max(0, workDaysBetween(startDay, b.asked))
        : 0;
    const marks: WorkMark[] = [];
    if (remaining === 0) marks.push('hoursUsed');
    const tooEarly =
      promised === null
        ? []
        : b.vias
            .filter((v) =>
              // Where a time is set the moments are compared, not the days.
              v.until === null || !timed?.places
                ? promised < v.go.at
                : timed.places.starts < v.until,
            )
            .map((v) => v.id);
    const starts = timed?.places?.starts;
    const tooLate =
      starts === undefined
        ? []
        : [
            ...awaited(w).flatMap((id) => {
              const via = items.get(id)!;
              return via.within != null && planned.get(id)!.remaining > 0
                ? [{ id, within: via.within, after: starts - endOf(via) }]
                : [];
            }),
            ...passed(w).flatMap(([id, { since, within }]) =>
              within === null ? [] : [{ id, within, after: starts - since }],
            ),
          ].filter((x) => x.after > x.within);
    if (tooEarly.length) marks.push('bookedTooEarly');
    if (timed?.places?.missing.length || timed?.places?.short)
      marks.push('bookedAlone');
    if (w.also?.some((p) => !p.resourceId && !p.of && p.needed))
      marks.push('nobodyChosen');
    if (timed?.stands?.missing) marks.push('noPlaceAfter');
    if (w.phase !== 'started' && w.fixed !== null) {
      if (w.fixed < today) marks.push('fixedPassed');
      else if (startDay !== w.fixed) marks.push('fixedMissed');
    } else if (
      w.phase !== 'started' &&
      w.earliest !== null &&
      w.earliest < today &&
      !w.begun &&
      w.done === 0
    )
      marks.push('earliestPassed');
    const together =
      groupOf.get(w.id)!.length > 1 || begun.length > 0 || group !== undefined;
    const floor = group?.on ?? workDayAfter(today, b.first);
    /** Agreed work on days that are full, between that day and the start. */
    const behind = () => {
      const places = new Set(
        (group ? group.room : [w.id]).map((id) =>
          id === w.id ? resourceId : items.get(id)!.resourceId!,
        ),
      );
      return [...planned.values()].flatMap((p) =>
        items.get(p.id)!.phase !== 'quoted' &&
        places.has(p.resourceId) &&
        p.days.some(
          ({ day }) =>
            day >= floor && day < startDay && isFull(p.resourceId, day),
        )
          ? [p.id]
          : [],
      );
    };
    const begins: WorkStart = {
      by: group?.by ?? (promised !== null ? 'booked' : startsBy(b)),
      on: group?.on ?? workDayAfter(today, promised !== null ? start : b.first),
      waited: group
        ? group.room.length > 0
        : promised === null && start > b.first,
      asked: b.asked,
      fixed: w.fixed !== null && gaveWay === null,
      late:
        b.asked === null ? 0 : Math.max(0, workDaysBetween(b.asked, startDay)),
      gaveWay,
      early,
      behind:
        w.phase === 'quoted' && promised === null && startDay > floor
          ? behind()
          : [],
    };
    startsBecause.set(w.id, begins);
    lastDay.set(w.id, last);
    if (timed)
      for (const one of [
        { resourceId, days: given, booked: kept },
        ...(timed.places?.also ?? []),
      ])
        for (const [list, sign] of [
          [one.days, 1],
          [one.booked, -1],
        ] as const)
          for (const d of list) {
            const day = 'day' in d ? d.day : workDayAfter(today, d.at);
            const key = `${one.resourceId} ${day}`;
            used.set(key, (used.get(key) ?? 0) + sign * d.seconds);
          }
    planned.set(w.id, {
      id: w.id,
      resourceId,
      start: startDay,
      end,
      remaining,
      days: days.map((d) => ({
        day: workDayAfter(today, d.at),
        seconds: d.seconds,
      })),
      booked: kept,
      spare: w.due === null ? null : workDaysBetween(end, w.due),
      marks,
      ...((together ||
        gaveWay !== null ||
        early > 0 ||
        // A quote that misses its fixed day: agreed work went before it.
        (w.phase === 'quoted' && marks.includes('fixedMissed')) ||
        (b.vias.length > 0 && b.asked !== null)) && { begins }),
      ...(together && {
        together: {
          // Filled in at the end, once it is known who starts with whom.
          ids: [],
          begun,
          of: group?.of ?? [w.id],
          room: group?.room ?? [],
          at: group?.at ?? null,
          apart: [],
          unheld: [],
        },
      }),
      ...(timed?.places && { places: timed.places }),
      ...(timed?.stands && { stands: timed.stands }),
      ...(w.waits && { last: b.last, tooEarly }),
      ...(tooLate.length && { tooLate }),
    });
  }

  /** SHOP-PLAN-2: the same order, links and words, with every hour at a time
   * of its own. */
  function timedHost(midnights: readonly number[]): TimedHost {
    const dayOf = (at: number) => workDayAfter(today, at);
    const whole = (d: { readonly at: number; readonly seconds: number }) => ({
      day: dayOf(d.at),
      seconds: d.seconds,
    });
    const floorOf = (w: WorkItem) => {
      const b = beginning(w);
      return {
        id: w.id,
        by: b.end > -Infinity ? ('before' as const) : startsBy(b),
        at: b.first,
        t: Math.max(b.end, midnights[Math.min(b.first, midnights.length - 1)]!),
      };
    };
    const floors = (free: readonly WorkItem[], booked: readonly WorkItem[]) => [
      ...free.map(floorOf),
      ...booked.flatMap((w) => {
        const at = beginsAt.get(w.id);
        return at
          ? [{ id: w.id, by: 'booked' as const, at: at.at, t: at.second }]
          : [];
      }),
      ...[...free, ...booked]
        .flatMap((w) => links.leads.get(w.id) ?? [])
        .flatMap((id) => {
          const at = beginsAt.get(id);
          return at
            ? [{ id, by: 'partner' as const, at: at.at, t: at.second }]
            : [];
        }),
    ];
    return {
      items,
      resources,
      midnights,
      clockedBy: (w) => w.clockedBy ?? 'first',
      now: input.now ?? midnights[0]!,
      refuse,
      holdBack,
      floorsOf: floors,
      finish: (w, result, stands, moment) => {
        const group = groupOf.get(w.id)!.map((id) => items.get(id)!);
        const paired = group.length > 1 || links.leads.has(w.id);
        let told: Parameters<typeof finish>[5];
        if (moment && paired) {
          const free = group.filter(
            (x) => !refused.has(x.id) && !planned.get(x.id)?.booked.length,
          );
          const all = floors(
            free,
            group.filter((x) => !free.includes(x)),
          );
          const top = Math.max(...all.map((f) => f.t));
          const same = all.filter((f) => f.t === top);
          const by = (
            ['booked', 'partner', 'day', 'before', 'today'] as const
          ).find((x) => same.some((f) => f.by === x))!;
          told = {
            by,
            on: dayOf(same[0]!.at),
            of: same.filter((f) => f.by === by).map((f) => f.id),
            room: moment.slow,
            at: moment.t,
          };
        }
        const { places } = result;
        if (places) {
          beginsAt.set(w.id, { at: result.first, second: places.starts });
          endsAt.set(w.id, places.ends);
        }
        finish(
          w,
          result.days,
          result.booked.map(whole),
          result.promised,
          result.remaining,
          told,
          {
            ...result,
            stands,
            places: places
              ? {
                  ...places,
                  also: places.also.map((one) => ({
                    ...one,
                    days: one.days.map(whole),
                    booked: one.booked.map(whole),
                  })),
                }
              : undefined,
          },
        );
      },
    };
  }

  const place = (w: WorkItem) => {
    const resource = resources.get(w.resourceId!)!;
    const room = left.get(resource.id)!;
    const { first } = beginning(w);
    const remaining = Math.max(0, w.needed! - w.done);
    let open = remaining;
    // Its own booked time first: it is promised, and already left out of room.
    const own = new Map<number, number>();
    const given = new Map<number, number>();
    for (const { at, seconds } of w.booked ?? []) {
      own.set(at, (own.get(at) ?? 0) + seconds);
      const taken = Math.min(open, seconds);
      if (taken <= 0) continue;
      given.set(at, (given.get(at) ?? 0) + taken);
      open -= taken;
    }
    const kept = [...given].map(([at, seconds]) => ({
      day: workDayAfter(today, at),
      seconds,
    }));
    const promised = given.size ? Math.min(...given.keys()) : null;
    const free: Given[] = [];
    let behind: ReturnType<typeof stretches> = null;
    for (
      let at = Math.max(first, promised ?? first);
      open > 0 && at < room.length;
      at += 1
    ) {
      const day = resource.days[at]!;
      const most = day.most - (own.get(at) ?? 0);
      if (at === promised && groupOf.get(w.id)!.length > 1) {
        // It begins with its booking: the rest of it goes behind, not before.
        behind = stretches(
          resource,
          at,
          firstBooked(w)?.from ?? -Infinity,
          Math.min(open, most),
        );
        open -= behind?.seconds ?? 0;
        continue;
      }
      const seconds = Math.min(open, room[at]!, openOf(resource, at), most);
      if (seconds <= 0) continue;
      free.push({ at, seconds });
      open -= seconds;
    }
    if (open > 0 || first >= room.length) {
      refuse(w.id, 'noRoom');
      return;
    }
    if (behind) {
      cut.set(dayKey(resource.id, promised!), behind.rest);
      room[promised!]! -= behind.seconds;
      given.set(promised!, given.get(promised!)! + behind.seconds);
    }
    if (timed && (promised !== null || free.length)) {
      // The day is unchanged by this: only its time is noted, for a quote.
      const at = promised ?? free[0]!.at;
      beginsAt.set(w.id, {
        at,
        second:
          (promised === null
            ? stretches(resource, at, -Infinity, free[0]!.seconds)?.start
            : firstBooked(w)?.from) ??
          gapsOf(resource, at)[0]?.from ??
          resource.days[at]!.opens ??
          0,
      });
    }
    for (const { at, seconds } of free) {
      take(resource, at, seconds);
      given.set(at, (given.get(at) ?? 0) + seconds);
    }
    finish(
      w,
      [...given].map(([at, seconds]) => ({ at, seconds })),
      kept,
      promised,
      remaining,
    );
  };
  const firstBooked = (w: WorkItem) =>
    [...(w.booked ?? [])]
      .filter((b) => b.seconds > 0)
      .sort((x, y) => x.at - y.at || (x.from ?? 0) - (y.from ?? 0))[0];
  /** Gives out hours of a day without a time. */
  const take = (resource: WorkResource, at: number, seconds: number) => {
    left.get(resource.id)![at]! -= seconds;
    if (!timed) return;
    const key = dayKey(resource.id, at);
    loose.set(key, [...(loose.get(key) ?? []), seconds]);
  };

  /** What work of `open` seconds can have on one day from `second` on: the
   * first moment with a free place, and its stretches from there. */
  const stretches = (
    resource: WorkResource,
    at: number,
    second: number,
    open: number,
  ) => {
    const most = Math.min(
      open,
      left.get(resource.id)![at]!,
      resource.days[at]!.most,
    );
    if (most <= 0) return null;
    const amounts = loose.get(dayKey(resource.id, at)) ?? [];
    let gaps = gapsOf(resource, at);
    if (resource.atOnce === 1) {
      // Work placed before it, which has no time of its own, goes first.
      let before = amounts.reduce((sum, n) => sum + n, 0);
      gaps = gaps.flatMap((g) => {
        const used = Math.min(before, g.until - g.from);
        before -= used;
        return g.from + used < g.until ? [{ ...g, from: g.from + used }] : [];
      });
    }
    const starts = gaps
      .map((g) => Math.max(g.from, second))
      .filter((s, n) => s < gaps[n]!.until);
    for (const start of new Set(starts)) {
      let more = most;
      const taken = gaps.flatMap((g) => {
        const begin = Math.max(g.from, start);
        const seconds = Math.min(more, g.until - begin);
        if (seconds <= 0) return [];
        more -= seconds;
        return [{ from: begin, until: begin + seconds }];
      });
      const rest = without(gapsOf(resource, at), taken);
      // On several places the other work of the day must still find room.
      if (resource.atOnce === 1 || fits(rest, amounts))
        return { start, taken, rest, seconds: most - more };
    }
    return null;
  };
  /** Work that begins at one moment, each on its own resource; also one piece
   * of work behind other work that has a time, and a quote on its own that is
   * to start with agreed work. */
  const placeTogether = (all: readonly WorkItem[]) => {
    const remaining = (w: WorkItem) => Math.max(0, w.needed! - w.done);
    const idle = all.filter((w) => remaining(w) === 0);
    const booked = all.filter((w) => remaining(w) > 0 && firstBooked(w));
    const free = all.filter((w) => !idle.includes(w) && !booked.includes(w));
    // More than a machine does at once can never begin on it together.
    for (const id of new Set(free.map((w) => w.resourceId!))) {
      const on = free.filter((w) => w.resourceId === id);
      if (on.length > resources.get(id)!.atOnce)
        for (const w of on)
          refuse(
            w.id,
            'togetherSamePlace',
            on.filter((x) => x !== w).map((x) => x.id),
          );
    }
    const ids = all.map((w) => w.id);
    if (holdBack(ids)) return;
    // Its own booking is never moved, so it is placed before the others.
    for (const w of [...idle, ...booked]) place(w);
    if (holdBack(ids) || !free.length) return;

    const dayOpens = (at: number) =>
      Math.min(
        ...all.map((w) => resources.get(w.resourceId!)!.days[at]?.opens ?? 0),
      );
    const floors: (Moment & { id: string; by: WorkStartsBy })[] = [
      ...free.map((w) => {
        const b = beginning(w);
        return {
          id: w.id,
          by: b.end > -Infinity ? ('before' as const) : startsBy(b),
          at: b.first,
          second: Math.max(b.end, dayOpens(b.first)),
        };
      }),
      ...booked.map((w) => ({
        id: w.id,
        by: 'booked' as const,
        ...beginsAt.get(w.id)!,
      })),
      ...all
        .flatMap((w) => links.leads.get(w.id) ?? [])
        .flatMap((id) =>
          beginsAt.has(id)
            ? [{ id, by: 'partner' as const, ...beginsAt.get(id)! }]
            : [],
        ),
    ];
    const floor = floors.reduce((most, f) => (later(f, most) > 0 ? f : most));
    const undo: (() => void)[] = [];
    const back = () => {
      for (const step of undo.splice(0).reverse()) step();
    };
    /** The first moment from `t` at which this work can begin. */
    const canBegin = (w: WorkItem, t: Moment): Moment | null => {
      const resource = resources.get(w.resourceId!)!;
      for (let at = t.at; at < resource.days.length; at += 1) {
        const found = stretches(
          resource,
          at,
          at === t.at ? t.second : -Infinity,
          remaining(w),
        );
        if (found) return { at, second: found.start };
      }
      return null;
    };
    /** Places it from this moment; null when its hours never end in the plan.
     * Every step can be taken back, so that all of them are placed or none. */
    const give = (w: WorkItem, t: Moment): Given[] | null => {
      const resource = resources.get(w.resourceId!)!;
      const room = left.get(resource.id)!;
      const key = dayKey(resource.id, t.at);
      const { taken, rest, seconds } = stretches(
        resource,
        t.at,
        t.second,
        remaining(w),
      )!;
      const was = cut.get(key);
      cut.set(key, rest);
      room[t.at]! -= seconds;
      undo.push(() => {
        room[t.at]! += seconds;
        if (was) cut.set(key, was);
        else cut.delete(key);
      });
      const days: Given[] = [{ at: t.at, seconds }];
      let open = remaining(w) - seconds;
      if (open === 0) {
        endsAt.set(w.id, taken.at(-1)!.until);
        undo.push(() => endsAt.delete(w.id));
      }
      for (let at = t.at + 1; open > 0 && at < room.length; at += 1) {
        const more = Math.min(
          open,
          room[at]!,
          openOf(resource, at),
          resource.days[at]!.most,
        );
        if (more <= 0) continue;
        const dayOf = dayKey(resource.id, at);
        const before = loose.get(dayOf);
        take(resource, at, more);
        undo.push(() => {
          room[at]! += more;
          if (before) loose.set(dayOf, before);
          else loose.delete(dayOf);
        });
        days.push({ at, seconds: more });
        open -= more;
      }
      return open > 0 ? null : days;
    };

    const alone = new Map(free.map((w) => [w.id, canBegin(w, floor)]));
    const days = new Map<string, Given[]>();
    let t: Moment = floor;
    let last = free[0]!;
    let settled = false;
    while (!settled) {
      settled = true;
      for (const w of free) {
        const can = canBegin(w, t);
        const given = can && later(can, t) === 0 ? give(w, can) : null;
        if (given) {
          days.set(w.id, given);
          continue;
        }
        back();
        if (!can || later(can, t) === 0) {
          const own = alone.get(w.id);
          const never = !own || !give(w, own);
          back();
          if (never) refuse(w.id, 'noRoom');
          else
            for (const x of free)
              refuse(
                x.id,
                'togetherNever',
                ids.filter((id) => id !== x.id),
              );
          holdBack(ids);
          return;
        }
        t = can;
        last = w;
        settled = false;
        break;
      }
    }
    const same = floors.filter((f) => later(f, floor) === 0);
    const by = (['booked', 'partner', 'day', 'before', 'today'] as const).find(
      (x) => same.some((f) => f.by === x),
    )!;
    const slow = free.filter((w) => {
      const own = alone.get(w.id);
      return own && later(own, t) === 0;
    });
    const group = {
      by,
      on: workDayAfter(today, floor.at),
      of: same.filter((f) => f.by === by).map((f) => f.id),
      room:
        later(t, floor) > 0
          ? (slow.length ? slow : [last]).map((w) => w.id)
          : [],
      at: t.second,
    };
    const paired = all.length > 1 || all.some((w) => links.leads.has(w.id));
    for (const w of free) {
      finish(
        w,
        days.get(w.id)!,
        [],
        null,
        remaining(w),
        paired ? group : undefined,
      );
      beginsAt.set(w.id, t);
    }
  };

  // The first in the fixed order whose awaited work is settled goes next, and
  // with it the work it starts together with.
  // A quote never moves agreed work. Only where agreed work itself waits for a
  // quote does that quote go before it, and then before every other quote.
  const needed = new Set<string>();
  const need = input.work.filter((w) => w.phase !== 'quoted');
  for (let w = need.pop(); w; w = need.pop())
    for (const id of groupOf.get(w.id)!)
      for (const via of awaited(items.get(id)!)) {
        if (needed.has(via) || !items.has(via)) continue;
        for (const other of groupOf.get(via)!) {
          needed.add(other);
          need.push(items.get(other)!);
        }
      }
  const spare = (w: WorkItem) => w.phase === 'quoted' && !needed.has(w.id);
  let waiting = input.work
    .filter((w) => !refused.has(w.id))
    .sort((a, b) => Number(spare(a)) - Number(spare(b)) || compareWork(a, b));
  const known = (id: string) =>
    !items.has(id) || planned.has(id) || refused.has(id);
  const settled = (w: WorkItem) => {
    return (
      awaited(w).every(known) && (links.leads.get(w.id) ?? []).every(known)
    );
  };
  while (waiting.length) {
    const at = waiting.findIndex((w) => {
      const group = groupOf.get(w.id)!;
      return group.length === 1
        ? settled(w)
        : group.every((id) => settled(items.get(id)!));
    });
    // Circles were taken out above, so some work is always free to go.
    const w = waiting[at]!;
    const group = groupOf.get(w.id)!;
    waiting = waiting.filter((x, index) =>
      group.length === 1 ? index !== at : !group.includes(x.id),
    );
    const all = group.map((id) => items.get(id)!);
    for (const x of all) {
      const outside = awaited(x).filter((id) => !items.has(id));
      const unplanned = awaited(x).filter((id) => refused.has(id));
      if (outside.length || unplanned.length)
        refuse(
          x.id,
          outside.length ? 'waitsOutside' : 'waitsUnplanned',
          x.waits && [...outside, ...unplanned],
        );
      const lost = links.leads.get(x.id)?.filter((id) => refused.has(id));
      if (lost?.length) refuse(x.id, 'togetherUnplanned', lost);
    }
    if (holdBack(group)) continue;
    if (placer) {
      placer.place(all);
      continue;
    }
    if (
      group.length > 1 ||
      links.leads.has(w.id) ||
      (!w.booked?.length && w.needed! > w.done && beginning(w).end > -Infinity)
    )
      placeTogether(all);
    else place(w);
  }
  // With whom each starts in the end, once every moment is known.
  const say = (
    id: string,
    others: readonly string[],
    why: 'apart' | 'unheld',
  ) => {
    const p = planned.get(id);
    if (!p) return;
    const mine = beginsAt.get(id);
    const missed = others.filter((other) => {
      const theirs = beginsAt.get(other);
      return !mine || !theirs || later(mine, theirs) !== 0;
    });
    planned.set(id, {
      ...p,
      begins: startsBecause.get(id)!,
      together: {
        ...(p.together ?? {
          begun: [],
          of: [id],
          room: [],
          apart: [],
          unheld: [],
        }),
        ids: [...new Set([...(p.together?.ids ?? []), ...others])],
        at: mine?.second ?? null,
        [why]: [...(p.together?.[why] ?? []), ...missed],
      },
    });
  };
  for (const group of new Set(groupOf.values()))
    if (group.length > 1)
      for (const id of group)
        if (planned.get(id)?.remaining)
          // One whose hours are all used holds nobody and starts with nobody.
          say(
            id,
            group.filter((x) => x !== id && planned.get(x)?.remaining !== 0),
            'apart',
          );
  const quotes = new Map<string, string[]>();
  for (const [quote, agreed] of links.leads) {
    say(quote, agreed, planned.get(quote)?.booked.length ? 'apart' : 'unheld');
    for (const id of agreed) quotes.set(id, [...(quotes.get(id) ?? []), quote]);
  }
  for (const [id, of] of quotes) {
    // A quote that is booked stays there: then the booking is the reason.
    const stays = (quote: string) => !!planned.get(quote)?.booked.length;
    of.sort();
    say(id, of.filter(stays), 'apart');
    say(
      id,
      of.filter((quote) => !stays(quote)),
      'unheld',
    );
  }
  return {
    planned: [...planned.values()].sort((a, b) =>
      compareWork(items.get(a.id)!, items.get(b.id)!),
    ),
    notPlanned: input.work
      .filter((w) => refused.has(w.id))
      .sort(compareWork)
      .map((w) => ({ id: w.id, ...refused.get(w.id)! })),
    ...(input.standing && { standing }),
  };
}
