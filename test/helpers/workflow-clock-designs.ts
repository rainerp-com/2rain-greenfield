/**
 * START-1: the made-up types, workflows and lists that its tests are about, as
 * Customize is given them. Without a database, so a unit test may read them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import type { CalendarRecurrenceRule } from '../../packages/canonical-model/src/calendar-recurrence.js';
import { CLOCK_SOURCE } from '../../packages/canonical-model/src/clock-source.js';
import { NOTICE_SOURCE } from '../../packages/canonical-model/src/notice-source.js';
import { WORKFLOW_FAILED_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { readyList } from './source-lists.js';
import {
  companyOf,
  entity,
  field,
  flowRelease,
  operation,
  query,
  relation,
  type FlowMade,
} from './workflow-flow-world.js';

export const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
export const J = JSON.stringify;
const TALLY = operation('tally_create');
export const tallyType = {
  kind: 'addRecordType',
  label: 'Tally',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text' },
    { label: 'Counted for', type: 'date' },
    { label: 'Found', type: 'text' },
  ],
};

export const PARTY = 'northstar.app:entity.party';
/** What whoever has a clock needs for what it starts. */
export const CLOCK_RIGHTS = [
  ['errand', 'read'],
  ['round', 'read'],
  ['tally', 'read'],
  ['tally', 'create'],
] as const;
const role = (roleKey: string, label: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: CLOCK_RIGHTS.map(
      ([type, act]) => `northstar.app:permission.custom_${type}_${act}`,
    ).sort(),
  },
});
/** Another one: an errand somebody has to report on. */
export const ERRAND = entity('errand');
export const ROUND = entity('round');
export const ERRAND_VIEW =
  'northstar.app:list_view.custom_custom_errand_list_not_reported';
export const errandDesign = [
  {
    kind: 'addRecordType',
    label: 'Errand',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Report', type: 'text' },
      { label: 'Worth', type: 'decimal', scale: 2 },
    ],
  },
  // No workflow uses a round: Customize keeps nothing of a type from a role
  // while an automatic step reads that type.
  {
    kind: 'addRecordType',
    label: 'Round',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Worth', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'addLink',
    entity: ROUND,
    label: 'Runner',
    target: PARTY,
    required: false,
  },
  {
    kind: 'addLink',
    entity: entity('tally'),
    label: 'About',
    target: ERRAND,
    required: false,
  },
  {
    kind: 'saveListView',
    surface: 'northstar.app:surface.custom_errand_list',
    label: 'Not reported',
    columns: ['northstar.app:list_column.custom_errand_list_name'],
    sort: [],
    filters: [],
    conditions: {
      kind: 'not',
      schemaVersion: 'v6',
      term: {
        kind: 'required',
        schemaVersion: 'v6',
        operand: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field('errand_report'),
          select: 'value',
        },
      },
    },
  },
  // A runner sees only the rounds that name them; the desk sees no worth.
  role('runner', 'Runner'),
  {
    kind: 'declareRoleReads',
    roleKey: 'runner',
    entity: ROUND,
    hiddenFields: [],
    ownBy: relation('round_runner'),
  },
  role('desk', 'Desk'),
  {
    kind: 'declareRoleReads',
    roleKey: 'desk',
    entity: ROUND,
    hiddenFields: [field('round_worth')],
  },
] as const;
/** For each errand nobody reported on: one tally about it. */
export function notReported(
  again: 'once' | 'eachTime' = 'once',
  workflowId = 'not-reported',
): FlowMade {
  const [eventId, recordId] = [randomUUID(), randomUUID()];
  const day = '2027-01-04';
  return {
    workflowId,
    trigger: {
      kind: 'clock',
      triggerVersion: 'v1',
      each: { recordTypeId: ERRAND, viewId: ERRAND_VIEW, again },
    },
    grants: { operations: [TALLY], queries: [query('errand_list')] },
    body: `sdk.operation(${J(TALLY)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${J(field('tally_name'))}: event.recordId, ${J(field('tally_counted_for'))}: event.day }, relations: { ${J(relation('tally_about'))}: event.recordId } });`,
    fixtures: [
      {
        event: {
          type: 'clock',
          eventId,
          clockId: randomUUID(),
          day,
          dueAt: '2027-01-04T22:00:00.000Z',
          late: 'false',
          recordTypeId: ERRAND,
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'operation',
              id: TALLY,
              input: {
                ...inputOf(eventId, recordId, day),
                relations: { [relation('tally_about')]: recordId },
              },
            },
            result: { outcome: 'succeeded', readBack: null },
          },
        ],
      },
    ],
  };
}

const recordIdOf = (eventId: string, n: number) =>
  `${eventId.slice(0, 24)}${String(n).padStart(12, '0')}`;
