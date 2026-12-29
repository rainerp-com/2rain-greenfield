// postgres-suite: postgres-689 (estimate 240 s)
/**
 * What a running workflow may do, on the application as it ships: two
 * automations of a company, started by its OWN records, one when a visit is
 * created and one when a visit is moved on. A role gained after they went live
 * widens nothing, a write does not outlive the rights it stands on, and only a
 * person's Retry moves a stopped run.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { provisionLocalDemoAuthorization } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  PostgresWorkflowConsumer,
  withWorkflowTransaction,
} from '../../packages/postgres-provider/src/workflow-consumer.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { automationDesk } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const VISIT = `${NS}:entity.custom_visit`;
const FOLLOW_UP = `${NS}:entity.custom_follow_up`;
const CREATED = 'when-created';
const MOVED = 'when-opened';
const LEFT_OUT = 'left-out';

test(
  'a workflow started by a company’s own record keeps to the rights it went live with',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-own-start',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'workflow-own-start';
        const seeded = await startComposedApplication({
          databaseUrl,
          tenantSlug,
          port: 0,
        });
        await seeded.close();
        const runtime = await openComposedApplicationRuntime({
          databaseUrl,
          tenantSlug,
        });
        const { service, close } = await openCustomizeService({
          databaseUrl,
          tenantSlug,
        });
        const { tenantId, environmentId } = runtime.identity;
        const publish = async (change: unknown) => {
          const draft = await service.draft(change as never, 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await service.approve(draft.patchId);
          const live = await service.activate(draft.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
        };
        const type = (label: string) => ({
          kind: 'addRecordType',
          label,
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text' }],
        });
        await publish({
          kind: 'changeSet',
          patches: [
            type('Visit'),
            type('Follow up'),
            {
              kind: 'addLink',
              entity: FOLLOW_UP,
              label: 'Visit',
              target: VISIT,
              required: false,
            },
            {
              kind: 'declareLifecycle',
              entity: VISIT,
              initial: 'Planned',
              states: [{ label: 'Planned' }, { label: 'Open' }],
              transitions: [{ label: 'Open', from: 'Planned', to: 'Open' }],
            },
          ],
        });
        const desk = await automationDesk(
          pool,
          databaseUrl,
          runtime.identity,
          service,
          [COMPANY],
          {
            entity: FOLLOW_UP,
            name: `${NS}:field.custom_follow_up_name`,
            link: `${NS}:relation.custom_follow_up_visit`,
            source: VISIT,
          },
        );
        const { bindings, create, execution, operator, scope, worker } =
          desk.parts;
        try {
          // The company says that this role never makes a follow-up.
          await provisionLocalDemoAuthorization(
            pool,
            { tenantId, environmentId, principalId: randomUUID() },
            [],
            LEFT_OUT,
          );
          await publish({
            kind: 'narrowPermission',
            roleKey: LEFT_OUT,
            target: { kind: 'operation', id: create },
          });
          await desk.automate({
            workflowId: CREATED,
            trigger: {
              kind: 'recordCreated',
              triggerVersion: 'v1',
              recordTypeId: VISIT,
            },
            name: 'Call back',
            key: 'recordId',
            job: true,
          });
          const last = JSON.parse(
            await desk.automate({
              workflowId: MOVED,
              trigger: {
                kind: 'recordTransitioned',
                triggerVersion: 'v1',
                recordTypeId: VISIT,
                fromStateId: `${NS}:state.custom_visit_planned`,
                toStateId: `${NS}:state.custom_visit_open`,
              },
              name: 'Bring the papers',
              key: 'eventId',
              job: true,
            }),
          ) as { patchId: string };

          const world = worldOver(runtime, 'postgres');
          const one = async <T extends object>(sql: string, ...at: unknown[]) =>
            (await pool.query<T>(sql, at)).rows[0]!;
          const stands = async (run: string) => {
            const { status, reason } = await one<{
              status: string;
              reason: string | null;
            }>(
              'SELECT status, reason FROM platform.workflow_runs WHERE run_id = $1',
              run,
            );
            return status === 'SUSPENDED'
              ? `${status}:${reason ?? ''}`
              : status;
          };
          /** The writes a run has committed; read from the receipts. */
          const written = async (run: string) =>
            (
              await one<{ count: number }>(
                `SELECT count(*)::int AS count
                   FROM platform.semantic_operation_receipts AS r
                   JOIN platform.workflow_effect_outbox AS e USING (tenant_id, environment_id, idempotency_key)
                  WHERE e.run_id = $1`,
                run,
              )
            ).count;
          /** A visit created and opened: a run of each automation, each about
           * to make its write. */
          const begin = async () => {
            const before = (await desk.followUps()).length;
            const { recordId, revision } = await world.create('custom_visit', {
              name: 'North visit',
            });
            const opened = await world.invoke('custom_visit_action_open', {
              recordId,
              expectedRevision: revision,
            });
            assert.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
            assert.equal(
              await new PostgresWorkflowConsumer(worker).claim(scope),
              2,
            );
            const { rows } = await pool.query<{ id: string; run: string }>(
              `SELECT r.workflow_id AS id, r.run_id AS run FROM platform.workflow_runs r
                 JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id, workflow_id)
                WHERE i.trigger_record_id = $1 ORDER BY 1`,
              [recordId],
            );
            assert.deepEqual(
              rows.map(({ id }) => id),
              [CREATED, MOVED],
            );
            const runs = rows.map(({ run }) => run);
            for (const run of runs) {
              await execution.step(scope, run);
              assert.equal(await written(run), 0);
              assert.equal(await stands(run), 'RUNNABLE');
            }
            /** The follow-ups made since, whoever made them. */
            const made = async () => (await desk.followUps()).length - before;
            return { made, runs };
          };
          const again = async () => {
            const { workflowReviewDigest } = await service.reviewWorkflow(
              last.patchId,
            );
            await service.approve(last.patchId, workflowReviewDigest);
            return (await service.activate(last.patchId)).releaseId;
          };

          await t.test(
            'with the rights it went live with, it writes',
            async () => {
              const { made, runs } = await begin();
              for (const run of runs) {
                await execution.step(scope, run);
                await execution.step(scope, run);
                assert.equal(await stands(run), 'COMPLETED');
                assert.equal(await written(run), 1);
              }
              assert.equal(await made(), 2);
            },
          );

          await t.test(
            'a role gained after it went live cannot widen what it may do',
            async () => {
              assert.equal((await service.rollback()).status, 'rolledBack');
              await provisionLocalDemoAuthorization(
                pool,
                operator,
                bindings,
                LEFT_OUT,
              );
              await again();
              await provisionLocalDemoAuthorization(
                pool,
                operator,
                bindings,
                'happened-approver',
              );
              try {
                const { made, runs } = await begin();
                for (const run of runs) {
                  await execution.step(scope, run);
                  assert.equal(
                    await written(run),
                    0,
                    'a newly allowed role widened the activation grant',
                  );
                  assert.match(await stands(run), /^SUSPENDED/u);
                }
                assert.equal(await made(), 0);
              } finally {
                await service.rollback();
                await again();
              }
            },
          );

          await t.test(
            'a write cannot outlive the rights of the automation',
            async () => {
              const { made, runs } = await begin();
              const automations = [CREATED, MOVED].map((workflowId) => ({
                workflowId,
                principalId: workflowAutomationPrincipal(
                  tenantId,
                  environmentId,
                  workflowId,
                ),
              }));
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = ANY($3::uuid[])
                    AND revoked_at IS NULL`,
                [
                  tenantId,
                  environmentId,
                  automations.map(({ principalId }) => principalId),
                ],
              );
              assert.equal(rowCount, 2);
              try {
                for (const run of runs) {
                  await execution.step(scope, run);
                  assert.equal(
                    await written(run),
                    0,
                    'an actor without a current grant left a committed write',
                  );
                  assert.match(await stands(run), /^SUSPENDED/u);
                }
              } finally {
                for (const { workflowId, principalId } of automations)
                  await provisionLocalDemoAuthorization(
                    pool,
                    { tenantId, environmentId, principalId },
                    bindings,
                    `happened-${workflowId}`,
                  );
              }
              // The rights are back; the worker alone still moves nothing.
              await execution.tick(scope);
              for (const run of runs) {
                assert.match(await stands(run), /^SUSPENDED/u);
                assert.equal(await written(run), 0);
              }
              assert.equal(await made(), 0);
              assert.deepEqual(
                await execution.remedy(operator, runs, 'cancel'),
                [
                  { runId: runs[0], outcome: 'cancelled' },
                  { runId: runs[1], outcome: 'cancelled' },
                ],
              );
            },
          );

          await t.test(
            'only a person’s Retry moves a run that a new version stopped',
            async () => {
              const { made, runs } = await begin();
              const { release_id: pinned } = await one<{ release_id: string }>(
                'SELECT release_id FROM platform.workflow_runs WHERE run_id = $1',
                runs[0],
              );
              assert.equal((await service.rollback()).status, 'rolledBack');
              await execution.tick(scope);
              for (const run of runs)
                assert.equal(await stands(run), 'SUSPENDED:stale-release-pin');
              // While its version is not the one in use, nobody can.
              assert.deepEqual(
                await execution.remedy(operator, runs, 'retry'),
                runs.map((runId) => ({ runId, outcome: 'ineligible' })),
              );
              assert.equal(await again(), pinned);
              await execution.tick(scope);
              for (const run of runs) {
                assert.equal(await stands(run), 'SUSPENDED:stale-release-pin');
                const { was, now } = await one<{ was: string; now: string }>(
                  `SELECT r.execution_fence AS was, p.fence AS now
                     FROM platform.workflow_runs AS r
                     JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id)
                    WHERE r.run_id = $1`,
                  run,
                );
                assert.notEqual(was, now);
                const advance = `UPDATE platform.workflow_runs
                    SET execution_fence = $2, status = 'RUNNABLE', reason = NULL WHERE run_id = $1`;
                await assert.rejects(
                  withWorkflowTransaction(worker, scope, (client) =>
                    client.query(advance, [run, now]),
                  ),
                  { code: '42501' },
                  'the worker can move a stopped run itself',
                );
                // Moved all the same, as an administrator could: no write.
                await pool.query(advance, [run, now]);
                await execution.step(scope, run);
                assert.equal(
                  await stands(run),
                  'SUSPENDED:retry-decision-missing',
                );
                assert.equal(await written(run), 0);
                await pool.query(
                  `UPDATE platform.workflow_runs SET execution_fence = $2,
                      status = 'SUSPENDED', reason = 'stale-release-pin' WHERE run_id = $1`,
                  [run, was],
                );
              }
              assert.equal(await made(), 0);
              assert.deepEqual(
                await execution.remedy(operator, runs, 'retry'),
                runs.map((runId) => ({ runId, outcome: 'retried' })),
              );
              for (const run of runs) {
                await execution.step(scope, run);
                await execution.step(scope, run);
                assert.equal(await stands(run), 'COMPLETED');
                assert.equal(await written(run), 1);
              }
              assert.equal(await made(), 2);
            },
          );
        } finally {
          await desk.close();
          await close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
