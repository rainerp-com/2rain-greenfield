import {
  planWork,
  workDayAfter,
  WORK_PLAN_HORIZON_DAYS,
  type WorkItem,
  type WorkNotPlanned,
  type WorkPhase,
  type WorkPlanLine,
  type WorkPlan,
  type WorkPlanPage,
  type WorkResource,
} from '@north-star/canonical-model';
import type { BookingResourcePlanValue } from '../../canonical-model/src/booking-binding-schema.js';
import { CivilCalendar } from '../../canonical-model/src/civil-calendar.js';

/**
 * SHOP-PLAN-1: rows as stored to the plan one reader sees. The SQL is in the
 * module interpreter beside the timeline it extends; everything here is a
 * plain function of what was read, the zone and the instant.
 */
export interface WorkRow {
  readonly recordId: string;
  readonly phase: WorkPhase;
  readonly resourceId: string | null;
  readonly needed: string | null;
  readonly afterId: string | null;
  readonly earliest: string | null;
  readonly fixed: string | null;
  readonly due: string | null;
  readonly priority: number | null;
  readonly since: string | null;
  readonly label: string;
  /** The reader may open it from this List. */
  readonly visible: boolean;
  /** Seconds clocked; null when the reader may not see its time. */
  readonly clocked: number | null;
}
export interface WorkResourceRow {
  readonly recordId: string;
  readonly label: string;
  readonly atOnce: string | null;
  readonly hours: string | null;
}
export interface TimeOffRow {
  readonly resourceId: string;
  readonly from: string;
  readonly to: string | null;
}

/** A stretch of a resource's diary. */
export interface BookedSpan {
  readonly from: number;
  /** Null: it is out past its agreed end, so nobody knows when it is back. */
  readonly until: number | null;
  /** Taken as a whole: a joined stretch does not say how many places it holds. */
  readonly whole: boolean;
  /** The planned work whose own booking this is. */
  readonly work: string | null;
}
/** Days of the diary read at once, and how many times at most. */
export const DIARY_DAYS = 31;

const DAY = 86_400_000;
/** More than anybody plans, and still an exact number of seconds. */
const MOST_HOURS = 1_000_000_000n;

/** A stored decimal of hours as whole seconds, a part of one rounded up. */
export function hoursToSeconds(hours: string | null): number | null {
  const read = hours === null ? null : /^(-?)(\d+)(?:\.(\d+))?$/u.exec(hours);
  if (!read || read[1]) return hours === null ? null : 0;
  if (BigInt(read[2]!) >= MOST_HOURS) return Number(MOST_HOURS * 3600n);
  const part = read[3] ?? '';
  const scale = 10n ** BigInt(part.length);
  const total = BigInt(read[2]! + part) * 3600n;
  return Number((total + scale - 1n) / scale);
}

/** Today in the business's zone. */
export function planToday(zone: string, now: number) {
  return new Date(Math.floor(new CivilCalendar(zone).wallAt(now) / DAY) * DAY)
    .toISOString()
    .slice(0, 10);
}

/**
 * The working hours of each day from today, as instants: empty on a day that
 * is not a working day; today only what is left of it, in whole quarters of
 * an hour, so that the plan does not change with every minute.
 */
export function workingHours(
  calendar: NonNullable<BookingResourcePlanValue['calendar']>,
  zone: string,
  now: number,
): { readonly from: number; readonly until: number }[] {
  const axis = new CivilCalendar(zone);
  const today = Date.parse(planToday(zone, now) + 'T00:00:00Z');
  const minutes = (clock: string) =>
    Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  return Array.from({ length: WORK_PLAN_HORIZON_DAYS }, (_, n) => {
    const wall = today + n * DAY;
    const weekday = ((new Date(wall).getUTCDay() + 6) % 7) + 1;
    const until = axis.resolveBoundary(wall + minutes(calendar.to) * 60_000);
    if (!calendar.days.includes(weekday)) return { from: until, until };
    const opens = axis.resolveBoundary(wall + minutes(calendar.from) * 60_000);
    if (n > 0 || now <= opens) return { from: Math.min(opens, until), until };
    const quarter = 900_000;
    const left = Math.floor(Math.max(0, until - now) / quarter) * quarter;
    return { from: until - left, until };
  });
}

