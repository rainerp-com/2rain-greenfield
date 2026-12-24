import { createHash } from 'node:crypto';

import { canonicalize } from './canonicalize.js';
import type { DocumentGenerationBillTarget } from './document-generation-schema.js';

/**
 * HOURS-TO-BILL-1: the arithmetic and the words of clocked time on an
 * invoice. Pure: the press (docgen-time.ts) reads the entries and the rate.
 */

/** Most time entries one invoice line bills (its supply key names each). */
export const TIME_ENTRIES_PER_LINE = 40;
const QUARTER_HOUR = 900;

/**
 * The seconds one entry is billed at. Called once per entry, on the seconds
 * the clock recorded; lines add these up and round no time again.
 */
export function billedSeconds(
  seconds: number,
  rounding: 'exact' | 'quarterHourUp',
): number {
  return rounding === 'exact'
    ? seconds
    : Math.ceil(seconds / QUARTER_HOUR) * QUARTER_HOUR;
}

/** "2 h 15 min"; seconds are said only when there are some. */
export function durationWords(seconds: number): string {
  const parts = [
    [Math.floor(seconds / 3600), 'h'],
    [Math.floor((seconds % 3600) / 60), 'min'],
    [seconds % 60, 's'],
  ] as const;
  return (
    parts
      .filter(([n]) => n > 0)
      .map(([n, unit]) => `${String(n)} ${unit}`)
      .join(' ') || '0 min'
  );
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
/** "22 Dec 2026" of a calendar day (YYYY-MM-DD). */
export function dayWords(day: string): string {
  const [year, month, date] = day.split('-');
  return `${String(Number(date))} ${MONTHS[Number(month) - 1] ?? month ?? ''} ${year ?? ''}`;
}

/** "3 Mar 2025", or "3 Mar 2025 to 5 Mar 2025" over several days. */
export function daysWords(days: readonly string[]): string {
  const [from, to] = [days.toSorted()[0]!, days.toSorted().at(-1)!];
  return from === to ? dayWords(from) : `${dayWords(from)} to ${dayWords(to)}`;
}

/** A rate as money: at least two decimals, no zeros beyond them. */
export function rateWords(rate: string): string {
  const [whole, fraction = ''] = rate.split('.');
  let end = fraction.length;
  while (end > 2 && fraction[end - 1] === '0') end -= 1;
  return `${whole ?? '0'}.${fraction.slice(0, end).padEnd(2, '0')}`;
}

/**
 * What the invoice line says: whose time (when the owner chose to name
 * people), how much, the rate and the days. A long name is cut, never the
 * figures.
 */
export function timeLineText(
  line: {
    readonly person?: string | undefined;
    readonly seconds: number;
    readonly rate: string;
    readonly currency: string;
    readonly from: string;
    readonly to: string;
  },
  maximumLength: number,
): string {
  const days = daysWords([line.from, line.to]);
  const figures = `${durationWords(line.seconds)} at ${line.currency} ${rateWords(line.rate)} an hour, ${days}`;
  if (!line.person) return figures;
  const room = maximumLength - figures.length - 2;
  const name = [...line.person];
  return `${name.length > room ? `${name.slice(0, room - 1).join('')}…` : line.person}, ${figures}`;
}

/** The shortest text field that holds the figures and a readable name. */
export const TIME_LINE_TEXT_MINIMUM = 120;

/** N3: what a drafted time line was billed under (rate, rounding, detail). */
export function timeDeclarationDigest(
  bill: DocumentGenerationBillTarget,
): string {
  return createHash('sha256')
    .update(canonicalize({ lines: bill.lines, earned: bill.earned }))
    .digest('hex');
}

/**
 * The supply key of one line of clocked time: the record is its fourth part,
 * as in every bill of a record, and the entries it bills its fifth. It names
 * no button and no invoice type, so an hour is billed once whichever button
 * billed it.
 */
export function timeSupplyKey(
  entityId: string,
  blockId: string,
  recordId: string,
  entryIds: readonly string[],
): string {
  return JSON.stringify(['$time', entityId, blockId, recordId, entryIds]);
}
export function timeSupplyKeyPrefix(
  entityId: string,
  blockId: string,
  recordId: string,
): string {
  return `${JSON.stringify(['$time', entityId, blockId, recordId]).slice(0, -1)},`;
}
