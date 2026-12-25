// postgres-suite: postgres-372 (estimate 271 s)
/**
 * BOOKING-SLOT-1 (§8, E1): the drafted BS01 change set goes through the
 * in-app Customize path (draft -> a person approves -> a person activates)
 * and stays unpublished until activated; then a served Hold reaches Booking.
 * BS05 (handyman, two roles on one type) is scored by the eval harness
 * (`runBuildCase`); its member output is in test/unit/customization-booking-slot.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { NS, byId, draft } from '../helpers/build-eval-suite.js';

const ent = (local: string) => `${NS}:entity.custom_${local}`;
const resource = (local: string) => ({
  kind: 'declareBookableResource',
  bookableResource: { action: 'declare', entityId: ent(local) },
});
const role = (
  owner: string,
  local: string,
  key: string,
  roleLabel: string,
) => ({
  kind: 'declareBookingSlot',
  bookingSlot: {
    action: 'declare',
    ownerEntityId: ent(owner),
    resourceEntityId: ent(local),
    role: key,
    roleLabel,
  },
});
const drafts = {
  BS01: {
    kind: 'changeSet',
    patches: [
      resource('equipment'),
      role('rental_order', 'equipment', 'equipment', 'Equipment'),
    ],
  },
};

test('drafted slot change set stays a draft until a person publishes it', async () => {
  await withAgentWorlds('slot-customize', async (worlds) => {
    const world = await worlds.fresh('slot-draft');
    const opened = await openCustomizeService({
      databaseUrl: world.databaseUrl,
      compiledApplication: world.compiledApplication,
      tenantSlug: world.tenantSlug,
      draftingProvider: () =>
        Promise.resolve(scriptedDrafter([draft(drafts.BS01)])),
    });
    const holdId = `${NS}:operation.custom_rental_order_equipment_hold`;
    const holds = () =>
      world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).filter((op) => op.operationId === holdId).length,
      );
    try {
      for (const change of byId('BS01').base ?? []) {
        const base = await opened.service.draft(
          change as never,
          'declarativeEditor',
        );
        assert.equal(base.status, 'drafted');
        await opened.service.approve((base as { patchId: string }).patchId);
        await opened.service.activate((base as { patchId: string }).patchId);
      }
      const drafted = await opened.service.draftFromRequest(
        byId('BS01').request,
      );
      assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
      const patchId = (drafted as { patchId: string }).patchId;
      assert.equal(await holds(), 0, 'a drafted role was published');
      await opened.service.approve(patchId);
      assert.equal(await holds(), 0, 'an approved role was published');
      const activation = await opened.service.activate(patchId);
      assert.equal(activation.status, 'activated');
      assert.equal(await holds(), 1);
      // The published role holds a named unit through the released command.
      const unit = await world.create('custom_equipment', { name: 'U-7' });
      const order = await world.create('custom_rental_order', { name: 'A' });
      const held = await world.invoke('custom_rental_order_equipment_hold', {
        recordId: order.recordId,
        expectedRevision: order.revision,
        arguments: {
          resourceId: unit.recordId,
          quantity: '1',
          interval: {
            kind: 'time',
            start: '2031-03-06T09:00',
            end: '2031-03-06T10:00',
          },
        },
      });
      assert.equal((held.capabilityResult as { state: string }).state, 'hold');
    } finally {
      await opened.close?.();
      await world.close();
    }
  });
});
