import {
  planWork,
  workDayAfter,
  WorkPlanTooLarge,
  WORK_PLAN_HORIZON_DAYS,
  type PlannedWork,
  type WorkGap,
  type WorkItem,
  type WorkNotPlanned,
  type WorkClockedBy,
  type WorkDone,
  type WorkPhase,
  type WorkAround,
  type WorkStand,
  type WorkPlanLine,
  type WorkPlanNames,
  type WorkPlanPage,
} from '@north-star/canonical-model';
import type { BookingResourcePlanValue } from '../../canonical-model/src/booking-binding-schema.js';
import { WHOLE_PLAN_WINDOW_DAYS } from '../../canonical-model/src/resource-window.js';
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
  /** PLAN-DATES-1: what it starts together with. */
  readonly withId?: string | null;
  /** SHOP-PLAN-3: what a list on it names, what goes into it, and what is done
   * and whose time still counts; present where the plan has any of these. */
  readonly waits?: readonly WorkWaitRow[];
  /** Hours that must pass after it, and within which what follows must start. */
  readonly passes?: string | null;
  readonly within?: string | null;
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
  /** Somebody's clock runs on it now; or on what belongs to it time stands or
   * runs, or may not be seen. */
  readonly running?: boolean;
  /** Which diary names the bookings of this kind of work; 0 is the page's. */
  readonly diary: number;
  /** It belongs to the company the diary is read for. No reader is told whose
   * the bookings of another company are. */
  readonly inCompany: boolean;
  /** SHOP-PLAN-2: of whom the plan chooses where nobody is chosen. */
  readonly of?: readonly string[] | null;
  /** What it needs beside its first machine or person. */
  readonly also?: readonly {
    readonly resourceId: string | null;
    readonly of: readonly string[] | null;
    readonly needed: string | null;
    /** The diary that names its bookings of these. */
    readonly diary: number;
  }[];
  readonly clockedBy?: WorkClockedBy;
  readonly whole?: boolean;
  /** SHOP-PLAN-3: for each place, the first one first, whether it stands there
   * afterwards; absent where no place of the plan says so. */
  readonly stands?: readonly (WorkStandRow | null)[];
  /** Its dates that a person may have the plan write. */
  readonly written?: {
    readonly start?: string | null;
    readonly end?: string | null;
    readonly revision: number;
    readonly closed?: true;
    readonly begun?: 'yes' | 'below' | 'unseen';
  };
}
/** SHOP-PLAN-3: what one place says of work that stands there afterwards. */
export interface WorkStandRow {
  /** A number of hours of its own; null: the time that must pass after it. */
  readonly hours: string | null;
  /** Null: one. */
  readonly places: string | null;
  readonly only: boolean;
}
/** Done work that still stands somewhere, one row for each place. */
export interface StandingRow {
  readonly recordId: string;
  readonly resourceId: string | null;
  readonly of: readonly string[] | null;
  readonly diary: number;
  /** Seconds. */
  readonly until: number;
  readonly places: number;
}
/** How long it stands and on how many places; nothing where neither is said. */
export function standOf(
  row: WorkStandRow | null | undefined,
  passes: string | null | undefined,
): WorkStand | null {
  if (!row) return null;
  const seconds = passingSeconds(row.hours ?? passes ?? null) ?? 0;
  const places = row.places === null ? 1 : Math.floor(Number(row.places));
  return seconds > 0 && places > 0 ? { seconds, places } : null;
}
export interface WorkWaitRow {
  readonly id: string;
  /** The reader may read the list or the link that says so. */
  readonly told: boolean;
  /** A quote that says itself that it goes into this work. */
  readonly quoteInto?: boolean;
  /** Only for work that is done. */
  readonly done?: WorkDone;
}
export interface WorkResourceRow {
  readonly recordId: string;
  readonly label: string;
  readonly atOnce: string | null;
  readonly hours: string | null;
  /** SHOP-PLAN-2: its own type's working hours; absent: the page's. */
  readonly calendar?: WorkingCalendar;
  /** The diary that holds every booking of its type; absent: the first. */
  readonly diary?: number;
  /** Of a type this page does not show: only its hours count. */
  readonly elsewhere?: true;
}
type WorkingCalendar = NonNullable<BookingResourcePlanValue['calendar']>;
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
  /** The diary it was read in. The first (0) holds every booking; a later one
   * only names those of another kind of work, which the first shows joined. */
  readonly diary: number;
  /** The record of the page's own kind that booked it, planned or not. */
  readonly owner: string | null;
}
/** Days of the diary read at once: the whole plan, and the day before it. */
export const DIARY_DAYS = WHOLE_PLAN_WINDOW_DAYS;
/** Resources read at once. */
export const DIARY_RESOURCES = 20;
/** Pages of the diary read for one plan, at most, whatever they are asked for:
 * 1,200 machines with work, or some 30,000 bookings. */
export const DIARY_READS = 60;
/** How often one part is read again when a booking was made meanwhile. */
const DIARY_TRIES = 3;

const DAY = 86_400_000;
const QUARTER = 900_000;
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

