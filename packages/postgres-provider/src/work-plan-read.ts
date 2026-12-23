import {
  planWork,
  workDayAfter,
  WORK_PLAN_HORIZON_DAYS,
  type WorkItem,
  type WorkNotPlanned,
  type WorkPhase,
  type WorkPlanLine,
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
  readonly visible: boolean;
  readonly atOnce: string | null;
  readonly hours: string | null;
}
export interface TimeOffRow {
  readonly resourceId: string;
  readonly from: string;
  readonly to: string | null;
}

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
 * The seconds of each day's working hours from today: 0 on a day that is not
 * a working day; today only what is left of it, in whole quarters of an hour
 * so that the plan does not change with every second.
 */
export function workingSeconds(
  calendar: NonNullable<BookingResourcePlanValue['calendar']>,
  zone: string,
  now: number,
): number[] {
  const axis = new CivilCalendar(zone);
  const today = Date.parse(planToday(zone, now) + 'T00:00:00Z');
  const minutes = (clock: string) =>
    Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  return Array.from({ length: WORK_PLAN_HORIZON_DAYS }, (_, n) => {
    const wall = today + n * DAY;
    const weekday = ((new Date(wall).getUTCDay() + 6) % 7) + 1;
    if (!calendar.days.includes(weekday)) return 0;
    const opens = axis.resolveBoundary(wall + minutes(calendar.from) * 60_000);
    const closes = axis.resolveBoundary(wall + minutes(calendar.to) * 60_000);
    if (n > 0) return Math.max(0, closes - opens) / 1000;
    const left = Math.max(0, closes - Math.max(opens, now)) / 1000;
    return now <= opens ? left : Math.floor(left / 900) * 900;
  });
}

export function assembleWorkPlan(input: {
  readonly zone: string;
  readonly now: number;
  readonly from: string | undefined;
  readonly shown: number;
  readonly calendar: NonNullable<BookingResourcePlanValue['calendar']>;
  readonly work: readonly WorkRow[];
  /** Awaited records that are done. */
  readonly finished: ReadonlySet<string>;
  readonly resources: readonly WorkResourceRow[];
  readonly timeOff: readonly TimeOffRow[];
  readonly quotedLeftOut: boolean;
  readonly moreRows: boolean;
}): WorkPlanPage {
  const { zone, now, work } = input;
  const today = planToday(zone, now);
  const working = workingSeconds(input.calendar, zone, now);
  const horizon = working.map((_, n) => workDayAfter(today, n));
  const off = new Map<string, [string, string][]>();
  for (const { resourceId, from, to } of input.timeOff) {
    const spans = off.get(resourceId) ?? [];
    // Typed the wrong way round, both days and those between are still off.
    spans.push(to === null || to >= from ? [from, to ?? from] : [to, from]);
    off.set(resourceId, spans);
  }
  const resources: WorkResource[] = input.resources.map((r) => {
    const own = hoursToSeconds(r.hours);
    const spans = off.get(r.recordId) ?? [];
    return {
      id: r.recordId,
      atOnce: Math.min(1000, Math.max(1, Math.floor(Number(r.atOnce ?? 1)))),
      daySeconds: working.map((seconds, n) =>
        spans.some(([a, b]) => horizon[n]! >= a && horizon[n]! <= b)
          ? 0
          : own === null
            ? seconds
            : Math.min(seconds, own),
      ),
    };
  });
  const needed = (w: WorkRow) => {
    const seconds = hoursToSeconds(w.needed);
    return seconds === null || seconds <= 0 ? null : seconds;
  };
  const items = work.map((w): WorkItem => ({
    id: w.recordId,
    phase: w.phase,
    resourceId: w.resourceId,
    needed: needed(w),
    done: w.clocked ?? 0,
    after:
      w.afterId === null
        ? null
        : { id: w.afterId, finished: input.finished.has(w.afterId) },
    earliest: w.earliest,
    fixed: w.fixed,
    due: w.due,
    priority: w.priority,
    since: w.since,
    name: w.label,
  }));
  const plan = planWork({ today, work: items, resources });

  const rows = new Map(work.map((w) => [w.recordId, w]));
  const planned = new Map(plan.planned.map((p) => [p.id, p]));
  const first =
    input.from !== undefined && input.from > today ? input.from : today;
  const days = Array.from({ length: input.shown }, (_, n) =>
    workDayAfter(first, n),
  );
  const given = new Map<string, { recordId: string; seconds: number }[]>();
  for (const p of plan.planned)
    for (const d of p.days) {
      const key = p.resourceId + ' ' + d.day;
      const list = given.get(key) ?? [];
      list.push({ recordId: p.id, seconds: d.seconds });
      given.set(key, list);
    }
  const line = (id: string, notPlanned: WorkNotPlanned | null) => {
    const w = rows.get(id)!;
    const p = planned.get(id);
    const waits =
      w.afterId !== null &&
      w.phase !== 'started' &&
      !input.finished.has(w.afterId);
    const before = waits ? rows.get(w.afterId!) : undefined;
    const hours = needed(w);
    return {
      recordId: id,
      label: w.label,
      phase: w.phase,
      resourceId: w.resourceId,
      start: p?.start ?? null,
      end: p?.end ?? null,
      remaining:
        hours === null ? null : Math.max(0, hours - (w.clocked ?? 0)),
      due: w.due,
      spare: p?.spare ?? null,
      marks: p?.marks ?? [],
      notPlanned,
      after: waits
        ? {
            recordId: before?.visible ? before.recordId : null,
            label: before?.visible ? before.label : null,
          }
        : null,
    } satisfies WorkPlanLine;
  };
  return {
    today,
    days,
    rows: input.resources
      .filter(
        (r) =>
          r.visible ||
          work.some((w) => w.visible && w.resourceId === r.recordId),
      )
      .map((r) => {
        const capacity = resources.find((x) => x.id === r.recordId)!;
        return {
          recordId: r.recordId,
          label: r.visible ? r.label : null,
          days: days.map((day) => {
            const all = given.get(r.recordId + ' ' + day) ?? [];
            const at = horizon.indexOf(day);
            return {
              total: (capacity.daySeconds[at] ?? 0) * capacity.atOnce,
              other: all
                .filter((x) => !rows.get(x.recordId)!.visible)
                .reduce((sum, x) => sum + x.seconds, 0),
              work: all.filter((x) => rows.get(x.recordId)!.visible),
            };
          }),
        };
      }),
    lines: [
      ...plan.planned.map((p) => [p.id, null] as const),
      ...plan.notPlanned.map((n) => [n.id, n.reason] as const),
    ]
      .filter(([id]) => rows.get(id)!.visible)
      .map(([id, reason]) => line(id, reason)),
    quotedLeftOut: input.quotedLeftOut,
    fullHours: work.some((w) => w.clocked === null),
    tooMuch: false,
    moreRows: input.moreRows,
  };
}

/** The page of a type with more open work than one plan takes. */
export function tooMuchWork(
  zone: string,
  now: number,
  quotedLeftOut: boolean,
): WorkPlanPage {
  return {
    today: planToday(zone, now),
    days: [],
    rows: [],
    lines: [],
    quotedLeftOut,
    fullHours: false,
    tooMuch: true,
    moreRows: false,
  };
}
