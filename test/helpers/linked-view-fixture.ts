/**
 * SMALL-GAPS-271: lists cut by the record their rows link to, in two trades.
 * A workshop's tasks link to a job with stages; a hire firm's deliveries link
 * to a hire with stages and a choice. The words belong to a test case only.
 */
import {
  customizationTargets,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { applied, patch } from './line-host-fixture.js';
import { readApp } from './time-totals-fixture.js';

type Row = Record<string, unknown>;
const at = (local: string) => `northstar.app:${local}`;
export const JOB = 'custom_job';
export const TASK = 'custom_task';
export const HIRE = 'custom_hire';
export const DELIVERY = 'custom_delivery';
export const entityOf = (type: string) => at(`entity.${type}`);
export const listOf = (type: string) => at(`surface.${type}_list`);
export const stageOf = (type: string) =>
  at(`derived_state_field.machine.${type}`);
export const TASK_JOB = at(`relation.${TASK}_job`);
export const DELIVERY_HIRE = at(`relation.${DELIVERY}_hire`);
export const PROGRESS = at(`field.${TASK}_progress`);
export const TERMS = at(`field.${HIRE}_terms`);

const recordType = (label: string, choice?: Row): CustomizationPatch =>
  patch({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      ...(choice ? [{ type: 'choice', ...choice }] : []),
    ],
  });
const lifecycle = (
  type: string,
  states: readonly string[],
  moves: readonly (readonly [string, string, string])[],
): CustomizationPatch =>
  patch({
    kind: 'declareLifecycle',
    entity: entityOf(type),
    initial: states[0]!,
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
  });
const linkTo = (from: string, label: string, to: string): CustomizationPatch =>
  patch({
    kind: 'addLink',
    entity: entityOf(from),
    label,
    target: entityOf(to),
    required: false,
  });

export const linkedTypes: readonly CustomizationPatch[] = [
  recordType('Job'),
  lifecycle(
    JOB,
    ['Draft', 'Open', 'Closed'],
    [
      ['Open', 'Draft', 'Open'],
      ['Back to draft', 'Open', 'Draft'],
      ['Close', 'Open', 'Closed'],
    ],
  ),
  recordType('Task', { label: 'Progress', options: ['To do', 'Finished'] }),
  linkTo(TASK, 'Job', JOB),
  recordType('Hire', { label: 'Terms', options: ['Weekly', 'Monthly'] }),
  lifecycle(HIRE, ['Booked', 'Out'], [['Hand over', 'Booked', 'Out']]),
  recordType('Delivery'),
  linkTo(DELIVERY, 'Hire', HIRE),
];

export interface Cut {
  readonly link: string;
  readonly field: string;
  readonly values: readonly string[];
  readonly except?: true;
}
/** A saved view of every column of one type's list. */
export function viewOf(
  authored: Row,
  type: string,
  label: string,
  filters: readonly unknown[],
): Row {
  const { savedView } = customizationTargets(authored as never).lists.find(
    ({ surfaceId }) => surfaceId === listOf(type),
  )!;
  return {
    kind: 'saveListView',
    surface: listOf(type),
    label,
    columns: savedView!.columns.map(({ columnId }) => columnId),
    sort: [],
    filters,
  };
}
export const OPEN_TASKS = 'My open tasks';
export const MONTHLY = 'Monthly hires';
export const viewId = (type: string, label: string) =>
  at(
    `list_view.custom_${type}_list_${label.toLowerCase().replaceAll(' ', '_')}`,
  );

/** Open tasks without those of draft jobs; deliveries of monthly hires. */
export const linkedViews = (authored: Row): CustomizationPatch[] => [
  patch(
    viewOf(authored, TASK, OPEN_TASKS, [
      { field: PROGRESS, value: 'To do' },
      {
        link: TASK_JOB,
        field: stageOf(JOB),
        values: ['Draft'],
        except: true,
      },
    ]),
  ),
  patch(
    viewOf(authored, DELIVERY, MONTHLY, [
      { link: DELIVERY_HIRE, field: TERMS, values: ['Monthly'] },
    ]),
  ),
  patch({
    kind: 'addMetricCard',
    label: 'Open tasks',
    surface: listOf(TASK),
    view: viewId(TASK, OPEN_TASKS),
  }),
];

export function linkedAuthored(views: boolean, base: Row = readApp()): Row {
  const types = applied(base, linkedTypes);
  const authored = views
    ? applied(base, [...linkedTypes, ...linkedViews(types)])
    : types;
  authored.package = base.package;
  return authored;
}

/** The compiled release, with the two views or without. */
export function linkedRelease(views = true) {
  const authored = linkedAuthored(views);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as Row,
    authored,
    customPermissionBindings(authored),
  );
}
