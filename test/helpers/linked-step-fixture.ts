/**
 * LINKED-STEP S1: the Visit -> Equipment booking release (booking-rule
 * fixture) plus a tracked role "Rental unit" on Visit, a company-owned
 * "Delivery" record type linked to its Visit, a Delivery lifecycle Open ->
 * Completed ("Complete"), and the linked step: completing a Delivery also does
 * Hand over on the Visit's rental booking. Every piece goes through the
 * Customize members.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  visitId,
} from './booking-rule-fixture.js';

type Row = Record<string, unknown>;
const id = (local: string) => `northstar.app:${local}`;
export const deliveryId = id('entity.custom_delivery');
export const deliveryVisit = id('relation.custom_delivery_visit');
export const completeOp = id('operation.custom_delivery_action_complete');
export const handOverOp = id('operation.custom_visit_rental_start');
export const linkedStepId = id('linkedstep.custom_delivery_complete');

export function linkedStepBase(): Row {
  return JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
}

/** The chain before the step, and the step itself. */
export function linkedStepChain(base: Row = linkedStepBase()): {
  readonly before: CustomizationPatch[];
  readonly step: CustomizationPatch;
} {
  const chain = bookingRuleChain(base);
  const applied = applyCustomizationPatches(base, chain);
  assert.equal(applied.status, 'applied');
  const a = applied.authored as never;
  const slot = draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visitId,
        resourceEntityId: equipmentId,
        role: 'rental',
        roleLabel: 'Rental unit',
        fulfilment: 'tracked',
        maxBackdateDays: 1,
      },
    },
    [chain.at(-2)],
  );
  const before = [
    ...chain,
    slot,
    {
      kind: 'addRecordType',
      label: 'Delivery',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    {
      kind: 'addLink',
      entity: deliveryId,
      label: 'Visit',
      target: visitId,
    },
    {
      kind: 'declareLifecycle',
      entity: deliveryId,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
  ] as CustomizationPatch[];
  const step = {
    kind: 'addLinkedStep',
    entity: deliveryId,
    action: 'Complete',
    link: deliveryVisit,
    operation: handOverOp,
  } as CustomizationPatch;
  return { before, step };
}

export function linkedStepAuthored(
  extra: readonly CustomizationPatch[] = [],
): Row {
  const base = linkedStepBase();
  const { before, step } = linkedStepChain(base);
  const result = applyCustomizationPatches(base, [...before, step, ...extra]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  const authored = result.authored;
  authored.package = base.package;
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with the step (cached per process). */
export function linkedStepRelease() {
  if (!fixture) {
    const authored = linkedStepAuthored();
    fixture = nextPlatformRelease(
      JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
