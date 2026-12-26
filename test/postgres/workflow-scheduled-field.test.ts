// postgres-suite: postgres-120 (estimate 516 s)
/**
 * X4-DATE-TRIGGERS (ADR-0073 A1 scheduledOnField). A tenant Job with a
 * Scheduled date starts a workflow three days before that date: the scoped
 * worker derives one registration per job from the stored date, fires it once
 * when the instant arrives (an injected clock), and the run creates a Prep
 * task linked to the job in the job's own company. An edited date reschedules,
 * an archive cancels, a date already past starts nothing, an anchor still
 * ahead fires at once, activation never fires a burst for old jobs, and a date
 * edited after it fired never fires again. The schema-level proofs isolate
 * the firing guard, the occurrence key and the stale-value re-read.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import {
  PostgresWorkflowConsumer,
  WorkflowDateRowsDeferred,
} from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { datesHeldElsewhere } from '../../packages/canonical-model/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { payloadOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { ScheduledOnFieldTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import { resolveScheduleInstant } from '../../packages/canonical-model/src/workflow-schedule.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { utcDay } from '../helpers/one-day.js';

const NS = 'northstar.app';
const local = (name: string) => `${NS}:${name}`;
const job = local('entity.custom_job');
const prep = local('entity.custom_prep_task');
const jobName = local('field.custom_job_name');
const jobDate = local('field.custom_job_scheduled_date');
const prepName = local('field.custom_prep_task_name');
const prepCreate = local('operation.custom_prep_task_create');
const toJob = local('relation.custom_prep_task_job');
const trigger = ScheduledOnFieldTriggerSchema.parse({
  kind: 'scheduledOnField',
  triggerVersion: 'v1',
  recordTypeId: job,
  fieldId: jobDate,
  fieldContract: { logicalType: 'date', zoneSource: 'companyBusinessCalendar' },
  offset: { direction: 'before', amount: 3, unit: 'civilDays' },
});
const WORKFLOW = 'job-prep';
const DAY = 86_400_000;
/** The UTC civil date `days` from now. */
const day = utcDay;

