// postgres-suite: postgres-289 (estimate 150 s)
/**
 * UNIT-STOCK-2 through Customize on a running application: the booking that
 * moves stock is drafted, approved and activated, and one unit goes out and
 * comes back with its stock. Removing what its role moves is refused in words,
 * before approval and again before it goes live, while the unit is out.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  draftSlotStock,
  draftStockedBooking,
} from '../../packages/customization/src/index.js';
import { withAgentWorlds, type AgentWorld } from '../agent/agent-world.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

test('a booking that moves stock goes live through Customize; the change that would strand a unit waits for it, in words', async () => {
  await withAgentWorlds('unit-stock-publish', async (worlds) => {
    const world = await worlds.fresh('unit-publish');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const opened = await openCustomizeService({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication: world.compiledApplication,
    });
    try {
      const { service } = opened;
      const draft = async (change: unknown) => {
        const drafted = await service.draft(change, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        return drafted.patchId;
      };
      const design = await draft(
        draftStockedBooking(
          JSON.parse(
            readFileSync('apps/web/release/app.authored.json', 'utf8'),
          ),
          'Visit',
          {
            record: 'Equipment',
            itemLink: 'Stock item',
            homeLink: 'Available at',
            outLink: 'Out at',
          },
        ),
      );
      await service.approve(design);
      await service.activate(design);

      const u = await unitStockWorld(world, admin, {
        role: 'equipment',
        values: {},
      });
      const s = await u.stockedUnit();
      const v = await u.confirmedVisit(s.unit);

      // Approved while the unit is in; then the unit goes out.
      const targets = (await service.targets()).bookingSlotStock ?? [];
      const slotId = targets.find((target) => target.linked)!.slotId;
      const [member] = draftSlotStock(targets, {
        action: 'unlinkStock',
        slotId,
      });
      const removal = await draft(member);
      await service.approve(removal);
      const out = await v.handOver();
      assert.deepEqual(await u.sides(s), [0, 1]);
      const refused = {
        code: 'CUSTOMIZE_STOCK_UNITS_OUT',
        message:
          '1 record is handed over now, and this change removes or changes the stock it moves when returned, so it could not come back into stock. Press Return on its booking, then publish this change again.',
      };
      await assert.rejects(service.approve(removal), refused);
      // Going back to the release before the link is refused the same way.
      await assert.rejects(service.rollback(), refused);
      await assert.rejects(service.activate(removal), refused);

      // The way out it names: take the unit back, then the change goes live,
      // and the next hand-over moves no stock.
      await v.giveBack(out.revision);
      assert.deepEqual(await u.sides(s), [1, 0]);
      await service.approve(removal);
      await service.activate(removal);
      const after = await u.confirmedVisit(s.unit);
      await after.handOver();
      assert.deepEqual(await u.sides(s), [1, 0]);
    } finally {
      await opened.close();
      await admin.end();
      await (world as AgentWorld & { close(): Promise<void> }).close();
    }
  });
});