/** The longest time that work stands or must pass, in hours: over a hundred
 * years. A bar code typed there would name no day, and stop the plan of all. */
export const MOST_PASSING_HOURS = 1_000_000;
/** Hours that pass by the clock, whether anybody works or not, as seconds. */
export function passingSeconds(hours: string | null): number | null {
  const seconds = hoursToSeconds(hours);
  return seconds && Math.min(seconds, MOST_PASSING_HOURS * 3600);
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
    const left = Math.floor(Math.max(0, until - now) / QUARTER) * QUARTER;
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
  let over = 0;
  const free: WorkGap[] = [];
  const twice = new Set<string>();
  let twiceOther = false;
  for (let n = 1; n < cuts.length; n += 1) {
    const [a, b] = [cuts[n - 1]!, cuts[n]!];
    const all = inside.filter((s) => s.a <= a && s.b >= b);
    const here = all.filter((s) => s.diary === 0 || s.work !== null);
    const used = here.some((s) => s.whole)
      ? atOnce
      : Math.min(atOnce, here.length);
    const seconds = (b - a) / 1000;
    left += (atOnce - used) * seconds;
    taken += used * seconds;
    if (used < atOnce) {
      open += seconds;
      const gap = { from: Math.ceil(a / 1000), until: Math.floor(b / 1000) };
      if (gap.until > gap.from) free.push({ ...gap, places: atOnce - used });
    }
    // How many bookings there are at least. In one diary a joined stretch is
    // beside the bookings it names; two diaries may show the same one.
    const named = all.filter((s) => !s.whole);
    const sure = Math.max(
      named.length,
      ...all
        .filter((s) => s.whole)
        .map((s) => named.filter((m) => m.diary === s.diary).length + 1),
    );
    if (sure > atOnce) {
      over += (sure - atOnce) * seconds;
      if (sure > named.length) twiceOther = true;
      for (const s of named) {
        const who = s.work ?? s.owner;
        if (who === null) twiceOther = true;
        else twice.add(who);
      }
    }
  }
  const length = (hours.until - hours.from) / 1000;
  const most = own === null ? length : Math.min(length, own);
  const whole = (n: number) => Math.max(0, Math.floor(n));
  return {
    left: whole(Math.min(left, most * atOnce - taken)),
    open: whole(open),
    most: whole(most),
    /** Booked seconds, those that stand twice at one time counted twice. */
    taken: whole(taken + over),
    twice: { work: [...twice], other: twiceOther },
    opens: hours.from / 1000,
    free,
    /** For each piece of work, its own booked seconds in this day. */
    booked: inside.flatMap((s) =>
      s.work === null
        ? []
        : [
            {
              work: s.work,
              seconds: whole((s.b - s.a) / 1000),
              from: s.a / 1000,
            },
          ],
    ),
  };
}

export interface WorkFacts {
  readonly zone: string;
  readonly now: number;
  readonly from: string | undefined;
  readonly shown: number;
  readonly calendar: WorkingCalendar;
  /** SHOP-PLAN-2: a plan here names several places, or work that is not cut. */
  readonly timed?: boolean;
  readonly work: readonly WorkRow[];
  /** SHOP-PLAN-3: done work that may still stand somewhere. */
  readonly standing?: readonly StandingRow[];
  /** Awaited records that are done. */
  readonly finished: ReadonlySet<string>;
  /** The resources the reader may read; no other is ever loaded. */
  readonly resources: readonly WorkResourceRow[];
  readonly timeOff: readonly TimeOffRow[];
  readonly clocked: boolean;
  readonly quotedLeftOut: boolean;
  readonly unlisted: number;
  readonly outside: WorkPlanPage['outside'];
}
export interface Diary {
  readonly spans: ReadonlyMap<string, readonly BookedSpan[]>;
  readonly down: ReadonlySet<string>;
}
/** Now, in seconds, as today's hours are counted: in whole quarters. */
const quarterNow = (now: number) => (Math.ceil(now / QUARTER) * QUARTER) / 1000;
/** Every machine and person this work is done by, or may be. */
const doneBy = (w: WorkRow): readonly (readonly [string, number])[] => [
  ...[...(w.resourceId ? [w.resourceId] : (w.of ?? []))].map(
    (id) => [id, w.diary] as const,
  ),
  ...(w.also ?? []).flatMap((p) =>
    (p.resourceId ? [p.resourceId] : (p.of ?? [])).map(
      (id) => [id, p.diary] as const,
    ),
  ),
];
/** ... and every place in which done work may still stand. */
const standsIn = (facts: WorkFacts) =>
  (facts.standing ?? []).flatMap((s) =>
    (s.resourceId ? [s.resourceId] : (s.of ?? [])).map(
      (id) => [s.recordId, id, s.diary] as const,
    ),
  );
