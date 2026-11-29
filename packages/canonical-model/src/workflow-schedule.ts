import { createHash } from 'node:crypto';

import { zoneOffsetSeconds } from './date-time-field.js';
import type { WorkflowTrigger } from './schemas.js';

/**
 * ADR-0073 A1 scheduledOnField (X4-DATE-TRIGGERS): the one place a schedule's
 * field contract and its resolved instant are computed. The compiler admits
 * by `scheduleFieldContract`, the drafter lists `workflowScheduleFieldTargets`,
 * and the workflow consumer arms each registration with
 * `resolveScheduleInstant`, so authoring, admission and firing cannot drift.
 */
export type ScheduledOnFieldTrigger = Extract<
  WorkflowTrigger,
  { kind: 'scheduledOnField' }
>;
export type ScheduleFieldContract = ScheduledOnFieldTrigger['fieldContract'];
export type ScheduleOffset = ScheduledOnFieldTrigger['offset'];

/** The boundary rule every registration records (ADR-0083 A1). */
export const SCHEDULE_BOUNDARY_RULE = 'northstar.schedule-boundary/v1';

interface RevisionField {
  readonly fieldId: string;
  readonly label?: unknown;
  readonly lifecycle?: string;
  readonly entity: { readonly targetId: string };
  readonly fieldType: {
    readonly kind: string;
    readonly timezoneSemantics?: string;
  };
}
interface ScheduleRevision {
  readonly fields?: readonly RevisionField[];
  readonly dateTimeFields?: readonly {
    readonly fieldId: string;
    readonly zoneSource: { readonly kind: string };
  }[];
}

function labelText(label: unknown, fallback: string): string {
  if (typeof label === 'string') return label;
  if (label && typeof label === 'object') {
    const text = Object.values(label as Record<string, unknown>).find(
      (value) => typeof value === 'string',
    );
    if (typeof text === 'string') return text;
  }
  return fallback;
}

/**
 * The contract a schedule may name for one field of one record type, or null
 * when the field is not a date or a UTC date-time on that type. A plain date
 * is a civil date in the owning company's business calendar; a date-time is
 * its stored UTC instant, with the zone source its ADR-0087 declaration
 * captures (the company's business calendar when it has none).
 */
export function scheduleFieldContract(
  revision: unknown,
  recordTypeId: string,
  fieldId: string,
): ScheduleFieldContract | null {
  const source = revision as ScheduleRevision;
  const field = (source.fields ?? []).find(
    (candidate) =>
      candidate.fieldId === fieldId &&
      candidate.entity.targetId === recordTypeId &&
      candidate.lifecycle !== 'retired',
  );
  if (!field) return null;
  if (field.fieldType.kind === 'dateFieldType')
    return { logicalType: 'date', zoneSource: 'companyBusinessCalendar' };
  if (
    field.fieldType.kind !== 'dateTimeFieldType' ||
    field.fieldType.timezoneSemantics !== 'utcInstant'
  )
    return null;
  const declared = (source.dateTimeFields ?? []).find(
    (declaration) => declaration.fieldId === fieldId,
  )?.zoneSource.kind;
  return {
    logicalType: 'dateTime',
    zoneSource:
      declared === 'perRecordIana'
        ? 'perRecordIana'
        : 'companyBusinessCalendar',
  };
}

/** Per record type, the fields a schedule may name, labels as quoted data. */
export interface WorkflowScheduleFieldTarget {
  readonly recordTypeId: string;
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly fieldContract: ScheduleFieldContract;
  }[];
}

