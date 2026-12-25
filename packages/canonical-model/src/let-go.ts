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

/**
 * What of an amount that is billed too much falls on lines that were let go,
 * taken from the newest line back, as a credit for it would be. `lines` come
 * oldest first, each with what it still bills.
 */
export function overOnLetGo(
  over: bigint,
  lines: readonly { readonly cents: bigint; readonly letGo: boolean }[],
): bigint {
  let left = over > 0n ? over : 0n;
  let free = 0n;
  for (const { cents, letGo } of lines.toReversed()) {
    const part = cents < left ? cents : left;
    if (part <= 0n) continue;
    left -= part;
    if (letGo) free += part;
  }
  return free;
}
