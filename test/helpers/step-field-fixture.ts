/**
 * STEPS-2 (a): one installed release whose actions set fields. Every piece
 * goes through the Customize members; the words are of the tests only.
 *   Ticket  Close   1. set Closed on (its own) to today, 2. set Crew of the Job
 *                   to "Night crew", 3. Start the Job. Close needs Closed on,
 *                   and Start needs a crew.
 *   Ticket  Park    set Checked (its own) to yes
 *   Ticket  Skip    1. set Outcome (its own) to "Skipped", 2. Finish the Job,
 *                   which only a started job allows
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { linkedStepBase } from './linked-step-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) =>
  `northstar.app:${kind}.custom_${local}`;
export const TICKET = id('entity', 'ticket');
export const JOB = id('entity', 'job');
export const LINK = id('relation', 'ticket_job');
export const fieldOf = (local: string) => id('field', local);
export const opOf = (local: string) => id('operation', local);
export const EDIT = opOf('ticket_update');
export const EDIT_JOB = opOf('job_update');
export const CREW = 'Night crew';

const needs = (
  entity: string,
  operation: string,
  field: string,
  message: string,
) => ({
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: `${operation.replace(':operation.', ':rule.')}_needs`,
    targetId: entity,
    boundOperationIds: [operation],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message,
    fieldAnchors: [field],
    predicate: {
      schemaVersion: 'v6',
      kind: 'required',
      operand: {
        schemaVersion: 'v6',
        kind: 'field',
        fieldId: field,
        select: 'value',
      },
    },
  },
});

/** Everything but the steps. */
export const fieldStepTypes = (): CustomizationPatch[] =>
  [
    {
      kind: 'addRecordType',
      label: 'Job',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Crew', type: 'text' },
        { label: 'Hours', type: 'number' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: JOB,
      initial: 'Waiting',
      states: [
        { label: 'Waiting' },
        { label: 'Started' },
        { label: 'Finished', role: 'success' },
      ],
      transitions: [
        { from: 'Waiting', to: 'Started', label: 'Start' },
        { from: 'Started', to: 'Finished', label: 'Finish' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Ticket',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Closed on', type: 'date' },
        { label: 'Checked', type: 'yesNo' },
        {
          label: 'Outcome',
          type: 'choice',
          options: ['Repaired', 'Skipped'],
        },
      ],
    },
    { kind: 'addLink', entity: TICKET, label: 'Job', target: JOB },
    {
      kind: 'declareLifecycle',
      entity: TICKET,
      initial: 'Open',
      states: [
        { label: 'Open' },
        { label: 'Closed', role: 'success' },
        { label: 'Parked' },
        { label: 'Skipped', role: 'success' },
      ],
      transitions: [
        { from: 'Open', to: 'Closed', label: 'Close' },
        { from: 'Open', to: 'Parked', label: 'Park' },
        { from: 'Open', to: 'Skipped', label: 'Skip' },
      ],
    },
    needs(
      TICKET,
      opOf('ticket_action_close'),
      fieldOf('ticket_closed_on'),
      'Say when it was closed.',
    ),
    needs(
      JOB,
      opOf('job_action_start'),
      fieldOf('job_crew'),
      'Name a crew before the job starts.',
    ),
  ] as unknown as CustomizationPatch[];

export const stepOf = (action: string, more: Row): CustomizationPatch =>
  ({
    kind: 'addLinkedStep',
    entity: TICKET,
    action,
    ...more,
  }) as unknown as CustomizationPatch;
export const today = (fieldId: string) => ({
  setField: { fieldId, value: { kind: 'today' } },
});
export const fixed = (fieldId: string, value: string | boolean) => ({
  setField: { fieldId, value: { kind: 'fixed', value } },
});
/** The option of a choice, by its label. */
export function optionOf(authored: Row, fieldId: string, label: string) {
  const field = (authored.fields as Row[]).find((f) => f.fieldId === fieldId);
  const option = (
    (field!.fieldType as Row).options as { optionId: string; label: string }[]
  ).find((one) => one.label === label);
  assert.ok(option, `${label} is no choice`);
  return option.optionId;
}

export const fieldSteps = (before: Row): CustomizationPatch[] => [
  // The move is added first: a field added later still runs before it.
  stepOf('Close', { link: LINK, operation: opOf('job_action_start') }),
  stepOf('Close', { operation: EDIT, ...today(fieldOf('ticket_closed_on')) }),
  stepOf('Close', {
    link: LINK,
    operation: EDIT_JOB,
    ...fixed(fieldOf('job_crew'), CREW),
  }),
  stepOf('Park', {
    operation: EDIT,
    ...fixed(fieldOf('ticket_checked'), true),
  }),
  stepOf('Skip', {
    operation: EDIT,
    ...fixed(
      fieldOf('ticket_outcome'),
      optionOf(before, fieldOf('ticket_outcome'), 'Skipped'),
    ),
  }),
  stepOf('Skip', { link: LINK, operation: opOf('job_action_finish') }),
];

let before: Row | undefined;
/** The authored design without a step. */
export function fieldStepBefore(): Row {
  if (before) return before;
  const base = linkedStepBase();
  const result = applyCustomizationPatches(base, fieldStepTypes());
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  before = (result as { authored: Row }).authored;
  before.package = base.package;
  return before;
}
/** The design with these steps, or the refusal in words. */
export const withFieldSteps = (
  steps: readonly CustomizationPatch[] = fieldSteps(fieldStepBefore()),
) => applyCustomizationPatches(fieldStepBefore(), steps);

let release: ReturnType<typeof nextPlatformRelease> | undefined;
export function fieldStepRelease() {
  if (release) return release;
  const result = withFieldSteps();
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = (result as { authored: Row }).authored;
  authored.package = fieldStepBefore().package;
  return (release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  ));
}
