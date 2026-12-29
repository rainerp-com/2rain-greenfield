/**
 * COUNT-ORDER-1 in a company on its own records: counts posted as the page posts
 * them, over the arrivals, jobs and made goods of made-cost-world.ts.
 */
import type { Pool } from 'pg';

import { countBooks } from './count-books-world.js';
import { countOrder } from './count-order-world.js';
import type { MadeCostWorld } from './made-cost-world.js';
import { ns } from './part-for-record-designs.js';

export async function countOwn(
  w: MadeCostWorld,
  pool: Pool,
): Promise<{
  readonly c: Awaited<ReturnType<typeof countBooks>>;
  readonly o: ReturnType<typeof countOrder>;
}> {
  const c = await countBooks(
    { ...w, pool, ns, location: w.main } as never,
    {
      scoped: w.scoped,
      agrees: w.nothingApart,
      account: (
        _: unknown,
        _id: string,
        code: string,
        role: string,
      ): Promise<void> => w.account(code, role, 'Stock differences'),
    } as never,
  );
  await c.account();
  return { c, o: countOrder(pool, w.storage, c, w.main) };
}
