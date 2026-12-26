import {
  civilCandidates,
  civilText,
  processTzdbVersion,
  SavedDateTimeSchema,
  zoneOffsetSeconds,
  utcWallMs,
  type SavedDateTime,
} from './date-time-field.js';
import {
  countBetweenDates,
  countBetweenMoments,
  type CalendarCount,
} from './civil-calendar.js';
import type { DateMathsUnit, DurationRounding } from './line-totals-schema.js';

/**
 * X7-DATE-MATHS: the pure date-time maths of the one derived-value expression
 * language (ADR-0094 terms). Everything here is a function of the row's own
 * stored values, so recomputing a write gives the same answer.
 *
 * - A DATE is a civil date (`YYYY-MM-DD`): its days are calendar days, with no
 *   zone at all.
 * - A DATE-TIME is an ADR-0087 logical value: a stored instant plus its
 *   capture (zone, civil time, offset). Hours and minutes are elapsed time
 *   between instants. A civil day is taken on the captured wall clock in the
 *   captured zone, and a wall time that does not exist or repeats resolves by
 *   ADR-0083 A1: a gap to the first valid instant after it, a repeated time to
 *   the earlier instant.
 *
 * The integrator must unify `wallTimeInstant` with X4's
 * `workflow-schedule.ts` `localWallInstant` at merge (same rule, two homes).
 */

// Operation catalog reader 19 (X7): a derived value reads or writes a date or
// date-time (a duration, a shift, a derived date or date-time target), or a
// validation compares two date-times. An older reader refuses the new term
// kinds as malformed; the floor makes it refuse the release by name.
export const DATE_MATHS_OPERATION_READER = 19;

const DAY_MS = 86_400_000;
export const UNIT_MS: Readonly<Record<DateMathsUnit, number>> = {
  days: DAY_MS,
  hours: 3_600_000,
  minutes: 60_000,
};
/**
 * The integer digits a duration in each unit can need between years 0001 and
 * 9999 (3,652,058 days; 87,649,415 hours; 5,258,964,960 minutes).
 */
export const DURATION_INTEGER_DIGITS: Readonly<Record<DateMathsUnit, number>> =
  { days: 7, hours: 8, minutes: 10 };

const CIVIL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const CIVIL_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/u;

/** Milliseconds of a proleptic-Gregorian UTC wall clock, any year 1-9999. */
function wallMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  return utcWallMs(year, month - 1, day, hour, minute, second, millisecond);
}

/** The day number of a civil date (days since 1970-01-01), or null. */
export function civilDayNumber(text: string): number | null {
  const match = CIVIL_DATE.exec(text);
  if (!match) return null;
  const ms = wallMs(Number(match[1]), Number(match[2]), Number(match[3]));
  return civilDateText(ms / DAY_MS) === text ? ms / DAY_MS : null;
}

