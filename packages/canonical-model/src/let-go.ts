import {
  daysWithin,
  periodKind,
  spansMeet,
  type BillingCover,
  type OwedThrough,
  type Span,
} from './billing-cover.js';

/**
 * MONEY-ASKS-1: a bill line kept as "not billed again" after its invoice was
 * voided. It counts as billed, so that nothing bills it a second time; and as
 * nothing at all for whatever gives back, credits, or takes a deposit off:
 * nobody was charged for it.
 */
export interface LetGoLine {
  /** The voided invoice it is on. */
  readonly itemId: string;
  readonly on: string;
  readonly by: string | null;
  /** Billed as a share of its source line: how much, in cents. */
  readonly shareMinor: bigint | null;
}

export const letGoWords = ({ on, by }: Pick<LetGoLine, 'on' | 'by'>): string =>
  `let go on ${on} by ${by || 'a person without a staff name'}`;
/** Each void once: "let go on … by …: nothing to credit". */
export const nothingToCredit = (
  lines: Iterable<Pick<LetGoLine, 'on' | 'by'>>,
): string =>
  `${[...new Set([...lines].map(letGoWords))].join(' and ')}: nothing to credit`;

/** One live line of a price rule, as it is stored; `waived`: it was let go. */
export interface RentLine {
  readonly lineId: string;
  readonly componentId: string;
  readonly occurrence: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly covers?: BillingCover | null | undefined;
  readonly cents: string;
  readonly waived: boolean;
}
/** The live lines, and then the answer. */
export interface WaivedAsk {
  readonly lines: readonly RentLine[];
  counted?: ReadonlyMap<string, bigint | null>;
}
/**
 * What each waived line of a price rule counts as billed: at most what its OWN
 * days cost now, less what other live lines bill for those days. Down time, a
 * later start or an earlier end inside a waived time is then nobody's to give
 * back, and the days after it cost what they cost. Null where two bills are
 * printed for some of the same days and not for others: nobody can tell how
 * much of the other one is for the waived days.
 */
export function waivedCounts(
  lines: readonly RentLine[],
  owed: OwedThrough,
  /** The time is worked out up to here, and does it go on after that? */
  through: number,
  goesOn: boolean,
  /** The parts of the rule that are billed before their time runs. */
  ahead: ReadonlySet<string> = new Set(),
): ReadonlyMap<string, bigint | null> {
  const counted = new Map<string, bigint | null>();
  // A bill that also corrects earlier ones is stored as covering every day
  // since the start; the days it bills are those it is printed for.
  const spansOf = ({ covers, periodStart, periodEnd }: RentLine): Span[] => {
    const printed: Span = [Date.parse(periodStart), Date.parse(periodEnd)];
    const own = (covers ?? []).map(([s, e]): Span => [
      Date.parse(s),
      Date.parse(e),
    ]);
    return own.length && daysWithin(own, [printed]) ? own : [printed];
  };
  const count = (line: RentLine): bigint | null => {
    const billed = BigInt(line.cents);
    const { componentId, occurrence } = line;
    const kind = periodKind(occurrence);
    // A reading or a fee for no days: no day of it can cost less.
    if (kind !== 'time' && kind !== 'fee') return billed;
    const spans = spansOf(line);
    const running = kind === 'time';
    // Billed ahead, and its time still runs: nothing of it is too much yet.
    if (
      goesOn &&
      (!running || ahead.has(componentId)) &&
      spans.some(([, end]) => end > through)
    )
      return billed;
    const at = (instant: number) =>
      owed(componentId, occurrence, Math.min(instant, through));
    let cost = running ? 0n : at(through);
    if (cost === null) return null;
    for (const [start, end] of running ? spans : []) {
      const [from, to] = [at(start), at(end)];
      if (from === null || to === null) return null;
      cost += to - from;
    }
    for (const other of lines) {
      if (
        other.lineId === line.lineId ||
        other.componentId !== componentId ||
        other.occurrence !== occurrence ||
        (other.waived && !counted.has(other.lineId))
      )
        continue;
      const theirs = spansOf(other);
      if (running && !spansMeet(theirs, spans)) continue;
      const cents = other.waived
        ? counted.get(other.lineId)!
        : BigInt(other.cents);
      if (cents === null || (running && !daysWithin(theirs, spans)))
        return null;
      cost -= cents;
    }
    return cost < 0n ? 0n : cost < billed ? cost : billed;
  };
  for (const line of lines.toSorted(
    (a, b) => Date.parse(a.periodStart) - Date.parse(b.periodStart),
  ))
    if (line.waived) counted.set(line.lineId, count(line));
  return counted;
}
/** Why nothing is drafted where it cannot be told what is left to bill. */
export const WAIVED_UNTOLD =
  'Some of this time was billed on an invoice that was voided and is not to be billed, and another bill is for a part of the same days. What is left to bill cannot be worked out, so nothing is drafted: look at the bills of this record and bill the rest by hand, or press “Bill it again” on the voided invoice.';
