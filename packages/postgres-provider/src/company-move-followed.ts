import type { Pool } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { itemFollowed, type FollowedMode } from './item-followed.js';
import { moduleRead } from './stock-numbers-read.js';

/** How the company the goods leave follows an item, and the one they come to. */
export interface FollowedHere {
  readonly from: FollowedMode;
  readonly to: FollowedMode;
}
export type FollowedInBoth = ReadonlyMap<string, FollowedHere>;

/**
 * PARTS-2, MOVES: THE one place a move between two companies learns how each of
 * them follows an item (`item-followed.ts`). Until a company of the customer
 * says that for itself, all follow an item alike, and nothing more is asked.
 */
export const companyMoveFollowed = {
  /** Whether any company of the customer follows an item in its own way. */
  anyApart: (pool: Pool, view: RequestRuntimeView): Promise<boolean> =>
    moduleRead(
      pool,
      view,
      async (client) =>
        (
          await client.query<{ own: boolean }>(
            'SELECT north_star_internal.stock_followed_by_company() AS own',
          )
        ).rows[0]!.own,
    ),
  /** Each item as each of the two follows it now; null: all alike. */
  async of(
    pool: Pool,
    view: RequestRuntimeView,
    storage: () => Promise<StorageTargetPayloadV1>,
    pair: { readonly from: string; readonly to: string },
    items: readonly string[],
  ): Promise<FollowedInBoth | null> {
    if (!(await companyMoveFollowed.anyApart(pool, view))) return null;
    const target = await storage();
    return moduleRead(pool, view, async (client) => {
      const from = await itemFollowed(client, target, pair.from, items);
      const to = await itemFollowed(client, target, pair.to, items);
      return new Map(
        items.map((item) => [
          item,
          { from: from(item).mode, to: to(item).mode },
        ]),
      );
    });
  },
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
