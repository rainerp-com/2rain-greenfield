/**
 * BANK-RULES-1: one amount split over parts, in whole cents. Fixed code: it
 * knows amounts, shares and what is left, and nothing of what they are booked
 * on. The parts always come to the amount, or there is no answer.
 */

/** A share or a rate in percent, as it is typed: "80", "6.25". At most six
 * decimals, so that no figure is ever a rounded one. */
export const PERCENT = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,6})?$/u;

export type HowMuch =
  /** Whole cents, without a sign. */
  | { readonly kind: 'amount'; readonly cents: bigint }
  /** Of the whole amount. */
  | { readonly kind: 'share'; readonly percent: string }
  /** Of a figure that stands elsewhere (what is still owed), and of a year's
   * percent only so many-th part: 12 for a month. */
  | {
      readonly kind: 'rate';
      readonly percent: string;
      readonly of: bigint;
      readonly over: number;
    }
  /** What the others leave: the last part, and only that one. */
  | { readonly kind: 'rest' };

export type SplitProblem =
  /** The last part does not take what is left, or another one does. */
  | { readonly why: 'noRest' }
  /** A part comes to nothing. */
  | { readonly why: 'nothing'; readonly part: number }
  /** The parts before the last take all of it, or more. */
  | { readonly why: 'tooMuch' }
  | { readonly why: 'notAPercent'; readonly part: number };

const SCALE = 6;
/** A percent as a whole number of millionths of a percent. */
function millionths(percent: string): bigint | null {
  if (!PERCENT.test(percent)) return null;
  const [whole = '0', part = ''] = percent.split('.');
  return BigInt(whole + part.padEnd(SCALE, '0'));
}
/** Half goes to the even cent; both are above nothing. */
function halfEven(top: bigint, bottom: bigint): bigint {
  const whole = top / bottom;
  const twice = (top % bottom) * 2n;
  return twice > bottom || (twice === bottom && whole % 2n === 1n)
    ? whole + 1n
    : whole;
}

/**
 * The parts of `amount`, whole cents with its sign; each part has that sign too.
 * A share is of the whole amount, not of what the parts before it left.
 */
export function splitParts(
  amount: bigint,
  parts: readonly HowMuch[],
): { readonly parts: readonly bigint[] } | { readonly problem: SplitProblem } {
  const problem = (one: SplitProblem) => ({ problem: one });
  if (
    parts.at(-1)?.kind !== 'rest' ||
    parts.slice(0, -1).some(({ kind }) => kind === 'rest')
  )
    return problem({ why: 'noRest' });
  const [sign, size] = amount < 0n ? [-1n, -amount] : [1n, amount];
  const hundred = 100n * 10n ** BigInt(SCALE);
  const taken: bigint[] = [];
  let left = size;
  for (const [at, one] of parts.entries()) {
    let cents = left;
    if (one.kind === 'amount') cents = one.cents;
    if (one.kind === 'share' || one.kind === 'rate') {
      const percent = millionths(one.percent);
      if (percent === null) return problem({ why: 'notAPercent', part: at });
      cents =
        one.kind === 'share'
          ? halfEven(size * percent, hundred)
          : one.of <= 0n
            ? 0n
            : halfEven(one.of * percent, hundred * BigInt(one.over));
    }
    if (one.kind === 'rest' && left <= 0n) return problem({ why: 'tooMuch' });
    if (cents <= 0n) return problem({ why: 'nothing', part: at });
    left -= cents;
    taken.push(sign * cents);
  }
  return { parts: taken };
}
