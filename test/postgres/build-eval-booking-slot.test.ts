// postgres-suite: postgres-53 (estimate 200 s)
/**
 * BOOKING-SLOT-1 (§8, E1): the drafted change set goes through the in-app
 * Customize path (draft -> a person approves -> a person activates), and a
 * served Hold reaches Booking. Two businesses: rental (BS01) and handyman
 * (BS05, two roles on one resource type).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import { runBuildCase } from '../agent/build-eval.js';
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
  BS05: {
    kind: 'changeSet',
    patches: [
      resource('van'),
      resource('installer'),
      role('service_visit', 'van', 'van', 'Van'),
      role('service_visit', 'installer', 'installer_1', 'Installer 1'),
      role('service_visit', 'installer', 'installer_2', 'Installer 2'),
    ],
  },
};

test('drafted booking roles hold named units through the released commands', async (t) => {
  await withAgentWorlds('slot-customize', async (worlds) => {
    for (const [id, input] of Object.entries(drafts))
      await t.test(id, async () => {
        const world = await worlds.fresh(id);
        try {
          const result = await runBuildCase(world, byId(id), {
            log: () => {},
            provider: () => scriptedDrafter([draft(input)]),
          });
          assert.ok(result.e2e && result.behaviour, JSON.stringify(result));
        } finally {
          await world.close();
        }
      });

    await t.test(
      'drafted slot change set stays a draft until a person publishes it',
      async () => {
        const world = await worlds.fresh('slot-draft');
        const opened = await openCustomizeService({
          databaseUrl: world.databaseUrl,
          compiledApplication: world.compiledApplication,
          tenantSlug: world.tenantSlug,
          draftingProvider: () =>
            Promise.resolve(scriptedDrafter([draft(drafts.BS01)])),
        });
        const holds = () =>
          world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              parsePinnedOperationCatalog(
                view.projections.operation.payload,
              ).filter(
                (op) =>
                  op.operationId ===
                  `${NS}:operation.custom_rental_order_equipment_hold`,
              ).length,
          );
        try {
          for (const change of byId('BS01').base ?? []) {
            const base = await opened.service.draft(
              change as never,
              'declarativeEditor',
            );
            assert.equal(base.status, 'drafted');
            await opened.service.approve((base as { patchId: string }).patchId);
            await opened.service.activate(
              (base as { patchId: string }).patchId,
            );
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
        } finally {
          await opened.close?.();
          await world.close();
        }
      },
    );
  });
});
