import { billableCents } from './document-generation.js';
import { billedSeconds } from './time-billing.js';

/**
 * CLOCK-FIX-1: what a corrected entry changes about an invoice line that
 * billed it. The issued line never changes. What its time costs now, at the
 * rate and the rounding it was billed at, is compared with what it took: more
 * goes on the next bill, less is given back on a draft credit note, each
 * once. Pure: the press and the button read the rows.
 */

/** What an issued line keeps of how it was billed; absent on lines billed
 * before this was kept, which are only named, as before. */
export interface BilledTimeTerms {
  readonly rate?: string;
  readonly rounding?: 'exact' | 'quarterHourUp';
  readonly cents?: string;
  /** The issued line whose difference this one bills or gives back. */
  readonly corrects?: string;
  /** Of a line that bills a difference: what stood for the same time when it
   * was drafted (`stands`). It is issued only while that still stands. */
  readonly stands?: string;
}

/** What these entries cost together: each rounded once, the sum once. */
export function timeCents(
  seconds: readonly number[],
  terms: BilledTimeTerms,
): bigint | undefined {
  const { rate, rounding } = terms;
  if (rate === undefined || rounding === undefined) return undefined;
  const total = seconds.reduce(
    (sum, one) => sum + billedSeconds(one, rounding),
    0,
  );
  return billableCents(String(total), rate, 3600n);
}

/** One live invoice line of the same time, and what was credited of it. */
export interface StandingTimeLine {
  readonly lineId: string;
  readonly cents: bigint;
  /** What this application's own button gave back of it. */
  readonly back: bigint;
  /** What somebody credited of it for a reason of their own. */
  readonly other: bigint;
}

/**
 * What is still to settle for time that was invoiced: what it costs now, less
 * what stands on live invoice lines, plus what live credits of this button gave
 * back. The lines are the one that billed the time first and those that billed
 * a difference, oldest first; a voided invoice's line is not among them, so
 * what it billed is due again. A credit somebody gave by hand lessens what is
 * given back, and is never billed again. What is given back is taken from the
 * newest line first, from each no more than is left of it.
 */
export function settleTime(
  owed: bigint,
  lines: readonly StandingTimeLine[],
): {
  readonly toBill: bigint;
  readonly toBack: bigint;
  /** What would go back had nobody credited anything by hand. */
  readonly before: bigint;
  readonly takes: readonly {
    readonly lineId: string;
    readonly cents: bigint;
  }[];
} {
  const sum = (of: (line: StandingTimeLine) => bigint) =>
    lines.reduce((total, line) => total + of(line), 0n);
  const beyond = stands(lines) - owed;
  const before = beyond > 0n ? beyond : 0n;
  const less = before - sum((line) => line.other);
  const toBack = less > 0n ? less : 0n;
  let left = toBack;
  const takes = lines.toReversed().flatMap((line) => {
    const free = line.cents - line.back - line.other;
    const cents = free < left ? free : left;
    if (cents <= 0n) return [];
    left -= cents;
    return [{ lineId: line.lineId, cents }];
  });
  return { toBill: beyond < 0n ? -beyond : 0n, toBack, before, takes };
}

/** What stands on live lines for this time, less what the button gave back. */
export const stands = (
  lines: readonly Pick<StandingTimeLine, 'cents' | 'back'>[],
): bigint => lines.reduce((total, line) => total + line.cents - line.back, 0n);

/** The key of a line that bills what a correction added, beside the keys of
 * the record's other time: the line that billed the time first, and which
 * such line of it this is, so two presses never write the same twice. */
export const correctedTimeKey = (
  entityId: string,
  blockId: string,
  recordId: string,
  entryIds: readonly string[],
  lineId: string,
  count: number,
) =>
  JSON.stringify([
    '$time',
    entityId,
    blockId,
    recordId,
    entryIds,
    lineId,
    count,
  ]);

/** The key of a credit line for time a correction took away. */
export const timeBackKey = (
  entityId: string,
  recordId: string,
  ...line: readonly [] | readonly [invoiceLineId: string, count: number]
) => JSON.stringify(['$timeback', entityId, recordId, ...line]);