export function workflowScheduleFieldTargets(
  revision: unknown,
): readonly WorkflowScheduleFieldTarget[] {
  const byType = new Map<
    string,
    WorkflowScheduleFieldTarget['fields'][number][]
  >();
  for (const field of (revision as ScheduleRevision).fields ?? []) {
    if (field.lifecycle === 'retired') continue;
    const contract = scheduleFieldContract(
      revision,
      field.entity.targetId,
      field.fieldId,
    );
    if (!contract) continue;
    const list = byType.get(field.entity.targetId) ?? [];
    list.push({
      fieldId: field.fieldId,
      label: labelText(field.label, field.fieldId),
      fieldContract: contract,
    });
    byType.set(field.entity.targetId, list);
  }
  return [...byType]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([recordTypeId, fields]) => ({ recordTypeId, fields }));
}

/**
 * A refusal a schedule member's own shape cannot catch: v1 moves a
 * per-record-zone date-time only by elapsed hours or minutes, because a civil
 * day in a record's own zone needs the record's captured zone at firing.
 */
export function scheduleOffsetRefusal(
  trigger: ScheduledOnFieldTrigger,
): string | null {
  if (
    trigger.fieldContract.zoneSource === 'perRecordIana' &&
    trigger.offset.unit === 'civilDays' &&
    trigger.offset.amount > 0
  )
    return 'A civil-day offset on a per-record-zone date-time field is a named gap; use hours.';
  return null;
}

/** The digest of exactly what a registration's instant was derived from. */
export function scheduleDigest(
  trigger: Pick<
    ScheduledOnFieldTrigger,
    'fieldId' | 'fieldContract' | 'offset'
  >,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        trigger.fieldId,
        trigger.fieldContract.logicalType,
        trigger.fieldContract.zoneSource,
        trigger.offset.direction,
        trigger.offset.amount,
        trigger.offset.unit,
      ]),
    )
    .digest('hex');
}

const DAY_MS = 86_400_000;

/**
 * ADR-0083 A1: the instant of a local wall time in a zone. A repeated time
 * resolves to the earlier instant; a time in a DST gap resolves to the first
 * valid instant after it (the transition itself).
 */
export function localWallInstant(localMs: number, zone: string): number {
  const offsets = [
    ...new Set(
      [localMs - DAY_MS, localMs, localMs + DAY_MS].map((probe) =>
        zoneOffsetSeconds(zone, probe),
      ),
    ),
  ];
  const valid = offsets
    .map((offset) => localMs - offset * 1000)
    .filter(
      (instant) =>
        instant + zoneOffsetSeconds(zone, instant) * 1000 === localMs,
    )
    .sort((left, right) => left - right);
  if (valid.length) return valid[0]!;
  // A gap: the wall time lies between the last instant before the
  // transition and the transition. Find the transition by bisection between
  // the interpretations under the offsets around it.
  const before = zoneOffsetSeconds(zone, localMs - DAY_MS);
  const after = zoneOffsetSeconds(zone, localMs + DAY_MS);
  let low = localMs - after * 1000;
  let high = localMs - before * 1000;
  if (low > high) [low, high] = [high, low];
  const target = zoneOffsetSeconds(zone, high);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (zoneOffsetSeconds(zone, middle) === target) high = middle;
    else low = middle;
  }
  return high;
}

const CIVIL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const BOUNDARY = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/u;

function boundaryMs(boundary: string): number | null {
  const match = BOUNDARY.exec(boundary);
  if (!match) return null;
  const [hours, minutes, seconds] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3] ?? '0'),
  ];
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return (
    ((hours * 60 + minutes) * 60 + seconds) * 1000 +
    Number((match[4] ?? '0').padEnd(3, '0'))
  );
}

export type ScheduleResolution =
  | {
      readonly status: 'resolved';
      /** The anchor itself as an instant (the date at its business-day start). */
      readonly anchorAt: string;
      /** The anchor moved by the offset: when the registration fires. */
      readonly dueAt: string;
    }
  | { readonly status: 'refused'; readonly reason: string };

/**
 * The instant a schedule fires for one stored value. A date anchor is a civil
 * date: its civil-day offset is taken on the calendar, then the day resolves
 * at the business-day boundary in the company's zone. A date-time anchor keeps
 * its wall time in the zone for a civil-day offset and moves by elapsed time
 * for hours and minutes. The zone and boundary are the ones resolved when the
 * registration is armed; a missing zone refuses (the registration is
 * recorded unarmed, the record write is never refused).
 */
