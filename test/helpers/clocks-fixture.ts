/**
 * CLOCKS-1: two shops on the platform's own parts. The repair shop is the
 * job with tasks of line-host-fixture.ts with a Work day: the day starts with
 * the first clock on a job, End the day asks. The fabrication shop has Works
 * and Steps, two record types of their own, and a Shift: End the day ends the
 * clock on a step too. In both a person may name what they do. The words are
 * test words only.
 */
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  applied,
  lineHostChain,
  patch,
  TASK,
  TASK_ID,
  total,
} from './line-host-fixture.js';
import { readApp } from './time-totals-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const DAY = 'custom_work_day';
export const WORK = 'custom_work';
export const STEP = 'custom_step';
export const SHIFT = 'custom_shift';
export const STEP_WORK = `${NS}:relation.${STEP}_work`;
export const WORK_HOURS = `${NS}:field.${WORK}_hours_on_steps`;
export const WORK_LEFT = `${NS}:field.${WORK}_hours_left`;
const entity = (local: string) => `${NS}:entity.${local}`;
const field = (local: string, name = 'name') => `${NS}:field.${local}_${name}`;

const named = (label: string) =>
  patch({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
export const start = (
  local: string,
  name: string | null,
  jobAtEnd?: 'ends' | 'asks',
) =>
  patch({
    kind: 'declareClockStart',
    entity: entity(local),
    ...(name && { wordsField: field(local, name) }),
    ...(jobAtEnd && { jobAtEnd }),
  });
const day = (local: string) => [
  patch({ kind: 'declareDayClock', entity: entity(local) }),
  patch({ kind: 'declareTimeCorrections', entity: entity(local) }),
];

export const repairBefore = (base: Row) => [
  ...lineHostChain(base),
  patch({ kind: 'declareTimeCorrections', entity: TASK_ID }),
  named('Work day'),
  ...day(DAY),
];
export const REPAIR_CHOICES = [
  start(DAY, 'name', 'asks'),
  start(TASK, 'description'),
];

export function repairAuthored(base: Row = readApp()): Row {
  const authored = applied(base, [...repairBefore(base), ...REPAIR_CHOICES]);
  authored.package = base.package;
  return authored;
}

/** The parts of a fabrication shop; `rule`: with the two choices. */
export function fabricationAuthored(rule = true, base: Row = readApp()): Row {
  const types = [
    patch({
      kind: 'addRecordType',
      label: 'Work',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Planned hours', type: 'decimal', scale: 2 },
      ],
    }),
    patch({
      kind: 'addRecordType',
      label: 'Step',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Price', type: 'decimal', scale: 2 },
      ],
    }),
    patch({
      kind: 'addLink',
      entity: entity(STEP),
      label: 'Work',
      target: entity(WORK),
      required: true,
    }),
  ];
  const typed = applied(base, types);
  const drafted = draftTimeEntries(typed as never, { entityId: entity(STEP) });
  const authored = applied(base, [
    ...types,
    ...drafted.map((one) => patch(one as never)),
    patch({ kind: 'declareTimeCorrections', entity: entity(STEP) }),
    total(entity(STEP), {
      label: 'Hours',
      showOn: ['page', 'list'],
      source: { kind: 'timeEntries' },
    }),
    total(entity(WORK), {
      label: 'Hours on steps',
      showOn: ['page', 'list'],
      relationId: STEP_WORK,
      aggregandFieldId: field(STEP, 'hours'),
    }),
    total(
      entity(WORK),
      {
        label: 'Hours left',
        showOn: ['page', 'list'],
        scale: 2,
        expression: {
          kind: 'arithmetic',
          operator: 'subtract',
          left: {
            kind: 'field',
            fieldId: field(WORK, 'planned_hours'),
          },
          right: { kind: 'value', label: 'Hours on steps' },
        },
      },
      'derivedTotal',
    ),
    named('Shift'),
    ...day(SHIFT),
    ...(rule ? [start(SHIFT, 'name', 'ends'), start(STEP, 'name')] : []),
  ]);
  authored.package = base.package;
  return authored;
}

export const releaseOf = (authored: Row) =>
  nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as Row,
    authored,
    customPermissionBindings(authored),
  );
