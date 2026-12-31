import { z } from 'zod';

import { canonicalize } from './canonicalize.js';
import { civilDateText, civilDayNumber } from './date-maths.js';
import { utcWallMs, zoneOffsetSeconds } from './date-time-field.js';
import { localWallInstant } from './workflow-schedule.js';

/**
 * SCHED-1 (SCHEDULER-SHARED §2.1): the one calendar-recurrence rule of the
 * shared scheduler, and the one pure function that turns it into occurrences.
 * Scheduled reports (RB-10), AI routines (S3b) and recurring drafts (RECUR-1)
 * all read their dates here; nothing else in the tree draws a recurrence.
 *
 * - The OCCURRENCE KEY is the civil date in the company's zone, never the
 *   instant. A day the clocks repeat an hour is still one day, so a DST fold
 *   cannot mint a second occurrence, and neither can a wall-time edit.
 * - `dueAt` is `localWallInstant` (ADR-0083 A1, `workflow-schedule.ts`): a
 *   repeated wall time is the earlier instant; a wall time in a DST gap is the
 *   first valid instant after it. There is no second DST rule here.
 * - Pure: no clock, no I/O. The company calendar's versions are input, and
 *   the caller says how far to look (`through`) and from where (`after`).
 * - Narrow on purpose (D9): at most one occurrence per civil day, the company
 *   calendar's zone only, no sub-daily rules, no holidays (0073 has none).
 *
 * Its one caller is the daily run that prepares bills (REPEAT-BILL-1); scheduled
 * work stays off outside the local demo (ADR-0073).
 */

export const CALENDAR_RECURRENCE_RULE = 'calendar-recurrence/v1';
/** A rule's canonical JSON is at most this many bytes. */
export const CALENDAR_RECURRENCE_MAX_BYTES = 2048;
/** At most this many occurrences are returned by one call. */
export const CALENDAR_RECURRENCE_MAX_LIMIT = 400;

const DAY_MS = 86_400_000;

const CivilDateSchema = z
  .string()
  .refine((value) => civilDayNumber(value) !== null, 'a civil date');

/** ISO weekdays, 1 = Monday ... 7 = Sunday; sorted, no repeats. */
const WeekdaysSchema = z
  .array(z.int().min(1).max(7))
  .min(1)
  .max(7)
  .refine(
    (days) => days.every((day, index) => index === 0 || days[index - 1]! < day),
    'weekdays sorted without repeats',
  );
const WeeklyPatternSchema = z.strictObject({
  kind: z.literal('weekly'),
  weekdays: WeekdaysSchema,
  everyWeeks: z.int().min(1).max(4),
});

const MonthlyPatternSchema = z.strictObject({
  kind: z.literal('monthly'),
  /** Day 29-31 falls on the month's last day in a shorter month. */
  day: z.union([
    z.int().min(1).max(31),
    z.literal('last'),
    /** START-1: the last of these weekdays in the month. Said with the days a
     * company works, it is its last working day; closed days are not known. */
    z.strictObject({ lastOf: WeekdaysSchema }),
  ]),
  everyMonths: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(6),
    z.literal(12),
  ]),
});

export const CalendarRecurrenceRuleSchema = z
  .strictObject({
    pattern: z.discriminatedUnion('kind', [
      WeeklyPatternSchema,
      MonthlyPatternSchema,
    ]),
    /** Local wall time `HH:MM`, or the calendar's business-day boundary. */
    at: z.union([
      z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
      z.literal('businessDayStart'),
    ]),
    /** First eligible civil day; also the anchor of everyWeeks/everyMonths. */
    start: CivilDateSchema,
    end: z
      .union([
        z.strictObject({ until: CivilDateSchema }),
        z.strictObject({ count: z.int().min(1).max(999) }),
      ])
      .optional(),
  })
  .refine(
    (rule) =>
      rule.end === undefined ||
      !('until' in rule.end) ||
      rule.end.until >= rule.start,
    'until is on or after start',
  )
  .refine(
    (rule) =>
      new TextEncoder().encode(canonicalize(rule)).length <=
      CALENDAR_RECURRENCE_MAX_BYTES,
    'at most 2 KiB',
  );

export type CalendarRecurrenceRule = z.infer<
  typeof CalendarRecurrenceRuleSchema
>;