export function resolveScheduleInstant(input: {
  readonly anchor: string;
  readonly fieldContract: ScheduleFieldContract;
  readonly offset: ScheduleOffset;
  readonly zone: string | null;
  readonly dayBoundary: string | null;
}): ScheduleResolution {
  let resolved: ScheduleResolution;
  try {
    resolved = resolveUnbounded(input);
  } catch {
    // Intl refuses a zone the database accepted, or an instant it cannot
    // format: this value has no instant here. That is this registration's
    // fault, never a reason to stop the tenant's other workflows.
    return { status: 'refused', reason: 'anchor.unconvertible' };
  }
  if (
    resolved.status === 'resolved' &&
    !(inStoredRange(resolved.anchorAt) && inStoredRange(resolved.dueAt))
  )
    return { status: 'refused', reason: 'anchor.out-of-range' };
  return resolved;
}

/**
 * Fix round F2: an instant is stored as a PostgreSQL timestamptz from its ISO
 * text. Years 0000 and below, and 10000 and above (an import's 0001-01-01
 * "empty" moved before, or 9999-12-31 "never" moved after), have no such text
 * and would refuse the whole claim, so they are refused here by name.
 */
function inStoredRange(iso: string): boolean {
  return /^\d{4}-/u.test(iso) && !iso.startsWith('0000-');
}

/** The UTC midnight of a civil date, for every year (Date.UTC maps 0-99 to 19xx). */
function civilDayMs(year: number, month: number, dayOfMonth: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, dayOfMonth);
  return date.getTime();
}

function resolveUnbounded(input: {
  readonly anchor: string;
  readonly fieldContract: ScheduleFieldContract;
  readonly offset: ScheduleOffset;
  readonly zone: string | null;
  readonly dayBoundary: string | null;
}): ScheduleResolution {
  const { anchor, fieldContract, offset } = input;
  const sign =
    offset.direction === 'before' ? -1 : offset.direction === 'after' ? 1 : 0;
  const needsZone =
    fieldContract.logicalType === 'date' ||
    (offset.unit === 'civilDays' && offset.amount > 0);
  if (needsZone && (!input.zone || input.dayBoundary === null))
    return { status: 'refused', reason: 'calendar.undeclared' };
  const zone = input.zone ?? 'Etc/UTC';
  if (fieldContract.logicalType === 'date') {
    const match = CIVIL_DATE.exec(anchor);
    const boundary = boundaryMs(input.dayBoundary ?? '');
    if (!match || boundary === null)
      return { status: 'refused', reason: 'anchor.malformed' };
    const day = civilDayMs(
      Number(match[1]),
      Number(match[2]),
      Number(match[3]),
    );
    if (new Date(day).toISOString().slice(0, 10) !== anchor)
      return { status: 'refused', reason: 'anchor.malformed' };
    const anchorAt = localWallInstant(day + boundary, zone);
    const dueAt = localWallInstant(
      day + sign * offset.amount * DAY_MS + boundary,
      zone,
    );
    return {
      status: 'resolved',
      anchorAt: new Date(anchorAt).toISOString(),
      dueAt: new Date(dueAt).toISOString(),
    };
  }
  const instant = Date.parse(anchor);
  if (!Number.isFinite(instant) || !/Z$/u.test(anchor))
    return { status: 'refused', reason: 'anchor.malformed' };
  if (!inStoredRange(new Date(instant).toISOString()))
    return { status: 'refused', reason: 'anchor.out-of-range' };
  let due: number;
  if (offset.unit === 'civilDays') {
    const wall = instant + zoneOffsetSeconds(zone, instant) * 1000;
    due =
      offset.amount === 0
        ? instant
        : localWallInstant(wall + sign * offset.amount * DAY_MS, zone);
  } else {
    due =
      instant +
      sign * offset.amount * (offset.unit === 'hours' ? 3_600_000 : 60_000);
  }
  return {
    status: 'resolved',
    anchorAt: new Date(instant).toISOString(),
    dueAt: new Date(due).toISOString(),
  };
}

