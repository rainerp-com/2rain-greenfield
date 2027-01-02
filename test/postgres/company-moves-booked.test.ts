// postgres-suite: postgres-519 (estimate 197 s)
/**
 * INTERCO-STOCK-1: a piece that is booked never leaves for another company, and
 * a person reads that before the yes. Free again, it goes.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import { COMPANY as SHOP, NS, withAgentWorlds } from '../agent/agent-world.js';
import { companyMoves, VAN } from '../helpers/company-move-world.js';
import { costedUnitStock } from '../helpers/unit-stock-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

test(
  'a booked piece never leaves for another company',
  { timeout: 600_000 },
  async () =>
    withAgentWorlds('company-moves-booked', async (worlds) => {
      const world = await worlds.fresh(
        'company-moves-booked',
        costedUnitStock().release,
      );
      const pool = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        const u = await unitStockWorld(world, pool);
        const [scope] = (
          await pool.query<{ t: string; e: string }>(
            'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
          )
        ).rows;
        const s = await u.stockedUnit();
        const manager = {
          headers: { cookie: 'northstar-demo-actor=manager' },
        };
        const m = await companyMoves(
          {
            world,
            runtime: world.runtime,
            manager,
            ns: NS + ':',
            pool,
            scope: scope!,
            location: s.from,
            f: { storage: u.storage },
          },
          { scoped: () => assert.fail('no books here'), supplier: '' },
        );
        await m.company(VAN, 'Van', false);
        const one = m.goods(SHOP, VAN, [{ item: u.item, quantity: '1' }]);
        const free = m.said(await m.preview(one));
        const visit = await u.confirmedVisit(s.unit);
        await m.refused(one, /is booked.*Nothing was moved/u);
        // Booked between the review and the yes: the commit asks again.
        const before = await m.everything();
        const late = await m.confirm(one, free);
        assert.equal(late.kind, 'refused');
        assert.match((late as { sentence: string }).sentence, /is booked/u);
        assert.deepEqual(await m.everything(), before);
        assert.deepEqual(await u.sides(s), [1, 0]);
        await visit.press('cancel', {
          bookingId: visit.bookingId,
          bookingRevision: visit.revision,
          reason: null,
        });
        await m.move(one);
        assert.deepEqual(await u.sides(s), [0, 0]);
        assert.equal(await m.onHand(VAN, u.item), 1);
      } finally {
        await pool.end();
        await (world as typeof world & { close(): Promise<void> }).close();
      }
    }),
);