/**
 * One version of a business calendar (0073), as stored. 0073 numbers versions
 * per calendar (PK `(calendar_id, version)`), so a version is identified by
 * `(calendarId, version)`, never by its number alone: the tenant default's v1
 * and a company override's v1 are two versions. A repeated pair is refused.
 *
 * THE CALLER CUTS THE LIST (0073 `business_calendar_at`). The governing
 * version of a day is the latest `effectiveFrom` at or before its due instant,
 * across the whole list. That equals 0073 only when the caller has already cut
 * the tenant default at the company override's first version: pass the
 * override's versions, plus only those default versions that take effect
 * before the override's first one. A later default version passed whole would
 * govern days 0073 gives to the override.
 *
 * Accepted forms; anything else refuses `calendar.invalid` (a malformed row),
 * never `calendar.undeclared` (no calendar at all):
 * - `effectiveFrom`: ISO-8601 text `YYYY-MM-DDTHH:MM[:SS[.fff]]` with `Z` or
 *   `±HH:MM`, a real date and time (the caller converts a `Date` or
 *   PostgreSQL's `timestamptz` text with `toISOString()`); null for the
 *   unbounded first version.
 * - `businessDayBoundary`: PostgreSQL `time` text, `HH:MM`, `HH:MM:SS` or
 *   `HH:MM:SS.ffffff` (fractions below a millisecond are dropped).
 * - `weekStart`: an ISO weekday 1-7; `version`: a positive integer.
 */
export interface CalendarVersion {
  /** The calendar the version belongs to (0073 `calendar_id`). */
  readonly calendarId: string;
  readonly version: number;
  /** ISO instant the version takes effect; null for the unbounded first one. */
  readonly effectiveFrom: string | null;
  readonly timeZone: string;
  /** `HH:MM`, `HH:MM:SS` or `HH:MM:SS.ffffff`, the business-day boundary. */
  readonly businessDayBoundary: string;
  /** ISO weekday the calendar's week starts on (1-7). */
  readonly weekStart: number;
}

/** The civil date `YYYY-MM-DD` an occurrence belongs to. */
export type OccurrenceKey = string;
/** An ISO-8601 instant. */
export type Instant = string;

export interface CalendarOccurrence {
  readonly key: OccurrenceKey;
  readonly dueAt: Instant;
  /** The governing version is `(calendarId, calendarVersion)`. */
  readonly calendarId: string;
  readonly calendarVersion: number;
}

/**
 * `calendar.undeclared`: no calendar, or a day before every version.
 * `calendar.invalid`: a calendar row is malformed or repeats a version.
 */
export type CalendarRecurrenceRefusal =
  | 'recurrence.invalid'
  | 'calendar.undeclared'
  | 'calendar.invalid'
  | 'calendar.zoneUnknown';

export type CalendarRecurrenceResult =
  | {
      readonly occurrences: readonly CalendarOccurrence[];
      readonly next: {
        readonly key: OccurrenceKey;
        readonly dueAt: Instant;
      } | null;
    }
  | { readonly refused: CalendarRecurrenceRefusal };

const INSTANT =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u;
const BOUNDARY = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,6}))?)?$/u;