export type ScheduleDerivation =
  | {
      readonly status: 'armed';
      readonly anchorAt: string;
      readonly dueAt: string;
    }
  | {
      readonly status: 'past';
      readonly reason: 'pre-activation' | 'already-past';
      readonly anchorAt: string;
      readonly dueAt: string;
    }
  | { readonly status: 'unarmed'; readonly reason: string }
  /** Fix round F2: the value has no representable instant; reason names why. */
  | { readonly status: 'invalid'; readonly reason: string }
  | {
      readonly status: 'closed';
      readonly reason: 'archived' | 'no-value';
    };

/**
 * ADR-0073 A1 "Dates already past" (orchestrator ruling 2026-11-20; fix round
 * 3, R1). Activation never fires a burst: a value written at or before the
 * activation (or, with no identified write, first derived under it) whose
 * instant is at or before the activation starts nothing. A value is "already
 * past" (starts nothing, unless the anchor itself is still ahead, which fires
 * once at once) ONLY when the write that changed it is positively identified
 * (`enteredAt`) and committed after its instant. In every other case it
 * arms, and fires late if its instant has passed: a lagging worker never
 * skips a reminder silently. A skip never consumes the occurrence key: the
 * next edit re-derives it.
 */
/** Refusals of the value itself (fix round F2), recorded as 'invalid'. */
const INVALID_REASONS: ReadonlySet<string> = new Set([
  'anchor.out-of-range',
  'anchor.unconvertible',
]);

export function deriveScheduleRegistration(input: {
  readonly anchor: string | null;
  readonly archived: boolean;
  readonly fieldContract: ScheduleFieldContract;
  readonly offset: ScheduleOffset;
  readonly zone: string | null;
  readonly dayBoundary: string | null;
  /**
   * When the identified write that changed the stored value committed; null
   * when no write is identified (an engine write): its time is never guessed.
   */
  readonly enteredAt: Date | null;
  /** When the active release's watermark was captured. */
  readonly activatedAt: Date;
  /**
   * The registration's first derivation under this activation's schedule
   * (the activation backfill), where an unidentified write is judged by the
   * activation rule.
   */
  readonly backfill: boolean;
}): ScheduleDerivation {
  if (input.archived) return { status: 'closed', reason: 'archived' };
  if (input.anchor === null) return { status: 'closed', reason: 'no-value' };
  const resolved = resolveScheduleInstant({
    anchor: input.anchor,
    fieldContract: input.fieldContract,
    offset: input.offset,
    zone: input.zone,
    dayBoundary: input.dayBoundary,
  });
  if (resolved.status === 'refused')
    return INVALID_REASONS.has(resolved.reason)
      ? { status: 'invalid', reason: resolved.reason }
      : { status: 'unarmed', reason: resolved.reason };
  const due = Date.parse(resolved.dueAt);
  const anchorAt = Date.parse(resolved.anchorAt);
  const activated = input.activatedAt.getTime();
  const entered = input.enteredAt?.getTime() ?? null;
  const instants = { anchorAt: resolved.anchorAt, dueAt: resolved.dueAt };
  if (
    due <= activated &&
    (entered === null ? input.backfill : entered <= activated)
  )
    return { status: 'past', reason: 'pre-activation', ...instants };
  if (
    entered !== null &&
    entered > activated &&
    due <= entered &&
    anchorAt <= entered
  )
    return { status: 'past', reason: 'already-past', ...instants };
  return {
    status: 'armed',
    anchorAt: resolved.anchorAt,
    dueAt: resolved.dueAt,
  };
}
