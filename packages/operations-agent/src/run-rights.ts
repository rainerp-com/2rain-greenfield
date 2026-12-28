/**
 * AI-BASE-1: what the AI may do, and the limits a company may set on it.
 *
 * Owner, 28 December 2026: "ai can do whatever it needs to, build ti with all
 * permissions and then fi needed restrcitions can be applied". So no limit is
 * the beginning: every kind of deed is done at once, with or without somebody
 * there. A limit is a row that a person adds; it asks first, or forbids.
 *
 * Fixed code, asked by the host before every deed. The model never sees or
 * sets a limit. It names no record type or trade: ids come from the caller.
 */
import type { ConfirmationClass } from './risk.js';

export interface AiLimit {
  readonly limitId: string;
  /** Which kinds of deed; `all` is every one, also those added later. */
  readonly kinds: readonly ConfirmationClass[] | 'all';
  /** Which record types; `all` is every one. */
  readonly recordTypeIds: readonly string[] | 'all';
  readonly how: 'ask' | 'never';
  readonly when: 'always' | 'nobodyThere';
  /** Only above this amount, in the smallest unit of the currency. */
  readonly above: {
    readonly currency: string;
    readonly amount: bigint;
  } | null;
}

/** One thing the AI is about to do, as the host reads it from the design. */
export interface AiDeed {
  readonly kinds: readonly ConfirmationClass[];
  readonly recordTypeIds: readonly string[];
  /** Whether a person is in the talk now. */
  readonly somebodyThere: boolean;
  /** What it moves; `null` when it moves none or the host cannot tell. */
  readonly amount: {
    readonly currency: string;
    readonly amount: bigint;
  } | null;
}

/** The beginning: the AI may do everything. */
export const NO_LIMITS: readonly AiLimit[] = Object.freeze([]);

export type AiMay =
  | { readonly may: 'do' }
  /** Which limits said so: the card names them, and a person can lift them. */
  | { readonly may: 'ask' | 'never'; readonly limitIds: readonly string[] };

export function aiMay(limits: readonly AiLimit[], deed: AiDeed): AiMay {
  const hit = limits.filter((limit) => holds(limit, deed));
  const never = hit.filter((limit) => limit.how !== 'ask');
  const strongest = never.length > 0 ? never : hit;
  return strongest.length === 0
    ? { may: 'do' }
    : {
        may: never.length > 0 ? 'never' : 'ask',
        limitIds: strongest.map((limit) => limit.limitId),
      };
}

/** Whether a limit is about this deed. In doubt it is: somebody set it. */
function holds(limit: AiLimit, deed: AiDeed): boolean {
  const { kinds, recordTypeIds, above } = limit;
  if (kinds !== 'all' && !deed.kinds.some((kind) => kinds.includes(kind)))
    return false;
  // A deed whose record types are not known may be about any of them.
  if (
    recordTypeIds !== 'all' &&
    deed.recordTypeIds.length > 0 &&
    !deed.recordTypeIds.some((id) => recordTypeIds.includes(id))
  )
    return false;
  if (limit.when === 'nobodyThere' && deed.somebodyThere) return false;
  if (above && deed.amount && deed.amount.currency === above.currency) {
    const { amount } = deed.amount;
    // Money out may be written as a minus: its size counts.
    return (amount < 0n ? -amount : amount) > above.amount;
  }
  return true;
}
