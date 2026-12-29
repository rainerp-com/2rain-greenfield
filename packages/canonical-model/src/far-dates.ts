import { z } from 'zod';

import { resolveTypedEntry } from './date-time-field.js';
import { active, rows } from './record-fact.js';

/**
 * GOING-OUT-1: a date further ahead than a year is nearly always a slip of the
 * keyboard. Every form that asks for a date says so before the yes, in words,
 * and goes on after it. A company names another distance for a record type;
 * one that named nothing has a year, and compiles to the bytes it had.
 */
export const FAR_DATES_OPERATION_READER = 280;
/** BILL-FIRST-1: a runtime below this rung would hold every company to a week.
 * Provisional, renumbered at merge. */
export const STOCK_BACK_OPERATION_READER = 287;
export const FAR_DATE_DAYS = 365;
export const MOST_FAR_DATE_DAYS = 36_500;
const MAX_FAR_DATES = 512;
/** BILL-FIRST-1: how far back stock is dated where a company chose nothing; the
 * provisioned limit of the stock engine is the same (`composition-root.ts`). */
export const STOCK_BACK_DAYS = 7;
export const MOST_STOCK_BACK_DAYS = 3650;

export const farDatesSchemas = (id: z.ZodType<string>) => ({
  farDates: z
    .array(
      z.strictObject({
        entityId: id,
        days: z.int().min(1).max(MOST_FAR_DATE_DAYS),
      }),
    )
    .min(1)
    .max(MAX_FAR_DATES)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'farDates: one entry per record type',
    )
    .optional(),
  /** BILL-FIRST-1: how many days back a document that brings goods in or sends
   * them back may be dated: of one record type or, on the company's own record,
   * of every such type that says nothing else. */
  stockBack: z
    .array(
      z.strictObject({
        entityId: id,
        days: z.int().min(0).max(MOST_STOCK_BACK_DAYS),
      }),
    )
    .min(1)
    .max(MAX_FAR_DATES)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'stockBack: one entry per record type',
    )
    .optional(),
});

export interface FarDates {
  readonly entityId: string;
  readonly days: number;
}
/** Of an authored definition, or of a pinned surface payload. */
export const farDatesIn = (def: unknown): readonly FarDates[] =>
  rows(def, 'farDates').map((row) => ({
    entityId: String(row.entityId),
    days: Number(row.days),
  }));
export const declaresFarDates = (def: unknown): boolean =>
  farDatesIn(def).length > 0;

/** BILL-FIRST-1: the limits a company set, in the same two places. */
export const stockBackIn = (def: unknown): readonly FarDates[] =>
  rows(def, 'stockBack').map((row) => ({
    entityId: String(row.entityId),
    days: Number(row.days),
  }));
export const declaresStockBack = (def: unknown): boolean =>
  stockBackIn(def).length > 0;
/** Whether a posting brings goods in, or sends them back to where they came
 * from: only such a document has a limit of the company's own. */
export const bringsGoodsIn = (posting: unknown): boolean =>
  typeof posting === 'object' &&
  posting !== null &&
  'effect' in posting &&
  ['receive', 'sendBack', 'takeBack'].includes(String(posting.effect));
/** The company's own record: a limit on it is the one of every record type. */
export const isCompanyRecord = (entityId: string): boolean =>
  entityId.endsWith(':entity.legal_entity');
/**
 * How many days back stock of this record type may be dated: its own limit,
 * else the company's for all, else undefined, and the engine's stays. A closed
 * month is another question, and asked after this one.
 */
export function stockBackDays(
  def: unknown,
  entityId: string | undefined,
): number | undefined {
  const all = stockBackIn(def);
  return (
    all.find((one) => one.entityId === entityId) ??
    all.find((one) => isCompanyRecord(one.entityId))
  )?.days;
}

/** What does not hold together, in words, or null. */
export function farDatesProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  const known = new Set(
    rows(def, 'entities')
      .filter((entity) => active(entity))
      .map((entity) => String(entity.entityId)),
  );
  const lost = farDatesIn(def).find(({ entityId }) => !known.has(entityId));
  const back = stockBackIn(def).find(({ entityId }) => !known.has(entityId));
  return lost
    ? {
        entityId: lost.entityId,
        message:
          'How far ahead a date may lie without a word can be said of a record type that is in use.',
      }
    : back
      ? {
          entityId: back.entityId,
          message:
            'How many days back stock may be dated can be said of a record type that is in use.',
        }
      : null;
}

const DAY = 86_400_000;
/** An hour that its zone does not have, or has twice while no offset is chosen,
 * is no date yet: the save refuses it in its own words, so it is not asked
 * about first (BATCH-285). A value without a zone is in the company's. */
function noHour(value: object, companyZone: string | null): boolean {
  const {
    civil,
    zone = companyZone,
    offsetSeconds,
  } = value as Record<string, unknown>;
  return (
    typeof civil === 'string' &&
    typeof zone === 'string' &&
    resolveTypedEntry(
      civil,
      zone,
      typeof offsetSeconds === 'number' ? offsetSeconds : undefined,
    ).status === 'refused'
  );
}
/** The day a typed or stored date names: `2026-05-01`, `2026-05-01T09:00`, or
 * the value of a date with a time, by its own civil time. */
function dayOf(value: unknown, companyZone: string | null): string | null {
  const text =
    typeof value === 'string'
      ? value
      : typeof value === 'object' &&
          value !== null &&
          'civil' in value &&
          !noHour(value, companyZone)
        ? value.civil
        : null;
  const day =
    typeof text === 'string'
      ? /^(\d{4,6}-\d{2}-\d{2})(?:$|[T ])/u.exec(text.trim())?.[1]
      : undefined;
  return day && Number.isFinite(Date.parse(day.padStart(10, '0'))) ? day : null;
}
/** Today where the business is; without a zone, in UTC. */
export const todayIn = (zone: string | null, now: number): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zone ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

/** What the review says of one date, or null where it is near enough. */
export function farDateSentence(
  label: string,
  value: unknown,
  surfacePayload: unknown,
  entityId: string,
  today: string,
  companyZone: string | null = null,
): string | null {
  const day = dayOf(value, companyZone);
  if (day === null) return null;
  const ahead = Math.round((Date.parse(day) - Date.parse(today)) / DAY);
  const named = farDatesIn(surfacePayload).find(
    (one) => one.entityId === entityId,
  )?.days;
  return ahead > (named ?? FAR_DATE_DAYS)
    ? `“${label}” is ${day}, ${String(ahead)} days from today. That is further away than ${named === undefined ? 'a year' : `the ${String(named)} ${named === 1 ? 'day' : 'days'} your company set`}. Check that it is the date you mean.`
    : null;
}