/** What a day's hours leave once the diary is taken out of them. */
export function dayRoom(
  hours: { readonly from: number; readonly until: number },
  own: number | null,
  atOnce: number,
  spans: readonly BookedSpan[],
) {
  const clip = (at: number) => Math.min(hours.until, Math.max(hours.from, at));
  const inside = spans
    .map((s) => ({ ...s, a: clip(s.from), b: clip(s.until ?? Infinity) }))
    .filter((s) => s.b > s.a);
  const cuts = [
    ...new Set([hours.from, hours.until, ...inside.flatMap((s) => [s.a, s.b])]),
  ].sort((a, b) => a - b);
  let left = 0;
  let open = 0;
  let taken = 0;
  for (let n = 1; n < cuts.length; n += 1) {
    const [a, b] = [cuts[n - 1]!, cuts[n]!];
    const here = inside.filter((s) => s.a <= a && s.b >= b);
    const used = here.some((s) => s.whole)
      ? atOnce
      : Math.min(atOnce, here.length);
    const seconds = (b - a) / 1000;
    left += (atOnce - used) * seconds;
    taken += used * seconds;
    if (used < atOnce) open += seconds;
  }
  const length = (hours.until - hours.from) / 1000;
  const most = own === null ? length : Math.min(length, own);
  const whole = (n: number) => Math.max(0, Math.floor(n));
  return {
    left: whole(Math.min(left, most * atOnce - taken)),
    open: whole(open),
    most: whole(most),
    /** For each piece of work, its own booked seconds in this day. */
    booked: inside.flatMap((s) =>
      s.work === null
        ? []
        : [{ work: s.work, seconds: whole((s.b - s.a) / 1000) }],
    ),
  };
}

export interface WorkFacts {
  readonly zone: string;
  readonly now: number;
  readonly from: string | undefined;
  readonly shown: number;
  readonly calendar: NonNullable<BookingResourcePlanValue['calendar']>;
  readonly work: readonly WorkRow[];
  /** Awaited records that are done. */
  readonly finished: ReadonlySet<string>;
  /** The resources the reader may read; no other is ever loaded. */
  readonly resources: readonly WorkResourceRow[];
  readonly timeOff: readonly TimeOffRow[];
  readonly clocked: boolean;
  readonly quotedLeftOut: boolean;
  readonly moreRows: boolean;
}
export interface Diary {
  readonly spans: ReadonlyMap<string, readonly BookedSpan[]>;
  readonly down: ReadonlySet<string>;
}
const neededSeconds = (w: WorkRow) => {
  const seconds = hoursToSeconds(w.needed);
  return seconds === null || seconds <= 0 ? null : seconds;
};

/** The days that never change while the diary is read further. */
export function planDays(facts: WorkFacts) {
  const today = planToday(facts.zone, facts.now);
  const hours = workingHours(facts.calendar, facts.zone, facts.now);
  const horizon = hours.map((_, n) => workDayAfter(today, n));
  const first =
    facts.from !== undefined && facts.from > today ? facts.from : today;
  const days = Array.from({ length: facts.shown }, (_, n) =>
    workDayAfter(first, n),
  ).filter((day) => day <= horizon.at(-1)!);
  return { today, hours, horizon, days };
}

/** Places the work around what of the diary has been read. */
export function placeWork(
  facts: WorkFacts,
  { today, hours, horizon }: ReturnType<typeof planDays>,
  diary: Diary,
) {
  const off = new Map<string, [string, string][]>();
  for (const { resourceId, from, to } of facts.timeOff) {
    const spans = off.get(resourceId) ?? [];
    // Typed the wrong way round, both days and those between are still off.
    spans.push(to === null || to >= from ? [from, to ?? from] : [to, from]);
    off.set(resourceId, spans);
  }
  const booked = new Map<string, { at: number; seconds: number }[]>();
  const none = { left: 0, open: 0, most: 0, booked: [] };
  const resources = facts.resources.map((r): WorkResource => {
    const own = hoursToSeconds(r.hours);
    const away = off.get(r.recordId) ?? [];
    const spans = diary.spans.get(r.recordId) ?? [];
    const down = diary.down.has(r.recordId);
    const atOnce = Math.min(
      1000,
      Math.max(1, Math.floor(Number(r.atOnce ?? 1))),
    );
    return {
      id: r.recordId,
      atOnce,
      down,
      days: hours.map((day, at) => {
        if (
          down ||
          away.some(([a, b]) => horizon[at]! >= a && horizon[at]! <= b)
        )
          return none;
        const room = dayRoom(day, own, atOnce, spans);
        for (const { work, seconds } of room.booked) {
          const list = booked.get(work) ?? [];
          list.push({ at, seconds });
          booked.set(work, list);
        }
        return room;
      }),
    };
  });
  const items = facts.work.map((w): WorkItem => ({
    id: w.recordId,
    phase: w.phase,
    resourceId: w.resourceId,
    needed: neededSeconds(w),
    done: w.clocked ?? 0,
    after:
      w.afterId === null
        ? null
        : { id: w.afterId, finished: facts.finished.has(w.afterId) },
    earliest: w.earliest,
    fixed: w.fixed,
    due: w.due,
    priority: w.priority,
    since: w.since,
    name: w.label,
    booked: booked.get(w.recordId) ?? [],
  }));
  return { resources, plan: planWork({ today, work: items, resources }) };
}

