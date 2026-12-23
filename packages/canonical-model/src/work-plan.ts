/**
 * SHOP-PLAN-1: one plan for the work of a machine or person, day by day.
 *
 * One pure function. It reads no clock, no zone and no record: the caller
 * states today, every piece of work and what each resource gives on each
 * day. The same input always gives the same plan, whatever order the work
 * arrives in. Hours are whole seconds, so no hour is lost to rounding.
 */
export const WORK_PLAN_HORIZON_DAYS = 366;
/** More open work than this is refused whole; a part is never shown as all. */
export const WORK_PLAN_MAXIMUM = 2_000;

export type WorkPhase = 'quoted' | 'agreed' | 'started';
export interface WorkItem {
  readonly id: string;
  readonly phase: WorkPhase;
  readonly resourceId: string | null;
  /** Seconds the work needs; null when nobody said. */
  readonly needed: number | null;
  /** Seconds already worked. */
  readonly done: number;
  /** The work this waits for; `finished` when that work is done. */
  readonly after: { readonly id: string; readonly finished: boolean } | null;
  readonly earliest: string | null;
  readonly fixed: string | null;
  readonly due: string | null;
  readonly priority: number | null;
  /** The date the business counts its age from; the oldest goes first. */
  readonly since: string | null;
  readonly name: string;
}
export interface WorkResource {
  readonly id: string;
  /** How many pieces of work it does at once. */
  readonly atOnce: number;
  /** Seconds one of them works on day `n` (0 is today); 0 when it is off. */
  readonly daySeconds: readonly number[];
}
export type WorkNotPlanned =
  /** Nobody said how many hours it needs. */
  | 'noHours'
  /** No machine or person is chosen, or it is gone. */
  | 'noResource'
  /** It waits for itself, directly or through other work. */
  | 'circle'
  /** The work it waits for is not in this plan. */
  | 'waitsOutside'
  /** The work it waits for could not be planned. */
  | 'waitsUnplanned'
  /** Nothing is left within the horizon. */
  | 'noRoom';
export type WorkMark =
  /** All its hours are used and it is not done. */
  | 'hoursUsed'
  /** Its fixed day has passed and it has not started. */
  | 'fixedPassed'
  /** It cannot start on its fixed day. */
  | 'fixedMissed';