/** Whether this work is there only after its end, not while it is done. */
const onlyStands = (w: WorkRow, resourceId: string) =>
  !!w.stands?.some((s, n) => {
    const place = n ? w.also?.[n - 1] : undefined;
    return (
      s?.only === true &&
      (place?.resourceId === resourceId ||
        (place?.resourceId === null && !!place.of?.includes(resourceId)))
    );
  });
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
  const booked = new Map<
    string,
    { at: number; seconds: number; from: number; resourceId?: string }[]
  >();
  /** Work with a booking still to come, in or outside working hours. */
  const ahead = new Set<string>();
  const rows = new Map(facts.work.map((w) => [w.recordId, w]));
  const none = {
    left: 0,
    open: 0,
    most: 0,
    taken: 0,
    twice: { work: [], other: false },
    free: [],
    booked: [],
  };
  const calendars = new Map([[facts.calendar, hours]]);
  const hoursOf = (calendar: WorkingCalendar = facts.calendar) => {
    const known =
      calendars.get(calendar) ?? workingHours(calendar, facts.zone, facts.now);
    calendars.set(calendar, known);
    return known;
  };
  const axis = new CivilCalendar(facts.zone);
  const midnights = [...horizon, workDayAfter(horizon.at(-1)!, 1)].map((day) =>
    axis.resolveBoundary(Date.parse(day + 'T00:00:00Z')),
  );
  // SHOP-PLAN-3: a place in which work stands is read round the clock.
  const standing = new Set([
    ...standsIn(facts).map(([, id]) => id),
    ...facts.work.flatMap((w) =>
      (w.stands ?? []).flatMap((s, n) => {
        const place = n ? w.also?.[n - 1] : w;
        return s && place
          ? place.resourceId
            ? [place.resourceId]
            : (place.of ?? [])
          : [];
      }),
    ),
  ]);
  /** Own bookings of such places, uncut. */
  const around = new Map<string, WorkAround[]>();
  const resources = facts.resources.map((r) => {
    const own = hoursToSeconds(r.hours);
    const away = off.get(r.recordId) ?? [];
    const spans = diary.spans.get(r.recordId) ?? [];
    const down = diary.down.has(r.recordId);
    for (const s of spans)
      if (s.work !== null && (s.until ?? Infinity) > facts.now + QUARTER) {
        // A place in which it only stands may be booked at any hour.
        const w = rows.get(s.work);
        if (!w || !onlyStands(w, r.recordId)) ahead.add(s.work);
      }
    const atOnce = Math.min(
      1000,
      Math.max(1, Math.floor(Number(r.atOnce ?? 1))),
    );
    const all = { from: midnights[0]!, until: midnights.at(-1)! };
    const stands = facts.timed && standing.has(r.recordId);
    if (stands)
      for (const s of spans)
        if (s.work !== null) {
          const list = around.get(s.work) ?? [];
          list.push({
            resourceId: r.recordId,
            from: Math.floor(s.from / 1000),
            until: Math.ceil((s.until ?? all.until) / 1000),
          });
          around.set(s.work, list);
        }
    return {
      id: r.recordId,
      atOnce,
      down,
      ...(stands && {
        round: down ? [] : dayRoom(all, null, atOnce, spans).free,
      }),
      days: hoursOf(r.calendar).map((day, at) => {
        if (
          down ||
          away.some(([a, b]) => horizon[at]! >= a && horizon[at]! <= b)
        )
          return { ...none, opens: day.from / 1000 };
        const room = dayRoom(day, own, atOnce, spans);
        for (const { work, seconds, from } of room.booked) {
          const list = booked.get(work) ?? [];
          list.push({
            at,
            seconds,
            from,
            ...(facts.timed && { resourceId: r.recordId }),
          });
          booked.set(work, list);
        }
        return room;
      }),
    };
  });
  const standAt = (w: WorkRow, n: number) => standOf(w.stands?.[n], w.passes);
  const items = facts.work.map((w): WorkItem => ({
    id: w.recordId,
    phase: w.phase,
    resourceId: w.resourceId,
    needed: neededSeconds(w),
    done: w.clocked ?? 0,
    begun: w.clocked !== 0 || w.running === true,
    after:
      w.afterId === null
        ? null
        : { id: w.afterId, finished: facts.finished.has(w.afterId) },
    with:
      w.withId == null
        ? null
        : { id: w.withId, finished: facts.finished.has(w.withId) },
    ...(w.waits && {
      waits: w.waits.map(({ id, quoteInto, done }) => ({
        id,
        finished: done !== undefined,
        ...(quoteInto && { quoteInto }),
        ...(done && { done }),
      })),
    }),
    earliest: w.earliest,
    fixed: w.fixed,
    due: w.due,
    priority: w.priority,
    since: w.since,
    name: w.label,
    booked: booked.get(w.recordId) ?? [],
    ...(facts.timed && {
      ...(w.passes != null && { pass: passingSeconds(w.passes) }),
      ...(w.within != null && { within: hoursToSeconds(w.within) }),
      of: w.of ?? null,
      also: (w.also ?? []).map((p, n) => {
        const stands = standAt(w, n + 1);
        return {
          resourceId: p.resourceId,
          of: p.of,
          needed: hoursToSeconds(p.needed),
          ...(w.stands?.[n + 1]?.only && { only: true as const }),
          ...(stands && { stands }),
        };
      }),
      ...(standAt(w, 0) && { stands: standAt(w, 0)! }),
      ...(around.has(w.recordId) && { around: around.get(w.recordId)! }),
      ...(w.clockedBy && { clockedBy: w.clockedBy }),
      whole: w.whole === true,
    }),
  }));
  const twice = new Set(
    resources.flatMap((r) => r.days.flatMap((d) => d.twice.work)),
  );
  return {
    resources,
    plan: planWork({
      today,
      work: items,
      resources,
      now: quarterNow(facts.now),
      ...(facts.timed && { midnights: midnights.map((at) => at / 1000) }),
      ...(facts.standing && {
        standing: facts.standing.map(({ recordId, ...s }) => ({
          ...s,
          id: recordId,
          ...(around.has(recordId) && { around: around.get(recordId)! }),
        })),
      }),
    }),
    twice,
    outside: new Set([...ahead].filter((id) => !booked.has(id))),
  };
}

