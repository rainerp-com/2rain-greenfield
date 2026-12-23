// postgres-suite: postgres-186 (estimate 230 s)
/**
 * DELIVER-UNIT-1 through Customize on a running application. A step that hands
 * a unit over exists before that unit is stock; then its role begins to move
 * stock. A unit that left before comes back by the step without stock and
 * without an error; the next one moves with it. While one is out, neither the
 * link nor the release before it can be taken back.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { draftLinkedStep } from '../../packages/customization/src/linked-step.js';
import {
  draftSlotStock,
  draftStockedBooking,
} from '../../packages/customization/src/index.js';
import { withAgentWorlds, type AgentWorld } from '../agent/agent-world.js';
import { jobTypes } from '../helpers/delivered-unit-fixture.js';
import { jobsWorld } from '../helpers/delivered-unit-world.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const NS = 'northstar.app';

test('a step meets a role that becomes stock: what left before returns without, the next one moves with it, and going back waits', async () => {
  await withAgentWorlds('delivered-unit-publish', async (worlds) => {
    const world = await worlds.fresh('delivered-publish');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const opened = await openCustomizeService({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication: world.compiledApplication,
    });
    try {
      const { service } = opened;
      const publish = async (change: unknown) => {
        const drafted = await service.draft(change, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        await service.activate(drafted.patchId);
        return drafted.patchId;
      };
      await publish(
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
      // It reads the stock tables of this release, which stay the same.
      const u = await unitStockWorld(world, admin, {
        role: 'equipment',
        values: {},
      });
      const stockTargets = async () =>
        (await service.targets()).bookingSlotStock ?? [];
      const slotId = (await stockTargets()).find((one) => one.linked)!.slotId;
      const [unlink] = draftSlotStock(await stockTargets(), {
        action: 'unlinkStock',
        slotId,
      });
      await publish(unlink);
      await publish({ kind: 'changeSet', patches: jobTypes() });
      // Each step as the form and the assistant draft it, from one list.
      for (const [type, verb] of [
        ['delivery', 'start'],
        ['pickup', 'return'],
      ] as const) {
        const targets = (await service.targets()).linkedSteps ?? [];
        await publish(
          draftLinkedStep(targets, {
            kind: 'addLinkedStep',
            entity: `${NS}:entity.custom_${type}`,
            action: 'Complete',
            link: `${NS}:relation.custom_${type}_visit`,
            operation: `${NS}:operation.custom_visit_equipment_${verb}`,
          }),
        );
      }
      const j = jobsWorld(world, admin);
      const s = await u.stockedUnit();
      const early = await u.confirmedVisit(s.unit);
      const first = await (await j.job('delivery', early.visit)).review();
      assert.equal(first.review.lines[0]!.stock, undefined);
      await (await j.job('delivery', early.visit)).press();
      assert.deepEqual(await u.sides(s), [1, 0], 'no stock is linked yet');

      // The role becomes stock while the step uses it and the unit is out.
      const target = (await stockTargets()).find(
        (one) => one.slotId === slotId,
      )!;
      assert.equal(target.problem, undefined, target.problem);
      const [link] = draftSlotStock(await stockTargets(), {
        action: 'linkStock',
        slotId,
        item: `${NS}:relation.custom_equipment_stock_item`,
        location: `${NS}:relation.custom_equipment_available_at`,
        outLocation: `${NS}:relation.custom_equipment_out_at`,
      });
      await publish(link);
      const pickup = await j.job('pickup', early.visit);
      const back = await pickup.review();
      assert.equal(back.review.lines[0]!.stock, null, 'it promises stock');
      await pickup.confirm(back);
      assert.equal((await u.booked(early.bookingId)).state, 'returned');
      assert.deepEqual(await u.sides(s), [1, 0], 'stock came from nowhere');

      const next = await u.confirmedVisit(s.unit);
      await (await j.job('delivery', next.visit)).press();
      assert.deepEqual(await u.sides(s), [0, 1]);
      const refused = { code: 'CUSTOMIZE_STOCK_UNITS_OUT' };
      await assert.rejects(service.rollback(), refused);
      await (await j.job('pickup', next.visit)).press();
      assert.deepEqual(await u.sides(s), [1, 0]);

      // Back on the release before the link, the same step moves none again.
      await service.rollback();
      const after = await u.confirmedVisit(s.unit);
      await (await j.job('delivery', after.visit)).press();
      assert.equal((await u.booked(after.bookingId)).state, 'inUse');
      assert.deepEqual(await u.sides(s), [1, 0]);
    } finally {
      await opened.close();
      await admin.end();
      await (world as AgentWorld & { close(): Promise<void> }).close();
    }
  });
});