const inputOf = (
  recordId: string,
  name: string,
  day: string,
  found?: string,
) => ({
  recordId,
  legalEntityId: COMPANY,
  values: {
    [field('tally_name')]: name,
    [field('tally_counted_for')]: day,
    ...(found && { [field('tally_found')]: found }),
  },
});
const NAMES = ['first', 'second', 'third'] as const;
const ERRANDS = query('errand_list');
const [NAME, WORTH] = [field('errand_name'), field('errand_worth')];
/** Five steps: the errands there are, three tallies that say what was read, and
 * the time. */
export function threeTallies(workflowId = 'three-tallies'): FlowMade {
  const eventId = randomUUID();
  const day = '2027-01-04';
  const read = { [companyOf('errand_list')]: COMPANY };
  return {
    workflowId,
    trigger: { kind: 'clock', triggerVersion: 'v1' },
    grants: { operations: [TALLY], queries: [ERRANDS] },
    body: `
      const { records } = sdk.query(${J(ERRANDS)}, { ${J(companyOf('errand_list'))}: event.legalEntityId });
      const found = records.map(({ values }) => [values[${J(NAME)}], values[${J(WORTH)}]].filter((one) => one).join(' ')).sort().join(', ') || 'nothing';
      ${J(NAMES)}.forEach((name, at) => {
        const recordId = event.eventId.slice(0, 24) + String(at + 1).padStart(12, '0');
        sdk.operation(${J(TALLY)}, { recordId, legalEntityId: event.legalEntityId, values: { ${J(field('tally_name'))}: name, ${J(field('tally_counted_for'))}: event.day, ${J(field('tally_found'))}: found } });
      });
      sdk.now();
    `,
    fixtures: [
      {
        event: {
          type: 'clock',
          eventId,
          clockId: randomUUID(),
          day,
          dueAt: '2027-01-04T12:00:00.000Z',
          late: 'false',
          recordTypeId: '',
          recordId: '',
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: { kind: 'query', id: ERRANDS, input: read },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId: randomUUID(),
                  values: { [NAME]: 'Fetch', [WORTH]: '2.50' },
                },
              ],
            },
          },
          ...NAMES.map((name, at) => ({
            call: {
              kind: 'operation',
              id: TALLY,
              input: inputOf(
                recordIdOf(eventId, at + 1),
                name,
                day,
                'Fetch 2.50',
              ),
            },
            result: { outcome: 'succeeded', readBack: null },
          })),
          { call: { kind: 'now' }, result: '2027-01-04T12:00:02.000Z' },
        ],
      },
    ],
  };
}

/** One that asks a person, and only then counts. */
export function asksFirst(workflowId: string): FlowMade {
  const eventId = randomUUID();
  const day = '2027-01-04';
  const input = inputOf(eventId, 'asked', day);
  return {
    workflowId,
    trigger: { kind: 'clock', triggerVersion: 'v1' },
    grants: { operations: [TALLY], queries: [] },
    body: `
      const input = { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${J(field('tally_name'))}: 'asked', ${J(field('tally_counted_for'))}: event.day } };
      if (sdk.requestApproval('Shall I count?', ${J(TALLY)}, input)) sdk.operation(${J(TALLY)}, input);
    `,
    fixtures: [
      {
        event: {
          type: 'clock',
          eventId,
          clockId: randomUUID(),
          day,
          dueAt: '2027-01-04T12:00:00.000Z',
          late: 'false',
          recordTypeId: '',
          recordId: '',
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'requestApproval',
              summary: 'Shall I count?',
              operationId: TALLY,
              input,
            },
            result: true,
          },
          {
            call: { kind: 'operation', id: TALLY, input },
            result: { outcome: 'succeeded', readBack: null },
          },
        ],
      },
    ],
  };
}

/** The lists that Customize offers for clocks, for what failed, for the runs and
 * for what a person is told, as one change: what a press on each drafts. */
export function readyClockLists(workflows: readonly FlowMade[]) {
  const { authored } = flowRelease([tallyType, ...errandDesign]);
  let design: Record<string, unknown> = {
    ...authored,
    workflows: workflows.map(({ workflowId, trigger, grants }) => ({
      schemaVersion: 'v6',
      workflowId,
      trigger,
      grants,
      bodyDigest: 'a'.repeat(64),
    })),
  };
  const patches: unknown[] = [];
  for (const source of [CLOCK_SOURCE, WORKFLOW_FAILED_SOURCE, NOTICE_SOURCE]) {
    const drafted = readyList(source)(design) as { patches?: unknown[] };
    const more = drafted.patches ?? [drafted];
    const applied = applyCustomizationPatches(design as never, more as never);
    assert.equal(applied.status, 'applied', J(applied).slice(0, 900));
    ({ authored: design } = applied as never);
    patches.push(...more);
  }
  return { kind: 'changeSet', patches };
}

export const EVERY_DAY: CalendarRecurrenceRule = {
  pattern: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5, 6, 7], everyWeeks: 1 },
  at: '07:00',
  start: '2026-01-01',
};
