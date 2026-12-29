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
import {
  CLOCK_COLUMN,
  CLOCK_PROVIDER,
  CLOCK_SOURCE,
} from '../../packages/canonical-model/src/clock-source.js';
import { NOTICE_SOURCE } from '../../packages/canonical-model/src/notice-source.js';
import { WORKFLOW_FAILED_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { writePicture } from '../../packages/canonical-model/src/picture.js';
import { readyList } from './source-lists.js';
import type { CalendarRecurrenceRule } from '../../packages/canonical-model/src/calendar-recurrence.js';
import {
  CLOCK_STARTS_WORKFLOW,
  type ClockOverlap,
} from '../../packages/canonical-model/src/clock-start.js';
import { CURRENT_POLICY_RUNTIME_BINDINGS } from '../../packages/postgres-provider/src/current-policy.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { calendarDays } from '../../packages/postgres-provider/src/daily-items.js';
import { PostgresSchedules } from '../../packages/postgres-provider/src/schedules.js';
import {
  registerWorkflowClocks,
  workflowClockKind,
} from '../../packages/postgres-provider/src/workflow-clock.js';
import {
  createWorkflowClocks,
  type ClockAnswer,
} from '../../packages/postgres-provider/src/workflow-clocks.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { serveWorkflowClocks } from '../../packages/postgres-provider/src/workflow-clock-acts.js';
import type { ClockFinder } from '../../packages/postgres-provider/src/workflow-clock-found.js';
import type { WorkflowRunPin } from '../../packages/postgres-provider/src/workflow-execution.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import { flowDesk, type FlowMade } from './workflow-flow-desk.js';
import {
  entity,
  field,
  flowRelease,
  operation,
  companyOf,
  query,
  relation,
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

const PARTY = 'northstar.app:entity.party';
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
    ['tally', 'errand', 'round', ...types],
    [tallyType, ...errandDesign, ...more],
  );
  const { tenantId, environmentId, runtimePool, worker, scope } = desk;
  const schedules = new PostgresSchedules(runtimePool, calendarDays, [
    { id: CLOCK_STARTS_WORKFLOW, catchUp: 'latestOnly' },
  ]);
  const clocks = serveWorkflowClocks(
    runtimePool,
    createWorkflowClocks(runtimePool),
  );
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
  /** The tallies there are, once for each time one was made. */
  const made = async () =>
    (
      await pool.query<{ name: string; found: string | null; by: string }>(
        `SELECT max(x->'newState'->>'value') FILTER (WHERE x->>'fieldId'=$3) AS name,
                max(x->'newState'->>'value') FILTER (WHERE x->>'fieldId'=$4) AS found,
                c.execution_principal_kind || ' for ' || coalesce(c.initiating_human_id::text, 'nobody') AS by
           FROM platform.trust_business_change_documents c, jsonb_array_elements(c.changes) x
          WHERE c.tenant_id=$1 AND c.record_type=$2 AND c.revision=1 AND c.execution_principal_kind='AUTOMATION'
          GROUP BY c.change_document_id, c.recorded_at, c.execution_principal_kind, c.initiating_human_id ORDER BY c.recorded_at`,
        [
          tenantId,
          entity('tally'),
          ...['tally_name', 'tally_found'].map((one) =>
            field(one).replace(':', '.'),
          ),
        ],
      )
    ).rows;
  const query = (sql: string, values: readonly unknown[] = []) =>
    pool.query(sql, [tenantId, environmentId, ...values]);
  /** Somebody of the company with these roles and no other. */
  const somebody = async (
    name: string,
    ...roles: readonly {
      /** The company's own role it is; without one, a role of no name. */
      readonly key?: string;
      readonly may?: readonly (readonly [type: string, act: string])[];
      /** They may open Customize. */
      readonly opens?: true;
      /** For one company alone. */
      readonly company?: string;
    }[]
  ) => {
    const principalId = randomUUID();
    for (const { key, may = CLOCK_RIGHTS, opens, company } of roles) {
      const roleId = randomUUID();
      await query(
        'INSERT INTO platform.current_policy_roles (tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
        [roleId, key ? `staff-business:${key}:${roleId}` : `role-${roleId}`],
      );
      for (const [permissionId, resourceId] of [
        ...CURRENT_POLICY_RUNTIME_BINDINGS.map((one) => [
          one.permissionId,
          one.resourceId,
        ]),
        ...may.map(([type, act]) => [
          `northstar.app:permission.custom_${type}_${act}`,
          entity(type),
        ]),
        ...(opens
          ? [
              [
                'northstar.runtime:permission.customize_author',
                'northstar.runtime:customization.application',
              ],
            ]
          : []),
      ])
        await query(
          'INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
          [roleId, permissionId, resourceId],
        );
      await query(
        'INSERT INTO platform.current_policy_memberships (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
        [principalId, roleId, company ?? null],
      );
    }
    return account(principalId, name);
  };
  /** The errands there are, and what was reported of them. */
  const named = new Map<string, string>();
  const revisions = new Map<string, number>();
  const open = new Set<string>();
  const errand = async (name: string, report?: string) => {
    const { recordId } = await desk.world.create('custom_errand', {
      name,
      ...(report && { report }),
    });
    named.set(recordId, name);
    revisions.set(recordId, 1);
    if (!report) open.add(recordId);
    return recordId;
  };
  const reports = async (recordId: string, report: string | null) => {
    const revision = revisions.get(recordId)!;
    const done = await desk.world.invoke('custom_errand_update', {
      recordId,
      expectedRevision: revision,
      patch: { [field('errand_report')]: report },
    });
    assert.equal(done.outcome, 'succeeded', J(done));
    revisions.set(recordId, revision + 1);
    if (report) open.delete(recordId);
    else open.add(recordId);
  };
  /** Every errand is reported on: none is looked for any more. */
  const settle = async () => {
    const all = [...open];
    for (let from = 0; from < all.length; from += 10)
      await Promise.all(
        all.slice(from, from + 10).map((one) => reports(one, 'Done')),
      );
  };
  /** The clocks as a host has them, with its own way to look through a view. */
  const looks = (
    waitMs: number,
    find: ClockFinder = (run, each, start) =>
      desk.gateway.found(run, each, start),
  ) => registerWorkflowClocks(find, waitMs)(worker);
  return {
    ...desk,
    errands: { named, errand, reports, settle },
    query,
    somebody,
    /** The pins that a run of a workflow by the clock would have now. */
    pin: async (workflowId: string): Promise<WorkflowRunPin> => {
      const { rows } = await query(
        `SELECT d.tenant_id, d.environment_id, d.release_id, d.automation_principal_id, d.grants, w.approver_id, w.approver_grants,
                w.release_root, w.pointer_id, w.fence::text AS initial_fence, w.fence::text AS execution_fence, '{}'::jsonb AS unattended_operations
           FROM platform.active_release_pointers p
           JOIN platform.workflow_activation_watermarks w ON (w.tenant_id,w.environment_id,w.pointer_id,w.fence)=(p.tenant_id,p.environment_id,p.pointer_id,p.fence)
           JOIN platform.workflow_definitions d ON (d.tenant_id,d.environment_id,d.release_id)=(w.tenant_id,w.environment_id,w.release_id)
          WHERE (p.tenant_id,p.environment_id,d.workflow_id)=($1,$2,$3)`,
        [workflowId],
      );
      return {
        ...(rows[0] as object),
        run_id: randomUUID(),
        instance_id: randomUUID(),
        legal_entity_id: COMPANY,
        kind: 'clock',
      } as WorkflowRunPin;
    },
    /** The list "Clocks" as a person reads it: its words, by column. */
    async list(person: TrustedRequestContext, company: string = COMPANY) {
      const found = await engineSourceReader(CLOCK_PROVIDER).prepare!({
        pool: runtimePool,
        view: await desk.gateway.loadView(person),
        company,
        sourceId: CLOCK_SOURCE,
      } as never);
      assert.ok(found?.kind === 'rows', J(found));
      return new Map(
        found.rows.map(({ rowId, values }) => [
          rowId,
          {
            when: values[CLOCK_COLUMN.when],
            last: values[CLOCK_COLUMN.last],
            went: values[CLOCK_COLUMN.went],
            clockOf: values[CLOCK_COLUMN.clockOf],
            owner: values[CLOCK_COLUMN.owner],
            next: values[CLOCK_COLUMN.next],
          },
        ]),
      );
    },
    /** One button on a row, as its form asks and its review runs it. */
    async press(
      person: TrustedRequestContext,
      kind: string,
      rowId: string,
      answers: Readonly<Record<string, string>> = {},
      requestKey: string = randomUUID(),
      company: string = COMPANY,
    ) {
      const view = await desk.gateway.loadView(person);
      const engine = desk.engines.of(kind)!;
      const thing = { entityId: null, recordId: null, company, rowId };
      if (!(await engine.may(view, thing, answers)))
        return { said: 'no button', parts: '', picture: [] };
      const did = await engine.did?.(view, thing, requestKey);
      if (did)
        return {
          said: did.says.join(' '),
          parts: 'done already',
          picture: [],
        };
      const read = await engine.read(view, thing, answers, {
        filled: true,
        search: {},
      });
      if (read.kind !== 'review')
        return {
          said:
            read.kind === 'refused'
              ? read.reason
              : read.kind === 'ask'
                ? (read.problem ?? 'asked')
                : read.says,
          parts: '',
          picture: [],
        };
      const done = await read.run({
        requestKey,
        proof: null,
        stillAgreed: () => true,
        carry: null,
      });
      const picture = read.parts.find((part) => part.kind === 'picture');
      return {
        said: done.kind === 'done' ? done.says.join(' ') : done.reason,
        parts: J(read.parts),
        /** What its picture says, a text each. */
        picture: picture
          ? writePicture(picture.picture, new Map(), () => '#').texts
          : [],
      };
    },
    /** One of the acts on a run, asked of the database itself. */
    asks: async (
      person: TrustedRequestContext,
      act: string,
      run: string,
      more: readonly unknown[] = [],
    ) =>
      withTrustedRequestTransaction(
        runtimePool,
        person,
        async (client) =>
          (
            await client.query<{ done: boolean }>(
              `SELECT platform.${act}(${[run, ...more].map((_, at) => `$${String(at + 1)}`).join(',')}) AS done`,
              [run, ...more],
            )
          ).rows[0]!.done,
        'read committed',
      ),
    /** Every run that is open is stopped, and every start that waits. */
    async stopAll() {
      await query(
        "UPDATE platform.workflow_deferred_starts SET disposition='dismissed' WHERE (tenant_id,environment_id,disposition)=($1,$2,'deferred')",
      );
      await query(
        "UPDATE platform.workflow_runs SET status='CANCELLED', reason='stopped-by-person' WHERE (tenant_id,environment_id,status)=($1,$2,'RUNNABLE')",
      );
    },
    /** Every run that is open has kept failing, and those that waited begin and
     * are left open. How many failed. */
    async fail(): Promise<number> {
      const { rowCount } = await query(
        "UPDATE platform.workflow_runs SET status='QUARANTINED', reason='kept-failing' WHERE (tenant_id,environment_id,status)=($1,$2,'RUNNABLE')",
      );
      await query(
        "UPDATE platform.workflow_deferred_starts SET not_before=clock_timestamp() WHERE (tenant_id,environment_id,disposition)=($1,$2,'deferred')",
      );
      await desk.claim();
      return rowCount ?? 0;
    },
    /** A failed run as somebody is told of it. */
    failed: async (person: TrustedRequestContext, run: string) =>
      (
        await desk.answers.runs(await desk.gateway.loadView(person), {
          run,
          failed: true,
        })
      ).runs[0],
    goOn: async (person: TrustedRequestContext, run: string) =>
      desk.answers.tryAgain(await desk.gateway.loadView(person), run),
    putAway: async (person: TrustedRequestContext, run: string) =>
      desk.answers.stop(await desk.gateway.loadView(person), run),
    /** How often a step of a run was tried and written down as failed. */
    tries: async (run: string) =>
      (
        await query(
          `SELECT count(*)::int AS tries FROM platform.workflow_journal WHERE (tenant_id,environment_id,run_id,kind)=($1,$2,$3,'CONTROL')
              AND convert_from(canonical_bytes,'UTF8')::jsonb->>'reason'='try-failed'`,
          [run],
        )
      ).rows[0]!.tries as number,
    /** The worker's own clock, moved on from the real time: how long a step that
     * failed waits is counted from when that was written down. */
    later: (milliseconds: number) =>
      desk.later(Math.max(0, Date.now() - desk.now()) + milliseconds),
    /** A right of somebody is taken from them, or given back. */
    right: (
      person: TrustedRequestContext,
      [type, act]: readonly [string, string],
      held: boolean,
    ) =>
      query(
        `UPDATE platform.current_policy_permission_grants g SET revoked_at=CASE WHEN $5 THEN NULL ELSE clock_timestamp() END
          FROM platform.current_policy_memberships m WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
           AND (g.tenant_id,g.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)`,
        [
          person.principalId,
          `northstar.app:permission.custom_${type}_${act}`,
          held,
        ],
      ),
    /** Somebody may approve changes from now on, and so may stop a run. */
    approves: (person: TrustedRequestContext) =>
      pool.query(
        `INSERT INTO platform.release_approver_eligibility_events (tenant_id,policy_version,authority_event_id,principal_id,eligible,changed_by)
         SELECT $1, max(policy_version)+1, gen_random_uuid(), $2, true, $2 FROM platform.release_approver_eligibility_events WHERE tenant_id=$1`,
        [tenantId, person.principalId],
      ),
    /** An account is closed, or opened again. */
    standing: (person: TrustedRequestContext, active: boolean) =>
      query(
        "UPDATE platform.staff_accounts SET status=CASE WHEN $4 THEN 'active' ELSE 'inactive' END WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)",
        [person.principalId, active],
      ),
    /** The record that this person is, in the company's own books. */
    async is(person: TrustedRequestContext, name: string) {
      const recordId = randomUUID();
      const its = (one: string) => `northstar.app:field.party_${one}`;
      await desk.world.invoke('party_create', {
        recordId,
        values: { [its('name')]: name, [its('number')]: recordId.slice(0, 8) },
        relations: {},
      });
      await desk.world.invoke('party_role_create', {
        recordId: randomUUID(),
        values: {
          [its('role_kind')]: 'northstar.app:option.worker',
          [its('role_status')]: 'northstar.app:option.active',
        },
        relations: { 'northstar.app:relation.party_role_party': recordId },
      });
      await query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
         VALUES($1,$2,$3,$4,$5,$3)`,
        [person.principalId, PARTY, recordId],
      );
      return recordId;
    },
    /** One more company of the same customer. */
    async secondCompany() {
      const recordId = randomUUID();
      const its = (name: string) => `northstar.app:field.legal_entity_${name}`;
      await desk.world.invoke('legal_entity_create', {
        recordId,
        values: {
          [its('code')]: recordId.slice(0, 8),
          [its('name')]: 'Second yard',
          [its('is_default')]: false,
          [its('status')]: 'northstar.app:option.legal_entity_status_active',
        },
      });
      return recordId;
    },
    /** A workflow is given to somebody, by who may. */
    async give(
      by: TrustedRequestContext,
      workflowId: string,
      person: TrustedRequestContext,
    ) {
      assert.equal(
        await clocks.own(
          await desk.gateway.loadView(by),
          COMPANY,
          workflowId,
          person.principalId,
        ),
        true,
      );
    },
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
        key = randomUUID(),
        rule = EVERY_DAY,
        leavesOut = false,
        says = 'done',
        company = COMPANY,
      }: {
        overlap?: ClockOverlap;
        key?: string;
        rule?: CalendarRecurrenceRule;
        leavesOut?: boolean;
        says?: ClockAnswer;
        company?: string;
      } = {},
    ) {
      const view = await desk.gateway.loadView(person);
      const shown = (await clocks.standing(view, company)).find(
        (one) => one.workflowId === workflowId,
      );
      assert.equal(
        await clocks.set(view, company, {
          key,
          workflowId,
          rule,
          overlap,
          leavesOut,
          instead: shown?.clock?.clockId ?? null,
        }),
        says,
      );
      return key;
    },
    clocks,
    /** Its hands are moved: it was due on this day, so many minutes ago. */
    async due(scheduleId: string, day: string, minutes = 0) {
      const { rowCount } = await pool.query(
        `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-$3::integer*interval '1 minute',
             armed_at='2000-01-01' WHERE schedule_id=$1 AND state='active'`,
        [scheduleId, day, minutes],
      );
      assert.equal(rowCount, 1, 'the clock runs');
    },
    /** The second of a "Start now" is over. */
    pressed: (key: string) =>
      query(
        "UPDATE platform.schedules SET armed_at='2000-01-01', next_due_at=clock_timestamp() - interval '1 second' WHERE (tenant_id,environment_id,schedule_id)=($1,$2,$3)",
        [key],
      ),
    /** One pass over the clocks, as the host makes it every second; here it is
     * waited for to its end. */
    look: () => looks(300_000).poll(),
    looks,
    /** A worker whose lease ran out goes on with the start it had taken up. */
    startsAnyway: async (
      person: TrustedRequestContext,
      scheduleId: string,
      day: string,
      id: string,
    ) => {
      return workflowClockKind(worker, (run, each, start) =>
        desk.gateway.found(run, each, start),
      ).run(
        {
          scope: { tenantId, environmentId },
          companyId: COMPANY,
          scheduleId,
          occurrenceKey: day,
          payload: {
            starts: { kind: 'workflow', id },
            overlap: 'beside',
            owner: person.principalId,
          },
        } as never,
        null as never,
      );
    },
    /** The day it is in the company. */
    today: async () =>
      (await clocks.today(
        await desk.gateway.loadView(await approver()),
        COMPANY,
      ))!.day,
    /** The clock that a workflow has now. */
    shown: async (person: TrustedRequestContext, workflowId: string) =>
      (
        await clocks.standing(await desk.gateway.loadView(person), COMPANY)
      ).find((one) => one.workflowId === workflowId)!.clock!.clockId,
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
    made,
    tallies: async () => (await made()).map(({ name }) => name),
    scope,
  };
}
export type ClockDesk = Awaited<ReturnType<typeof clockDesk>>;
