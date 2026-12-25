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
 * back, and the days after it cost what they cost. Null where it cannot be
 * told: no amount may be named then.
 */
export function waivedCounts(
  lines: readonly RentLine[],
  owed: OwedThrough,
  /** The time is worked out up to here, and does it go on after that? */
  through: number,
  goesOn: boolean,
): ReadonlyMap<string, bigint | null> {
  const counted = new Map<string, bigint | null>();
  const spansOf = ({ covers, periodStart, periodEnd }: RentLine): Span[] =>
    covers?.length
      ? covers.map(([s, e]) => [Date.parse(s), Date.parse(e)] as const)
      : [[Date.parse(periodStart), Date.parse(periodEnd)]];
  const count = (line: RentLine): bigint | null => {
    const billed = BigInt(line.cents);
    const spans = spansOf(line);
    // Billed ahead, and its time still runs: nothing of it is too much yet.
    if (goesOn && spans.some(([, end]) => end > through)) return billed;
    const { componentId, occurrence } = line;
    const running = periodKind(occurrence) === 'time';
    const at = (instant: number) =>
      owed(componentId, occurrence, Math.min(instant, through));
    let cost = 0n;
    for (const [start, end] of running
      ? spans
      : [[-Infinity, through] as const]) {
      const [from, to] = [start === -Infinity ? 0n : at(start), at(end)];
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
      // It bills other days too: nobody can say how much of it is for these.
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
/** Said in place of any amount where the days cannot be priced any more. */
export const WAIVED_UNTOLD =
  'Some of this time was billed on an invoice that was voided and is not to be billed. What those days cost now cannot be worked out, so no amount is named: look at the bills of this record by hand.';
