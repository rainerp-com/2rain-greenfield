/**
 * ONE-DOOR-1 (b): the LINKED-STEP-MOVE world where the FIRST record's action
 * needs an approval. Completing a Delivery needs one and also does Send out on
 * its Visit; completing a Pickup needs one and also hands over the unit booked
 * on its Visit. Every piece goes through the Customize members.
 */
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { deliveryId, linkedMoveAuthored } from './linked-move-fixture.js';
import {
  handOverOp,
  pickupId,
  pickupPatches,
  pickupVisit,
} from './linked-step-fixture.js';

export const approveComplete = {
  kind: 'requireApproval',
  entity: deliveryId,
  action: 'Complete',
} as CustomizationPatch;

/** The approval of Complete put on after its step, and before it. */
export const oneDoorPatches = (): CustomizationPatch[] => [
  approveComplete,
  ...pickupPatches(),
  { ...approveComplete, entity: pickupId } as CustomizationPatch,
  {
    kind: 'addLinkedStep',
    entity: pickupId,
    action: 'Complete',
    link: pickupVisit,
    operation: handOverOp,
  } as CustomizationPatch,
];

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release (cached per process). */
export function oneDoorRelease() {
  if (!fixture) {
    const authored = linkedMoveAuthored(oneDoorPatches());
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