/**
 * The one place that decides what leaves this read. Work the reader has no
 * line for, and bookings, become one sum for each resource and day: no name,
 * number, size or date of any single one of them.
 */
export function workPlanPage(
  facts: WorkFacts,
  frame: ReturnType<typeof planDays>,
  placed: {
    readonly resources: readonly WorkResource[];
    readonly plan: WorkPlan;
  },
): WorkPlanPage {
  const { today, horizon, days } = frame;
  const { plan, resources } = placed;
  const rows = new Map(facts.work.map((w) => [w.recordId, w]));
  const planned = new Map(plan.planned.map((p) => [p.id, p]));
  const given = new Map<string, { recordId: string; seconds: number }[]>();
  for (const p of plan.planned)
    for (const d of p.days) {
      if (!rows.get(p.id)!.visible) continue;
      const key = p.resourceId + ' ' + d.day;
      const list = given.get(key) ?? [];
      list.push({ recordId: p.id, seconds: d.seconds });
      given.set(key, list);
    }
  const hidden = new Map<string, number>();
  for (const p of plan.planned)
    for (const d of p.days)
      if (!rows.get(p.id)!.visible) {
        const key = p.resourceId + ' ' + d.day;
        hidden.set(key, (hidden.get(key) ?? 0) + d.seconds);
      }
  const ownBooked = new Map<string, number>();
  for (const p of plan.planned)
    for (const d of p.booked) {
      const key = p.resourceId + ' ' + d.day;
      ownBooked.set(key, (ownBooked.get(key) ?? 0) + d.seconds);
    }
  const line = (id: string, notPlanned: WorkNotPlanned | null) => {
    const w = rows.get(id)!;
    const p = planned.get(id);
    const waits =
      w.afterId !== null &&
      w.phase !== 'started' &&
      !facts.finished.has(w.afterId);
    const before = waits ? rows.get(w.afterId!) : undefined;
    const hours = neededSeconds(w);
    return {
      recordId: id,
      label: w.label,
      phase: w.phase,
      resourceId: w.resourceId,
      start: p?.start ?? null,
      end: p?.end ?? null,
      remaining: hours === null ? null : Math.max(0, hours - (w.clocked ?? 0)),
      due: w.due,
      spare: p?.spare ?? null,
      marks: p?.marks ?? [],
      notPlanned,
      after: waits
        ? {
            recordId: before?.visible ? before.recordId : null,
            label: before?.visible ? before.label : null,
            end: before?.visible
              ? (planned.get(before.recordId)?.end ?? null)
              : null,
          }
        : null,
    } satisfies WorkPlanLine;
  };
  return {
    today,
    days,
    rows: facts.resources.map((r, n) => ({
      recordId: r.recordId,
      label: r.label,
      down: resources[n]!.down,
      days: days.map((day) => {
        const room = resources[n]!.days[horizon.indexOf(day)]!;
        const total = room.most * resources[n]!.atOnce;
        const key = r.recordId + ' ' + day;
        // Everything the day has no room for is booked, but for the work
        // that is shown by name because the booking is its own.
        const promised = Math.max(
          0,
          total - room.left - (ownBooked.get(key) ?? 0),
        );
        return {
          total,
          other: promised + (hidden.get(key) ?? 0),
          work: given.get(key) ?? [],
        };
      }),
    })),
    lines: [
      ...plan.planned.map((p) => [p.id, null] as const),
      ...plan.notPlanned.map((n) => [n.id, n.reason] as const),
    ]
      .filter(([id]) => rows.get(id)!.visible)
      .map(([id, reason]) => line(id, reason)),
    quotedLeftOut: facts.quotedLeftOut,
    fullHours: facts.work.some((w) => w.clocked === null),
    clocked: facts.clocked,
    noPlan: null,
    moreRows: facts.moreRows,
  };
}

