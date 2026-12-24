/**
 * LINE-HOST-1: a compiled platform release on the first-party app plus a Job
 * whose lines are Tasks. People clock on the job and on each task, keep a
 * work log on a task and book a Tool on a task. The job adds up its own hours,
 * the hours of its tasks, and both. The task belongs to a test case only: no
 * runtime code knows these words.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftBookableResource,
  draftBookingSlot,
  draftTimeEntries,
  draftWorkLog,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { readApp } from './time-totals-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const at = (local: string) => `${NS}:${local}`;
export const JOB = 'custom_job';
export const TASK = 'custom_job_lines';
export const TOOL = 'custom_tool';
export const CHECK = 'custom_tool_lines';
export const JOB_ID = at(`entity.${JOB}`);
export const TASK_ID = at(`entity.${TASK}`);
export const TOOL_ID = at(`entity.${TOOL}`);
export const VISIT = 'custom_visit';
export const TASK_PARENT = at(`relation.${TASK}_parent`);
export const TASK_HOURS = at(`field.${TASK}_actual_hours`);
export const JOB_OWN = at(`field.${JOB}_own_hours`);
export const JOB_LINES = at(`field.${JOB}_hours_on_tasks`);
export const JOB_ALL = at(`field.${JOB}_all_hours`);

export const patch = (value: Row) => CustomizationPatchSchema.parse(value);
export const total = (entity: string, value: Row, kind = 'total') =>
  patch({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind, ...value },
  });

/** The job with its lines, and the tool a task may book. */
export const lineTypes: readonly CustomizationPatch[] = [
  patch({
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  }),
  patch({
    kind: 'addLineTable',
    entity: JOB_ID,
    label: 'Tasks',
    fields: [{ label: 'Description', type: 'text', required: true }],
  }),
  patch({
    kind: 'declareLifecycle',
    entity: JOB_ID,
    initial: 'Open',
    states: [
      { label: 'Open' },
      { label: 'Closed', role: 'success' },
      { label: 'Paused' },
    ],
    transitions: [
      { label: 'Close', from: 'Open', to: 'Closed' },
      { label: 'Pause', from: 'Open', to: 'Paused' },
      { label: 'Resume', from: 'Paused', to: 'Open' },
    ],
  }),
  patch({
    kind: 'declareLifecycle',
    entity: TASK_ID,
    initial: 'To do',
    states: [{ label: 'To do' }, { label: 'Doing', role: 'inProgress' }],
    transitions: [{ label: 'Start', from: 'To do', to: 'Doing' }],
  }),
  patch({
    kind: 'addRecordType',
    label: 'Tool',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  }),
  // Lines without any block: their page is the plain one.
  patch({
    kind: 'addLineTable',
    entity: TOOL_ID,
    label: 'Checks',
    fields: [{ label: 'What to check', type: 'text', required: true }],
  }),
];

/** Hours of the task, of the job, of the job's tasks, and both together. */
export const lineTotals: readonly CustomizationPatch[] = [
  total(TASK_ID, {
    label: 'Actual hours',
    showOn: ['page'],
    source: { kind: 'timeEntries' },
  }),
  total(JOB_ID, {
    label: 'Own hours',
    showOn: ['page'],
    source: { kind: 'timeEntries' },
  }),
  total(JOB_ID, {
    label: 'Hours on tasks',
    showOn: ['page', 'list'],
    relationId: TASK_PARENT,
    aggregandFieldId: TASK_HOURS,
  }),
  total(
    JOB_ID,
    {
      label: 'All hours',
      showOn: ['page'],
      scale: 2,
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: { kind: 'value', label: 'Own hours' },
        right: { kind: 'value', label: 'Hours on tasks' },
      },
    },
    'derivedTotal',
  ),
];

export function applied(base: Row, chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}

/** `chain` and the clocks on these types, each drafted as Customize does. */
export function withClocks(
  base: Row,
  chain: readonly CustomizationPatch[],
  entityIds: readonly string[],
): CustomizationPatch[] {
  const out = [...chain];
  for (const entityId of entityIds) {
    const drafted = draftTimeEntries(
      applied(base, out) as never,
      { entityId },
      out,
    );
    out.push(
      drafted.length === 1
        ? drafted[0]
        : { kind: 'changeSet', patches: [...drafted] },
    );
  }
  return out;
}

export function lineHostChain(base: Row): CustomizationPatch[] {
  const chain = withClocks(base, lineTypes, [TASK_ID, JOB_ID]);
  chain.push(
    draftWorkLog(
      applied(base, chain) as never,
      { entityId: TASK_ID, categories: null, writers: 'permitted' },
      chain,
    ),
    ...lineTotals,
  );
  // STEPS-1: an action of the line clocks in the person who presses it.
  chain.push(
    patch({
      kind: 'addLinkedStep',
      entity: TASK_ID,
      action: 'Start',
      operation: at(`operation.${TASK}_clock_in`),
    }),
  );
  // The same over a link: a visit clocks its person in on the task it names.
  chain.push(
    patch({
      kind: 'addRecordType',
      label: 'Visit',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    patch({
      kind: 'addLink',
      entity: at(`entity.${VISIT}`),
      label: 'Task',
      target: TASK_ID,
      required: false,
    }),
    patch({
      kind: 'declareLifecycle',
      entity: at(`entity.${VISIT}`),
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Under way' }],
      transitions: [{ label: 'Go', from: 'Planned', to: 'Under way' }],
    }),
    patch({
      kind: 'addLinkedStep',
      entity: at(`entity.${VISIT}`),
      action: 'Go',
      link: at(`relation.${VISIT}_task`),
      operation: at(`operation.${TASK}_clock_in`),
    }),
  );
  // GREEN-TAG-1: the job pauses only when nobody is clocked in on it.
  chain.push(
    patch({
      kind: 'guardMove',
      entity: JOB_ID,
      action: 'Pause',
      requires: { kind: 'clocksStopped' },
    }),
  );
  const authored = applied(base, chain) as never;
  const resources = bookableResourceTargets(authored);
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: TOOL_ID },
  });
  chain.push(resource);
  chain.push(
    draftBookingSlot(
      resources,
      bookingOwnerTargets(authored),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: TASK_ID,
          resourceEntityId: TOOL_ID,
          role: 'tool',
          roleLabel: 'Tool',
          writePermission: at(`permission.${TASK}_update`),
          fulfilment: 'tracked',
          maxBackdateDays: 31,
        },
      },
      [resource],
    ),
  );
  return chain;
}

export function lineHostAuthored(base: Row = readApp()): Row {
  const authored = applied(base, lineHostChain(base));
  authored.package = base.package;
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with the clocked lines. */
export function lineHostRelease() {
  if (!fixture) {
    const authored = lineHostAuthored();
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled') as Row,
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