/**
 * The one place that decides what leaves this read. Work the reader has no
 * line for, and bookings, become one sum for each resource and day: no name,
 * number, size or date of any single one of them.
 */
export function workPlanPage(
  facts: WorkFacts,
  frame: ReturnType<typeof planDays>,
  placed: ReturnType<typeof placeWork>,
  someHidden: boolean,
  /** Names of records outside the plan, only those the reader may read. */
  names: ReadonlyMap<string, string>,
): WorkPlanPage {
  const { today, horizon, days } = frame;
  const { plan, resources } = placed;
  const rows = new Map(facts.work.map((w) => [w.recordId, w]));
  const planned = new Map(plan.planned.map((p) => [p.id, p]));
  /** Every machine and person of every piece of work, with its days. */
  const parts = plan.planned.flatMap((p) => [
    p,
    ...(p.places?.also ?? []).map((one) => ({ ...one, id: p.id })),
  ]);
  const given = new Map<string, { recordId: string; seconds: number }[]>();
  for (const p of parts)
    for (const d of p.days) {
      if (!rows.get(p.id)!.visible) continue;
      const key = p.resourceId + ' ' + d.day;
      const list = given.get(key) ?? [];
      list.push({ recordId: p.id, seconds: d.seconds });
      given.set(key, list);
    }
  const hidden = new Map<string, number>();
  for (const p of parts)
    for (const d of p.days)
      if (!rows.get(p.id)!.visible) {
        const key = p.resourceId + ' ' + d.day;
        hidden.set(key, (hidden.get(key) ?? 0) + d.seconds);
      }
  const ownBooked = new Map<string, number>();
  for (const p of parts)
    for (const d of p.booked) {
      const key = p.resourceId + ' ' + d.day;
      ownBooked.set(key, (ownBooked.get(key) ?? 0) + d.seconds);
    }
  // SHOP-PLAN-3: its own booking of a place in which it only stands is its own.
  for (const [n, { recordId }] of facts.resources.entries())
    for (const day of days)
      for (const b of resources[n]!.days[horizon.indexOf(day)]!.booked) {
        const w = rows.get(b.work);
        if (!w?.visible || !onlyStands(w, recordId)) continue;
        const key = recordId + ' ' + day;
        given.set(key, [
          ...(given.get(key) ?? []),
          { recordId: b.work, seconds: b.seconds },
        ]);
        ownBooked.set(key, (ownBooked.get(key) ?? 0) + b.seconds);
      }
  /** Names for those the reader may read; of the rest, only that there are any. */
  const namesOf = (ids: readonly string[]): WorkPlanNames => {
    const may = ids.flatMap((id) => {
      const w = rows.get(id);
      const label = w ? (w.visible ? w.label : undefined) : names.get(id);
      return label === undefined ? [] : [{ recordId: id, label }];
    });
    return { work: may, other: may.length < ids.length };
  };
  /** SHOP-PLAN-3: what this work waits for in `waits`, and that it does so. */
  const toldOf = (w: WorkRow, id: string) =>
    (rows.has(id) ? rows.get(id)!.visible : names.has(id)) &&
    (w.afterId === id || !!w.waits?.some((x) => x.id === id && x.told));
  const axis = new CivilCalendar(facts.zone);
  const clock = (second: number) =>
    new Date(axis.wallAt(second * 1000)).toISOString().slice(11, 16);
  const momentOf = (second: number) => ({
    day: new Date(axis.wallAt(second * 1000)).toISOString().slice(0, 10),
    at: clock(second),
  });
  /** SHOP-PLAN-3: what stands in a place on a day, after its own end. */
  const stays = [
    ...plan.planned.flatMap((p) =>
      (p.stands?.at ?? []).map((s) => ({ ...s, id: p.id })),
    ),
    ...(plan.standing ?? []).flatMap(({ id, resourceId, until }) =>
      resourceId === null
        ? []
        : [{ id, resourceId, from: facts.now / 1000, until }],
    ),
  ];
  const standsOn = (resourceId: string, day: string) => {
    if (!stays.length) return {};
    const [low, high] = [day, workDayAfter(day, 1)].map(
      (one) => axis.resolveBoundary(Date.parse(one + 'T00:00:00Z')) / 1000,
    );
    const ids = stays.flatMap((s) =>
      s.resourceId === resourceId && s.from < high! && s.until > low!
        ? [s.id]
        : [],
    );
    return ids.length ? { stands: namesOf([...new Set(ids)]) } : {};
  };
  /** How it begins. A cause that lies with work the reader may not read is only
   * "other work": no kind of cause, no day and no hour. */
  const beginning = (
    p: PlannedWork,
  ): Pick<WorkPlanLine, 'begins' | 'together'> => {
    if (!p.begins) return {};
    const own = {
      ...p.begins,
      behind: p.begins.behind.filter((id) => rows.get(id)!.visible),
    };
    const t = p.together;
    // Of work before it that may not be read, its end would be told by the day.
    const mayTell = (id: string) => {
      const w = rows.get(id)!;
      return (
        p.begins!.by !== 'before' ||
        (w.visible &&
          (w.waits
            ? !!planned.get(id)?.last?.some((one) => toldOf(w, one))
            : rows.get(w.afterId!)?.visible === true))
      );
    };
    const elsewhere = {
      by: 'partner',
      on: null,
      waited: false,
      behind: [],
    } as const;
    if (!t)
      return {
        begins: mayTell(p.id) ? own : { ...own, ...elsewhere },
      };
    const told = t.of.filter(mayTell);
    const of = told.length ? namesOf(told) : { work: [], other: true };
    const room = namesOf(t.room);
    const [apart, unheld] = [namesOf(t.apart), namesOf(t.unheld)];
    const begun = namesOf(t.begun);
    const others = namesOf([...t.ids, ...t.begun]);
    const unknown =
      (of.other && !of.work.length) || (room.other && !room.work.length);
    const nobody: WorkPlanNames = { work: [], other: false };
    return {
      begins: unknown ? { ...own, ...elsewhere } : own,
      together: {
        names: { work: namesOf(t.ids).work, other: others.other },
        begun: { ...begun, other: false },
        of: unknown ? { work: [], other: true } : { ...of, other: false },
        room: unknown ? nobody : { ...room, other: false },
        at: t.at === null || unknown ? null : clock(t.at),
        apart: { ...apart, other: apart.other || unheld.other },
        unheld: { ...unheld, other: false },
      },
    };
  };
  /** Who stops it. SHOP-PLAN-3: a link this reader may not read is not told by
   * naming what it leads to. */
  const stoppers = (
    id: string,
    reason: WorkNotPlanned | null,
    of: readonly string[],
  ): WorkPlanNames => {
    const w = rows.get(id)!;
    const told =
      reason === 'circle'
        ? of.some((one) =>
            rows.get(one)?.waits?.some((x) => !x.told && of.includes(x.id)),
          )
          ? [id]
          : of
        : w.waits && (reason === 'waitsOutside' || reason === 'waitsUnplanned')
          ? of.filter((one) => toldOf(w, one))
          : of;
    const names = namesOf(told);
    return { ...names, other: names.other || told.length < of.length };
  };
  const line = (
    id: string,
    notPlanned: WorkNotPlanned | null,
    stoppedBy?: readonly string[],
  ) => {
    const w = rows.get(id)!;
    const p = planned.get(id);
    const waits =
      w.afterId !== null &&
      w.phase !== 'started' &&
      !facts.finished.has(w.afterId);
    /** SHOP-PLAN-3: with several, that of them which lets it go last. */
    const held =
      w.phase === 'started'
        ? []
        : [
            ...new Set([
              ...(waits ? [w.afterId!] : []),
              ...(w.waits ?? []).flatMap((x) =>
                x.done
                  ? x.done.since + x.done.pass > facts.now / 1000
                    ? [x.id]
                    : []
                  : x.quoteInto && w.phase !== 'quoted'
                    ? []
                    : [x.id],
              ),
            ]),
          ];
    const quotes =
      w.phase === 'agreed'
        ? (w.waits ?? []).filter((x) => x.quoteInto && !held.includes(x.id))
        : [];
    const beforeId = w.waits
      ? p?.last?.find((one) => toldOf(w, one))
      : w.afterId!;
    const before =
      held.length && beforeId !== undefined ? rows.get(beforeId) : undefined;
    const isDone =
      beforeId !== undefined && held.includes(beforeId)
        ? w.waits?.find((x) => x.id === beforeId)?.done
        : undefined;
    /** Only of work the reader may read, as `after` itself. */
    const passes = (): Pick<NonNullable<WorkPlanLine['after']>, 'passes'> => {
      const seconds = isDone?.pass ?? passingSeconds(before?.passes ?? null);
      if (!seconds || (before && !before.visible)) return {};
      const its = before && planned.get(before.recordId);
      if (!isDone && !its) return {};
      const from = isDone?.since ?? its!.places?.ends ?? quarterNow(facts.now);
      return {
        passes: {
          seconds,
          until: momentOf(from + seconds),
          ...(isDone && { done: momentOf(isDone.since) }),
          ...(its?.remaining === 0 && { unsure: true as const }),
        },
      };
    };
    const hours = neededSeconds(w);
    const tooLate = p?.tooLate
      ?.filter((x) => toldOf(w, x.id))
      .map(({ id: one, within, after }) => ({
        recordId: one,
        label: rows.get(one)?.label ?? names.get(one)!,
        within,
        after,
      }));
    return {
      recordId: id,
      label: w.label,
      phase: w.phase,
      resourceId: (p?.resourceId || null) ?? w.resourceId,
      start: p?.start ?? null,
      end: p?.end ?? null,
      remaining:
        facts.timed && p
          ? p.remaining
          : hours === null
            ? null
            : Math.max(0, hours - (w.clocked ?? 0)),
      due: w.due,
      spare: p?.spare ?? null,
      marks: [
        ...(p?.marks ?? []).filter(
          (mark) =>
            mark !== 'bookedTooEarly' ||
            !p?.tooEarly ||
            p.tooEarly.some((one) => toldOf(w, one)),
        ),
        ...(placed.twice.has(id) ? (['bookedTwice'] as const) : []),
        ...(placed.outside.has(id) ? (['bookedOutside'] as const) : []),
      ],
      notPlanned,
      after: held.length
        ? {
            recordId: isDone
              ? beforeId!
              : before?.visible
                ? before.recordId
                : null,
            label: isDone
              ? names.get(beforeId!)!
              : before?.visible
                ? before.label
                : null,
            end: before?.visible
              ? (planned.get(before.recordId)?.end ?? null)
              : null,
            ...(before?.visible &&
              before.phase === 'quoted' &&
              w.phase === 'agreed' && { quoted: true as const }),
            ...passes(),
          }
        : null,
      ...(w.waits && {
        waits: {
          count: held.filter((one) => toldOf(w, one)).length,
          other: held.some((one) => !toldOf(w, one)),
        },
      }),
      ...(tooLate?.length && { tooLate }),
      ...(quotes.length && {
        quotes: namesOf(quotes.map((x) => x.id)),
      }),
      ...(p && beginning(p)),
      ...(stoppedBy && { stoppedBy: stoppers(id, notPlanned, stoppedBy) }),
      ...(p?.places && {
        places: {
          startsAt: clock(p.places.starts),
          endsAt: clock(p.places.ends),
          chosen: p.places.chosen,
          also: p.places.also.map((one) => ({
            resourceId: one.resourceId,
            chosen: one.chosen,
            seconds: one.days.reduce((sum, d) => sum + d.seconds, 0),
          })),
          waited: p.places.waited,
          heldBy: p.places.heldBy,
          missing: p.places.missing,
          short: p.places.short,
        },
      }),
      ...(p?.stands && {
        stands: {
          at: p.stands.at.map(({ from, until, ...s }) => ({
            ...s,
            from: momentOf(from),
            until: momentOf(until),
          })),
          ...(p.stands.missing && { missing: true as const }),
          ...(p.stands.waited && { waited: true as const }),
        },
      }),
      ...(w.written && {
        written: {
          ...w.written,
          ...(p?.remaining === 0 && { used: true as const }),
          fits: (
            [
              [w.written.begun ? null : w.written.start, p?.start],
              [w.written.begun === 'unseen' ? null : w.written.end, p?.end],
            ] as const
          ).every(
            ([is, planned]) =>
              is == null || is === planned || p?.remaining === 0,
          ),
        },
      }),
    } satisfies WorkPlanLine;
  };
  return {
    today,
    days,
    rows: facts.resources.flatMap((r, n) =>
      r.elsewhere
        ? []
        : [
            {
              recordId: r.recordId,
              label: r.label,
              down: resources[n]!.down,
              days: days.map((day) => {
                const room = resources[n]!.days[horizon.indexOf(day)]!;
                const total = room.most * resources[n]!.atOnce;
                const key = r.recordId + ' ' + day;
                // Everything booked, but for the work that is shown by name because
                // the booking is its own.
                const promised = Math.max(
                  0,
                  room.taken - (ownBooked.get(key) ?? 0),
                );
                const who = room.twice.work.map((id) => {
                  const w = rows.get(id);
                  const label = w
                    ? w.visible
                      ? w.label
                      : undefined
                    : names.get(id);
                  return label === undefined ? null : { recordId: id, label };
                });
                const named = who.filter((w) => w !== null);
                /** Done work that this reader may read, in a place that has a name here. */
                const standing = (plan.standing ?? []).flatMap(
                  ({ id, resourceId, until, unknown }) => {
                    const label = names.get(id);
                    const listed =
                      resourceId === null ||
                      facts.resources.some((r) => r.recordId === resourceId);
                    return label === undefined || !listed
                      ? []
                      : [
                          {
                            recordId: id,
                            label,
                            resourceId,
                            until: momentOf(until),
                            ...(unknown && { unknown }),
                          },
                        ];
                  },
                );
                return {
                  total,
                  other: promised + (hidden.get(key) ?? 0),
                  work: given.get(key) ?? [],
                  ...standsOn(r.recordId, day),
                  ...(who.length || room.twice.other
                    ? {
                        twice: {
                          work: named,
                          other: room.twice.other || named.length < who.length,
                        },
                      }
                    : {}),
                };
              }),
            },
          ],
    ),
    lines: [
      ...plan.planned.map((p) => [p.id, null, undefined] as const),
      ...plan.notPlanned.map((n) => [n.id, n.reason, n.of] as const),
    ]
      .filter(([id]) => rows.get(id)!.visible)
      .map(([id, reason, of]) =>
        // That hidden work is on the same machine, or has free hours, is not told.
        (reason === 'togetherSamePlace' || reason === 'togetherNever') &&
        of &&
        namesOf(of).other
          ? line(id, 'togetherUnplanned', of)
          : line(id, reason, of),
      ),
    quotedLeftOut: facts.quotedLeftOut,
    fullHours: facts.work.some((w) => w.clocked === null),
    clocked: facts.clocked,
    noPlan: null,
    unlisted: facts.unlisted,
    outside: facts.outside,
    someBookingsHidden: someHidden,
    ...(standing.length && { standing }),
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
    unlisted: 0,
    outside: { count: 0, more: false },
    someBookingsHidden: false,
  };
}

