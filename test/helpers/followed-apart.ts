import { mock } from 'node:test';

import type pg from 'pg';

import { companyMoveFollowed } from '../../packages/postgres-provider/src/company-move-followed.js';
import { BATCHES, followedWorld, PIECES } from './followed-world.js';
import { seatStaffAccount } from './stock-tracking-owner.js';

/**
 * PARTS-2, MOVES: each own company follows an item in its own way, by the rows
 * the owner's seat writes. No part has a width yet, so two made-up ones do.
 */
export async function followedApart(
  pool: pg.Pool,
  scope: Readonly<{ tenantId: string; environmentId: string }>,
  /** Those that can follow an item by themselves; every other only counts. */
  companies: readonly string[],
) {
  const seat = await seatStaffAccount(pool, scope, 'staff-owner');
  const world = followedWorld(pool, scope, seat);
  await world.declare();
  for (const company of companies)
    for (const part of [BATCHES, PIECES]) await world.company(company, part);
  // As the go-live does: from here on the rows answer, and no box of an item.
  await world.carry();
  return {
    /** From now on this company follows the item so; before that, and for ever
     * where it says nothing, it only counts it. */
    async follows(company: string, item: string, how: 'batch' | 'number') {
      const part = how === 'batch' ? BATCHES : PIECES;
      await world.begin(company, part, item);
    },
    /** From now on it only counts it again. */
    ends: (company: string, item: string, how: 'batch' | 'number') =>
      world.end(company, how === 'batch' ? BATCHES : PIECES, item),
    /** While `check` runs, a move does not ask: only the posting knows it. */
    async unasked<T>(check: () => Promise<T>): Promise<T> {
      const none = mock.method(companyMoveFollowed, 'of', () =>
        Promise.resolve(null),
      );
      try {
        return await check();
      } finally {
        none.mock.restore();
      }
    },
  };
}
