// postgres-suite: postgres-103 (estimate 759 s)
/**
 * X4-CONDITION-TRIGGERS (ADR-0073 A1 conditionOnRecord, rulings A1-A8). A
 * rental Machine's meter reading reaching its next service reading starts a
 * workflow each time it turns true (the run creates a Service job linked to
 * the machine, in the machine's company); a Stock item's on-hand falling below
 * its minimum starts one each time. The scoped worker replays forward over
 * every committed change document (a dip below and back between polls still
 * fires), a rolled-back write fires nothing, whatever no document explains is
 * a visible gap that never fires, attribution is frozen per edge, activation
 * never bursts, and the commit re-checks the record under lock. The X4C-review
 * sequences (F1, F3-F10) each have a scenario; F2 (a posted vendor bill) is a
 * unit test of the gap in test/unit/workflow-condition-replay.test.ts.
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
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { ConditionOnRecordTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const local = (name: string) => `${NS}:${name}`;
const machine = local('entity.custom_machine');
const serviceJob = local('entity.custom_service_job');
const stockItem = local('entity.custom_stock_item');
const reorder = local('entity.custom_reorder_request');
const machineName = local('field.custom_machine_name');
const reading = local('field.custom_machine_meter_reading');
const nextService = local('field.custom_machine_next_service_reading');
const itemName = local('field.custom_stock_item_name');
const onHand = local('field.custom_stock_item_on_hand');
const minimum = local('field.custom_stock_item_minimum');
const v6 = 'v6' as const;
const field = (fieldId: string) =>
  ({ kind: 'field', schemaVersion: v6, fieldId, select: 'value' }) as const;
const METER = 'machine-service';
const STOCK = 'stock-reorder';
const RETARGET = 'retargeted-once';
const TOGGLE = 'toggled-meter';
const meterTrigger = ConditionOnRecordTriggerSchema.parse({
  kind: 'conditionOnRecord',
  triggerVersion: 'v1',
  recordTypeId: machine,
  condition: {
    kind: 'comparison',
    schemaVersion: v6,
    operator: 'greaterThanOrEqual',
    left: field(reading),
    right: field(nextService),
  },
  rearm: 'eachTimeTurnsTrue',
});
const stockTrigger = ConditionOnRecordTriggerSchema.parse({
  kind: 'conditionOnRecord',
  triggerVersion: 'v1',
  recordTypeId: stockItem,
  condition: {
    kind: 'comparison',
    schemaVersion: v6,
    operator: 'lessThan',
    left: field(onHand),
    right: field(minimum),
  },
  rearm: 'eachTimeTurnsTrue',
});

test(
  'a condition on a record starts one pinned run per committed edge, in its own company',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-condition',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'workflow-condition';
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
          const typed = (label: string, fields: readonly string[]) => ({
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text' },
              ...fields.map((name) => ({ label: name, type: 'number' })),
            ],
          });
          const approval = await activate({
            kind: 'changeSet',
            patches: [
              typed('Machine', ['Meter reading', 'Next service reading']),
              typed('Service job', []),
              typed('Stock item', ['On hand', 'Minimum']),
              typed('Reorder request', []),
              {
                kind: 'addLink',
                entity: serviceJob,
                label: 'Machine',
                target: machine,
                required: false,
              },
              {
                kind: 'addLink',
                entity: reorder,
                label: 'Stock item',
                target: stockItem,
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
            [
              'custom_machine',
              'custom_service_job',
              'custom_stock_item',
              'custom_reorder_request',
            ].map((type) => ({
              action,
              permissionId: local(`permission.${type}_${action}`),
              resourceId: local(`entity.${type}`),
            })),
          );
          for (const workflow of [METER, STOCK, RETARGET, TOGGLE])
            await provisionLocalDemoAuthorization(
              pool,
              {
                tenantId,
                environmentId,
                principalId: workflowAutomationPrincipal(
                  tenantId,
                  environmentId,
                  workflow,
                ),
              },
              bindings,
              `workflow-condition-${workflow}`,
            );
          await provisionLocalDemoAuthorization(
            pool,
            operator,
            bindings,
            'workflow-condition-approver',
          );
          const otherCompany = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [local('field.legal_entity_code')]: 'COND-B',
              [local('field.legal_entity_name')]: 'Second depot',
              [local('field.legal_entity_is_default')]: false,
              [local('field.legal_entity_status')]: local(
                'option.legal_entity_status_active',
              ),
            },
          });

          const revisions = new Map<string, number>();
          const create = async (
            type: 'custom_machine' | 'custom_stock_item',
            company: string,
            values: Record<string, string>,
            recordId: string = randomUUID(),
          ) => {
            const result = await world.invoke(`${type}_create`, {
              recordId,
              legalEntityId: company,
              values,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            revisions.set(recordId, 1);
            return recordId;
          };
          const update = async (
            type: 'custom_machine' | 'custom_stock_item',
            recordId: string,
            patch: Record<string, string>,
          ) => {
            const expectedRevision = revisions.get(recordId)!;
            const result = await world.invoke(`${type}_update`, {
              recordId,
              expectedRevision,
              patch,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            revisions.set(recordId, expectedRevision + 1);
          };
          const meterAt = (
            company: string,
            name: string,
            at: number,
            due = 500,
          ) =>
            create('custom_machine', company, {
              [machineName]: name,
              [reading]: String(at),
              [nextService]: String(due),
            });
          const readMeter = (recordId: string, at: number) =>
            update('custom_machine', recordId, { [reading]: String(at) });

          // Before the workflows: already true, it must never burst (A7).
          const early = await meterAt(COMPANY, 'Early', 600);
          const earlyStock = await create('custom_stock_item', COMPANY, {
            [itemName]: 'Early',
            [onHand]: '2',
            [minimum]: '10',
          });

          const gateways = new PostgresWorkflowGateway(
            runtimePool,
            INVENTORY_WRITE_INVARIANTS,
          );
          const view = await gateways.loadView(operator);
          const install = async (
            workflowId: string,
            trigger: typeof meterTrigger,
            create: string,
            name: string,
            link: string,
          ) => {
            const grants = { queries: [], operations: [create] };
            const sdk = generateWorkflowSdk(
              view,
              grants,
              undefined,
              undefined,
              trigger,
            );
            assert.match(
              sdk.declarations,
              /type TriggerEvent = Readonly<\{ type: 'conditionOnRecord'; eventId: string; recordTypeId: 'northstar\.app:entity\.custom_[a-z_]+'; recordId: string; edgeGeneration: string; revision: string; legalEntityId: string \}>;/u,
            );
            const literal = `{ recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(name)}: 'Edge ' + event.edgeGeneration + ' at ' + event.revision }, relations: { ${JSON.stringify(link)}: event.recordId } }`;
            const body = `if (/^\\d+$/.test(event.edgeGeneration) && /^\\d+$/.test(event.revision)) sdk.operation(${JSON.stringify(create)}, ${literal});`;
            const fixtureEvent = {
              type: 'conditionOnRecord' as const,
              eventId: randomUUID(),
              recordTypeId: trigger.recordTypeId,
              recordId: randomUUID(),
              edgeGeneration: '0',
              revision: '2',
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
                            id: create,
                            input: {
                              recordId: fixtureEvent.eventId,
                              legalEntityId: fixtureEvent.legalEntityId,
                              values: { [name]: 'Edge 0 at 2' },
                              relations: { [link]: fixtureEvent.recordId },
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
                  workflowId,
                  trigger,
                  bodyDigest,
                  grants,
                },
              },
              '',
            );
          };
          await install(
            METER,
            meterTrigger,
            local('operation.custom_service_job_create'),
            local('field.custom_service_job_name'),
            local('relation.custom_service_job_machine'),
          );
          await install(
            STOCK,
            stockTrigger,
            local('operation.custom_reorder_request_create'),
            local('field.custom_reorder_request_name'),
            local('relation.custom_reorder_request_stock_item'),
          );
          assert.deepEqual(
            (
              await pool.query(
                `SELECT w.definition_bindings->$3->>'recordType' AS record_type,
                        w.definition_bindings->$3->'condition'->>'rearm' AS rearm,
                        w.definition_bindings->$3->'condition'->'fieldIds' AS field_ids
                   FROM platform.workflow_activation_watermarks AS w
                   JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id, fence, release_id)
                  WHERE w.tenant_id = $1 AND w.environment_id = $2`,
                [tenantId, environmentId, METER],
              )
            ).rows,
            [
              {
                record_type: machine,
                rearm: 'eachTimeTurnsTrue',
                field_ids: [reading, nextService].sort(),
              },
            ],
            'the approval binds the record type and the condition',
          );

          const consumer = new PostgresWorkflowConsumer(workerPool);
          const poll = async () => {
            await consumer.claim(scope);
          };
          // A newly installed trigger baselines every record of its type, 64
          // a poll: poll until the record under test has settled.
          const pollUntil = async (settled: () => Promise<boolean>) => {
            for (let attempt = 0; attempt < 8; attempt += 1) {
              await poll();
              if (await settled()) return;
            }
          };
          const same = (want: readonly string[]) => (have: readonly string[]) =>
            JSON.stringify(have) === JSON.stringify(want);
          const edges = async (
            recordId: string,
            workflow: string | null = null,
            recordType: string | null = null,
          ) =>
            (
              await pool.query<{ edge: string }>(
                `SELECT c.edge_generation || '@' || c.edge_revision AS edge
                   FROM platform.record_creation_occurrences AS c
                   JOIN platform.workflow_condition_states AS s
                     ON (s.tenant_id, s.environment_id, s.state_id) = (c.tenant_id, c.environment_id, c.condition_state_id)
                  WHERE c.tenant_id = $1 AND c.kind = 'condition' AND c.record_id = $2
                    AND ($3::text IS NULL OR s.workflow_id = $3) AND ($4::text IS NULL OR c.record_type = $4)
                  ORDER BY c.edge_generation`,
                [tenantId, recordId, workflow, recordType],
              )
            ).rows.map((row) => row.edge);
          const instancesOf = async (recordId: string) =>
            (
              await pool.query<{
                instance_id: string;
                legal_entity_id: string;
                event_id: string | null;
                trigger_principal_id: string;
                edge: string;
              }>(
                `SELECT i.instance_id, i.legal_entity_id, i.event_id, i.trigger_principal_id,
                        c.edge_generation || '@' || c.edge_revision AS edge
                   FROM platform.workflow_instances AS i
                   JOIN platform.record_creation_occurrences AS c
                     ON (c.tenant_id, c.environment_id, c.occurrence_id) =
                        (i.tenant_id, i.environment_id, i.creation_occurrence_id)
                  WHERE i.tenant_id = $1 AND c.kind = 'condition' AND i.trigger_record_id = $2
                  ORDER BY c.edge_generation`,
                [tenantId, recordId],
              )
            ).rows;
          const gaps = async (
            recordId: string,
            workflow: string | null = null,
            company: string | null = null,
          ) =>
            (
              await pool.query<{ gap: string }>(
                `SELECT reason || ' ' || from_revision || '-' || to_revision AS gap
                   FROM platform.workflow_condition_gaps
                  WHERE tenant_id = $1 AND record_id = $2
                    AND ($3::text IS NULL OR workflow_id = $3) AND ($4::uuid IS NULL OR company_id = $4)
                  ORDER BY from_revision, reason`,
                [tenantId, recordId, workflow, company],
              )
            ).rows.map((row) => row.gap);
          const cursorOf = async (
            recordId: string,
            company: string,
            workflow = METER,
          ) =>
            (
              await pool.query<{ cursor: string }>(
                `SELECT cursor_revision || ' ' || cursor_truth AS cursor FROM platform.workflow_condition_states
                  WHERE tenant_id = $1 AND record_id = $2 AND company_id = $3 AND workflow_id = $4`,
                [tenantId, recordId, company, workflow],
              )
            ).rows.map((row) => row.cursor);
          const skips = async (recordId: string) =>
            (
              await pool.query<{ skip: string }>(
                `SELECT c.edge_generation || ' ' || s.reason AS skip
                   FROM platform.workflow_record_start_skips AS s
                   JOIN platform.record_creation_occurrences AS c USING (tenant_id, environment_id, occurrence_id)
                  WHERE s.tenant_id = $1 AND c.record_id = $2 ORDER BY c.edge_generation`,
                [tenantId, recordId],
              )
            ).rows.map((row) => row.skip);
          const store = (
            await pool.query<{
              physical_table: string;
              identity_column: string;
            }>(
              'SELECT physical_table, identity_column FROM north_star_internal.workflow_condition_source($1, $2, $3)',
              [tenantId, environmentId, METER],
            )
          ).rows[0]!;
          const readingColumn = (
            await pool.query<{ physical_name: string }>(
              `SELECT col.spec->>'physicalName' AS physical_name
                 FROM platform.active_release_pointers AS p,
                      jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id, p.environment_id, p.release_id,
                        'storageTargetPayload')->'entities') AS entity(spec),
                      jsonb_array_elements(entity.spec->'columns') AS col(spec)
                WHERE p.tenant_id = $1 AND entity.spec->>'entityId' = $2 AND col.spec->>'canonicalFieldId' = $3`,
              [tenantId, machine, reading],
            )
          ).rows[0]!.physical_name;
          const table = `north_star_module.${quote(store.physical_table)}`;
          // An engine (a capability executor's side-write) changes the row
          // with no change document of its own.
          const engineReads = async (
            recordId: string,
            at: number,
            bump = true,
          ) => {
            await pool.query(
              `UPDATE ${table} SET ${quote(readingColumn)} = $3${bump ? ', revision = revision + 1' : ''}
                WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
              [tenantId, recordId, String(at)],
            );
            if (bump) revisions.set(recordId, revisions.get(recordId)! + 1);
          };
          // An engine write that bumps the revision and changes nothing else.
          const engineBumps = async (recordId: string) => {
            await pool.query(
              `UPDATE ${table} SET revision = revision + 1
                WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
              [tenantId, recordId],
            );
            revisions.set(recordId, revisions.get(recordId)! + 1);
          };
          // A same-id record in another company, as an engine writes it (no
          // change document names it).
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
          const twinOf = async (
            recordId: string,
            company: string,
            at: number,
          ) =>
            pool.query(
              `INSERT INTO ${table} (${storedColumns})
               SELECT ${storedColumns} FROM jsonb_populate_record(NULL::${table},
                 (SELECT to_jsonb(r) || jsonb_build_object('legal_entity_id', $3::uuid, 'revision', 1,
                   'archived_at', NULL, $4::text, $5::text)
                    FROM ${table} AS r
                   WHERE r.tenant_id = $1 AND r.${quote(store.identity_column)} = $2))`,
              [tenantId, recordId, company, readingColumn, String(at)],
            );
          const lifecycle = async (
            recordId: string,
            action: 'archive' | 'restore',
          ) => {
            const expectedRevision = revisions.get(recordId)!;
            const result = await world.invoke(`custom_machine_${action}`, {
              recordId,
              expectedRevision,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            revisions.set(recordId, expectedRevision + 1);
          };

          await poll();

          await t.test(
            'activation never fires a burst for records already true',
            async () => {
              await poll();
              assert.deepEqual(
                [await edges(early), await edges(earlyStock)],
                [[], []],
                'a record already true at activation fired',
              );
              assert.deepEqual(
                [await gaps(early), await gaps(earlyStock)],
                [[], []],
                'a record documented before activation was left with an unproven baseline',
              );
              const state = (
                await pool.query<{ status: string; cursor_truth: boolean }>(
                  `SELECT status, cursor_truth FROM platform.workflow_condition_states
                    WHERE tenant_id = $1 AND record_id = $2`,
                  [tenantId, early],
                )
              ).rows;
              assert.deepEqual(state, [
                { status: 'watching', cursor_truth: true },
              ]);
            },
          );

          await t.test(
            'a meter crossing 500 then, re-armed, 1000 starts generation 0 then 1, in each machine’s company',
            async () => {
              const home = await meterAt(COMPANY, 'Lift 1', 100);
              const away = await meterAt(otherCompany, 'Lift 2', 100);
              await poll();
              assert.deepEqual(
                [await edges(home), await edges(away)],
                [[], []],
              );
              await readMeter(home, 501);
              await readMeter(away, 520);
              await poll();
              assert.deepEqual(await edges(home), ['0@2']);
              assert.deepEqual(await edges(away), ['0@2']);
              await poll();
              assert.deepEqual(
                await edges(home),
                ['0@2'],
                'a repeated poll fires nothing',
              );
              // Staying true across a save fires nothing; the next service
              // reading moves to 1000 (false, re-armed); 1000 fires again.
              await readMeter(home, 700);
              await update('custom_machine', home, { [nextService]: '1000' });
              await poll();
              assert.deepEqual(await edges(home), ['0@2']);
              await readMeter(home, 1000);
              await poll();
              assert.deepEqual(await edges(home), ['0@2', '1@5']);
              const started = [
                ...(await instancesOf(home)),
                ...(await instancesOf(away)),
              ];
              assert.deepEqual(
                started.map((i) => [i.edge, i.legal_entity_id]),
                [
                  ['0@2', COMPANY],
                  ['1@5', COMPANY],
                  ['0@2', otherCompany],
                ],
                'one run per edge, each in its machine’s own company',
              );
              const execution = new PostgresWorkflowExecution(
                workerPool,
                runtimePool,
                gateways,
              );
              const runs = (
                await pool.query<{ run_id: string }>(
                  `SELECT run_id FROM platform.workflow_runs
                    WHERE tenant_id = $1 AND instance_id = ANY($2::uuid[])`,
                  [tenantId, started.map((i) => i.instance_id)],
                )
              ).rows;
              for (const { run_id } of runs)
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
              const statuses = (
                await pool.query<{ status: string; reason: string | null }>(
                  `SELECT status, reason FROM platform.workflow_runs WHERE run_id = ANY($1::uuid[])`,
                  [runs.map((r) => r.run_id)],
                )
              ).rows;
              assert.deepEqual(
                statuses.map((r) => r.status),
                Array(3).fill('COMPLETED'),
                JSON.stringify(statuses),
              );
              const jobs = (
                await pool.query<{ company_id: string; n: number }>(
                  `SELECT company_id, count(*)::int AS n FROM platform.record_creation_occurrences
                    WHERE tenant_id = $1 AND record_type = $2 AND kind = 'created'
                      AND record_id = ANY($3::uuid[])
                    GROUP BY company_id ORDER BY n DESC`,
                  [
                    tenantId,
                    serviceJob,
                    started.map((i) => i.event_id).filter((e) => e !== null),
                  ],
                )
              ).rows;
              assert.deepEqual(
                Object.fromEntries(jobs.map((r) => [r.company_id, r.n])),
                { [COMPANY]: 2, [otherCompany]: 1 },
                'each service job is created in its machine’s own company',
              );
            },
          );

          await t.test(
            'a stock level that dips below its minimum and recovers between polls fires once per dip',
            async () => {
              const item = await create('custom_stock_item', COMPANY, {
                [itemName]: 'Bolts',
                [onHand]: '20',
                [minimum]: '10',
              });
              await poll();
              const level = (to: number) =>
                update('custom_stock_item', item, { [onHand]: String(to) });
              await level(5);
              await level(20);
              await poll();
              assert.deepEqual(
                await edges(item),
                ['0@2'],
                'a dip below the minimum between polls was never replayed',
              );
              await level(4);
              await level(30);
              await poll();
              assert.deepEqual(
                await edges(item),
                ['0@2', '1@4'],
                'a dip below the minimum between polls was never replayed',
              );
              assert.deepEqual(await gaps(item), []);
            },
          );

          await t.test('a rolled-back write fires nothing', async () => {
            const lift = await meterAt(COMPANY, 'Lift 3', 100);
            await poll();
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                `UPDATE ${table} SET ${quote(readingColumn)} = 900, revision = revision + 1
                  WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
                [tenantId, lift],
              );
              // The worker polls while the write is still open: it sees only
              // the committed row.
              await poll();
              await client.query('ROLLBACK');
            } finally {
              client.release();
            }
            await poll();
            assert.deepEqual(
              await edges(lift),
              [],
              'a rolled-back value fired',
            );
            assert.deepEqual(await gaps(lift), []);
          });

          await t.test(
            'a revision range no document proves is a visible gap that later polls keep',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift 4', 100);
              await poll();
              // Two engine writes over 500 and back: nothing proves an edge.
              await engineReads(lift, 700);
              await engineReads(lift, 100);
              await poll();
              assert.deepEqual(await edges(lift), []);
              assert.deepEqual(
                await gaps(lift),
                ['gap.unobservable 2-3'],
                'a hidden revision range was not recorded as a gap',
              );
              // One engine write over 500: no document explains it, so it is
              // a visible gap and never fires (X4C-review principle).
              await engineReads(lift, 800);
              await poll();
              await poll();
              assert.deepEqual(
                await edges(lift),
                [],
                'an undocumented write fired',
              );
              assert.deepEqual(await instancesOf(lift), []);
              assert.deepEqual(
                await gaps(lift),
                ['gap.unobservable 2-3', 'gap.unobservable 4-4'],
                'a later poll erased the gap',
              );
              await assert.rejects(
                pool.query(
                  'DELETE FROM platform.workflow_condition_gaps WHERE tenant_id = $1 AND record_id = $2',
                  [tenantId, lift],
                ),
                /immutable_release_write_guard/u,
              );
            },
          );

          await t.test(
            'an operand changed with no revision is baselined as a visible gap, never fired',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift 5', 100);
              await poll();
              // A storage backfill fills a column with no revision bump.
              await engineReads(lift, 900, false);
              await poll();
              assert.deepEqual(await edges(lift), []);
              assert.deepEqual(
                await gaps(lift),
                ['gap.unrevisioned 1-1'],
                'an unrevisioned operand change was not seen',
              );
            },
          );

          await t.test(
            'attribution is frozen per occurrence at its edge revision',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift 6', 100);
              await poll();
              await readMeter(lift, 600);
              await update('custom_machine', lift, { [nextService]: '900' });
              await readMeter(lift, 950);
              await poll();
              assert.deepEqual(
                await edges(lift),
                ['0@2', '1@4'],
                'a documented edge between polls was not replayed',
              );
              const documents = Object.fromEntries(
                (
                  await pool.query<{
                    revision: string;
                    domain_event_id: string;
                  }>(
                    `SELECT revision::text, domain_event_id FROM platform.trust_business_change_documents
                      WHERE tenant_id = $1 AND record_type = $2 AND record_id = $3`,
                    [tenantId, machine, lift],
                  )
                ).rows.map((row) => [row.revision, row.domain_event_id]),
              );
              const started = await instancesOf(lift);
              assert.deepEqual(
                started.map((i) => [i.edge, i.event_id]),
                [
                  ['0@2', documents['2']],
                  ['1@4', documents['4']],
                ],
                'an edge was attributed to another revision’s write',
              );
              // Retry and loadRun re-derive the scope through the frozen
              // occurrence: still generation 0's own write.
              const rescoped = await withScopedWorker(
                workerPool,
                scope,
                async (client) =>
                  (
                    await client.query<{
                      event_id: string;
                      edge_generation: number;
                    }>(
                      'SELECT event_id, edge_generation FROM platform.workflow_record_trigger_scope($1)',
                      [started[0]!.instance_id],
                    )
                  ).rows,
              );
              assert.deepEqual(rescoped, [
                { event_id: documents['2'], edge_generation: 0 },
              ]);
              await assert.rejects(
                pool.query(
                  `UPDATE platform.record_creation_occurrences SET source_change_document_id = NULL
                    WHERE tenant_id = $1 AND kind = 'condition' AND record_id = $2`,
                  [tenantId, lift],
                ),
                /keeps its edge and attribution/u,
              );
            },
          );

          await t.test(
            'the commit locks the state, then the record, and declines a record that moved after the page',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift 8', 100);
              await poll();
              await readMeter(lift, 650);
              const declined = await withScopedWorker(
                workerPool,
                scope,
                async (client) => {
                  const row = (
                    await client.query<{
                      record_revision: string;
                      operands: unknown;
                      archived: boolean;
                      state_id: string;
                      status: string;
                      cursor_revision: string;
                      cursor_operands: unknown;
                      next_generation: number;
                      state_digest: string;
                      condition_digest: string;
                      baseline: boolean;
                      record_id: string;
                    }>(
                      'SELECT * FROM platform.workflow_condition_page($1, 256)',
                      [METER],
                    )
                  ).rows.find((candidate) => candidate.record_id === lift)!;
                  assert.equal(row.record_revision, '2');
                  // A write that changes no operand commits between the page
                  // and the commit: only the revision moved.
                  const other = await pool.connect();
                  try {
                    await other.query(
                      `UPDATE ${table} SET revision = revision + 1
                      WHERE tenant_id = $1 AND ${quote(store.identity_column)} = $2`,
                      [tenantId, lift],
                    );
                  } finally {
                    other.release();
                  }
                  return (
                    await client.query<{
                      result: { committed: boolean; why?: string };
                    }>(
                      'SELECT platform.workflow_condition_commit($1, $2, $3, $4, $5, $6) AS result',
                      [
                        METER,
                        lift,
                        COMPANY,
                        JSON.stringify({
                          stateId: row.state_id,
                          cursorRevision: Number(row.cursor_revision),
                          cursorOperands: row.cursor_operands,
                          nextGeneration: row.next_generation,
                          conditionDigest: row.state_digest,
                          status: row.status,
                        }),
                        JSON.stringify({
                          conditionDigest: row.condition_digest,
                          revision: Number(row.record_revision),
                          operands: row.operands,
                          archived: row.archived,
                          baseline: row.baseline,
                        }),
                        JSON.stringify({
                          edges: [{ revision: 2, generation: 0 }],
                          gaps: [],
                          truth: true,
                          status: 'watching',
                        }),
                      ],
                    )
                  ).rows[0]!.result;
                },
              );
              assert.deepEqual(
                declined,
                { committed: false, why: 'record' },
                'a commit named an edge for a record that had moved',
              );
              revisions.set(lift, 3);
              await poll();
              assert.deepEqual(
                await edges(lift),
                ['0@2'],
                'the next poll replays from the cursor',
              );
            },
          );

          // ---- X4C-review sequences ------------------------------------

          const documentAt = async (recordId: string, revision: number) =>
            (
              await pool.query<{
                change_document_id: string;
                writer_xid: string;
              }>(
                `SELECT change_document_id, writer_xid::text FROM platform.trust_business_change_documents
                  WHERE tenant_id = $1 AND record_type = $2 AND record_id = $3 AND revision = $4`,
                [tenantId, machine, recordId, revision],
              )
            ).rows[0]!;

          await t.test(
            'F1: only a writer transaction’s final committed value counts, its undocumented bumps included',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift F1', 100);
              await poll();
              // One transaction: true at 2, an undocumented bump at 3, false
              // at 4. The gateway runs one write per transaction, so the two
              // documents are made one transaction's by their writer_xid.
              await readMeter(lift, 600);
              await engineBumps(lift);
              await readMeter(lift, 100);
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SET LOCAL session_replication_role = 'replica'",
                );
                await client.query(
                  `UPDATE platform.trust_business_change_documents SET writer_xid = $5::xid8
                    WHERE tenant_id = $1 AND record_type = $2 AND record_id = $3 AND revision = $4`,
                  [
                    tenantId,
                    machine,
                    lift,
                    4,
                    (await documentAt(lift, 2)).writer_xid,
                  ],
                );
                await client.query('COMMIT');
              } finally {
                client.release();
              }
              await poll();
              assert.deepEqual(
                await edges(lift),
                [],
                'a value its own transaction superseded fired',
              );
              // The undocumented step did not commit separately. Its untouched
              // operands and archive status are still unproved at the final write.
              assert.deepEqual(await gaps(lift), ['gap.unrevisioned 4-4']);
              assert.deepEqual(await cursorOf(lift, COMPANY), ['4 false']);
            },
          );

          await t.test(
            'F3: a backfill under an unrelated write is a visible gap, never an edge at that write',
            async () => {
              const lift = await create('custom_machine', COMPANY, {
                [machineName]: 'Lift F3',
                [nextService]: '500',
              });
              await poll();
              assert.deepEqual(await cursorOf(lift, COMPANY), ['1 false']);
              assert.deepEqual(await gaps(lift), []);
              // The reading is NULL; a backfill fills it with no revision,
              // then Alice edits only the name.
              await engineReads(lift, 900, false);
              await update('custom_machine', lift, {
                [machineName]: 'Renamed',
              });
              await poll();
              assert.deepEqual(
                await edges(lift),
                [],
                'a backfilled value fired as an unrelated write',
              );
              assert.deepEqual(await gaps(lift), ['gap.unrevisioned 2-2']);
              assert.deepEqual(await cursorOf(lift, COMPANY), ['2 true']);
            },
          );

          await t.test(
            'F4: a documented crossing between two undocumented writes fires, attributed to its writer',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift F4', 100);
              await poll();
              await engineBumps(lift);
              await update('custom_machine', lift, {
                [reading]: '600',
                [nextService]: '550',
              });
              // r3 establishes both operands, but says nothing about archive
              // status after r2. The archive and restore then establish it.
              await lifecycle(lift, 'archive');
              await lifecycle(lift, 'restore');
              await readMeter(lift, 100);
              await engineBumps(lift);
              await poll();
              assert.deepEqual(
                await edges(lift),
                ['0@5'],
                'a provable rise inside a gap was dropped',
              );
              assert.deepEqual(await gaps(lift), [
                'gap.unobservable 2-2',
                'gap.unrevisioned 3-3',
                'gap.unobservable 7-7',
              ]);
              const writer = (
                await pool.query<{ domain_event_id: string }>(
                  `SELECT domain_event_id FROM platform.trust_business_change_documents
                    WHERE tenant_id = $1 AND record_type = $2 AND record_id = $3 AND revision = 5`,
                  [tenantId, machine, lift],
                )
              ).rows[0]!.domain_event_id;
              assert.deepEqual(
                (await instancesOf(lift)).map((i) => [i.edge, i.event_id]),
                [['0@5', writer]],
                'the edge was not attributed to its own write',
              );
            },
          );

          await t.test(
            'F5: every document of a busy record is replayed, page after page',
            { timeout: 600_000 },
            async () => {
              const lift = await meterAt(COMPANY, 'Lift F5', 100);
              await poll();
              await readMeter(lift, 600);
              await readMeter(lift, 100);
              for (let save = 0; save < 512; save += 1)
                await update('custom_machine', lift, {
                  [machineName]: `Lift F5 ${String(save)}`,
                });
              await poll();
              assert.deepEqual(
                await edges(lift),
                ['0@2'],
                'a documented edge of a busy record was dropped',
              );
              assert.deepEqual(
                await gaps(lift),
                [],
                'a busy record’s documents were cut off',
              );
            },
          );

          await t.test(
            'F6: the archive state is replayed, and an archived record starts nothing',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift F6', 100);
              await poll();
              await readMeter(lift, 600);
              await poll();
              await lifecycle(lift, 'archive');
              await poll();
              await lifecycle(lift, 'restore');
              await poll();
              assert.deepEqual(
                await edges(lift),
                ['0@2', '1@4'],
                'a restore of a true record was not an edge',
              );
              assert.deepEqual(await gaps(lift), []);
              assert.deepEqual(
                (await instancesOf(lift)).map((i) => i.edge),
                ['0@2', '1@4'],
              );
              // A rise, then an archive before the poll: the edge is named,
              // and the live-record check starts nothing (a visible skip).
              const gone = await meterAt(COMPANY, 'Lift F6b', 100);
              await poll();
              await readMeter(gone, 600);
              await lifecycle(gone, 'archive');
              await poll();
              assert.deepEqual(await edges(gone), ['0@2']);
              assert.deepEqual(
                await instancesOf(gone),
                [],
                'a run started for an archived record',
              );
              assert.deepEqual(await skips(gone), ['0 record-archived']);
            },
          );

          await t.test(
            'R3: rearchiving a capacity-deferred restore closes it with a visible skip',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift deferred restore', 600);
              await poll();
              await lifecycle(lift, 'archive');
              await poll();
              const admissions = async () =>
                (
                  await pool.query<{
                    instance_id: string;
                    disposition: string;
                    has_run: boolean;
                  }>(
                    `SELECT q.instance_id, q.disposition, r.run_id IS NOT NULL AS has_run
                   FROM platform.workflow_deferred_starts q
                   JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id, workflow_id)
                   LEFT JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id)
                  WHERE (q.tenant_id, q.environment_id, q.workflow_id, i.legal_entity_id, i.trigger_record_id)
                      = ($1, $2, $3, $4, $5)`,
                    [tenantId, environmentId, METER, COMPANY, lift],
                  )
                ).rows;
              await pool.query(
                'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour = 1',
              );
              try {
                await lifecycle(lift, 'restore');
                await poll();
                const waiting = await admissions();
                assert.equal(
                  waiting.length,
                  1,
                  'the restore did not reach capacity admission',
                );
                const instance = waiting[0]!.instance_id;
                assert.deepEqual(waiting, [
                  {
                    instance_id: instance,
                    disposition: 'deferred',
                    has_run: false,
                  },
                ]);
                await lifecycle(lift, 'archive');
                await pool.query(
                  'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour = DEFAULT',
                );
                // Release the exact waiting start through the operator entry point.
                await pool.query(
                  "SELECT north_star_internal.workflow_manage_start($1,$2,$3,'release')",
                  [tenantId, environmentId, instance],
                );
                await poll();
                await poll();
                assert.deepEqual(
                  await admissions(),
                  [
                    {
                      instance_id: instance,
                      disposition: 'record-archived',
                      has_run: false,
                    },
                  ],
                  'a deferred restore started on a rearchived record',
                );
                assert.deepEqual(await skips(lift), ['1 record-archived']);
                assert.deepEqual(await edges(lift), ['0@1', '1@3']);
              } finally {
                await pool.query(
                  'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour = DEFAULT',
                );
              }
            },
          );

          await t.test(
            'F7: a company twin committed before the commit declines it; the next poll records a gap',
            async () => {
              const lift = await meterAt(COMPANY, 'Lift F7', 100);
              await poll();
              await readMeter(lift, 600);
              const declined = await withScopedWorker(
                workerPool,
                scope,
                async (client) => {
                  const row = (
                    await client.query<{
                      record_id: string;
                      record_revision: string;
                      operands: unknown;
                      archived: boolean;
                      state_id: string;
                      status: string;
                      cursor_revision: string;
                      cursor_operands: unknown;
                      next_generation: number;
                      state_digest: string;
                      condition_digest: string;
                      baseline: boolean;
                    }>(
                      'SELECT * FROM platform.workflow_condition_page($1, 256)',
                      [METER],
                    )
                  ).rows.find((candidate) => candidate.record_id === lift)!;
                  const [document] = (
                    await client.query<{ change_document_id: string }>(
                      'SELECT * FROM platform.workflow_condition_documents($1, $2, $3, $4, $5, $6)',
                      [METER, lift, COMPANY, 1, null, 2],
                    )
                  ).rows;
                  assert.ok(
                    document,
                    'the documents were the company’s while no twin existed',
                  );
                  // Another company commits a record with the same id.
                  await twinOf(lift, otherCompany, 100);
                  return (
                    await client.query<{
                      result: { committed: boolean; why?: string };
                    }>(
                      'SELECT platform.workflow_condition_commit($1, $2, $3, $4, $5, $6) AS result',
                      [
                        METER,
                        lift,
                        COMPANY,
                        JSON.stringify({
                          stateId: row.state_id,
                          cursorRevision: Number(row.cursor_revision),
                          cursorOperands: row.cursor_operands,
                          nextGeneration: row.next_generation,
                          conditionDigest: row.state_digest,
                          status: row.status,
                        }),
                        JSON.stringify({
                          conditionDigest: row.condition_digest,
                          revision: Number(row.record_revision),
                          operands: row.operands,
                          archived: row.archived,
                          baseline: row.baseline,
                        }),
                        JSON.stringify({
                          edges: [
                            {
                              revision: 2,
                              generation: 0,
                              changeDocumentId: document.change_document_id,
                            },
                          ],
                          gaps: [],
                          truth: true,
                          status: 'watching',
                        }),
                      ],
                    )
                  ).rows[0]!.result;
                },
              );
              assert.deepEqual(
                declined,
                { committed: false, why: 'attribution' },
                'a commit attributed an edge while a company twin existed',
              );
              await poll();
              assert.deepEqual(await edges(lift), []);
              assert.deepEqual(await gaps(lift, METER, COMPANY), [
                'gap.unobservable 2-2',
              ]);
              assert.deepEqual(await cursorOf(lift, COMPANY), ['2 true']);
            },
          );

          await t.test(
            'F8: a company twin is a visible gap, never a row deferred on every poll',
            async () => {
              // The clerk's rise, then a same-id record in another company,
              // both before the poll (the writer refuses a write to an id two
              // companies store, so the twin comes second).
              const lift = await meterAt(COMPANY, 'Lift F8', 100);
              await poll();
              await readMeter(lift, 600);
              await twinOf(lift, otherCompany, 100);
              await poll();
              await poll();
              assert.deepEqual(
                await cursorOf(lift, COMPANY),
                ['2 true'],
                'a company twin left the row stuck',
              );
              assert.deepEqual(await edges(lift), []);
              assert.deepEqual(await gaps(lift, METER, COMPANY), [
                'gap.unobservable 2-2',
              ]);
              assert.deepEqual(await cursorOf(lift, otherCompany), ['1 false']);
            },
          );

          await t.test(
            'F9: a workflow retargeted to another record type never inherits a record id’s state',
            async () => {
              const meterOnce = { ...meterTrigger, rearm: 'once' as const };
              const stockOnce = { ...stockTrigger, rearm: 'once' as const };
              await install(
                RETARGET,
                meterOnce,
                local('operation.custom_service_job_create'),
                local('field.custom_service_job_name'),
                local('relation.custom_service_job_machine'),
              );
              const shared = await meterAt(COMPANY, 'Lift F9', 100);
              await pollUntil(async () =>
                same(['1 false'])(await cursorOf(shared, COMPANY, RETARGET)),
              );
              await readMeter(shared, 600);
              await pollUntil(async () =>
                same(['0@2'])(await edges(shared, RETARGET, machine)),
              );
              assert.deepEqual(await edges(shared, RETARGET, machine), ['0@2']);
              await install(
                RETARGET,
                stockOnce,
                local('operation.custom_reorder_request_create'),
                local('field.custom_reorder_request_name'),
                local('relation.custom_reorder_request_stock_item'),
              );
              await create(
                'custom_stock_item',
                COMPANY,
                { [itemName]: 'Shared id', [onHand]: '20', [minimum]: '10' },
                shared,
              );
              await update('custom_stock_item', shared, { [onHand]: '5' });
              await pollUntil(async () =>
                same(['0@2'])(await edges(shared, RETARGET, stockItem)),
              );
              assert.deepEqual(
                await edges(shared, RETARGET, stockItem),
                ['0@2'],
                'a retargeted workflow inherited another type’s state',
              );
            },
          );

          await t.test(
            'F10: a crossing while the trigger was gone never fires after it comes back',
            async () => {
              await install(
                TOGGLE,
                meterTrigger,
                local('operation.custom_service_job_create'),
                local('field.custom_service_job_name'),
                local('relation.custom_service_job_machine'),
              );
              const lift = await meterAt(COMPANY, 'Lift F10', 100);
              await pollUntil(async () =>
                same(['1 false'])(await cursorOf(lift, COMPANY, TOGGLE)),
              );
              assert.deepEqual(await cursorOf(lift, COMPANY, TOGGLE), [
                '1 false',
              ]);
              // The trigger is replaced, the meter crosses, the identical
              // trigger comes back, all before another poll.
              const away = ConditionOnRecordTriggerSchema.parse({
                ...meterTrigger,
                condition: {
                  kind: 'comparison',
                  schemaVersion: v6,
                  operator: 'lessThan',
                  left: field(reading),
                  right: field(nextService),
                },
              });
              await install(
                TOGGLE,
                away,
                local('operation.custom_service_job_create'),
                local('field.custom_service_job_name'),
                local('relation.custom_service_job_machine'),
              );
              await readMeter(lift, 600);
              await install(
                TOGGLE,
                meterTrigger,
                local('operation.custom_service_job_create'),
                local('field.custom_service_job_name'),
                local('relation.custom_service_job_machine'),
              );
              await pollUntil(async () =>
                same(['2 true'])(await cursorOf(lift, COMPANY, TOGGLE)),
              );
              assert.deepEqual(
                await edges(lift, TOGGLE),
                [],
                'a crossing while the trigger was gone fired',
              );
              assert.deepEqual(await cursorOf(lift, COMPANY, TOGGLE), [
                '2 true',
              ]);
              // A crossing after it came back fires.
              await readMeter(lift, 100);
              await pollUntil(async () =>
                same(['3 false'])(await cursorOf(lift, COMPANY, TOGGLE)),
              );
              await readMeter(lift, 700);
              await pollUntil(async () =>
                same(['0@4'])(await edges(lift, TOGGLE)),
              );
              assert.deepEqual(await edges(lift, TOGGLE), ['0@4']);
            },
          );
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
