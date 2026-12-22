/**
 * LINKED-STEP-TESTS-1 (LINKED-STEP-MOVE-S1 review C1 and C2): the linked-move
 * world (Delivery -> Visit "Send out") plus two pieces that make "the same
 * rules as pressing the move by hand" observable.
 *
 * C1: a "Route" record type linked from Visit, and a rule bound to Send out
 * that reads the Route's Driver through the link (a path operand), so the
 * move needs the guard read set (amendment 1a) to pass.
 * C2: a "Trip" header with a "Stops" line table (no header lifecycle, so a
 * line move is admissible as a linked step), a Stop lifecycle Planned -> Done
 * ("Finish"), and a "Dispatch" record linked to a Stop whose Close also does
 * Finish on it (amendment 1b: B has a parent). Every piece goes through the
 * Customize members except one authored edit: the Trip's update operation
 * carries a precondition (Status is not closed), which is the header's parent guard
 * on every line write and move. Customize itself only authors state-based
 * update preconditions, and a header with a lifecycle makes the line move
 * inadmissible (linked-step-admission.ts, "A move on a line ..."), so the
 * guard is written into the authored package directly; the language admits it
 * and the runtime applies it through requireExistingParentGuards.
 */

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  linkedMoveAuthored,
  sendOutOp,
  visitId,
} from './linked-move-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const v = 'v6';
const id = (local: string) => `northstar.app:${local}`;
export const routeId = id('entity.custom_route');
export const routeDriver = id('field.custom_route_driver');
export const visitRoute = id('relation.custom_visit_route');
export const routeRule = id('rule.custom_visit_send_out_route_driver');
export const routeMessage = 'The route needs a driver to send out.';
export const tripId = id('entity.custom_trip');
export const tripStatus = id('field.custom_trip_status');
export const tripUpdateOp = id('operation.custom_trip_update');
export const stopId = id('entity.custom_trip_lines');
export const stopParent = id('relation.custom_trip_lines_parent');
export const finishOp = id('operation.custom_trip_lines_action_finish');
export const dispatchId = id('entity.custom_dispatch');
export const dispatchStop = id('relation.custom_dispatch_stop');
export const closeOp = id('operation.custom_dispatch_action_close');
export const stopStepId = id('linkedstep.custom_dispatch_close.move');
export const roundId = id('entity.custom_round');
const callsId = id('entity.custom_round_lines');
const errandId = id('entity.custom_errand');
export const errandCloseOp = id('operation.custom_errand_action_close');

export const controlPatches = (): CustomizationPatch[] =>
  [
    // C1
    {
      kind: 'addRecordType',
      label: 'Route',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Driver', type: 'text' },
      ],
    },
    { kind: 'addLink', entity: visitId, label: 'Route', target: routeId },
    {
      kind: 'addValidation',
      rule: {
        kind: 'validationRule',
        schemaVersion: v,
        ruleId: routeRule,
        targetId: visitId,
        boundOperationIds: [sendOutOp],
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
        absence: { kind: 'validationThreeValued', schemaVersion: v },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: routeMessage,
        fieldAnchors: [visitRoute],
        // A path operand is compared, never `required` (own fields only);
        // an empty link or driver is unknown, and a guard holds on TRUE only.
        predicate: {
          schemaVersion: v,
          kind: 'comparison',
          operator: 'notEqual',
          left: {
            schemaVersion: v,
            kind: 'path',
            relationIds: [visitRoute],
            fieldId: routeDriver,
          },
          right: {
            schemaVersion: v,
            kind: 'literal',
            scalar: { kind: 'text', value: '' },
          },
        },
      },
    },
    // C2
    {
      kind: 'addRecordType',
      label: 'Trip',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Status', type: 'text' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: tripId,
      label: 'Stops',
      fields: [{ label: 'Description', type: 'text' }],
    },
    {
      kind: 'declareLifecycle',
      entity: stopId,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Done' }],
      transitions: [{ from: 'Planned', to: 'Done', label: 'Finish' }],
    },
    {
      kind: 'addRecordType',
      label: 'Dispatch',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: dispatchId, label: 'Stop', target: stopId },
    {
      kind: 'declareLifecycle',
      entity: dispatchId,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Closed', label: 'Close' }],
    },
    {
      kind: 'addLinkedStep',
      entity: dispatchId,
      action: 'Close',
      link: dispatchStop,
      operation: finishOp,
    },
    // CALCULATIONS-JOINT-1: a "Round" stores the hours of its Calls that are
    // Done (a stored formula over a total by stage), and closing an "Errand"
    // also does Finish on the Call it links to.
    {
      kind: 'addRecordType',
      label: 'Round',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Hours done', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLineTable',
      entity: roundId,
      label: 'Calls',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Hours', type: 'decimal', scale: 2, required: true },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: callsId,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Done' }],
      transitions: [{ from: 'Planned', to: 'Done', label: 'Finish' }],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: v,
      entity: roundId,
      value: {
        kind: 'total',
        label: 'Hours of calls done',
        relationId: id('relation.custom_round_lines_parent'),
        operator: 'sum',
        aggregandFieldId: id('field.custom_round_lines_hours'),
        stages: ['Done'],
      },
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: v,
      entity: roundId,
      value: {
        kind: 'derived',
        fieldId: id('field.custom_round_hours_done'),
        expression: { kind: 'value', label: 'Hours of calls done' },
      },
    },
    {
      kind: 'addRecordType',
      label: 'Errand',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: errandId, label: 'Call', target: callsId },
    {
      kind: 'declareLifecycle',
      entity: errandId,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Closed', label: 'Close' }],
    },
    {
      kind: 'addLinkedStep',
      entity: errandId,
      action: 'Close',
      link: id('relation.custom_errand_call'),
      operation: id('operation.custom_round_lines_action_finish'),
    },
  ] as CustomizationPatch[];

type Row = Record<string, unknown>;
export function linkedMoveControlsAuthored(): Row {
  const authored = linkedMoveAuthored(controlPatches());
  const update = (authored.operations as Row[]).find(
    (operation) => operation.operationId === tripUpdateOp,
  )!;
  update.precondition = {
    kind: 'notPredicate',
    schemaVersion: v,
    term: {
      kind: 'fieldComparisonPredicate',
      schemaVersion: v,
      field: { kind: 'fieldReference', schemaVersion: v, targetId: tripStatus },
      operator: 'equals',
      value: { kind: 'textValue', schemaVersion: v, value: 'closed' },
    },
  };
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release (cached per process). */
export function linkedMoveControlsRelease() {
  if (!fixture) {
    const authored = linkedMoveControlsAuthored();
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
