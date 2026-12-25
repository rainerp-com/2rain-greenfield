/**
 * DELIVER-UNIT-1: the stocked unit of UNIT-STOCK-1 and, on top, two record
 * types an owner makes: a Delivery whose Complete also hands the Visit's unit
 * over, and a Pickup whose Complete also takes it back. Every piece goes
 * through the Customize members; the unit's stock link is that fixture's.
 */
import assert from 'node:assert/strict';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftResourceBlock,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import { bookingRuleDrafts, visitId } from './booking-rule-fixture.js';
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

/**
 * A Dispatch, on a Visit whose lines also take stock: its Complete hands the
 * unit over, prepares the slip of those lines and takes it, all in one press.
 */
export const dispatchId = 'northstar.app:entity.custom_dispatch';
const dispatchVisit = 'northstar.app:relation.custom_dispatch_visit';
export const dispatchCompleteOp =
  'northstar.app:operation.custom_dispatch_action_complete';
const MAKE_SLIP = 'northstar.app:operation.custom_visit_lines_stock_draft_take';
const TAKE_SLIP = 'northstar.app:operation.custom_visit_lines_stock_slip_take';
const dispatchPatches = (): CustomizationPatch[] =>
  [
    {
      kind: 'addRecordType',
      label: 'Dispatch',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: dispatchId, label: 'Visit', target: visitId },
    {
      kind: 'declareLifecycle',
      entity: dispatchId,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    ...[
      { operation: handOverOp },
      { operation: MAKE_SLIP },
      { operation: TAKE_SLIP, madeBy: MAKE_SLIP },
    ].map((step) => ({
      kind: 'addLinkedStep',
      entity: dispatchId,
      action: 'Complete',
      link: dispatchVisit,
      ...step,
    })),
  ] as CustomizationPatch[];

/** A Round, whose Complete hands over the units of two Visits. */
export const roundId = 'northstar.app:entity.custom_round';
export const roundCompleteOp =
  'northstar.app:operation.custom_round_action_complete';
const roundPatches = (): CustomizationPatch[] =>
  [
    {
      kind: 'addRecordType',
      label: 'Round',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    ...['First', 'Second'].map((label) => ({
      kind: 'addLink',
      entity: roundId,
      label,
      target: visitId,
    })),
    {
      kind: 'declareLifecycle',
      entity: roundId,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    ...['first', 'second'].map((link) => ({
      kind: 'addLinkedStep',
      entity: roundId,
      action: 'Complete',
      link: `northstar.app:relation.custom_round_${link}`,
      operation: handOverOp,
    })),
  ] as CustomizationPatch[];

/** Both job types without their steps. */
export const jobTypes = (): CustomizationPatch[] => [
  ...deliveryPatches().slice(0, -1),
  ...pickupPatches(),
];

/** Both jobs and their steps, on any application with that booking. */
export function withJobs(app: Authored, dispatch = false): Authored {
  const result = applyCustomizationPatches(app, [
    ...deliveryPatches(),
    ...pickupPatches(),
    returnStep(),
    ...(dispatch ? [...dispatchPatches(), ...roundPatches()] : []),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = result.authored as Authored;
  authored.package = app.package;
  if (!dispatch) return authored;
  // A unit that is down cannot be booked.
  const blocked = applyCustomizationPatches(authored, [
    draftResourceBlock(
      bookingRuleTargets(normalizeApplicationPackage(authored) as never),
      bookingRuleDrafts.RB01,
    ) as CustomizationPatch,
  ]);
  assert.equal(blocked.status, 'applied', JSON.stringify(blocked));
  const whole = blocked.authored as Authored;
  whole.package = app.package;
  assert.ok(
    (whole.operations as Authored[]).some((op) => op.booking?.resourceBlocks),
  );
  return whole;
}

/** The first test release: the Visit also takes parts on its own lines, and
 * books a spare that is no stock. */
export const deliveredUnitAuthored = () =>
  withJobs(unitStockDefinition(true, true, true), true);
export const deliveredUnitRelease = () =>
  unitStockRelease(deliveredUnitAuthored());
