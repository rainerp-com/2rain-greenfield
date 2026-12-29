/**
 * START-1 on PostgreSQL: a made-up record type, a tally, that no code names, a
 * workflow of the company that counts three of them when its clock is due, and
 * the people whose clocks they are. Everything goes through Customize and the
 * calls a person has; only the hands of the clock are moved here.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CLOCK_SOURCE } from '../../packages/canonical-model/src/clock-source.js';
import { NOTICE_SOURCE } from '../../packages/canonical-model/src/notice-source.js';
import { WORKFLOW_FAILED_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { readyList } from './source-lists.js';
import { CLOCK_STARTS_WORKFLOW } from '../../packages/canonical-model/src/clock-start.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { calendarDays } from '../../packages/postgres-provider/src/daily-items.js';
import { PostgresSchedules } from '../../packages/postgres-provider/src/schedules.js';
import { registerWorkflowClocks } from '../../packages/postgres-provider/src/workflow-clock.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import { flowDesk, type FlowMade } from './workflow-flow-desk.js';
import {
  entity,
  field,
  flowRelease,
  operation,
  query,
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
  ],
};

/** Another one: an errand somebody has to report on. */
export const ERRAND = entity('errand');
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
    ],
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
] as const;
/** For each errand nobody reported on: one tally that carries its ID. */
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
    body: `sdk.operation(${J(TALLY)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${J(field('tally_name'))}: event.recordId, ${J(field('tally_counted_for'))}: event.day } });`,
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
              input: inputOf(eventId, recordId, day),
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
const inputOf = (recordId: string, name: string, day: string) => ({
  recordId,
  legalEntityId: COMPANY,
  values: {
    [field('tally_name')]: name,
    [field('tally_counted_for')]: day,
  },
});
const NAMES = ['first', 'second', 'third'] as const;
/** Five steps: the time, three tallies, and the time again. */
export function threeTallies(workflowId = 'three-tallies'): FlowMade {
  const eventId = randomUUID();
  const day = '2027-01-04';
  return {
    workflowId,
    trigger: { kind: 'clock', triggerVersion: 'v1' },
    grants: { operations: [TALLY], queries: [] },
    body: `
      sdk.now();
      ${J(NAMES)}.forEach((name, at) => {
        const recordId = event.eventId.slice(0, 24) + String(at + 1).padStart(12, '0');
        sdk.operation(${J(TALLY)}, { recordId, legalEntityId: event.legalEntityId, values: { ${J(field('tally_name'))}: name, ${J(field('tally_counted_for'))}: event.day } });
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
          { call: { kind: 'now' }, result: '2027-01-04T12:00:01.000Z' },
          ...NAMES.map((name, at) => ({
            call: {
              kind: 'operation',
              id: TALLY,
              input: inputOf(recordIdOf(eventId, at + 1), name, day),
            },
            result: { outcome: 'succeeded', readBack: null },
          })),
          { call: { kind: 'now' }, result: '2027-01-04T12:00:02.000Z' },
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

export const EVERY_DAY = {
  pattern: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5, 6, 7], everyWeeks: 1 },
  at: '07:00',
  start: '2026-01-01',
} as const;

export async function clockDesk(
  connection: PoolConfig,
  pool: Pool,
  slug: string,
  more: readonly unknown[] = [],
  types: readonly string[] = [],
) {
  const desk = await flowDesk(
    connection,
    pool,
    slug,
    ['tally', 'errand', ...types],
    [tallyType, ...errandDesign, ...more],
  );
  const { tenantId, environmentId, runtimePool, worker, scope } = desk;
  const schedules = new PostgresSchedules(runtimePool, calendarDays, [
    { id: CLOCK_STARTS_WORKFLOW, catchUp: 'latestOnly' },
  ]);
  /** An account of somebody who is here already. */
  const account = async (principalId: string, name: string) => {
    await pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
      [tenantId, environmentId, principalId, randomBytes(32), name],
    );
    return trustedContext({ tenantId, environmentId, principalId });
  };
  const approver = async () =>
    account(
      (
        await pool.query<{ id: string }>(
          'SELECT approving_human_id AS id FROM platform.release_approvals WHERE tenant_id=$1 AND approving_human_id IS NOT NULL LIMIT 1',
          [tenantId],
        )
      ).rows[0]!.id,
      'Ada',
    );
  return {
    ...desk,
    company: COMPANY,
    schedules,
    account,
    approver,
    /** A clock as its person sets it. */
    async set(
      person: TrustedRequestContext,
      workflowId: string,
      {
        overlap = 'skip',
        scheduleId = randomUUID(),
        rule = EVERY_DAY,
      }: {
        overlap?: string;
        scheduleId?: string;
        rule?: Readonly<Record<string, unknown>>;
      } = {},
    ) {
      await schedules.save(person, {
        companyId: COMPANY,
        scheduleId,
        kind: CLOCK_STARTS_WORKFLOW,
        rule,
        payload: { starts: { kind: 'workflow', id: workflowId }, overlap },
        expectedRevision: 0,
      });
      return scheduleId;
    },
    /** Its hands are moved: it was due on this day, so many minutes ago. */
    async due(scheduleId: string, day: string, minutes = 1) {
      const { rowCount } = await pool.query(
        `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-$3::integer*interval '1 minute',
             armed_at='2000-01-01' WHERE schedule_id=$1 AND state='active'`,
        [scheduleId, day, minutes],
      );
      assert.equal(rowCount, 1, 'the clock runs');
    },
    /** One pass over the clocks, as the host makes it every second. */
    look: () =>
      registerWorkflowClocks((run, each, start) =>
        desk.gateway.found(run, each, start),
      )(worker).poll(),
    /** What became of each day of a clock. */
    days: async (scheduleId: string) =>
      (
        await pool.query<{ day: string; state: string; reason: string | null }>(
          `SELECT occurrence_key::text AS day, state, coalesce(skip_reason, outcome->>'reason') AS reason
             FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key`,
          [scheduleId],
        )
      ).rows,
    clock: async (scheduleId: string) =>
      (
        await pool.query<{ state: string; suspended_reason: string | null }>(
          'SELECT state, suspended_reason FROM platform.schedules WHERE schedule_id=$1',
          [scheduleId],
        )
      ).rows[0]!,
    clockRuns: async (scheduleId: string) =>
      (
        await pool.query<{
          run_id: string;
          day: string;
          status: string;
          reason: string | null;
          late: boolean;
          record: string | null;
        }>(
          `SELECT r.run_id, i.schedule_day::text AS day, r.status, r.reason, i.late, i.trigger_record_id AS record
             FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id)
            WHERE i.schedule_id=$1 ORDER BY i.schedule_day, r.created_at`,
          [scheduleId],
        )
      ).rows,
    /** The names of the tallies there are, once for each time one was made. */
    tallies: async () =>
      (
        await pool.query<{ name: string }>(
          `SELECT x->'newState'->>'value' AS name FROM platform.trust_business_change_documents c,
               jsonb_array_elements(c.changes) x
            WHERE c.tenant_id=$1 AND c.record_type=$2 AND c.revision=1 AND x->>'fieldId'=$3 ORDER BY c.recorded_at`,
          [tenantId, entity('tally'), field('tally_name')],
        )
      ).rows.map(({ name }) => name),
    scope,
  };
}
export type ClockDesk = Awaited<ReturnType<typeof clockDesk>>;