export interface PlannedWork {
  readonly id: string;
  readonly resourceId: string;
  readonly start: string;
  readonly end: string;
  readonly remaining: number;
  readonly days: readonly { readonly day: string; readonly seconds: number }[];
  /** Days to spare before the due date; negative when late; null without one. */
  readonly spare: number | null;
  readonly marks: readonly WorkMark[];
}
export interface WorkPlan {
  readonly planned: readonly PlannedWork[];
  readonly notPlanned: readonly {
    readonly id: string;
    readonly reason: WorkNotPlanned;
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
 * Who goes first: started, then a fixed day; agreed before quoted; priority
 * (1 first); due date; oldest; then name and ID, so that no two are equal.
 */
export function compareWork(a: WorkItem, b: WorkItem): number {
  return (
    turn(a) - turn(b) ||
    Number(a.phase === 'quoted') - Number(b.phase === 'quoted') ||
    byValue(a.priority, b.priority) ||
    byValue(a.due, b.due) ||
    byValue(a.since, b.since) ||
    byValue(a.name, b.name) ||
    byValue(a.id, b.id)
  );
}

export function planWork(input: {
  readonly today: string;
  readonly work: readonly WorkItem[];
  readonly resources: readonly WorkResource[];
}): WorkPlan {
  const { today } = input;
  const resources = new Map(input.resources.map((r) => [r.id, r]));
  const items = new Map(input.work.map((w) => [w.id, w]));
  if (items.size !== input.work.length)
    throw new Error('A work plan names each piece of work once.');
  /** What each resource has left, whole and as days are given out. */
  const left = new Map(
    input.resources.map((r) => [r.id, r.daySeconds.map((s) => s * r.atOnce)]),
  );
  const planned = new Map<string, PlannedWork & { readonly last: number }>();
  const refused = new Map<string, WorkNotPlanned>();
  // Started work has started: what it waited for no longer holds it.
  const awaited = (w: WorkItem) =>
    w.phase === 'started' || !w.after || w.after.finished ? null : w.after.id;

  for (const w of input.work) {
    // Follow the waiting to its end; meeting `w` again is a circle.
    const seen = new Set<string>();
    let next = awaited(w);
    while (next !== null && next !== w.id && !seen.has(next)) {
      seen.add(next);
      const other = items.get(next);
      next = other ? awaited(other) : null;
    }
    if (next === w.id) refused.set(w.id, 'circle');
    else if (w.needed === null) refused.set(w.id, 'noHours');
    else if (w.resourceId === null || !resources.has(w.resourceId))
      refused.set(w.id, 'noResource');
  }

  /** The first day on which `resource` may go on after `id` (0 is today). */
  const freeAfter = (id: string, resource: string): number => {
    const before = planned.get(id)!;
    if (before.remaining === 0) {
      // Nothing is left to do: it holds others only by what it waits for.
      const w = items.get(id)!;
      const via = awaited(w);
      return Math.max(from(w), via === null ? 0 : freeAfter(via, resource));
    }
    return before.resourceId === resource &&
      resources.get(resource)!.atOnce === 1
      ? before.last
      : before.last + 1;
  };
  const from = (w: WorkItem) =>
    w.phase === 'started'
      ? 0
      : Math.max(
          0,
          w.fixed !== null
            ? workDaysBetween(today, w.fixed)
            : w.earliest !== null
              ? workDaysBetween(today, w.earliest)
              : 0,
        );

  const place = (w: WorkItem) => {
    const resource = resources.get(w.resourceId!)!;
    const room = left.get(resource.id)!;
    const via = awaited(w);
    const first = Math.max(
      from(w),
      via === null ? 0 : freeAfter(via, resource.id),
    );
    const remaining = Math.max(0, w.needed! - w.done);
    const days: { at: number; seconds: number }[] = [];
    let open = remaining;
    for (let at = first; open > 0 && at < room.length; at += 1) {
      const seconds = Math.min(open, room[at]!, resource.daySeconds[at]!);
      if (seconds <= 0) continue;
      days.push({ at, seconds });
      open -= seconds;
    }
    if (open > 0 || first >= room.length) {
      refused.set(w.id, 'noRoom');
      return;
    }
    for (const { at, seconds } of days) room[at]! -= seconds;
    const start = days[0]?.at ?? first;
    const last = days.at(-1)?.at ?? first;
    const end = workDayAfter(today, last);
    const marks: WorkMark[] = [];
    if (remaining === 0) marks.push('hoursUsed');
    if (w.phase !== 'started' && w.fixed !== null) {
      if (w.fixed < today) marks.push('fixedPassed');
      else if (workDayAfter(today, start) !== w.fixed)
        marks.push('fixedMissed');
    }
    planned.set(w.id, {
      id: w.id,
      resourceId: resource.id,
      start: workDayAfter(today, start),
      end,
      last,
      remaining,
      days: days.map((d) => ({
        day: workDayAfter(today, d.at),
        seconds: d.seconds,
      })),
      spare: w.due === null ? null : workDaysBetween(end, w.due),
      marks,
    });
  };

  // The first in the fixed order whose awaited work is settled goes next.
  let waiting = input.work
    .filter((w) => !refused.has(w.id))
    .sort(compareWork);
  while (waiting.length) {
    const at = waiting.findIndex((w) => {
      const via = awaited(w);
      return (
        via === null || !items.has(via) || planned.has(via) || refused.has(via)
      );
    });
    // Circles were taken out above, so some work is always free to go.
    const w = waiting[at]!;
    waiting = waiting.filter((_, index) => index !== at);
    const via = awaited(w);
    if (via !== null && !items.has(via)) refused.set(w.id, 'waitsOutside');
    else if (via !== null && refused.has(via))
      refused.set(w.id, 'waitsUnplanned');
    else place(w);
  }
  return {
    planned: [...planned.values()]
      .map(({ last: _last, ...work }) => work)
      .sort((a, b) => compareWork(items.get(a.id)!, items.get(b.id)!)),
    notPlanned: input.work
      .filter((w) => refused.has(w.id))
      .sort(compareWork)
      .map((w) => ({ id: w.id, reason: refused.get(w.id)! })),
  };
}
