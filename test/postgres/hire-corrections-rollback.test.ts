// postgres-suite: postgres-142 (estimate 425 s)
/**
 * HIRE-CORRECT-1, slice 2, through Customize on a running application: the
 * choice is drafted from the listed roles, approved and made live; a return is
 * put right and the unit is out again; "Roll back the latest change" then takes
 * the buttons off, and the unit still comes back with its stock.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  draftSlotCorrections,
  draftStockedBooking,
} from '../../packages/customization/src/index.js';
import { personFacingRefusal } from '../../packages/runtime/src/refusal-sentences.js';
import { withAgentWorlds, type AgentWorld } from '../agent/agent-world.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('made live through Customize, used, and rolled back while the unit is out: its Return still brings unit and stock back', async () => {
  await withAgentWorlds('hire-corrections-rollback', async (worlds) => {
    const world = await worlds.fresh('corrections-rollback');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const opened = await openCustomizeService({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication: world.compiledApplication,
    });
    try {
      const { service } = opened;
      const live = async (change: unknown) => {
        const drafted = await service.draft(change, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        assert.equal(
          (await service.activate(drafted.patchId)).status,
          'activated',
        );
      };
      await live(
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
      const u = await unitStockWorld(world, admin, {
        role: 'equipment',
        values: {},
      });
      const s = await u.stockedUnit();
      // Out before there is any choice: that hand-over can be put right too.
      const v = await u.confirmedVisit(s.unit);
      const out = await v.handOver();
      const targets = (await service.targets()).bookingSlotCorrections ?? [];
      const [member] = [
        draftSlotCorrections(targets, {
          action: 'allowCorrections',
          slotId: targets[0]!.slotId,
        }),
      ];
      await live(member);
      const { last, correct } = corrector(world, 'custom_visit', 'equipment');
      await wait(1200);
      await v.giveBack(out.revision);
      assert.deepEqual(await u.sides(s), [1, 0]);
      const { returned } = await last(v.visit);
      await correct(v.visit, {
        end: new Date(Date.parse(returned!) - 500).toISOString(),
      });
      await correct(v.visit, { takeBack: true });
      const again = await last(v.visit);
      assert.deepEqual([again.state, await u.sides(s)], ['inUse', [0, 1]]);

      // Another one is taken back while the choice is live, and not out again.
      const s2 = await u.stockedUnit();
      const v2 = await u.confirmedVisit(s2.unit);
      const { bookingId } = await v2.handOver();
      await correct(v2.visit, { takeBack: true });
      assert.deepEqual(await u.sides(s2), [1, 0]);

      assert.equal((await service.rollback()).status, 'rolledBack');
      assert.equal(
        (await service.targets()).bookingSlotCorrections?.[0]?.allowed,
        undefined,
      );
      const back = await v.giveBack(again.revision);
      assert.equal(back.state, 'returned');
      assert.deepEqual(await u.sides(s), [1, 0]);
      // Without the choice nothing tells the second hand-over of the first: it
      // is refused in words, whole, and never counted twice.
      const { revision } = await u.booked(bookingId);
      await assert.rejects(v2.handOver(randomUUID(), revision), (error) => {
        assert.match(
          personFacingRefusal(error)?.sentence ?? '',
          /was handed over on this booking before, and that was taken back\. .* Otherwise book it again; if its hours are not over, cancel this booking first\./u,
        );
        return true;
      });
      assert.deepEqual(
        [(await u.booked(bookingId)).state, await u.sides(s2)],
        ['confirmed', [1, 0]],
      );
    } finally {
      await opened.close();
      await admin.end();
      await (world as AgentWorld & { close(): Promise<void> }).close();
    }
  });
});