/** The civil date of a day number, or null outside years 0001-9999. */
export function civilDateText(dayNumber: number): string | null {
  if (!Number.isSafeInteger(dayNumber)) return null;
  const date = new Date(dayNumber * DAY_MS);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(year) || year < 1 || year > 9999) return null;
  return `${String(year).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function civilWallMs(civil: string): number | null {
  const match = CIVIL_TIME.exec(civil);
  if (!match) return null;
  return wallMs(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
    Number(match[7]),
  );
}

function wallText(ms: number): string | null {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(year) || year < 1 || year > 9999) return null;
  return civilText({
    year,
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    millisecond: date.getUTCMilliseconds(),
  });
}

/**
 * ADR-0083 A1: the instant of a wall-clock time in a zone. A time the clocks
 * pass twice is the EARLIER instant; a time the clocks skip is the first
 * valid instant after the gap (the transition itself).
 */
export function wallTimeInstant(localMs: number, zone: string): number {
  const date = new Date(localMs);
  const candidates = civilCandidates(
    {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
      millisecond: date.getUTCMilliseconds(),
    },
    zone,
  );
  // Sorted earliest first: a repeated time takes the earlier offset.
  if (candidates.length) return candidates[0]!.instantMs;
  // A gap. Read under the offset in force before it, the wall time names an
  // instant AFTER the transition; under the offset after it, one BEFORE. The
  // transition is the first instant in between whose offset is the later one.
  const before = zoneOffsetSeconds(zone, localMs - DAY_MS);
  const after = zoneOffsetSeconds(zone, localMs + DAY_MS);
  let early = Math.min(localMs - after * 1000, localMs - before * 1000);
  let late = Math.max(localMs - after * 1000, localMs - before * 1000);
  const later = zoneOffsetSeconds(zone, late);
  while (late - early > 1) {
    const middle = early + Math.floor((late - early) / 2);
    if (zoneOffsetSeconds(zone, middle) === later) late = middle;
    else early = middle;
  }
  return late;
}

/** `n / d` (d > 0) rounded to an integer by the declared mode. */
function roundQuotient(
  n: bigint,
  d: bigint,
  rounding: DurationRounding,
): bigint {
  const negative = n < 0n;
  const magnitude = negative ? -n : n;
  let quotient = magnitude / d;
  const remainder = magnitude % d;
  if (remainder !== 0n) {
    const up =
      rounding === 'halfAwayFromZero'
        ? remainder * 2n >= d
        : rounding === 'ceiling'
          ? !negative
          : negative;
    if (up) quotient += 1n;
  }
  return negative ? -quotient : quotient;
}

export type TemporalValue = string | SavedDateTime;

export type TemporalRead =
  | { readonly kind: 'date'; readonly day: number }
  | { readonly kind: 'dateTime'; readonly value: SavedDateTime }
  | { readonly kind: 'absent' };

/** A stored date or logical date-time; a TypeError for anything else. */
export function readTemporal(raw: unknown): TemporalRead {
  if (raw === null || raw === undefined) return { kind: 'absent' };
  if (typeof raw === 'string') {
    const day = civilDayNumber(raw);
    if (day === null) throw new TypeError('a date operand is malformed');
    return { kind: 'date', day };
  }
  const parsed = SavedDateTimeSchema.safeParse(raw);
  if (!parsed.success) throw new TypeError('a date-time operand is malformed');
  return { kind: 'dateTime', value: parsed.data };
}

export type DurationOutcome =
  | { readonly kind: 'value'; readonly coefficient: bigint }
  | { readonly kind: 'absent' }
  | { readonly kind: 'zoneMismatch' };

/**
 * The duration from `from` to `to` (negative when `to` is earlier), as a
 * coefficient at `scale`, rounded ONCE from the exact elapsed milliseconds
 * (or exact civil days). An absent operand makes it absent, never zero.
 */
export function durationBetween(
  from: TemporalRead,
  to: TemporalRead,
  unit: DateMathsUnit,
  scale: number,
  rounding: DurationRounding,
): DurationOutcome {
  if (from.kind === 'absent' || to.kind === 'absent') return { kind: 'absent' };
  const factor = 10n ** BigInt(scale);
  if (from.kind === 'date' && to.kind === 'date') {
    if (unit !== 'days') throw new TypeError('a date is measured in days');
    return {
      kind: 'value',
      coefficient: BigInt(to.day - from.day) * factor,
    };
  }
  if (from.kind !== 'dateTime' || to.kind !== 'dateTime')
    throw new TypeError('a duration reads two dates or two date-times');
  if (unit === 'days') {
    // Civil days on the captured wall clock: 09:00 to 09:00 the next day is
    // one day across a DST change. Both ends must be on one zone's clock.
    if (from.value.zone !== to.value.zone) return { kind: 'zoneMismatch' };
    return {
      kind: 'value',
      coefficient: civilDaysBetween(from.value, to.value, factor, rounding),
    };
  }
  const elapsed = Date.parse(to.value.instant) - Date.parse(from.value.instant);
  if (!Number.isSafeInteger(elapsed))
    throw new TypeError('a date-time operand is malformed');
  return {
    kind: 'value',
    coefficient: roundQuotient(
      BigInt(elapsed) * factor,
      BigInt(UNIT_MS[unit]),
      rounding,
    ),
  };
}

/**
 * X7 fix round (F1): civil days between two date-times on one zone's clock.
 * The day boundaries are `from`'s wall time on each following (or preceding)
 * calendar day, each resolved to an instant by ADR-0083 A1, with boundary 0
 * the `from` instant itself. The whole days are the boundaries `to` has
 * passed; the remainder is the exact fraction of the civil day it sits in
 * (that day's own length, 23, 24 or 25 hours), and the declared mode rounds
 * that fraction ONCE. So a fall-back first 01:30 to second 01:30 is one hour
 * of a 25-hour day (ceiling 1, not 0), and 02:30 to the next day's
 * gap-resolved 03:00 is exactly one day (not 2).
 */
function civilDaysBetween(
  from: SavedDateTime,
  to: SavedDateTime,
  factor: bigint,
  rounding: DurationRounding,
): bigint {
  const wall = civilWallMs(from.civil);
  const toWall = civilWallMs(to.civil);
  const start = Date.parse(from.instant);
  const end = Date.parse(to.instant);
  if (
    wall === null ||
    toWall === null ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end)
  )
    throw new TypeError('a date-time operand is malformed');
  const { zone } = from;
  // Boundary k: from's wall time k calendar days on, resolved in the zone. A
  // boundary past year 9999 (or before 0001) is taken as 24 hours on, which
  // only an end within a day of the range's edge can reach.
  const boundary = (k: number): number => {
    if (k === 0) return start;
    const target = wall + k * DAY_MS;
    return wallText(target) === null
      ? start + k * DAY_MS
      : wallTimeInstant(target, zone);
  };
  const forward = end >= start;
  // The wall-clock difference is within a day of the answer; step to it.
  let k = forward
    ? Math.floor((toWall - wall) / DAY_MS)
    : Math.ceil((toWall - wall) / DAY_MS);
  if (forward) {
    k = Math.max(k, 0);
    while (k > 0 && boundary(k) > end) k -= 1;
    while (boundary(k + 1) <= end) k += 1;
  } else {
    k = Math.min(k, 0);
    while (k < 0 && boundary(k) < end) k += 1;
    while (boundary(k - 1) >= end) k -= 1;
  }
  const base = boundary(k);
  const remainder = end - base;
  const dayLength = forward ? boundary(k + 1) - base : base - boundary(k - 1);
  if (!Number.isSafeInteger(remainder) || dayLength <= 0)
    throw new TypeError('a date-time operand is malformed');
  return (
    BigInt(k) * factor +
    roundQuotient(BigInt(remainder) * factor, BigInt(dayLength), rounding)
  );
}

/**
 * FACTS-OF-DATES-1: months, weeks and days between two dates or two dates with
 * a time on one zone's clock, counted by the price block's calendar. An end
 * before its start is absent: no allowance is made of a mistyped date.
 */
export function calendarCountBetween(
  from: TemporalRead,
  to: TemporalRead,
):
  | { readonly kind: 'value'; readonly count: CalendarCount }
  | { readonly kind: 'absent' | 'zoneMismatch' } {
  if (from.kind === 'absent' || to.kind === 'absent') return { kind: 'absent' };
  let count: CalendarCount | null;
  if (from.kind === 'date' && to.kind === 'date')
    count = countBetweenDates(from.day, to.day);
  else if (from.kind === 'dateTime' && to.kind === 'dateTime') {
    if (from.value.zone !== to.value.zone) return { kind: 'zoneMismatch' };
    count = countBetweenMoments(
      Date.parse(from.value.instant),
      Date.parse(to.value.instant),
      from.value.zone,
    );
  } else throw new TypeError('a count reads two dates or two date-times');
  return count ? { kind: 'value', count } : { kind: 'absent' };
}

export type ShiftOutcome =
  | { readonly kind: 'value'; readonly value: TemporalValue }
  | { readonly kind: 'absent' }
  | { readonly kind: 'overflow' };

/**
 * A date or date-time moved by a whole number of units. A date moves on the
 * calendar. A date-time moves by elapsed time for hours and minutes, and on
 * its captured wall clock for days (ADR-0083 A1 at a gap or repeat). The
 * result keeps the operand's zone and capture source; its civil time and
 * offset are recomputed for the new instant. Outside years 0001-9999 it is an
 * overflow, refused by name.
 */
export function shiftTemporal(
  from: TemporalRead,
  unit: DateMathsUnit,
  amount: bigint | null,
): ShiftOutcome {
  if (from.kind === 'absent' || amount === null) return { kind: 'absent' };
  // Larger than any distance inside years 0001-9999 in any unit.
  if (amount > 10n ** 11n || amount < -(10n ** 11n))
    return { kind: 'overflow' };
  const n = Number(amount);
  if (from.kind === 'date') {
    if (unit !== 'days') throw new TypeError('a date moves by whole days');
    const text = civilDateText(from.day + n);
    return text === null
      ? { kind: 'overflow' }
      : { kind: 'value', value: text };
  }
  const { zone } = from.value;
  let instant: number;
  if (unit === 'days') {
    const wall = civilWallMs(from.value.civil);
    if (wall === null) throw new TypeError('a date-time operand is malformed');
    const target = wall + n * DAY_MS;
    if (wallText(target) === null) return { kind: 'overflow' };
    instant = wallTimeInstant(target, zone);
  } else {
    instant = Date.parse(from.value.instant) + n * UNIT_MS[unit];
  }
  if (!Number.isSafeInteger(instant)) return { kind: 'overflow' };
  const offsetSeconds = zoneOffsetSeconds(zone, instant);
  const civil = wallText(instant + offsetSeconds * 1000);
  const iso = wallText(instant);
  if (civil === null || iso === null) return { kind: 'overflow' };
  return {
    kind: 'value',
    value: SavedDateTimeSchema.parse({
      ...from.value,
      instant: `${iso}Z`,
      civil,
      offsetSeconds,
      tzdbVersion: processTzdbVersion(),
    }),
  };
}

/**
 * Two stored temporal values are the same value: dates by text, date-times by
 * instant, civil time, offset and zone (a new tz database version alone is
 * not a change, so an unchanged input never rewrites the capture).
 */
export function sameTemporal(left: unknown, right: unknown): boolean {
  if (
    left === null ||
    left === undefined ||
    right === null ||
    right === undefined
  )
    return (left ?? null) === (right ?? null);
  if (typeof left === 'string' || typeof right === 'string')
    return left === right;
  const a = SavedDateTimeSchema.safeParse(left);
  const b = SavedDateTimeSchema.safeParse(right);
  return (
    a.success &&
    b.success &&
    a.data.instant === b.data.instant &&
    a.data.civil === b.data.civil &&
    a.data.offsetSeconds === b.data.offsetSeconds &&
    a.data.zone === b.data.zone &&
    JSON.stringify(a.data.zoneSource) === JSON.stringify(b.data.zoneSource)
  );
}