test(
  'a date field starts one pinned run per record when its offset instant arrives, in its own company',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-scheduled',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'workflow-scheduled';
        const seeded = await startComposedApplication({
          databaseUrl,
          tenantSlug,
          port: 0,
          seedProfile: 'distributor',
        });
        await seeded.close();
        const runtime = await openComposedApplicationRuntime({
          databaseUrl,
          tenantSlug,
        });
        const customization = await openCustomizeService({
          databaseUrl,
          tenantSlug,
        });
        const workerPool = rolePool(
          databaseUrl,
          'north_star_workflow_worker',
          2,
        );
        const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
        try {
          const { tenantId, environmentId } = runtime.identity;
          const scope = { tenant_id: tenantId, environment_id: environmentId };
          const world = worldOver(runtime, 'postgres');
          const service = customization.service;
          const activate = async (patch: unknown, digest?: string) => {
            const draft = await service.draft(
              patch as never,
              digest === undefined ? 'declarativeEditor' : 'conversationalAi',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            const approval = await service.approve(
              draft.patchId,
              ...(digest === undefined ? [] : [draft.workflowReviewDigest]),
            );
            await service.activate(draft.patchId);
            return approval;
          };
          const approval = await activate({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Job',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text' },
                  { label: 'Scheduled date', type: 'date' },
                ],
              },
              {
                kind: 'addRecordType',
                label: 'Prep task',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
              },
              {
                kind: 'addLink',
                entity: prep,
                label: 'Job',
                target: job,
                required: false,
              },
            ],
          });
          const approver = (
            await pool.query<{ approving_human_id: string }>(
              `SELECT approving_human_id FROM platform.release_approvals
                WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`,
              [tenantId, environmentId, approval.activationAttemptId],
            )
          ).rows[0]!.approving_human_id;
          const operator = await trustedContext({
            tenantId,
            environmentId,
            principalId: approver,
          });
          const bindings = ['create', 'read'].flatMap((action) =>
            ['custom_prep_task', 'custom_job'].map((type) => ({
              action,
              permissionId: local(`permission.${type}_${action}`),
              resourceId: local(`entity.${type}`),
            })),
          );
          await provisionLocalDemoAuthorization(
            pool,
            {
              tenantId,
              environmentId,
              principalId: workflowAutomationPrincipal(
                tenantId,
                environmentId,
                WORKFLOW,
              ),
            },
            bindings,
            'workflow-scheduled-automation',
          );
          await provisionLocalDemoAuthorization(
            pool,
            operator,
            bindings,
            'workflow-scheduled-approver',
          );

          const otherCompany = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [local('field.legal_entity_code')]: 'FIELD-B',
              [local('field.legal_entity_name')]: 'Second branch',
              [local('field.legal_entity_is_default')]: false,
              [local('field.legal_entity_status')]: local(
                'option.legal_entity_status_active',
              ),
            },
          });
          const revisions = new Map<string, number>();
          const schedule = async (
            company: string,
            name: string,
            on: string,
          ) => {
            const recordId = randomUUID();
            const result = await world.invoke('custom_job_create', {
              recordId,
              legalEntityId: company,
              values: { [jobName]: name, [jobDate]: on },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            revisions.set(recordId, 1);
            return recordId;
          };
          const reschedule = async (recordId: string, on: string | null) => {
            const expectedRevision = revisions.get(recordId)!;
            const result = await world.invoke('custom_job_update', {
              recordId,
              expectedRevision,
              patch: { [jobDate]: on },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            revisions.set(recordId, expectedRevision + 1);
          };
          const archive = async (recordId: string) => {
            const result = await world.invoke('custom_job_archive', {
              recordId,
              expectedRevision: revisions.get(recordId)!,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };

          // Before the workflow: one job whose instant passes before the
          // activation (never fires), one still ahead (armed at activation).
          const early = await schedule(COMPANY, 'Early', day(2));
          const standing = await schedule(COMPANY, 'Standing', day(30));

          const gateways = new PostgresWorkflowGateway(
            runtimePool,
            INVENTORY_WRITE_INVARIANTS,
          );
          const view = await gateways.loadView(operator);
          const grants = { queries: [], operations: [prepCreate] };
          const sdk = generateWorkflowSdk(
            view,
            grants,
            undefined,
            undefined,
            trigger,
          );
          assert.match(
            sdk.declarations,
            /type TriggerEvent = Readonly<\{ type: 'scheduledOnField'; eventId: string; recordTypeId: 'northstar\.app:entity\.custom_job'; recordId: string; fieldId: 'northstar\.app:field\.custom_job_scheduled_date'; anchor: string; dueAt: string; legalEntityId: string \}>;/u,
          );
          const prepLiteral = `{ recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(prepName)}: 'Prep ' + event.anchor }, relations: { ${JSON.stringify(toJob)}: event.recordId } }`;
          // The body acts only on the field the event names, so a completed
          // prep task also proves the event carried the field and the anchor.
          const body = `if (event.fieldId === ${JSON.stringify(jobDate)} && /^\\d{4}-\\d{2}-\\d{2}$/.test(event.anchor) && event.dueAt.endsWith('Z')) sdk.operation(${JSON.stringify(prepCreate)}, ${prepLiteral});`;
          const fixtureEvent = {
            type: 'scheduledOnField' as const,
            eventId: randomUUID(),
            recordTypeId: job,
            recordId: randomUUID(),
            fieldId: jobDate,
            anchor: '2027-03-10',
            dueAt: '2027-03-07T07:00:00.000Z',
            legalEntityId: COMPANY,
          };
          const bodyDigest = await withTrustedRequestTransaction(
            runtimePool,
            operator,
            (client) =>
              storeWorkflowBundle(client, operator, {
                body,
                executable: compileWorkflowBody(body, sdk).executable,
                authoredBy: operator.principalId,
                fixtures: [
                  {
                    event: fixtureEvent,
                    effects: [
                      {
                        call: {
                          kind: 'operation',
                          id: prepCreate,
                          input: {
                            recordId: fixtureEvent.eventId,
                            legalEntityId: fixtureEvent.legalEntityId,
                            values: { [prepName]: 'Prep 2027-03-10' },
                            relations: { [toJob]: fixtureEvent.recordId },
                          },
                        },
                        result: {
                          outcome: 'succeeded',
                          readBack: {
                            recordId: fixtureEvent.eventId,
                            revision: 1,
                            values: {},
                          },
                        },
                      },
                    ],
                  } as never,
                ],
              }),
          );
          await activate(
            {
              kind: 'saveWorkflow',
              workflow: {
                schemaVersion: 'v6',
                workflowId: WORKFLOW,
                trigger,
                bodyDigest,
                grants,
              },
            },
            '',
          );
          assert.deepEqual(
            (
              await pool.query(
                `SELECT w.definition_bindings->$3->>'recordType' AS record_type,
                        w.definition_bindings->$3->>'fieldId' AS field_id,
                        w.definition_bindings->$3->'schedule' AS schedule
                   FROM platform.workflow_activation_watermarks AS w
                   JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id, fence, release_id)
                  WHERE w.tenant_id = $1 AND w.environment_id = $2`,
                [tenantId, environmentId, WORKFLOW],
              )
            ).rows,
            [
              {
                record_type: job,
                field_id: jobDate,
                schedule: {
                  fieldContract: trigger.fieldContract,
                  offset: trigger.offset,
                },
              },
            ],
            'the approval binds the record type, the field and the schedule',
          );
          // SHOP-PLAN-2: a work plan never writes a date an automation starts
          // by; before it was approved the release had none to read.
          const heldBy = async (one: typeof view) =>
            datesHeldElsewhere(
              await payloadOf(runtimePool, one, PROJECTION_FAMILY_IDS.workflow),
            ).has(jobDate);
          assert.deepEqual(
            [
              await heldBy(view),
              await heldBy(await gateways.loadView(operator)),
            ],
            [false, true],
          );

          const home = await schedule(COMPANY, 'Roof', day(10));
          const away = await schedule(otherCompany, 'Boiler', day(10));
          const edited = await schedule(COMPANY, 'Wiring', day(10));
          const archived = await schedule(COMPANY, 'Drains', day(10));
          const late = await schedule(COMPANY, 'Late', day(2));
          const past = await schedule(COMPANY, 'Past', day(-5));

          // Customize's own verification writes and archives jobs in this
          // tenant (s1b saw the same); the journey reads only its own.
          const journey = [
            early,
            standing,
            home,
            away,
            edited,
            archived,
            late,
            past,
          ];
          let clock = new Date();
          const consumer = new PostgresWorkflowConsumer(
            workerPool,
            () => clock,
          );
          assert.equal(
            await consumer.claim(scope),
            1,
            'only the job entered with its instant past but its date ahead fires at once',
          );
          const registrations = async () =>
            Object.fromEntries(
              (
                await pool.query<{
                  record_id: string;
                  status: string;
                  reason: string | null;
                }>(
                  `SELECT record_id, status, reason FROM platform.workflow_date_registrations
                    WHERE tenant_id = $1 AND workflow_id = $2 AND record_id = ANY($3::uuid[])`,
                  [tenantId, WORKFLOW, journey],
                )
              ).rows.map((r) => [
                r.record_id,
                r.reason ? `${r.status}/${r.reason}` : r.status,
              ]),
            );
          assert.deepEqual(
            await registrations(),
            {
              [early]: 'past/pre-activation',
              [standing]: 'armed',
              [home]: 'armed',
              [away]: 'armed',
              [edited]: 'armed',
              [archived]: 'armed',
              [late]: 'fired/started',
              [past]: 'past/already-past',
            },
            'each job has one registration from its stored date',
          );
          const armed = (
            await pool.query<{
              anchor: string;
              due_at: Date;
              time_zone: string;
              day_boundary: string;
              tzdb_version: string;
              boundary_rule: string;
            }>(
              `SELECT anchor, due_at, time_zone, day_boundary::text, tzdb_version, boundary_rule
                 FROM platform.workflow_date_registrations WHERE tenant_id = $1 AND record_id = $2`,
              [tenantId, home],
            )
          ).rows[0]!;
          const expected = resolveScheduleInstant({
            anchor: armed.anchor,
            fieldContract: trigger.fieldContract,
            offset: trigger.offset,
            zone: armed.time_zone,
            dayBoundary: armed.day_boundary,
          });
          assert.ok(expected.status === 'resolved');
          assert.equal(armed.anchor, day(10));
          assert.equal(
            armed.due_at.toISOString(),
            expected.dueAt,
            'the registration records the instant three civil days before, at the company’s business-day boundary',
          );
          assert.equal(armed.boundary_rule, 'northstar.schedule-boundary/v1');
          assert.ok(armed.tzdb_version.length > 0);

          // An edit before the instant reschedules; an archive cancels.
          await reschedule(edited, day(20));
          await archive(archived);
          clock = new Date(Date.now() + 8.5 * DAY);
          assert.equal(
            await consumer.claim(scope),
            2,
            'the two jobs due seven days out fire, one per company',
          );
          assert.equal(
            await consumer.claim(scope),
            0,
            'a repeated poll starts no second run',
          );
          const after = await registrations();
          assert.equal(
            after[edited],
            'armed',
            'the edited date was rescheduled',
          );
          assert.equal(after[archived], 'closed/archived');
          assert.equal(after[home], 'fired/started');
          assert.equal(after[away], 'fired/started');

          // v1 fires once per record per field: an edit after it fired never
          // fires again, while the rescheduled and the standing jobs fire.
          await reschedule(home, day(30));
          clock = new Date(Date.now() + 40 * DAY);
          assert.equal(await consumer.claim(scope), 2);
          assert.equal(await consumer.claim(scope), 0);
          const final = await registrations();
          assert.deepEqual(
            [
              final[home],
              final[edited],
              final[standing],
              final[early],
              final[archived],
            ],
            [
              'fired/started',
              'fired/started',
              'fired/started',
              'past/pre-activation',
              'closed/archived',
            ],
          );

          const instances = (
            await pool.query<{
              trigger_record_id: string;
              legal_entity_id: string;
              run_id: string;
              event_id: string;
            }>(
              `SELECT i.trigger_record_id, i.legal_entity_id, r.run_id, i.event_id
                 FROM platform.workflow_instances AS i
                 JOIN platform.workflow_runs AS r USING (tenant_id, environment_id, instance_id, workflow_id)
                WHERE i.tenant_id = $1 ORDER BY i.trigger_record_id`,
              [tenantId],
            )
          ).rows;
          assert.deepEqual(
            instances.map((i) => [i.trigger_record_id, i.legal_entity_id]),
            [
              [home, COMPANY],
              [away, otherCompany],
              [edited, COMPANY],
              [late, COMPANY],
              [standing, COMPANY],
            ].sort((a, b) => a[0]!.localeCompare(b[0]!)),
            'one run per fired job, each in its job’s own company',
          );
          assert.deepEqual(
            (
              await pool.query<{ kind: string; disposition: string }>(
                `SELECT c.kind, d.disposition, count(*)::int AS n
                   FROM platform.record_creation_occurrences AS c
                   JOIN platform.workflow_record_dispositions AS d USING (tenant_id, environment_id, occurrence_id)
                  WHERE c.tenant_id = $1 AND c.kind = 'scheduled'
                  GROUP BY 1, 2`,
                [tenantId],
              )
            ).rows,
            [{ kind: 'scheduled', disposition: 'CLAIMED', n: 5 }],
            'each firing is one claimed scheduled occurrence',
          );

          const execution = new PostgresWorkflowExecution(
            workerPool,
            runtimePool,
            gateways,
          );
          for (const { run_id } of instances) {
            for (let step = 0; step < 4; step += 1) {
              await execution.step(scope, run_id);
              const status = (
                await pool.query<{ status: string }>(
                  'SELECT status FROM platform.workflow_runs WHERE run_id = $1',
                  [run_id],
                )
              ).rows[0]!.status;
              if (status !== 'RUNNABLE') break;
            }
          }
          const runs = (
            await pool.query<{ status: string; reason: string | null }>(
              `SELECT status, reason FROM platform.workflow_runs WHERE tenant_id = $1`,
              [tenantId],
            )
          ).rows;
          assert.deepEqual(
            runs.map((r) => r.status),
            Array(5).fill('COMPLETED'),
            JSON.stringify(runs),
          );
          // The prep task id is the event id: the occurrence's source write.
          // Its company is the job's: the run re-derived scope from the
          // scheduled occurrence chain.
          const prepCompanies = (
            await pool.query<{ company_id: string; n: number }>(
              `SELECT company_id, count(*)::int AS n FROM platform.record_creation_occurrences
                WHERE tenant_id = $1 AND record_type = $2 AND kind = 'created'
                  AND record_id = ANY($3::uuid[])
                GROUP BY company_id ORDER BY n DESC`,
              [tenantId, prep, instances.map((i) => i.event_id)],
            )
          ).rows;
          assert.deepEqual(
            Object.fromEntries(prepCompanies.map((r) => [r.company_id, r.n])),
            { [COMPANY]: 4, [otherCompany]: 1 },
            'each prep task is created in its job’s own company',
          );

          // ---- Fix round: engine writes (F1, N1) and a bad value (F2) ----
          // A capability executor writes rows with no change document of its
          // own: the same shape as a direct row write here. The stored date
          // is the only source a registration reads.
          const store = (
            await pool.query<{
              physical_table: string;
              identity_column: string;
            }>(
              'SELECT physical_table, identity_column FROM north_star_internal.workflow_date_source($1, $2, $3)',
              [tenantId, environmentId, WORKFLOW],
            )
          ).rows[0]!;
          const dateColumn = (
            await pool.query<{ column_name: string }>(
              `SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND table_name = $1 AND data_type = 'date'`,
              [store.physical_table],
            )
          ).rows.map((r) => r.column_name);
          assert.equal(dateColumn.length, 1, 'the job stores one date');
          // Every stored column but the generated ones, as an engine writes.
          const storedColumns = (
            await pool.query<{ column_name: string }>(
              `SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND table_name = $1
                  AND is_generated = 'NEVER' AND identity_generation IS DISTINCT FROM 'ALWAYS'
                ORDER BY ordinal_position`,
              [store.physical_table],
            )
          ).rows
            .map((r) => quote(r.column_name))
            .join(', ');
          const table = `north_star_module.${quote(store.physical_table)}`;
          const engineCopy = async (
            from: string,
            recordId: string,
            company: string,
            on: string,
          ) =>
            pool.query(
              `INSERT INTO ${table} (${storedColumns})
               SELECT ${storedColumns} FROM jsonb_populate_record(NULL::${table},
                 (SELECT to_jsonb(r) || jsonb_build_object($2::text, $3::uuid, 'legal_entity_id', $4::uuid,
                   'revision', 1, 'archived_at', NULL, $5::text, $6::date)
                    FROM ${table} AS r
                   WHERE r.tenant_id = $7 AND r.${quote(store.identity_column)} = $1))`,
              [
                from,
                store.identity_column,
                recordId,
                company,
                dateColumn[0],
                on,
                tenantId,
              ],
            );
          const sources = async (records: readonly string[]) =>
            Object.fromEntries(
              (
                await pool.query<{
                  record_id: string;
                  company_id: string;
                  status: string;
                  reason: string | null;
                  source: string;
                  source_change_document_id: string | null;
                }>(
                  `SELECT record_id, company_id, status, reason, source, source_change_document_id
                     FROM platform.workflow_date_registrations
                    WHERE tenant_id = $1 AND workflow_id = $2 AND record_id = ANY($3::uuid[])`,
                  [tenantId, WORKFLOW, records],
                )
              ).rows.map((r) => [
                `${r.record_id} ${r.company_id}`,
                `${r.reason ? `${r.status}/${r.reason}` : r.status} ${r.source}${r.source_change_document_id ? ' +doc' : ''}`,
              ]),
            );
          const engineSets = (recordId: string, on: string | null) =>
            pool.query(
              `UPDATE ${table} SET ${quote(dateColumn[0]!)} = $3::date, revision = revision + 1
                WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
              [tenantId, recordId, on],
            );
          const undated = async (name: string) => {
            const recordId = randomUUID();
            const created = await world.invoke('custom_job_create', {
              recordId,
              legalEntityId: COMPANY,
              values: { [jobName]: name },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return recordId;
          };
          const registrationOf = async (
            record: string,
            company: string = COMPANY,
          ) =>
            (
              await pool.query<{ registration_id: string }>(
                `SELECT registration_id FROM platform.workflow_date_registrations
                  WHERE tenant_id = $1 AND record_id = $2 AND company_id = $3`,
                [tenantId, record, company],
              )
            ).rows[0]!.registration_id;
          const fires = (registration: string) =>
            withScopedWorker(
              workerPool,
              scope,
              async (client) =>
                (
                  await client.query(
                    'SELECT * FROM platform.workflow_date_occurrence($1)',
                    [registration],
                  )
                ).rows.length,
            );
          await t.test(
            'an engine-written value arms and fires, attributed to the workflow principal when no change document names it',
            async () => {
              // Created by a clerk without a date; an engine then sets the
              // date and bumps the revision with no document of its own.
              const bumped = randomUUID();
              const created = await world.invoke('custom_job_create', {
                recordId: bumped,
                legalEntityId: COMPANY,
                values: { [jobName]: 'Bumped' },
              });
              assert.equal(created.outcome, 'succeeded');
              await pool.query(
                `UPDATE north_star_module.${quote(store.physical_table)}
                    SET ${quote(dateColumn[0]!)} = $3::date, revision = revision + 1
                  WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
                [tenantId, bumped, day(45)],
              );
              // Written by an engine alone: no document names the record.
              const engine = randomUUID();
              await engineCopy(standing, engine, COMPANY, day(45));
              // N1: one record id in two companies. The id's documents are
              // the first company's, so the twin is an engine write.
              await engineCopy(home, home, otherCompany, day(45));
              assert.equal(await consumer.claim(scope), 0);
              assert.deepEqual(
                await sources([bumped, engine, home]),
                {
                  // X4-check 2: the clerk's creation document never named
                  // the date, so it is not the date's source.
                  [`${bumped} ${COMPANY}`]: 'armed engine write',
                  [`${engine} ${COMPANY}`]: 'armed engine write',
                  [`${home} ${COMPANY}`]: 'fired/started change document +doc',
                  [`${home} ${otherCompany}`]: 'armed engine write',
                },
                'an engine-written value never armed',
              );
              clock = new Date(Date.now() + 50 * DAY);
              assert.equal(
                await consumer.claim(scope),
                3,
                'an engine-written value never fired',
              );
              const automation = (
                await pool.query<{ automation_principal_id: string }>(
                  `SELECT d.automation_principal_id FROM platform.workflow_definitions AS d
                     JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, release_id)
                    WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.workflow_id = $3`,
                  [tenantId, environmentId, WORKFLOW],
                )
              ).rows[0]!.automation_principal_id;
              const started = (
                await pool.query<{
                  trigger_record_id: string;
                  legal_entity_id: string;
                  event_id: string | null;
                  trigger_principal_id: string;
                  run_id: string;
                }>(
                  `SELECT i.trigger_record_id, i.legal_entity_id, i.event_id, i.trigger_principal_id, r.run_id
                     FROM platform.workflow_instances AS i
                     JOIN platform.workflow_runs AS r USING (tenant_id, environment_id, instance_id, workflow_id)
                    WHERE i.tenant_id = $1 AND i.trigger_record_id = ANY($2::uuid[])
                      AND (i.trigger_record_id <> $3 OR i.legal_entity_id = $4)`,
                  [tenantId, [bumped, engine, home], home, otherCompany],
                )
              ).rows;
              const by = new Map(
                started.map((i) => [
                  `${i.trigger_record_id} ${i.legal_entity_id}`,
                  i,
                ]),
              );
              for (const key of [
                `${bumped} ${COMPANY}`,
                `${engine} ${COMPANY}`,
                `${home} ${otherCompany}`,
              ]) {
                assert.equal(by.get(key)!.event_id, null, key);
                assert.equal(
                  by.get(key)!.trigger_principal_id,
                  automation,
                  key,
                );
              }
              for (const { run_id } of started) {
                for (let step = 0; step < 4; step += 1) {
                  await execution.step(scope, run_id);
                  const status = (
                    await pool.query<{ status: string }>(
                      'SELECT status FROM platform.workflow_runs WHERE run_id = $1',
                      [run_id],
                    )
                  ).rows[0]!.status;
                  if (status !== 'RUNNABLE') break;
                }
              }
              assert.deepEqual(
                (
                  await pool.query<{ status: string }>(
                    'SELECT status FROM platform.workflow_runs WHERE run_id = ANY($1::uuid[])',
                    [started.map((i) => i.run_id)],
                  )
                ).rows.map((r) => r.status),
                ['COMPLETED', 'COMPLETED', 'COMPLETED'],
                'an engine-written run re-derives its scope and completes in its record’s company',
              );
            },
          );
          await t.test(
            'one bad stored value never stalls the claim: it is invalid by name and the rest still fire',
            async () => {
              // Validated per row: 0001-01-01 three days before is year 0000.
              const sentinel = await undated('Sentinel');
              await engineSets(sentinel, '0001-01-01');
              // X4-check 4: a date PostgreSQL stores but cannot format as a
              // timestamp is range-checked before it is formatted.
              const far = await undated('Far');
              await engineSets(far, '300000-01-01');
              // And a row the database itself refuses for no value reason (a
              // CHECK, as a lock timeout would): it rolls back to its own
              // savepoint, stays retry-eligible and is surfaced (X4-check 5).
              const refused = await schedule(COMPANY, 'Refused', day(52));
              const healthy = await schedule(COMPANY, 'Healthy', day(52));
              await pool.query(
                `ALTER TABLE platform.workflow_date_registrations
                   ADD CONSTRAINT x4_probe_refuses_one_row CHECK (record_id <> '${refused}'::uuid)`,
              );
              let stalled: unknown = null;
              let fired = -1;
              try {
                clock = new Date(Date.now() + 51 * DAY);
                fired = await consumer.claim(scope);
              } catch (cause) {
                stalled = cause;
              } finally {
                await pool.query(
                  'ALTER TABLE platform.workflow_date_registrations DROP CONSTRAINT x4_probe_refuses_one_row',
                );
              }
              const afterBad = await sources([sentinel, far, healthy, refused]);
              // Once the database accepts the row again, it derives normally;
              // clearing the far date and this claim also drain a stalled
              // claim, so the journey goes on.
              await engineSets(far, null);
              const recovered = await consumer.claim(scope);
              const afterRecovery = await sources([refused, far]);
              assert.equal(fired, -1, 'a deferred row was not surfaced');
              assert.ok(
                stalled instanceof WorkflowDateRowsDeferred,
                'one bad stored value stalled every workflow in the tenant',
              );
              assert.deepEqual(
                stalled.rows.map((row) => [
                  row.phase,
                  row.subjectId,
                  row.sqlState,
                ]),
                [['derive', refused, '23514']],
                'a refusal that is not a value error was not surfaced with its SQLSTATE',
              );
              assert.equal(stalled.started, 1, 'the healthy job still fires');
              assert.deepEqual(afterBad, {
                [`${sentinel} ${COMPANY}`]:
                  'invalid/anchor.out-of-range engine write',
                [`${far} ${COMPANY}`]:
                  'invalid/anchor.out-of-range engine write',
                // Armed only after its instant passed (R1): late, not skipped.
                [`${healthy} ${COMPANY}`]:
                  'fired/started.late change document +doc',
              });
              assert.equal(recovered, 1);
              assert.deepEqual(afterRecovery, {
                [`${refused} ${COMPANY}`]:
                  'fired/started.late change document +doc',
                [`${far} ${COMPANY}`]: 'closed/no-value engine write',
              });
            },
          );

          // ---- Fix round 2 (X4-check) ----
          await t.test(
            'a lagging worker fires an engine-written date late, never skips it',
            async () => {
              // Read with no date at +51 days; an engine then sets a date
              // whose instant and day both pass before the next poll (+56).
              clock = new Date(Date.now() + 51 * DAY);
              const moved = await undated('Moved');
              await consumer.claim(scope);
              await engineSets(moved, day(53));
              clock = new Date(Date.now() + 56 * DAY);
              await consumer.claim(scope);
              assert.deepEqual(
                await sources([moved]),
                { [`${moved} ${COMPANY}`]: 'fired/started.late engine write' },
                'a late poll lost an engine-written reminder',
              );
            },
          );
          await t.test(
            'the write that set a date is its source: never an older document, and a cleared and restored date takes the new write',
            async () => {
              // A clerk's document set one date; an engine then moved it.
              const older = await schedule(COMPANY, 'Older', day(80));
              await engineSets(older, day(81));
              const restored = await schedule(COMPANY, 'Restored', day(90));
              await consumer.claim(scope);
              const armedFrom = await registrationOf(restored);
              // Between polls, the clerk clears it and sets it again.
              await reschedule(restored, null);
              await reschedule(restored, day(90));
              assert.equal(
                await fires(armedFrom),
                0,
                'a registration fired on a write its anchor no longer comes from',
              );
              await consumer.claim(scope);
              assert.deepEqual(
                await sources([older, restored]),
                {
                  [`${older} ${COMPANY}`]: 'armed engine write',
                  [`${restored} ${COMPANY}`]: 'armed change document +doc',
                },
                'an older document was taken as the source of a date it did not set',
              );
              const latest = (
                await pool.query<{ change_document_id: string }>(
                  `SELECT change_document_id FROM platform.trust_business_change_documents
                    WHERE tenant_id = $1 AND record_id = $2 ORDER BY revision DESC LIMIT 1`,
                  [tenantId, restored],
                )
              ).rows[0]!.change_document_id;
              assert.equal(
                (
                  await pool.query<{ source_change_document_id: string }>(
                    `SELECT source_change_document_id FROM platform.workflow_date_registrations
                      WHERE registration_id = $1`,
                    [armedFrom],
                  )
                ).rows[0]!.source_change_document_id,
                latest,
                'a cleared and restored date kept the earlier write as its source',
              );
            },
          );
          await t.test(
            'a lock timeout while firing keeps the reminder armed and surfaces its SQLSTATE',
            async () => {
              const locked = await schedule(COMPANY, 'Locked', day(58));
              await pool.query(
                `CREATE FUNCTION platform.x4_probe_lock() RETURNS trigger LANGUAGE plpgsql AS $$
                 BEGIN
                   IF NEW.record_id = '${locked}'::uuid THEN
                     RAISE EXCEPTION 'probe: lock not available' USING ERRCODE = '55P03';
                   END IF;
                   RETURN NEW;
                 END $$`,
              );
              await pool.query(
                `CREATE TRIGGER x4_probe_lock BEFORE INSERT ON platform.record_creation_occurrences
                   FOR EACH ROW EXECUTE FUNCTION platform.x4_probe_lock()`,
              );
              let surfaced: unknown = null;
              try {
                clock = new Date(Date.now() + 57 * DAY);
                await consumer.claim(scope);
              } catch (cause) {
                surfaced = cause;
              } finally {
                await pool.query(
                  'DROP TRIGGER x4_probe_lock ON platform.record_creation_occurrences',
                );
                await pool.query('DROP FUNCTION platform.x4_probe_lock()');
              }
              const held = await sources([locked]);
              const retried = await consumer.claim(scope);
              assert.deepEqual(
                held,
                { [`${locked} ${COMPANY}`]: 'armed change document +doc' },
                'an operational failure stranded the reminder as invalid',
              );
              assert.ok(
                surfaced instanceof WorkflowDateRowsDeferred,
                'a lock timeout was swallowed',
              );
              assert.deepEqual(
                surfaced.rows.map((row) => [row.phase, row.sqlState]),
                [['fire', '55P03']],
              );
              assert.equal(retried, 1, 'the retried reminder fires');
              assert.deepEqual(await sources([locked]), {
                [`${locked} ${COMPANY}`]:
                  'fired/started.late change document +doc',
              });
            },
          );
          await t.test(
            'an invalid registration is revisited when its company’s calendar changes, by calendar and version',
            async () => {
              const calendar = await schedule(COMPANY, 'Calendar', day(100));
              await consumer.claim(scope);
              // Invalid under another calendar at the same version number (a
              // tenant calendar's version 1, then a company override's).
              await pool.query(
                `UPDATE platform.workflow_date_registrations
                    SET status = 'invalid', reason = 'anchor.unconvertible', anchor_at = NULL,
                        due_at = NULL, calendar_id = gen_random_uuid()
                  WHERE tenant_id = $1 AND record_id = $2`,
                [tenantId, calendar],
              );
              await consumer.claim(scope);
              assert.deepEqual(
                await sources([calendar]),
                { [`${calendar} ${COMPANY}`]: 'armed change document +doc' },
                'a corrected calendar never revisited an invalid registration',
              );
            },
          );

          // ---- Fix round 3 (X4-check 2, lead rulings R1-R5) ----
          const documents = async (recordId: string) =>
            (
              await pool.query<{
                change_document_id: string;
                domain_event_id: string;
                execution_principal_id: string;
                recorded_at: Date;
              }>(
                `SELECT change_document_id, domain_event_id, execution_principal_id, recorded_at
                   FROM platform.trust_business_change_documents
                  WHERE tenant_id = $1 AND record_id = $2 ORDER BY revision`,
                [tenantId, recordId],
              )
            ).rows;
          const registered = async (recordId: string) =>
            (
              await pool.query<{
                status: string;
                source_change_document_id: string | null;
                entered_at: Date | null;
              }>(
                `SELECT status, source_change_document_id, entered_at
                   FROM platform.workflow_date_registrations
                  WHERE tenant_id = $1 AND workflow_id = $2 AND record_id = $3`,
                [tenantId, WORKFLOW, recordId],
              )
            ).rows[0];
          const startedBy = async (recordId: string) =>
            (
              await pool.query<{
                event_id: string | null;
                trigger_principal_id: string;
              }>(
                `SELECT event_id, trigger_principal_id FROM platform.workflow_instances
                  WHERE tenant_id = $1 AND workflow_id = $2 AND trigger_record_id = $3`,
                [tenantId, WORKFLOW, recordId],
              )
            ).rows;
          const waiting = async (condition: string) => {
            for (let attempt = 0; attempt < 400; attempt += 1) {
              const n = (
                await pool.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE datname = current_database() AND ${condition}`,
                )
              ).rows[0]!.n;
              if (n > 0) return;
              await new Promise((resolve) => setTimeout(resolve, 25));
            }
            throw new Error(`never waited: ${condition}`);
          };
          await t.test(
            'R5: a refusal that cannot itself be recorded rolls back again and surfaces both errors; the claim keeps its healthy rows',
            async () => {
              const unrecordable = await schedule(
                COMPANY,
                'Unrecordable',
                day(90),
              );
              const steady = await schedule(COMPANY, 'Steady', day(59));
              await pool.query(
                `CREATE FUNCTION platform.x4_probe_refusal() RETURNS trigger LANGUAGE plpgsql AS $$
                 BEGIN
                   IF NEW.record_id = '${unrecordable}'::uuid THEN
                     IF NEW.status = 'invalid' THEN
                       RAISE EXCEPTION 'probe: lock not available' USING ERRCODE = '55P03';
                     END IF;
                     RAISE EXCEPTION 'probe: value refused' USING ERRCODE = '22023';
                   END IF;
                   RETURN NEW;
                 END $$`,
              );
              await pool.query(
                `CREATE TRIGGER x4_probe_refusal BEFORE INSERT OR UPDATE ON platform.workflow_date_registrations
                   FOR EACH ROW EXECUTE FUNCTION platform.x4_probe_refusal()`,
              );
              let surfaced: unknown = null;
              try {
                clock = new Date(Date.now() + 58 * DAY);
                await consumer.claim(scope);
              } catch (cause) {
                surfaced = cause;
              } finally {
                await pool.query(
                  'DROP TRIGGER x4_probe_refusal ON platform.workflow_date_registrations',
                );
                await pool.query('DROP FUNCTION platform.x4_probe_refusal()');
              }
              const kept = await sources([steady]);
              const missing = await registered(unrecordable);
              await consumer.claim(scope);
              assert.ok(
                surfaced instanceof WorkflowDateRowsDeferred,
                'a refusal that could not be recorded aborted the claim',
              );
              assert.deepEqual(
                surfaced.rows.map((row) => [
                  row.phase,
                  row.subjectId,
                  row.sqlState,
                  row.refusalSqlState,
                ]),
                [['derive', unrecordable, '55P03', '22023']],
                'both errors were not surfaced',
              );
              assert.equal(surfaced.started, 1);
              assert.deepEqual(kept, {
                [`${steady} ${COMPANY}`]:
                  'fired/started.late change document +doc',
              });
              assert.equal(
                missing,
                undefined,
                'the refused row stays retry-eligible',
              );
              assert.deepEqual(await sources([unrecordable]), {
                [`${unrecordable} ${COMPANY}`]: 'armed change document +doc',
              });
            },
          );
          await t.test(
            'R1: an engine-set date followed by an unrelated clerk edit before the poll still fires, marked late',
            async () => {
              const engineSet = await undated('Engine set');
              await engineSets(engineSet, day(60));
              const edited = await world.invoke('custom_job_update', {
                recordId: engineSet,
                expectedRevision: 2,
                patch: { [jobName]: 'Engine set, renamed' },
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              // The instant (+57) and the date (+60) both passed before this poll.
              clock = new Date(Date.now() + 61 * DAY);
              assert.equal(
                await consumer.claim(scope),
                1,
                'a lagging worker skipped an engine-written reminder',
              );
              assert.deepEqual(
                await sources([engineSet]),
                {
                  [`${engineSet} ${COMPANY}`]:
                    'fired/started.late engine write',
                },
                'a lagging worker skipped an engine-written reminder',
              );
            },
          );
          await t.test(
            'R2: a same-value resave does not turn an armed reminder past',
            async () => {
              const resaved = await schedule(COMPANY, 'Resaved', day(75));
              await consumer.claim(scope);
              const before = await registered(resaved);
              const [created] = await documents(resaved);
              assert.equal(before?.status, 'armed');
              assert.equal(
                before?.source_change_document_id,
                created!.change_document_id,
              );
              // The generic writer names the field in its patch, unchanged.
              await reschedule(resaved, day(75));
              await consumer.claim(scope);
              assert.deepEqual(
                await registered(resaved),
                before,
                'a same-value resave re-decided an armed reminder',
              );
            },
          );
          await t.test(
            'R3: an engine write that changes no date keeps the clerk’s attribution',
            async () => {
              const kept = await schedule(COMPANY, 'Kept', day(66));
              // An engine changes only other state before the first poll.
              await pool.query(
                `UPDATE ${table} SET revision = revision + 1
                  WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
                [tenantId, kept],
              );
              await consumer.claim(scope);
              assert.deepEqual(
                await sources([kept]),
                { [`${kept} ${COMPANY}`]: 'armed change document +doc' },
                'an unrelated engine write discarded the clerk’s attribution',
              );
              clock = new Date(Date.now() + 64 * DAY);
              assert.equal(await consumer.claim(scope), 1);
              const [created] = await documents(kept);
              assert.deepEqual(await startedBy(kept), [
                {
                  event_id: created!.domain_event_id,
                  trigger_principal_id: created!.execution_principal_id,
                },
              ]);
            },
          );
          await t.test(
            'R4: a clear-and-restore race uses the restored write’s principal',
            async () => {
              const raced = await schedule(COMPANY, 'Raced', day(72));
              await consumer.claim(scope);
              const armedFrom = await registrationOf(raced);
              // An engine clears the date; the clerk's restore then holds the
              // record's row lock while the firing waits on it.
              await engineSets(raced, null);
              revisions.set(raced, 2);
              const holder = await pool.connect();
              let restore: Promise<void> | undefined;
              let firing: Promise<number> | undefined;
              try {
                await holder.query('SELECT pg_advisory_lock(84084)');
                await pool.query(
                  `CREATE FUNCTION platform.x4_probe_hold() RETURNS trigger LANGUAGE plpgsql AS $$
                   BEGIN PERFORM pg_advisory_xact_lock(84084); RETURN NEW; END $$`,
                );
                await pool.query(
                  `CREATE TRIGGER x4_probe_hold AFTER UPDATE ON ${table}
                     FOR EACH ROW WHEN (NEW.${quote(store.identity_column)} = '${raced}'::uuid)
                     EXECUTE FUNCTION platform.x4_probe_hold()`,
                );
                restore = reschedule(raced, day(72));
                await waiting(`wait_event = 'advisory'`);
                firing = fires(armedFrom);
                await waiting(
                  `wait_event_type = 'Lock' AND wait_event <> 'advisory' AND query LIKE '%workflow_date_occurrence%'`,
                );
              } finally {
                await holder.query('SELECT pg_advisory_unlock(84084)');
                holder.release();
              }
              await restore;
              const firedOnStale = await firing;
              await pool.query(`DROP TRIGGER x4_probe_hold ON ${table}`);
              await pool.query('DROP FUNCTION platform.x4_probe_hold()');
              assert.equal(
                firedOnStale,
                0,
                'a firing that waited on the restoring write used the earlier write',
              );
              await consumer.claim(scope);
              clock = new Date(Date.now() + 70 * DAY);
              // Judged by this record's own run alone (a run another subtest
              // left armed may start in the same claim).
              await consumer.claim(scope);
              const written = await documents(raced);
              const restoring = written[written.length - 1]!;
              assert.notEqual(
                restoring.change_document_id,
                written[0]!.change_document_id,
              );
              assert.deepEqual(await startedBy(raced), [
                {
                  event_id: restoring.domain_event_id,
                  trigger_principal_id: restoring.execution_principal_id,
                },
              ]);
            },
          );

          await t.test(
            'a declared date-time anchor written by a clerk is the clerk’s write: its document is the source and it is judged past when entered past',
            async () => {
              // ADR-0087: the generic writer records the whole SavedDateTime
              // object as the change value; its instant is the anchor.
              await activate({
                kind: 'addRecordType',
                label: 'Callout',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
              });
              const callout = local('entity.custom_callout');
              const calloutName = local('field.custom_callout_name');
              const calloutAt = local('field.custom_callout_visit_at');
              await activate({
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: { kind: 'tenantRecordType', recordTypeId: callout },
                fieldId: calloutAt,
                label: 'Visit at',
                required: false,
                zoneSource: { kind: 'perRecordIana', version: 'v1' },
              });
              const REMINDER = 'callout-reminder';
              const reminder = ScheduledOnFieldTriggerSchema.parse({
                kind: 'scheduledOnField',
                triggerVersion: 'v1',
                recordTypeId: callout,
                fieldId: calloutAt,
                fieldContract: {
                  logicalType: 'dateTime',
                  zoneSource: 'perRecordIana',
                },
                offset: { direction: 'before', amount: 1, unit: 'hours' },
              });
              const reminderGrants = { queries: [], operations: [] };
              const reminderSdk = generateWorkflowSdk(
                await gateways.loadView(operator),
                reminderGrants,
                undefined,
                undefined,
                reminder,
              );
              const reminderBody = 'void event.recordId;';
              const reminderDigest = await withTrustedRequestTransaction(
                runtimePool,
                operator,
                (client) =>
                  storeWorkflowBundle(client, operator, {
                    body: reminderBody,
                    executable: compileWorkflowBody(reminderBody, reminderSdk)
                      .executable,
                    authoredBy: operator.principalId,
                    // The body makes no call: one fixture, no effects.
                    fixtures: [
                      {
                        event: {
                          type: 'scheduledOnField',
                          eventId: randomUUID(),
                          recordTypeId: callout,
                          recordId: randomUUID(),
                          fieldId: calloutAt,
                          anchor: '2027-03-10T09:00:00.000Z',
                          dueAt: '2027-03-10T08:00:00.000Z',
                          legalEntityId: COMPANY,
                        },
                        effects: [],
                      } as never,
                    ],
                  }),
              );
              await activate(
                {
                  kind: 'saveWorkflow',
                  workflow: {
                    schemaVersion: 'v6',
                    workflowId: REMINDER,
                    trigger: reminder,
                    bodyDigest: reminderDigest,
                    grants: reminderGrants,
                  },
                },
                '',
              );
              const enter = async (name: string, at: Date) => {
                const recordId = randomUUID();
                const result = await world.invoke('custom_callout_create', {
                  recordId,
                  legalEntityId: COMPANY,
                  values: {
                    [calloutName]: name,
                    [calloutAt]: {
                      schemaVersion: 'northstar.date-time-value/v1',
                      civil: at.toISOString().slice(0, 16),
                      zone: 'Etc/UTC',
                    },
                  },
                } as Parameters<typeof world.invoke>[1]);
                assert.equal(
                  result.outcome,
                  'succeeded',
                  JSON.stringify(result),
                );
                return recordId;
              };
              const reminderOf = async (recordId: string) =>
                (
                  await pool.query<{
                    status: string;
                    reason: string | null;
                    source: string;
                    source_change_document_id: string | null;
                  }>(
                    `SELECT status, reason, source, source_change_document_id
                       FROM platform.workflow_date_registrations
                      WHERE tenant_id = $1 AND workflow_id = $2 AND record_id = $3`,
                    [tenantId, REMINDER, recordId],
                  )
                ).rows.map(
                  (r) =>
                    `${r.reason ? `${r.status}/${r.reason}` : r.status} ${r.source}${r.source_change_document_id ? ' +doc' : ''}`,
                );
              // Ahead of the worker's clock (+70 days): due at +79 days 23h.
              const ahead = await enter(
                'Ahead',
                new Date(Date.now() + 80 * DAY),
              );
              // Entered already past: typed two hours ago.
              const behind = await enter(
                'Behind',
                new Date(Date.now() - 2 * 3_600_000),
              );
              await consumer.claim(scope);
              assert.deepEqual(
                await reminderOf(ahead),
                ['armed change document +doc'],
                'a clerk’s date-time write was taken for an engine write',
              );
              assert.deepEqual(
                await reminderOf(behind),
                ['past/already-past change document +doc'],
                'a date-time entered already past was armed',
              );
              const [written] = await documents(ahead);
              assert.equal(
                (
                  await pool.query<{ source_change_document_id: string }>(
                    `SELECT source_change_document_id FROM platform.workflow_date_registrations
                      WHERE tenant_id = $1 AND workflow_id = $2 AND record_id = $3`,
                    [tenantId, REMINDER, ahead],
                  )
                ).rows[0]!.source_change_document_id,
                written!.change_document_id,
                'the source is the clerk’s change document',
              );
              clock = new Date(Date.now() + 81 * DAY);
              await consumer.claim(scope);
              assert.deepEqual(
                (
                  await pool.query<{
                    event_id: string | null;
                    trigger_principal_id: string;
                  }>(
                    `SELECT event_id, trigger_principal_id FROM platform.workflow_instances
                      WHERE tenant_id = $1 AND workflow_id = $2 AND trigger_record_id = $3`,
                    [tenantId, REMINDER, ahead],
                  )
                ).rows,
                [
                  {
                    event_id: written!.domain_event_id,
                    trigger_principal_id: written!.execution_principal_id,
                  },
                ],
                'a clerk’s date-time reminder started under the workflow principal',
              );
              assert.deepEqual(await reminderOf(behind), [
                'past/already-past change document +doc',
              ]);
            },
          );

          // ---- The firing guards, one check per subtest ----
          clock = new Date(Date.now() + 51 * DAY);
          const probe = await schedule(COMPANY, 'Probe', day(60));
          assert.equal(await consumer.claim(scope), 0);
          const probeRegistration = await registrationOf(probe);
          await t.test(
            'a registration whose stored value moved never fires',
            async () => {
              assert.equal(
                await fires(probeRegistration),
                1,
                'the live registration fires',
              );
              await pool.query(
                `UPDATE platform.workflow_date_registrations SET anchor = '2000-01-01'
                WHERE registration_id = $1`,
                [probeRegistration],
              );
              try {
                assert.equal(
                  await fires(probeRegistration),
                  0,
                  'a registration that no longer matches the stored value fired',
                );
              } finally {
                await pool.query(
                  `UPDATE platform.workflow_date_registrations SET anchor = $2
                  WHERE registration_id = $1`,
                  [probeRegistration, day(60)],
                );
              }
            },
          );
          await t.test(
            'a registration never fires a record of another company',
            async () => {
              await pool.query(
                `INSERT INTO platform.workflow_date_registrations (
                 tenant_id, environment_id, company_id, workflow_id, record_type, record_id, field_id,
                 status, reason, anchor, archived, record_revision, schedule_digest, anchor_at, due_at,
                 time_zone, day_boundary, calendar_id, calendar_version, tzdb_version, boundary_rule,
                 entered_at, source_change_document_id, source, cause_workflow_id, cause_depth,
                 release_id, fence, derived_at, anchor_revision)
               SELECT tenant_id, environment_id, $2, workflow_id, record_type, record_id, field_id,
                 status, reason, anchor, archived, record_revision, schedule_digest, anchor_at, due_at,
                 time_zone, day_boundary, calendar_id, calendar_version, tzdb_version, boundary_rule,
                 entered_at, source_change_document_id, source, cause_workflow_id, cause_depth,
                 release_id, fence, derived_at, anchor_revision
                 FROM platform.workflow_date_registrations WHERE registration_id = $1`,
                [probeRegistration, otherCompany],
              );
              assert.equal(
                await fires(await registrationOf(probe, otherCompany)),
                0,
                'a registration fired a record stored in another company',
              );
            },
          );
          await t.test(
            'a fired registration never changes and fires only through its occurrence',
            async () => {
              await assert.rejects(
                pool.query(
                  `UPDATE platform.workflow_date_registrations
                    SET status = 'armed', reason = NULL, fired_at = NULL
                  WHERE registration_id = $1`,
                  [await registrationOf(home)],
                ),
                /a fired date registration never changes/u,
                'a fired registration was re-armed',
              );
              await assert.rejects(
                withScopedWorker(workerPool, scope, (client) =>
                  client.query(
                    `UPDATE platform.workflow_date_registrations
                      SET status = 'fired', reason = 'started', fired_at = now()
                    WHERE registration_id = $1`,
                    [probeRegistration],
                  ),
                ),
                /a date registration fires only through its occurrence/u,
                'the worker marked a registration fired with no occurrence',
              );
            },
          );
          await t.test('one occurrence per registration', async () => {
            await assert.rejects(
              pool.query(
                `INSERT INTO platform.record_creation_occurrences
                   (tenant_id, environment_id, kind, record_type, record_id, company_id, registration_id)
                 SELECT tenant_id, environment_id, 'scheduled', record_type, record_id, company_id, registration_id
                   FROM platform.workflow_date_registrations WHERE registration_id = $1`,
                [await registrationOf(home)],
              ),
              /record_occurrences_registration_key/u,
              'a second occurrence of one registration was named',
            );
          });
        } finally {
          await workerPool.end();
          await runtimePool.end();
          await customization.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function withScopedWorker<T>(
  workerPool: pg.Pool,
  scope: { tenant_id: string; environment_id: string },
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await workerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [scope.tenant_id, scope.environment_id],
    );
    const result = await run(client);
    await client.query('ROLLBACK');
    return result;
  } finally {
    client.release();
  }
}