/** The instant, or null unless it is ISO text naming a real date and time. */
function instantMs(text: string): number | null {
  const match = INSTANT.exec(text);
  // The date must exist: Date.parse rolls 2027-02-30 into March.
  if (!match || civilDayNumber(match[1]!) === null) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

function timeOfDayMs(text: string): number | null {
  const match = BOUNDARY.exec(text);
  if (!match) return null;
  return (
    ((Number(match[1]) * 60 + Number(match[2])) * 60 +
      Number(match[3] ?? '0')) *
      1000 +
    Number((match[4] ?? '').padEnd(3, '0').slice(0, 3))
  );
}

interface ResolvedVersion {
  readonly calendarId: string;
  readonly version: number;
  readonly from: number;
  readonly zone: string;
  readonly boundaryMs: number;
  readonly weekStart: number;
}

/** Versions latest first, or the refusal the calendar earns. */
function resolveCalendar(
  calendar: readonly CalendarVersion[],
): readonly ResolvedVersion[] | CalendarRecurrenceRefusal {
  if (calendar.length === 0) return 'calendar.undeclared';
  const resolved: ResolvedVersion[] = [];
  const seen = new Set<string>();
  for (const entry of calendar) {
    if (typeof entry.calendarId !== 'string' || entry.calendarId === '')
      return 'calendar.invalid';
    const identity = JSON.stringify([entry.calendarId, entry.version]);
    if (seen.has(identity)) return 'calendar.invalid';
    seen.add(identity);
    const from =
      entry.effectiveFrom === null
        ? Number.NEGATIVE_INFINITY
        : instantMs(entry.effectiveFrom);
    const boundaryMs = timeOfDayMs(entry.businessDayBoundary);
    if (
      !Number.isSafeInteger(entry.version) ||
      entry.version < 1 ||
      from === null ||
      boundaryMs === null ||
      !Number.isInteger(entry.weekStart) ||
      entry.weekStart < 1 ||
      entry.weekStart > 7
    )
      return 'calendar.invalid';
    try {
      zoneOffsetSeconds(entry.timeZone, 0);
    } catch {
      return 'calendar.zoneUnknown';
    }
    resolved.push({
      calendarId: entry.calendarId,
      version: entry.version,
      from,
      zone: entry.timeZone,
      boundaryMs,
      weekStart: entry.weekStart,
    });
  }
  resolved.sort((left, right) => right.from - left.from);
  for (let index = 1; index < resolved.length; index += 1)
    if (resolved[index - 1]!.from === resolved[index]!.from)
      return 'calendar.invalid';
  return resolved;
}

/** ISO weekday (1 = Monday) of a day number; 1970-01-01 was a Thursday. */
function isoWeekday(day: number): number {
  return ((((day + 3) % 7) + 7) % 7) + 1;
}

function weekBegin(day: number, weekStart: number): number {
  return day - ((isoWeekday(day) - weekStart + 7) % 7);
}

// utcWallMs, not Date.UTC: Date.UTC reads years 0-99 as 1900-1999.
function dayOf(year: number, monthIndex: number, dayOfMonth: number): number {
  return utcWallMs(year, monthIndex, dayOfMonth) / DAY_MS;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(utcWallMs(year, monthIndex + 1, 0)).getUTCDate();
}

/** The last representable civil day (9999-12-31). */
const LAST_DAY = civilDayNumber('9999-12-31')!;

/**
 * The rule's candidate civil days in order, beginning at the rule's start
 * (or at `from` when later). Anchors (everyWeeks, everyMonths) are always
 * taken from the rule's start, so where enumeration begins never moves them.
 */
function* candidateDays(
  rule: CalendarRecurrenceRule,
  from: number,
  weekStart: number,
): Generator<number> {
  const startDay = civilDayNumber(rule.start)!;
  const first = Math.max(startDay, from);
  if (rule.pattern.kind === 'weekly') {
    const { weekdays, everyWeeks } = rule.pattern;
    const anchor = weekBegin(startDay, weekStart);
    for (let day = first; day <= LAST_DAY; day += 1) {
      const week = (weekBegin(day, weekStart) - anchor) / 7;
      if (week % everyWeeks === 0 && weekdays.includes(isoWeekday(day)))
        yield day;
    }
    return;
  }
  const { day: wanted, everyMonths } = rule.pattern;
  const startDate = new Date(startDay * DAY_MS);
  const anchorMonth = startDate.getUTCFullYear() * 12 + startDate.getUTCMonth();
  const firstDate = new Date(first * DAY_MS);
  let month = firstDate.getUTCFullYear() * 12 + firstDate.getUTCMonth();
  month += (everyMonths - ((month - anchorMonth) % everyMonths)) % everyMonths;
  for (; month <= 9999 * 12 + 11; month += everyMonths) {
    const year = Math.floor(month / 12);
    const monthIndex = month % 12;
    const last = daysInMonth(year, monthIndex);
    let day = dayOf(
      year,
      monthIndex,
      typeof wanted === 'number' ? Math.min(wanted, last) : last,
    );
    if (typeof wanted === 'object')
      while (!wanted.lastOf.includes(isoWeekday(day))) day -= 1;
    if (day >= first) yield day;
  }
}

interface Occurrence {
  readonly key: OccurrenceKey;
  readonly dueAt: number;
  /** The governing version itself, never re-found by its number. */
  readonly governing: ResolvedVersion;
}

/**
 * The version that governs one civil day: the latest version whose
 * effective instant is at or before the day's due instant in that version's
 * own zone. A day before every version has none.
 */
function occurrenceOn(
  rule: CalendarRecurrenceRule,
  versions: readonly ResolvedVersion[],
  day: number,
): Occurrence | null {
  const atMs = rule.at === 'businessDayStart' ? null : timeOfDayMs(rule.at)!;
  for (const version of versions) {
    const wall = day * DAY_MS + (atMs ?? version.boundaryMs);
    const dueAt = localWallInstant(wall, version.zone);
    if (version.from <= dueAt)
      return {
        key: civilDateText(day)!,
        dueAt,
        governing: version,
      };
  }
  return null;
}

/** The week start that anchors everyWeeks: the version governing `start`. */
function anchorWeekStart(
  rule: CalendarRecurrenceRule,
  versions: readonly ResolvedVersion[],
): number {
  const governing = occurrenceOn(rule, versions, civilDayNumber(rule.start)!);
  return (governing?.governing ?? versions[versions.length - 1]!).weekStart;
}

/**
 * Every occurrence of the rule in key order from `fromDay`, stopping at the
 * rule's end. `count` counts the rule's dates from its start, whatever later
 * became of them: a skipped or paused occurrence still uses up its place.
 */
function* occurrencesOf(
  rule: CalendarRecurrenceRule,
  versions: readonly ResolvedVersion[],
  fromDay: number,
): Generator<Occurrence | 'undeclared'> {
  const end = rule.end;
  const until =
    end !== undefined && 'until' in end ? civilDayNumber(end.until)! : LAST_DAY;
  const count = end !== undefined && 'count' in end ? end.count : null;
  let ordinal = 0;
  for (const day of candidateDays(
    rule,
    count === null ? fromDay : Number.NEGATIVE_INFINITY,
    anchorWeekStart(rule, versions),
  )) {
    if (day > until) return;
    ordinal += 1;
    if (count !== null && ordinal > count) return;
    if (day < fromDay) continue;
    const occurrence = occurrenceOn(rule, versions, day);
    yield occurrence ?? 'undeclared';
  }
}

/** The rule, parsed, or null when it is not a `calendar-recurrence/v1` rule. */
export function parseCalendarRecurrence(
  raw: unknown,
): CalendarRecurrenceRule | null {
  const parsed = CalendarRecurrenceRuleSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * The occurrences of `rule` whose key is after `after` and whose due instant
 * is at or before `through`, oldest first, at most `limit`; and the first
 * occurrence not returned (`next`), or null when the rule has ended.
 */
export function calendarRecurrence(
  rule: unknown,
  calendar: readonly CalendarVersion[],
  after: OccurrenceKey | null,
  through: Instant,
  limit: number,
): CalendarRecurrenceResult {
  const parsed = parseCalendarRecurrence(rule);
  const afterDay = after === null ? null : civilDayNumber(after);
  const throughMs = instantMs(through);
  if (
    parsed === null ||
    (after !== null && afterDay === null) ||
    throughMs === null ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > CALENDAR_RECURRENCE_MAX_LIMIT
  )
    return { refused: 'recurrence.invalid' };
  const versions = resolveCalendar(calendar);
  if (typeof versions === 'string') return { refused: versions };
  const occurrences: CalendarOccurrence[] = [];
  for (const occurrence of occurrencesOf(
    parsed,
    versions,
    afterDay === null ? Number.NEGATIVE_INFINITY : afterDay + 1,
  )) {
    if (occurrence === 'undeclared') return { refused: 'calendar.undeclared' };
    const dueAt = new Date(occurrence.dueAt).toISOString();
    if (occurrence.dueAt > throughMs || occurrences.length === limit)
      return { occurrences, next: { key: occurrence.key, dueAt } };
    occurrences.push({
      key: occurrence.key,
      dueAt,
      calendarId: occurrence.governing.calendarId,
      calendarVersion: occurrence.governing.version,
    });
  }
  return { occurrences, next: null };
}

// ---------------------------------------------------------------------------
// Words: the refusal sentences, the rule in a line, and the preview.
// ---------------------------------------------------------------------------

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** The plain sentence a rule earns before it can be saved, or null. */
export function calendarRecurrenceProblem(raw: unknown): string | null {
  if (parseCalendarRecurrence(raw) !== null) return null;
  const shape = raw as {
    pattern?: { kind?: unknown; weekdays?: unknown };
    at?: unknown;
  } | null;
  const kind = shape?.pattern?.kind;
  if (
    (kind !== undefined && kind !== 'weekly' && kind !== 'monthly') ||
    Array.isArray(shape?.at)
  )
    return 'A schedule runs at most once a day.';
  if (
    kind === 'weekly' &&
    (!Array.isArray(shape?.pattern?.weekdays) ||
      shape.pattern.weekdays.length === 0)
  )
    return 'Pick at least one day.';
  return 'This repeat rule is not complete. Check the days, the time and the start date.';
}

function ordinalDay(day: number): string {
  const tens = day % 100;
  const suffix =
    tens >= 11 && tens <= 13
      ? 'th'
      : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
  return `${day}${suffix}`;
}

/** The rule in one line: "Every week on Mon, Thu at 08:00 from 2027-01-04". */
export function describeCalendarRecurrence(raw: unknown): string | null {
  const rule = parseCalendarRecurrence(raw);
  if (rule === null) return null;
  const at =
    rule.at === 'businessDayStart'
      ? 'at the start of the business day'
      : `at ${rule.at}`;
  let what: string;
  if (rule.pattern.kind === 'weekly') {
    const days = rule.pattern.weekdays
      .map((day) => WEEKDAY_NAMES[day - 1])
      .join(', ');
    what =
      rule.pattern.everyWeeks === 1
        ? `Every week on ${days}`
        : `Every ${rule.pattern.everyWeeks} weeks on ${days}`;
  } else {
    const every = {
      1: 'Every month',
      2: 'Every 2 months',
      3: 'Every 3 months',
      6: 'Every 6 months',
      12: 'Every year',
    }[rule.pattern.everyMonths];
    const day = rule.pattern.day;
    what =
      typeof day === 'object'
        ? `${every} on the last ${day.lastOf.map((one) => WEEKDAY_NAMES[one - 1]).join(', ')}`
        : day === 'last'
          ? `${every} on the last day`
          : day > 28
            ? `${every} on the ${ordinalDay(day)} (the last day in shorter months)`
            : `${every} on the ${ordinalDay(day)}`;
  }
  const end =
    rule.end === undefined
      ? ''
      : 'until' in rule.end
        ? ` until ${rule.end.until}`
        : rule.end.count === 1
          ? ', once'
          : `, ${rule.end.count} times`;
  return `${what} ${at} from ${rule.start}${end}`;
}

/** The wall clock of an instant in a zone: its year and `HH:MM`. */
function wallParts(ms: number, zone: string) {
  const wall = new Date(ms + zoneOffsetSeconds(zone, ms) * 1000);
  return {
    year: wall.getUTCFullYear(),
    time: `${String(wall.getUTCHours()).padStart(2, '0')}:${String(wall.getUTCMinutes()).padStart(2, '0')}`,
  };
}

/** At most this many occurrences are shown by one preview. */
export const CALENDAR_RECURRENCE_PREVIEW_MAX = 10;

const UNDECLARED_SENTENCE = "Set your company's time zone before scheduling.";

/**
 * "Next: Mon 14 Dec 08:00, Mon 21 Dec 08:00, Mon 28 Dec 08:00" — the next
 * `count` (clamped to 1-10) occurrences due after `now`, in the company's
 * time. The year is shown only when it is not the year of `now` there. It
 * refuses whenever `calendarRecurrence` would: a rule whose first date falls
 * before every calendar version is never shown runs the worker refuses.
 */
export function calendarRecurrencePreview(
  rule: unknown,
  calendar: readonly CalendarVersion[],
  now: Instant,
  count = 3,
): string {
  const parsed = parseCalendarRecurrence(rule);
  const nowMs = instantMs(now);
  if (parsed === null || nowMs === null)
    return calendarRecurrenceProblem(rule) ?? 'This repeat rule is not valid.';
  const shownMax = Number.isFinite(count)
    ? Math.min(CALENDAR_RECURRENCE_PREVIEW_MAX, Math.max(1, Math.trunc(count)))
    : 3;
  const versions = resolveCalendar(calendar);
  if (versions === 'calendar.undeclared') return UNDECLARED_SENTENCE;
  if (typeof versions === 'string')
    return "Check your company's calendar settings before scheduling.";
  // Days before every version are a prefix of the rule's dates; when the
  // first one is there, calendarRecurrence(after = null) refuses, and so
  // does the preview.
  const first = occurrencesOf(
    parsed,
    versions,
    Number.NEGATIVE_INFINITY,
  ).next();
  if (first.value === 'undeclared') return UNDECLARED_SENTENCE;
  const governing = versions.find((entry) => entry.from <= nowMs);
  const nowZone = (governing ?? versions[versions.length - 1]!).zone;
  const nowYear = wallParts(nowMs, nowZone).year;
  // Begin two civil days before now's date: no zone is more than a day away.
  const fromDay = Math.floor(nowMs / DAY_MS) - 2;
  const shown: string[] = [];
  for (const occurrence of occurrencesOf(parsed, versions, fromDay)) {
    if (shown.length === shownMax) break;
    if (occurrence === 'undeclared') return UNDECLARED_SENTENCE;
    if (occurrence.dueAt <= nowMs) continue;
    const zone = occurrence.governing.zone;
    const day = civilDayNumber(occurrence.key)!;
    const parts = wallParts(occurrence.dueAt, zone);
    const date = new Date(day * DAY_MS);
    const year =
      date.getUTCFullYear() === nowYear ? '' : ` ${date.getUTCFullYear()}`;
    shown.push(
      `${WEEKDAY_NAMES[isoWeekday(day) - 1]} ${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}${year} ${parts.time}`,
    );
  }
  return shown.length === 0 ? 'No more runs.' : `Next: ${shown.join(', ')}`;
}
