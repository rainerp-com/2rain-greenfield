import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

/** How a company follows an item: not (it is only counted), by batch, by piece. */
export type Followed = 'none' | 'batch' | 'number';
export interface FollowedHere {
  readonly from: Followed;
  readonly to: Followed;
}
export type FollowedInBoth = ReadonlyMap<string, FollowedHere>;

/**
 * PARTS-2, MOVES: THE one place a move between two companies learns how each of
 * them follows an item. Until a company answers that for itself (PARTS-2,
 * FOLLOWED: `itemFollowed`), the field of the item answers it, and one field is
 * the same for every company: so nothing is ever followed apart, and nothing is
 * read to know it. FOLLOWED writes these two bodies and nothing else here.
 */
export const companyMoveFollowed: {
  /** Whether any item at all is followed in two ways. */
  anyApart(view: RequestRuntimeView): Promise<boolean>;
  /** Each item as each of the two follows it today; null: all alike. */
  of(
    view: RequestRuntimeView,
    pair: { readonly from: string; readonly to: string },
    items: readonly string[],
  ): Promise<FollowedInBoth | null>;
} = {
  anyApart: () => Promise.resolve(false),
  of: () => Promise.resolve(null),
};

/**
 * The two numbers of a line, each as its own company follows the item. Where
 * both do it alike the goods keep the number they have, and what is missing or
 * too much is the posting's to refuse, as ever.
 */
export function numbersOf(
  typed: {
    readonly number?: string | undefined;
    readonly arrives?: string | undefined;
  },
  how: FollowedHere | undefined,
):
  | { readonly number: string | null; readonly arrives?: string | null }
  | {
      readonly wrong: 'needed' | 'none' | 'alike';
      readonly side: 'from' | 'to';
    } {
  const number = canonicalStockTrackingNumber(typed.number ?? '') || null;
  const arrives = canonicalStockTrackingNumber(typed.arrives ?? '') || null;
  if (!how || how.from === how.to)
    return arrives !== null && arrives !== number
      ? { wrong: 'alike', side: 'to' }
      : { number };
  for (const [side, said] of [
    ['from', number],
    ['to', arrives],
  ] as const)
    if ((how[side] === 'none') !== (said === null))
      return { wrong: said === null ? 'needed' : 'none', side };
  return arrives === number ? { number } : { number, arrives };
}