/** One page of a diary, or why there is none: more bookings than one answer
 * holds, a booking made between two pages, or no right to see them. */
export type DiaryPage =
  | {
      readonly spans: readonly (BookedSpan & { readonly resourceId: string })[];
      readonly down: readonly string[];
      readonly cursor: string | null;
      /** The reader is told whose bookings these are. */
      readonly named: boolean;
    }
  | 'cut'
  | 'changed'
  | 'hidden';
export interface DiaryPart {
  readonly diary: number;
  readonly resourceIds: readonly string[];
  readonly date: string;
  readonly days: number;
  readonly cursor: string | null;
}

/**
 * Reads the diary first and places the work once. A resource with work is read
 * to the end of the plan's days, so that a booking counts however far ahead it
 * is and every page shows one plan; a resource without work only on the days
 * shown. An answer that would be cut is asked again for half the resources,
 * then half the days; all of it together under one limit.
 */
export async function planAroundDiary(
  facts: WorkFacts,
  read: (part: DiaryPart) => Promise<DiaryPage>,
  /** The names of records of the page's own kind the reader may read. */
  namesOf: (
    recordIds: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>,
): Promise<WorkPlanPage | NonNullable<WorkPlanPage['noPlan']>> {
  const frame = planDays(facts);
  const spans = new Map<string, BookedSpan[]>();
  const down = new Set<string>();
  const axis = new CivilCalendar(facts.zone);
  const midnight = (n: number) =>
    axis.resolveBoundary(
      Date.parse(workDayAfter(frame.today, n) + 'T00:00:00Z'),
    );
  /** Where each piece of work is done: a booking elsewhere is not its work. */
  const placesOf = new Map(
    facts.work.map((w) => [w.recordId, new Set(doneBy(w).map(([id]) => id))]),
  );
  const open = new Set(placesOf.keys());
  for (const [work, id] of standsIn(facts))
    placesOf.set(work, (placesOf.get(work) ?? new Set()).add(id));
  const naming = [
    ...facts.work.flatMap(doneBy),
    ...standsIn(facts).map(([, id, diary]) => [id, diary] as const),
  ];
  const busy = new Set(naming.map(([id]) => id));
  /** The diary that holds every booking of a resource. */
  const firstDiary = new Map(
    facts.resources.map((r) => [r.recordId, r.diary ?? 0]),
  );
  const primary = new Set(firstDiary.values());
  const ids = facts.resources.map((r) => r.recordId);
  const firstShown = Math.max(0, frame.horizon.indexOf(frame.days[0] ?? ''));

  /** Days `from` up to, not with, `to`; 0 is today. */
  type Part = {
    readonly diary: number;
    readonly ids: readonly string[];
    readonly from: number;
    readonly to: number;
  };
  const parts: Part[] = [];
  const ask = (
    diary: number,
    which: readonly string[],
    from: number,
    to: number,
  ) => {
    for (let n = 0; n < which.length; n += DIARY_RESOURCES)
      for (let day = from; day < to; day += DIARY_DAYS - 1)
        parts.push({
          diary,
          ids: which.slice(n, n + DIARY_RESOURCES),
          from: day,
          to: Math.min(to, day + DIARY_DAYS - 1),
        });
  };
  for (const diary of primary) {
    const own = ids.filter((id) => firstDiary.get(id) === diary);
    ask(
      diary,
      own.filter((id) => busy.has(id)),
      0,
      WORK_PLAN_HORIZON_DAYS,
    );
    ask(
      diary,
      own.filter((id) => !busy.has(id)),
      firstShown,
      firstShown + frame.days.length,
    );
  }
  for (const diary of new Set(naming.map(([, one]) => one)))
    if (!primary.has(diary)) {
      const theirs = new Set(
        naming.flatMap(([id, one]) => (one === diary ? [id] : [])),
      );
      ask(
        diary,
        ids.filter((id) => theirs.has(id)),
        0,
        WORK_PLAN_HORIZON_DAYS,
      );
    }

  let reads = 0;
  const hidden = new Set<number>();
  const nameless = new Set<number>();
  const whole = async (
    part: Part,
  ): Promise<
    | {
        readonly found: readonly (BookedSpan & {
          readonly resourceId: string;
        })[];
        readonly blocked: readonly string[];
      }
    | Extract<DiaryPage, string>
    | 'tooMany'
  > => {
    const found: (BookedSpan & { readonly resourceId: string })[] = [];
    const blocked: string[] = [];
    let cursor: string | null = null;
    do {
      reads += 1;
      if (reads > DIARY_READS) return 'tooMany';
      const page: DiaryPage = await read({
        diary: part.diary,
        resourceIds: part.ids,
        // One day earlier: a business day may begin after midnight.
        date: workDayAfter(frame.today, part.from - 1),
        days: part.to - part.from + 1,
        cursor,
      });
      if (typeof page === 'string') return page;
      found.push(...page.spans);
      blocked.push(...page.down);
      if (!page.named) nameless.add(part.diary);
      cursor = page.cursor;
    } while (cursor !== null);
    return { found, blocked };
  };
  for (let part = parts.shift(); part; part = parts.shift()) {
    if (hidden.has(part.diary)) continue;
    let answer = await whole(part);
    for (let n = 1; answer === 'changed' && n < DIARY_TRIES; n += 1)
      answer = await whole(part);
    if (answer === 'changed') return 'bookingsChanged';
    if (answer === 'tooMany') return 'tooManyBookings';
    if (answer === 'hidden') {
      if (primary.has(part.diary)) return 'bookingsHidden';
      hidden.add(part.diary);
      nameless.add(part.diary);
      continue;
    }
    if (answer === 'cut') {
      const { from, to } = part;
      if (part.ids.length > 1) {
        const half = Math.ceil(part.ids.length / 2);
        parts.unshift(
          { ...part, ids: part.ids.slice(0, half) },
          { ...part, ids: part.ids.slice(half) },
        );
      } else if (to - from > 1) {
        const middle = from + Math.ceil((to - from) / 2);
        parts.unshift({ ...part, to: middle }, { ...part, from: middle });
      } else return 'tooManyBookings';
      continue;
    }
    // Cut to the days this part answers for, so that the day two parts share
    // is never counted twice.
    const [low, high] = [midnight(part.from), midnight(part.to)];
    for (const { resourceId, ...span } of answer.found) {
      const from = Math.max(low, span.from);
      const until = Math.min(high, span.until ?? high);
      if (until <= from) continue;
      const work =
        span.work !== null && placesOf.get(span.work)?.has(resourceId)
          ? span.work
          : null;
      const list = spans.get(resourceId) ?? [];
      // The one that holds every booking of this resource is its first.
      const diary = part.diary === firstDiary.get(resourceId) ? 0 : part.diary;
      list.push({ ...span, from, until, work, diary });
      spans.set(resourceId, list);
    }
    for (const id of answer.blocked) down.add(id);
  }
  // What was read before a diary turned out to be hidden does not count.
  for (const [id, list] of spans)
    spans.set(
      id,
      list.filter((s) => s.diary === 0 || !hidden.has(s.diary)),
    );
  let placed: ReturnType<typeof placeWork>;
  try {
    placed = placeWork(facts, frame, { spans, down });
  } catch (error) {
    if (error instanceof WorkPlanTooLarge) return 'tooManyChoices';
    throw error;
  }
  const strangers = [
    ...new Set([
      ...placed.twice,
      // SHOP-PLAN-3: done work that still stands somewhere.
      ...(placed.plan.standing ?? []).map((s) => s.id),
      // A partner that is done is no longer among the open work.
      ...placed.plan.planned.flatMap((p) => p.together?.begun ?? []),
      // Nor is one that was given up.
      ...placed.plan.notPlanned.flatMap((n) =>
        n.reason === 'togetherOutside' || n.reason === 'waitsOutside'
          ? (n.of ?? [])
          : [],
      ),
      // SHOP-PLAN-3: nor is a quote that goes into it, where quotes are left out.
      ...facts.work.flatMap((w) =>
        (w.waits ?? []).flatMap((x) => (x.quoteInto || x.done ? [x.id] : [])),
      ),
    ]),
    // Of another kind of work no name is asked for.
  ].filter((id) => !open.has(id) && !id.includes(' '));
  return workPlanPage(
    facts,
    frame,
    placed,
    // Booked time without a name may be this very work's own: then it stands
    // there twice, once booked and once planned.
    facts.work.some((w) =>
      doneBy(w).some(
        ([id, diary]) =>
          (!w.inCompany || nameless.has(diary)) &&
          spans.get(id)?.some((s) => s.whole),
      ),
    ),
    strangers.length ? await namesOf(strangers) : new Map(),
  );
}
