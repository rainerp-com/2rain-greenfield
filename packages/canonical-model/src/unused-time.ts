/**
 * CREDIT-AHEAD-1: what a credit note gives back of time billed in advance and
 * not used. Pure arithmetic, the same for the page, the press and the check
 * under its locks. Amounts are cents. How much is billed too much is the
 * billing calculation's own answer (`over`); here it is only laid onto the
 * invoice lines that billed it.
 */

/** One issued invoice line of the record, as it was billed. */
export interface AheadLine {
  readonly lineId: string;
  readonly documentId: string;
  readonly componentId: string;
  readonly occurrence: string;
  readonly periodStart: string;
  readonly cents: bigint;
  /** What issued credits of the button took back: `over` counts them. */
  readonly ownCredits: bigint;
  /** What other issued credits took back: nobody said what they were for. */
  readonly otherCredits: bigint;
}
export interface OverOfOccurrence {
  readonly componentId: string;
  readonly occurrence: string;
  readonly cents: bigint;
}
export interface UnusedTimeCredit {
  readonly lineId: string;
  readonly documentId: string;
  readonly componentId: string;
  readonly cents: bigint;
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const above0 = (value: bigint) => (value > 0n ? value : 0n);

/**
 * Per charge, what is billed too much less what other credits gave already,
 * from the newest line back, never more than a line has left. A credit by hand
 * counts whole: what it gave above the excess of its own charge lowers what the
 * other charges still give back, for nobody gives the same time back twice.
 */
export function unusedTimeCredits(
  over: readonly OverOfOccurrence[],
  lines: readonly AheadLine[],
): {
  readonly credits: readonly UnusedTimeCredit[];
  /** What other credits gave on these charges' lines, whole. */
  readonly given: bigint;
  /** What of it was more than its own charge was billed too much. */
  readonly beyond: bigint;
} {
  const charges = over.map((one) => {
    const billed = lines
      .filter(
        (line) =>
          line.componentId === one.componentId &&
          line.occurrence === one.occurrence,
      )
      .sort(
        (a, b) =>
          Date.parse(b.periodStart) - Date.parse(a.periodStart) ||
          (a.lineId < b.lineId ? 1 : -1),
      );
    const given = billed.reduce((sum, line) => sum + line.otherCredits, 0n);
    return {
      billed,
      given,
      due: above0(one.cents - given),
      beyond: above0(given - above0(one.cents)),
    };
  });
  const total = (of: 'given' | 'beyond') =>
    charges.reduce((sum, charge) => sum + charge[of], 0n);
  let rest = total('beyond');
  const credits = charges.flatMap(({ billed, due }) => {
    const settled = min(rest, due);
    rest -= settled;
    let left = due - settled;
    return billed.flatMap((line) => {
      const cents = min(
        left,
        above0(line.cents - line.ownCredits - line.otherCredits),
      );
      left -= cents;
      return cents > 0n
        ? [
            {
              lineId: line.lineId,
              documentId: line.documentId,
              componentId: line.componentId,
              cents,
            },
          ]
        : [];
    });
  });
  return { credits, given: total('given'), beyond: total('beyond') };
}
