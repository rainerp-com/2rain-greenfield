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

/**
 * The difference still to settle on one issued line. `back` is what this
 * application's own button gave back of it. `other` is what somebody credited
 * for a reason of their own: it lessens what is given back, and is never
 * billed again.
 */
export function timeDifference(line: {
  readonly billed: bigint;
  readonly owed: bigint;
  readonly more: bigint;
  readonly back: bigint;
  readonly other: bigint;
}): { readonly toBill: bigint; readonly toBack: bigint } {
  const net = line.billed + line.more - line.back - line.owed;
  const beyond = net - line.other;
  return {
    toBill: net < 0n ? -net : 0n,
    toBack: beyond > 0n ? beyond : 0n,
  };
}

/** The key of a line that bills what a correction added, beside the keys of
 * the record's other time: the issued line it corrects, and which such line
 * of it this is, so two presses never write the same twice. */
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
