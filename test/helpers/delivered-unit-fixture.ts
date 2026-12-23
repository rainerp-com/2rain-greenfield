/**
 * DELIVER-UNIT-1: the stocked unit of UNIT-STOCK-1 and, on top, two record
 * types an owner makes: a Delivery whose Complete also hands the Visit's unit
 * over, and a Pickup whose Complete also takes it back. Every piece goes
 * through the Customize members; the unit's stock link is that fixture's.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { visitId } from './booking-rule-fixture.js';
import {
  completeOp,
  deliveryId,
  deliveryVisit,
  handOverOp,
  pickupCompleteOp,
  pickupPatches,
  returnStep,
} from './linked-step-fixture.js';
import type { Authored } from './open-item-fixture.js';
import { unitStockDefinition, unitStockRelease } from './unit-stock-fixture.js';

export { completeOp, pickupCompleteOp };

const deliveryPatches = (): CustomizationPatch[] =>
  [
    {
      kind: 'addRecordType',
      label: 'Delivery',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: deliveryId, label: 'Visit', target: visitId },
    {
      kind: 'declareLifecycle',
      entity: deliveryId,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      link: deliveryVisit,
      operation: handOverOp,
    },
  ] as CustomizationPatch[];

/** Both jobs and their steps, on any application with that booking. */
export function withJobs(app: Authored): Authored {
  const result = applyCustomizationPatches(app, [
    ...deliveryPatches(),
    ...pickupPatches(),
    returnStep(),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = result.authored as Authored;
  authored.package = app.package;
  return authored;
}

export const deliveredUnitRelease = (app = unitStockDefinition()) =>
  unitStockRelease(withJobs(app));
