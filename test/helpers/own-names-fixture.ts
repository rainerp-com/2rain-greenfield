/**
 * OWN-NAMES-1: jobs of which a technician sees only their own (READ-SCOPE-1)
 * and that wait for other jobs. Test words only: no runtime code knows them.
 */
import assert from 'node:assert/strict';

import {
  entity,
  field,
  JOB,
  MACHINE,
  ownJobs,
  relation,
  shopOf,
  technicianRole,
  VISIT,
} from './role-reads-fixture.js';
import { releaseOf } from './time-billing-fixture.js';

const N = 'northstar.app:';
export const MAIN = 'main_job';
const main = relation(`${JOB}_${MAIN}`);
const waits = (action: string, requires: object) => ({
  kind: 'guardMove',
  entity: entity(JOB),
  action,
  requires: { link: main, ...requires },
});

/** A job may belong to a main job; four actions look at the other one. */
export const LINKED_JOBS: readonly unknown[] = [
  {
    kind: 'addLink',
    entity: entity(JOB),
    label: 'Main job',
    target: entity(JOB),
    required: false,
  },
  {
    kind: 'addLink',
    entity: entity(JOB),
    label: 'Customer',
    target: entity('party'),
    required: false,
  },
  {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Working' }, { label: 'Waiting' }],
    transitions: [
      { label: 'Start', from: 'Open', to: 'Working' },
      { label: 'Pause', from: 'Open', to: 'Waiting' },
    ],
  },
  waits('Finish', {
    kind: 'linkedHereIn',
    states: ['Done'],
    whenNone: 'allow',
  }),
  waits('Start', { kind: 'linkedIn', states: ['Done'] }),
  // Work under a main job is for whom that one is for.
  waits('Pause', {
    kind: 'linksAgree',
    theirs: relation(`${JOB}_customer`),
    own: relation(`${JOB}_customer`),
  }),
  // What was done stays as it was while its main job is worked on.
  {
    kind: 'declareKeptWhile',
    entity: entity(JOB),
    link: main,
    states: [`${N}state.${JOB}_done`],
    linkedStates: [`${N}state.${JOB}_waiting`],
    actions: [],
  },
];

const lifecycle = (
  type: string,
  states: readonly string[],
  moves: readonly (readonly [label: string, from: string, to: string])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: states[0]!,
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
/** Who has it: a job that is finished has its machine. */
export const HAS_IT: readonly unknown[] = [
  lifecycle(
    MACHINE,
    ['In the yard', 'Away'],
    [
      ['Hand out', 'In the yard', 'Away'],
      ['Take back', 'Away', 'In the yard'],
    ],
  ),
  {
    kind: 'addLinkedStep',
    entity: entity(JOB),
    action: 'Finish',
    link: relation(`${JOB}_machine`),
    operation: `${N}operation.${MACHINE}_action_hand_out`,
  },
];
/** Already opened: a visit's step opens a job. */
export const OPENS: readonly unknown[] = [
  lifecycle(
    VISIT,
    ['Planned', 'Reported'],
    [['Report', 'Planned', 'Reported']],
  ),
  {
    kind: 'addField',
    entity: entity(VISIT),
    field: { label: 'Value', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addLink',
    entity: entity(JOB),
    label: 'Visit',
    target: entity(VISIT),
    required: false,
  },
  {
    kind: 'addLinkedStep',
    entity: entity(VISIT),
    action: 'Report',
    operation: `${N}operation.${VISIT}_action_report`,
    opens: {
      entityId: entity(JOB),
      links: [{ relationId: relation(`${JOB}_visit`), to: 'record' }],
      header: [
        { to: field(`${JOB}_name`), from: field(`${VISIT}_name`) },
        { to: field(`${JOB}_value`), from: field(`${VISIT}_value`) },
      ],
    },
  },
];

const linkOfJobs = (label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(JOB),
  label,
  target: entity(target),
  required: false,
});
/** BATCH-287: the same jobs, of a type that all companies share; a person is
 * only warned where a job and its main job are not for the same customer. */
export const sharedJobsRelease = (packageOf: unknown) => {
  const { authored, said } = shopOf(
    [
      {
        kind: 'addRecordType',
        label: 'Jobs',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      linkOfJobs('Technician', 'party'),
      linkOfJobs('Main job', JOB),
      linkOfJobs('Customer', 'party'),
      lifecycle(JOB, ['Open', 'Waiting'], [['Pause', 'Open', 'Waiting']]),
    ],
    technicianRole,
    {
      ...waits('Pause', {
        kind: 'linksAgree',
        theirs: relation(`${JOB}_customer`),
        own: relation(`${JOB}_customer`),
      }),
      otherwise: 'warn',
    },
    ownJobs,
  );
  assert.equal(said, null);
  return releaseOf({ ...authored, package: packageOf });
};
