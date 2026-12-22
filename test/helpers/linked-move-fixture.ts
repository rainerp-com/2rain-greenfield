/**
 * LINKED-STEP-MOVE slice 1a: the LINKED-STEP S1 world (Visit with its rental
 * role, a company-owned Delivery linked to its Visit, Delivery Open ->
 * Completed "Complete") plus a Visit lifecycle Reserved -> Out ("Send out"),
 * Out -> Returned ("Return order"), a "Driver note" on Visit and a rule bound
 * to Send out that needs it. The step: completing a Delivery also does Send
 * out on the Visit it links to. Every piece goes through the Customize
 * members.
 */
import assert from 'node:assert/strict';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { visitId } from './booking-rule-fixture.js';
import {
  deliveryId,
  deliveryVisit,
  linkedStepBase,
  linkedStepChain,
} from './linked-step-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const v = 'v6';
const id = (local: string) => `northstar.app:${local}`;
export const sendOutOp = id('operation.custom_visit_action_send_out');
export const returnOrderOp = id('operation.custom_visit_action_return_order');
export const moveStepId = id('linkedstep.custom_delivery_complete.move');
export const driverNote = id('field.custom_visit_driver_note');
export const sendOutRule = id('rule.custom_visit_send_out_note');
export const sendOutMessage = 'A driver note is needed to send out.';
export { deliveryId, deliveryVisit, visitId };
/** LINKED-STEP-MOVE-2: Send out runs only with its own approval. */
export const approveSendOut = {
  kind: 'requireApproval',
  entity: visitId,
  action: 'Send out',
} as CustomizationPatch;

/** The patches before the step, and the step itself. */
export function linkedMoveChain(base: Row = linkedStepBase()): {
  readonly before: CustomizationPatch[];
  readonly step: CustomizationPatch;
} {
  const { before } = linkedStepChain(base);
  return {
    before: [
      ...before,
      {
        kind: 'addField',
        entity: visitId,
        field: { label: 'Driver note', type: 'text' },
      },
      {
        kind: 'declareLifecycle',
        entity: visitId,
        initial: 'Reserved',
        states: [
          { label: 'Reserved' },
          { label: 'Out' },
          { label: 'Returned', role: 'success' },
        ],
        transitions: [
          { from: 'Reserved', to: 'Out', label: 'Send out' },
          { from: 'Out', to: 'Returned', label: 'Return order' },
        ],
      },
      {
        kind: 'addValidation',
        rule: {
          kind: 'validationRule',
          schemaVersion: v,
          ruleId: sendOutRule,
          targetId: visitId,
          boundOperationIds: [sendOutOp],
          trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
          absence: { kind: 'validationThreeValued', schemaVersion: v },
          effect: 'refuse',
          existingRecords: 'grandfather',
          message: sendOutMessage,
          fieldAnchors: [driverNote],
          predicate: {
            schemaVersion: v,
            kind: 'required',
            operand: {
              schemaVersion: v,
              kind: 'field',
              fieldId: driverNote,
              select: 'value',
            },
          },
        },
      },
    ] as CustomizationPatch[],
    step: {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      link: deliveryVisit,
      operation: sendOutOp,
    } as CustomizationPatch,
  };
}

export function linkedMoveAuthored(
  extra: readonly CustomizationPatch[] = [],
): Row {
  const base = linkedStepBase();
  const { before, step } = linkedMoveChain(base);
  const result = applyCustomizationPatches(base, [...before, step, ...extra]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  const authored = result.authored;
  authored.package = base.package;
  return authored;
}

let approvedFixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The same release where Send out needs its own approval. */
export function linkedMoveApprovalRelease() {
  if (!approvedFixture) {
    const authored = linkedMoveAuthored([approveSendOut]);
    approvedFixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return approvedFixture;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with the move step (cached per process). */
export function linkedMoveRelease() {
  if (!fixture) {
    const authored = linkedMoveAuthored();
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