/** The page when no whole plan can be made: a reason, never a part of one. */
export function withoutPlan(
  zone: string,
  now: number,
  quotedLeftOut: boolean,
  noPlan: NonNullable<WorkPlanPage['noPlan']>,
): WorkPlanPage {
  return {
    today: planToday(zone, now),
    days: [],
    rows: [],
    lines: [],
    quotedLeftOut,
    fullHours: false,
    clocked: false,
    noPlan,
    moreRows: false,
  };
}

/**
 * Reads the diary only as far as the plan reaches. A day not read yet counts
 * as free, and as soon as work is placed on one, that resource's next days
 * are read and the work is placed again; so no booked hour is ever given out.
 */
export async function planAroundDiary(
  facts: WorkFacts,
  read: (
    resourceIds: readonly string[],
    date: string,
    days: number,
  ) => Promise<
    | {
        readonly spans: readonly (BookedSpan & {
          readonly resourceId: string;
        })[];
        readonly down: readonly string[];
      }
    | NonNullable<WorkPlanPage['noPlan']>
  >,
): Promise<WorkPlanPage | NonNullable<WorkPlanPage['noPlan']>> {
  const frame = planDays(facts);
  const spans = new Map<string, BookedSpan[]>();
  const down = new Set<string>();
  /** The first day (0 is today) not read yet, by resource. */
  const readTo = new Map(facts.resources.map((r) => [r.recordId, 0]));
  const index = new Map(frame.horizon.map((day, n) => [day, n]));
  const axis = new CivilCalendar(facts.zone);
  const midnight = (n: number) =>
    axis.resolveBoundary(
      Date.parse(workDayAfter(frame.today, n) + 'T00:00:00Z'),
    );
  /** Where each piece of work is done: a booking elsewhere is not its work. */
  const placeOf = new Map(facts.work.map((w) => [w.recordId, w.resourceId]));
  const lastShown = frame.days.length ? index.get(frame.days.at(-1)!)! : 0;
  for (;;) {
    const placed = placeWork(facts, frame, { spans, down });
    const reach = new Map<string, number>();
    for (const p of placed.plan.planned)
      reach.set(
        p.resourceId,
        Math.max(reach.get(p.resourceId) ?? 0, index.get(p.end)!),
      );
    const behind = facts.resources
      .map((r) => r.recordId)
      .filter((id) => {
        const until = readTo.get(id)!;
        return (
          !down.has(id) &&
          until < WORK_PLAN_HORIZON_DAYS &&
          Math.max(lastShown, reach.get(id) ?? 0) >= until
        );
      });
    if (!behind.length) return workPlanPage(facts, frame, placed);
    const groups = new Map<number, string[]>();
    for (const id of behind) {
      const until = readTo.get(id)!;
      groups.set(until, [...(groups.get(until) ?? []), id]);
    }
    for (const [until, ids] of groups)
      for (let n = 0; n < ids.length; n += 20) {
        const part = ids.slice(n, n + 20);
        // One day earlier: a business day may begin after midnight.
        const answer = await read(
          part,
          workDayAfter(frame.today, until - 1),
          DIARY_DAYS,
        );
        if (typeof answer === 'string') return answer;
        // Cut to the days this part answers for, so that the day two parts
        // share is never counted twice.
        const next = until + DIARY_DAYS - 1;
        const [low, high] = [midnight(until), midnight(next)];
        for (const { resourceId, ...span } of answer.spans) {
          const from = Math.max(low, span.from);
          const to = Math.min(high, span.until ?? high);
          if (to > from)
            spans.set(resourceId, [
              ...(spans.get(resourceId) ?? []),
              {
                ...span,
                from,
                until: to,
                work:
                  span.work !== null && placeOf.get(span.work) === resourceId
                    ? span.work
                    : null,
              },
            ]);
        }
        for (const id of answer.down) down.add(id);
        for (const id of part) readTo.set(id, next);
      }
  }
}
