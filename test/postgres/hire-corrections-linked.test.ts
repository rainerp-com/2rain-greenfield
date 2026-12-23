// postgres-suite: postgres-308 (estimate 150 s)
/**
 * HIRE-CORRECT-1, slice 2, with LINKED-STEP: a hand-over that another record's
 * own action pressed is taken back. Both records say so, and the stage of the
 * one that pressed it stays, for a person to move.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { linkedStepRunsSection } from '../../apps/web/src/surface-runtime.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { slotCorrectionsMember } from '../../packages/customization/src/booking-slot-corrections.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { edgesOver } from '../helpers/booking-edges-world.js';
import { visitId } from '../helpers/booking-rule-fixture.js';
import { manager, visitWorld } from '../helpers/booking-slot-ui-world.js';
import { corrector } from '../helpers/hire-correct-world.js';
import {
  deliveryId,
  linkedStepAuthored,
} from '../helpers/linked-step-fixture.js';

test('a hand-over pressed by another record’s action is taken back: both pages say so, and that record keeps its stage', async () => {
  const authored = linkedStepAuthored([
    slotCorrectionsMember(
      `${NS}:slot.custom_visit_rental`,
      true,
    ) as CustomizationPatch,
  ]);
  const { world, unit } = await visitWorld(
    'hire-corrections-linked',
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored as never,
      customPermissionBindings(authored as never),
    ),
  );
  try {
    const w = edgesOver(world);
    const machine = await unit('U-1');
    const visit = (await world.create('custom_visit', { name: 'Order' }))
      .recordId;
    const press = async (verb: string, args: Record<string, never | string>) =>
      (
        await world.invoke(`custom_visit_rental_${verb}`, {
          recordId: visit,
          expectedRevision: (await world.read('custom_visit', visit)).revision,
          arguments: args,
        })
      ).capabilityResult as { bookingId: string; revision: number };
    const end = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
    const held = await press('hold', {
      resourceId: machine.recordId,
      quantity: '1',
      interval: { kind: 'now', end } as never,
    });
    await press('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision as never,
    });
    const delivery = (
      await world.create('custom_delivery', { name: 'D-1' }, { visit })
    ).recordId;
    const complete = await w.review('custom_delivery', delivery, 'complete');
    await w.confirm('custom_delivery', 'complete', complete);
    const { last, correct } = corrector(world, 'custom_visit', 'rental');
    assert.equal((await last(visit)).state, 'inUse');
    const page = (entityId: string, recordId: string) =>
      world.runtime.entry.run(manager, (view) =>
        linkedStepRunsSection(
          view,
          readCompiledSurfaceManifest(view).surfaces,
          entityId,
          recordId,
          COMPANY,
          {
            queryGateway: world.runtime.queryGateway,
            operationGateway: world.runtime.operationGateway,
          } as never,
        ),
      );
    assert.match(await page(visitId, visit), /Handed over by .*D-1\./u);
    assert.doesNotMatch(await page(deliveryId, delivery), /taken back/u);
    await correct(visit, { takeBack: true });
    assert.match(
      await page(visitId, visit),
      /from Delivery D-1\. That was taken back at .*: it never happened\./u,
    );
    assert.match(
      await page(deliveryId, delivery),
      /The hand-over this recorded was taken back at .*: it never happened\. The stage of this record did not go back with it; move it yourself/u,
    );
    const { values } = await world.read('custom_delivery', delivery);
    assert.ok(JSON.stringify(values).includes('completed'));
  } finally {
    await world.close().catch(() => undefined);
  }
});
