/**
 * JOB-RIGHT-1, round 1: Sections whose Amount is made of their Tasks, and Jobs
 * made of Sections, so that an action of a task reaches the price of the job.
 * Test words only: no runtime code knows them.
 */
import { entity, field, N, relation } from './proof-world.js';

export const JOBS = 'custom_jobs';
export const SECTIONS = 'custom_sections';
export const TASKS = `${SECTIONS}_lines`;
export const MATERIALS = `${SECTIONS}_materials`;
export const OUTSIDE = `${SECTIONS}_outside_work`;
export const ERRANDS = 'custom_errands';
export const LIBRARY = 'custom_library';
const state = (local: string) => `${N}state.${local}`;
const KEPT_STAGES = ['Included', 'Seen', 'Aside'];

const type = (label: string, extra: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...extra],
});
const number = (label: string) => ({
  label,
  type: 'exactDecimal',
  precision: 20,
  scale: 2,
});
const decimal = (label: string, scale: number) => ({
  label,
  type: 'decimal',
  scale,
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(to),
  label,
  required: false,
});
const value = (of: string, more: object) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: more,
});
const own = (fieldId: string) => ({ kind: 'field', fieldId: field(fieldId) });
const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });

const types = () =>
  set([
    type('Jobs'),
    {
      kind: 'declareLifecycle',
      entity: entity(JOBS),
      initial: 'Quote',
      states: [
        { label: 'Quote' },
        { label: 'Agreed', role: 'inProgress' },
        { label: 'Closed', role: 'success' },
      ],
      transitions: [
        { label: 'Agree', from: 'Quote', to: 'Agreed' },
        { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
        { label: 'Close', from: 'Agreed', to: 'Closed' },
      ],
    },
    type('Library'),
    {
      kind: 'addLineTable',
      entity: entity(LIBRARY),
      label: 'Tasks',
      fields: [
        { label: 'Task', type: 'text', required: true },
        { ...number('Hours'), required: true },
      ],
    },
    type('Sections', [
      decimal('Rate', 2),
      decimal('Amount', 2),
      decimal('Times', 0),
    ]),
    link(SECTIONS, 'Job', JOBS),
    link(SECTIONS, 'Library', LIBRARY),
    {
      kind: 'declareLifecycle',
      entity: entity(SECTIONS),
      initial: 'New',
      states: [
        { label: 'New' },
        { label: 'Included', role: 'success' },
        { label: 'Seen', role: 'success' },
        { label: 'Aside', role: 'attention' },
      ],
      transitions: [
        { label: 'Include', from: 'New', to: 'Included' },
        { label: 'Approve', from: 'New', to: 'Included' },
        { label: 'Withdraw', from: 'Included', to: 'New' },
        { label: 'Look over', from: 'Included', to: 'Seen' },
        { label: 'Look again', from: 'Seen', to: 'Included' },
        { label: 'Set aside', from: 'Included', to: 'Aside' },
        { label: 'Count again', from: 'Aside', to: 'Included' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: entity(SECTIONS),
      label: 'Tasks',
      fields: [
        { label: 'Task', type: 'text', required: true },
        { ...number('Hours'), required: true },
        number('Extra'),
        number('Amount'),
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(TASKS),
      initial: 'Planned',
      states: [
        { label: 'Planned' },
        { label: 'Done', role: 'success' },
        { label: 'Dropped', role: 'blocked' },
      ],
      transitions: [
        { label: 'Finish', from: 'Planned', to: 'Done' },
        { label: 'Finish with an extra', from: 'Planned', to: 'Done' },
        { label: 'Not finished', from: 'Done', to: 'Planned' },
        { label: 'Drop', from: 'Planned', to: 'Dropped' },
        { label: 'Take up again', from: 'Dropped', to: 'Planned' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: entity(SECTIONS),
      label: 'Materials',
      fields: [
        { label: 'Task', type: 'text', required: true },
        { ...number('Hours'), required: true },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(MATERIALS),
      initial: 'Needed',
      states: [{ label: 'Needed' }, { label: 'Skipped', role: 'blocked' }],
      transitions: [
        { label: 'Skip', from: 'Needed', to: 'Skipped' },
        { label: 'Need again', from: 'Skipped', to: 'Needed' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: entity(SECTIONS),
      label: 'Outside work',
      fields: [
        { label: 'Task', type: 'text', required: true },
        {
          label: 'Cost',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
          required: true,
        },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(OUTSIDE),
      initial: 'Needed',
      states: [{ label: 'Needed' }, { label: 'Skipped', role: 'blocked' }],
      transitions: [
        { label: 'Skip', from: 'Needed', to: 'Skipped' },
        { label: 'Need again', from: 'Skipped', to: 'Needed' },
      ],
    },
    type('Errands'),
    link(ERRANDS, 'Section', SECTIONS),
    {
      kind: 'declareLifecycle',
      entity: entity(ERRANDS),
      initial: 'Open',
      states: [
        { label: 'Open' },
        { label: 'Not needed', role: 'blocked' },
        { label: 'Ready', role: 'success' },
      ],
      transitions: [
        { label: 'Give up', from: 'Open', to: 'Not needed' },
        { label: 'Check', from: 'Open', to: 'Ready' },
      ],
    },
    // The program lets no other record move a line whose own record has stages.
    ...[
      ['Give up', 'set_aside'],
      ['Check', 'look_over'],
    ].map(([action, does]) => ({
      kind: 'addLinkedStep',
      entity: entity(ERRANDS),
      action,
      link: relation(`${ERRANDS}_section`),
      operation: `${N}operation.${SECTIONS}_action_${does!}`,
    })),
  ]);

const editable = (of: string, editableIn: readonly string[]) => ({
  kind: 'extendLifecycle',
  entity: entity(of),
  states: [],
  transitions: [],
  editableIn,
});
const times = (left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left,
  right,
});
const figures = () =>
  set([
    value(TASKS, {
      kind: 'derived',
      fieldId: field(`${TASKS}_amount`),
      expression: {
        kind: 'round',
        operand: {
          kind: 'arithmetic',
          operator: 'add',
          left: times(own(`${TASKS}_hours`), {
            kind: 'path',
            relationIds: [relation(`${TASKS}_parent`)],
            fieldId: field(`${SECTIONS}_rate`),
          }),
          right: own(`${TASKS}_extra`),
        },
        scale: 2,
        rounding: 'halfAwayFromZero',
      },
      absentAs: ['extra'].map((one) => ({
        fieldId: field(`${TASKS}_${one}`),
        value: '0',
      })),
    }),
    value(SECTIONS, {
      kind: 'total',
      label: 'Tasks to do and done',
      relationId: relation(`${TASKS}_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${TASKS}_amount`),
      stages: ['Planned', 'Done'],
    }),
    value(SECTIONS, {
      kind: 'derived',
      fieldId: field(`${SECTIONS}_amount`),
      expression: { kind: 'value', label: 'Tasks to do and done' },
    }),
    // Progress: the job does not take it, and it is no money.
    value(SECTIONS, {
      kind: 'total',
      label: 'Hours done',
      relationId: relation(`${TASKS}_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${TASKS}_hours`),
      stages: ['Done'],
    }),
    // Money the job does not take.
    value(SECTIONS, {
      kind: 'total',
      label: 'Outside cost',
      relationId: relation(`${OUTSIDE}_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${OUTSIDE}_cost`),
      stages: ['Needed'],
    }),
    value(SECTIONS, {
      kind: 'total',
      label: 'Materials needed',
      relationId: relation(`${MATERIALS}_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${MATERIALS}_hours`),
      stages: ['Needed'],
    }),
    value(JOBS, {
      kind: 'total',
      label: 'Price',
      relationId: relation(`${SECTIONS}_job`),
      operator: 'sum',
      aggregandFieldId: field(`${SECTIONS}_amount`),
      stages: ['Included', 'Seen'],
    }),
  ]);
/** An approval put on and taken off again leaves an action that asks a value. */
const asks = (of: string, action: string, asked: string) =>
  [true, false].map((required) => ({
    kind: 'requireApproval',
    entity: entity(of),
    action,
    ...(required ? { argumentFields: [field(asked)] } : { required }),
  }));

export const FIGURES_SETUP = [
  { name: 'Jobs, sections and tasks with stages', draft: types },
  ...asks(SECTIONS, 'Approve', `${SECTIONS}_rate`).map((patch, at) => ({
    name: `An approved section gets its rate ${String(at)}`,
    draft: () => patch,
  })),
  ...asks(TASKS, 'Finish with an extra', `${TASKS}_extra`).map((patch, at) => ({
    name: `A task finished with an extra ${String(at)}`,
    draft: () => patch,
  })),
  {
    name: 'A section can be edited after it is included',
    draft: () => editable(SECTIONS, KEPT_STAGES),
  },
  { name: 'What a task, a section and a job come to', draft: figures },
  {
    name: 'A section filled from the library',
    draft: () => ({
      kind: 'declareLineFill',
      schemaVersion: 'v6',
      recordType: entity(SECTIONS),
      lines: relation(`${MATERIALS}_parent`),
      sourceLink: relation(`${SECTIONS}_library`),
      sourceLines: relation(`${LIBRARY}_lines_parent`),
      quantity: field(`${SECTIONS}_times`),
      map: ['line_number', 'task', 'hours'].map((name) => ({
        from: field(`${LIBRARY}_lines_${name}`),
        to: field(`${MATERIALS}_${name}`),
        scaled: false,
      })),
      states: ['new', 'included'].map((one) => state(`${SECTIONS}_${one}`)),
      mode: 'append',
    }),
  },
];
export const FIGURES_RULE = {
  name: 'What was agreed stays, but for what is approved or withdrawn',
  draft: () => ({
    kind: 'declareKeptWhile',
    entity: entity(SECTIONS),
    link: relation(`${SECTIONS}_job`),
    linkedStates: ['agreed', 'closed'].map((one) => state(`${JOBS}_${one}`)),
    states: KEPT_STAGES.map((one) => state(`${SECTIONS}_${one.toLowerCase()}`)),
    actions: ['approve', 'withdraw'].map(
      (one) => `${N}transition.${SECTIONS}_${one}`,
    ),
  }),
} as const;
