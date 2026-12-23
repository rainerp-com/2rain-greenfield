/**
 * STEPS-1 (b), (d): the LINKED-STEP-MOVE world with a Job (Waiting -> Started
 * "Start", Started -> Waiting "Pause", its rule needs a crew) and four record
 * types whose Complete does a list:
 *   Delivery  1. Hand over the unit on the Visit, 2. Send out the Visit, 3. Start the Job
 *   Pickup    1. Start the Job, 2. Send out the Visit (the opposite order)
 *   Check     1. Start the Job, if it can, 2. Send out the Visit
 *   Permit    as Pickup, after an approval of Complete
 * Every piece goes through the Customize members.
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { visitId } from './booking-rule-fixture.js';
import { linkedMoveChain, sendOutOp } from './linked-move-fixture.js';
import {
  deliveryId,
  deliveryVisit,
  handOverOp,
  linkedStepBase,
} from './linked-step-fixture.js';

type Row = Record<string, unknown>;
const id = (local: string) => `northstar.app:${local}`;
export const jobId = id('entity.custom_job');
export const startJobOp = id('operation.custom_job_action_start');
export const jobCrew = id('field.custom_job_crew');
export const jobMessage = 'Name a crew before the job starts.';
export const HOSTS = ['pickup', 'check', 'permit'] as const;
export const hostId = (host: string) => id(`entity.custom_${host}`);
export const hostLink = (host: string, to: 'visit' | 'job') =>
  id(`relation.custom_${host}_${to}`);
export const completeOf = (host: string) =>
  id(`operation.custom_${host}_action_complete`);

const open = (entity: string) => ({
  kind: 'declareLifecycle',
  entity,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
  transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
});
export const step = (
  entity: string,
  link: string,
  operation: string,
  whenRefused?: 'goOn',
) =>
  ({
    kind: 'addLinkedStep',
    entity,
    action: 'Complete',
    link,
    operation,
    ...(whenRefused ? { whenRefused } : {}),
  }) as CustomizationPatch;

/** Everything but the steps. */
export function stepListBefore(base: Row = linkedStepBase()) {
  return [
    ...linkedMoveChain(base).before,
    {
      kind: 'addRecordType',
      label: 'Job',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Crew', type: 'text' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: jobId,
      initial: 'Waiting',
      states: [{ label: 'Waiting' }, { label: 'Started' }],
      transitions: [
        { from: 'Waiting', to: 'Started', label: 'Start' },
        { from: 'Started', to: 'Waiting', label: 'Pause' },
      ],
    },
    {
      kind: 'addValidation',
      rule: {
        kind: 'validationRule',
        schemaVersion: 'v6',
        ruleId: id('rule.custom_job_start_crew'),
        targetId: jobId,
        boundOperationIds: [startJobOp],
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
        absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: jobMessage,
        fieldAnchors: [jobCrew],
        predicate: {
          schemaVersion: 'v6',
          kind: 'required',
          operand: {
            schemaVersion: 'v6',
            kind: 'field',
            fieldId: jobCrew,
            select: 'value',
          },
        },
      },
    },
    { kind: 'addLink', entity: deliveryId, label: 'Job', target: jobId },
    ...HOSTS.flatMap((host) => [
      {
        kind: 'addRecordType',
        label: host[0]!.toUpperCase() + host.slice(1),
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'addLink',
        entity: hostId(host),
        label: 'Visit',
        target: visitId,
      },
      { kind: 'addLink', entity: hostId(host), label: 'Job', target: jobId },
      open(hostId(host)),
    ]),
  ] as CustomizationPatch[];
}

export const stepListSteps = (): CustomizationPatch[] => [
  step(deliveryId, deliveryVisit, handOverOp),
  step(deliveryId, deliveryVisit, sendOutOp),
  step(deliveryId, hostLink('delivery', 'job'), startJobOp),
  step(hostId('pickup'), hostLink('pickup', 'job'), startJobOp),
  step(hostId('pickup'), hostLink('pickup', 'visit'), sendOutOp),
  step(hostId('check'), hostLink('check', 'job'), startJobOp, 'goOn'),
  step(hostId('check'), hostLink('check', 'visit'), sendOutOp),
  {
    kind: 'requireApproval',
    entity: hostId('permit'),
    action: 'Complete',
  } as CustomizationPatch,
  step(hostId('permit'), hostLink('permit', 'job'), startJobOp),
  step(hostId('permit'), hostLink('permit', 'visit'), sendOutOp),
];

export function stepListAuthored(
  steps: readonly CustomizationPatch[] = stepListSteps(),
): Row {
  const base = linkedStepBase();
  const result = applyCustomizationPatches(base, [
    ...stepListBefore(base),
    ...steps,
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  const authored = result.authored;
  authored.package = base.package;
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release (cached per process). */
export function stepListRelease() {
  if (!fixture) {
    const authored = stepListAuthored();
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
