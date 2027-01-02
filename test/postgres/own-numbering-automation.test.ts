// postgres-suite: postgres-704 (estimate 107 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: a record an automation makes gets the next
 * number of its company, once. A visit is saved; the owner's automation then
 * makes a job by the same Create a person presses, with nobody present; the
 * automation cannot give a number itself, and stepping it again makes nothing.
 *
 * Jobs and visits are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { RecordCreatedTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { verificationRowsFault } from '../../packages/postgres-provider/src/release-verification-service.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  cleanupReports,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  JOBS,
  NUMBERED,
  NUMBER_SETUP,
  VISITS,
} from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field, N } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const NUMBER = field(`${JOBS}_job_number`);
const TITLE = field(`${JOBS}_title`);
const CREATE = `${N}operation.${JOBS}_create`;
const WORKFLOW = 'job-for-a-visit';

test(
  'a record an automation makes is numbered',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'own-numbering-automation',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const options = {
          databaseUrl,
          tenantSlug: 'own-numbering-automation',
          compiledApplication: installableRelease(
            composeSteps([...NUMBER_SETUP, NUMBERED.jobs]).changes.map(
              ({ patch }) => patch,
            ),
          ),
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const { service, close } = await openCustomizeService(options);
        const workerPool = rolePool(
          databaseUrl,
          'north_star_workflow_worker',
          2,
        );
        const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
        try {
          const { tenantId, environmentId } = app.runtime.identity;
          const scope = { tenant_id: tenantId, environment_id: environmentId };
          const world = worldOver(app.runtime, String(c.database));
          const first = await world.create(JOBS, { title: 'By hand' });
          const bindings = [VISITS, JOBS].flatMap((type) =>
            ['create', 'read'].map((action) => ({
              action,
              permissionId: `${N}permission.${type}_${action}`,
              resourceId: `${N}entity.${type}`,
            })),
          );
          const owner = await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve(
                trustedContextForRequestRuntimeView(view).principalId,
              ),
          );
          const author = await trustedContext({
            tenantId,
            environmentId,
            principalId: owner,
          });
          const allow = (principalId: string) =>
            provisionLocalDemoAuthorization(
              pool,
              { tenantId, environmentId, principalId },
              bindings,
              `own-numbering-${principalId.slice(0, 8)}`,
            );
          await allow(
            workflowAutomationPrincipal(tenantId, environmentId, WORKFLOW),
          );
          const gateways = new PostgresWorkflowGateway(
            runtimePool,
            INVENTORY_WRITE_INVARIANTS,
          );
          const trigger = RecordCreatedTriggerSchema.parse({
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: `${N}entity.${VISITS}`,
          });
          const grants = { queries: [], operations: [CREATE] };
          const sdk = generateWorkflowSdk(
            await gateways.loadView(author),
            grants,
            undefined,
            undefined,
            trigger,
          );
          assert.ok(
            !JSON.stringify(sdk).includes(NUMBER),
            'an automation is offered the number to fill',
          );
          const event = {
            type: 'recordCreated' as const,
            eventId: randomUUID(),
            recordTypeId: trigger.recordTypeId,
            recordId: randomUUID(),
            legalEntityId: COMPANY,
          };
          const body = `sdk.operation(${JSON.stringify(CREATE)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(TITLE)}: 'By itself' } });`;
          const bodyDigest = await withTrustedRequestTransaction(
            runtimePool,
            author,
            (client) =>
              storeWorkflowBundle(client, author, {
                body,
                executable: compileWorkflowBody(body, sdk).executable,
                authoredBy: author.principalId,
                fixtures: [
                  {
                    event,
                    effects: [
                      {
                        call: {
                          kind: 'operation',
                          id: CREATE,
                          input: {
                            recordId: event.eventId,
                            legalEntityId: COMPANY,
                            values: { [TITLE]: 'By itself' },
                          },
                        },
                        result: {
                          outcome: 'succeeded',
                          readBack: {
                            recordId: event.eventId,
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
          const draft = await service.draft(
            {
              kind: 'saveWorkflow',
              workflow: {
                schemaVersion: 'v6',
                workflowId: WORKFLOW,
                trigger,
                bodyDigest,
                grants,
              },
            } as never,
            'conversationalAi',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          // PUBLISH-CLEAN-1: cut between the proof in the trial place and the
          // company's own, for a design with a workflow. Nothing is stored for
          // the company yet; the next try tries the program again, runs no
          // scenario again, and stores both at once.
          const proofs = async () =>
            (
              await pool.query<{ place: string; workflows: number }>(
                `SELECT CASE WHEN e.trial_of IS NULL THEN 'company' ELSE 'trial' END AS place,
                        (SELECT count(*)::int FROM platform.workflow_verification_evidence w
                          WHERE (w.tenant_id, w.environment_id, w.verification_evidence_id) =
                                (v.tenant_id, v.environment_id, v.verification_evidence_id)) AS workflows
                   FROM platform.release_verification_evidence v
                   JOIN platform.environments e ON (e.tenant_id, e.id) = (v.tenant_id, v.environment_id)
                  WHERE v.release_root = (
                    SELECT r.content_hash FROM platform.customization_patches p
                      JOIN platform.tenant_releases r ON (r.tenant_id, r.environment_id, r.release_id) =
                        (p.tenant_id, p.environment_id, p.resulting_release_id)
                     WHERE p.patch_id = $1)
                  ORDER BY 1`,
                [draft.patchId],
              )
            ).rows;
          await assert.rejects(
            verificationRowsFault.run(
              () => {
                throw new Error('cut between the two proofs');
              },
              () => service.approve(draft.patchId, draft.workflowReviewDigest),
            ),
            /cut between the two proofs/u,
          );
          assert.deepEqual(await proofs(), [{ place: 'trial', workflows: 0 }]);
          const checks: CleanupReport[] = [];
          const { activationAttemptId } = await cleanupReports.run(checks, () =>
            service.approve(draft.patchId, draft.workflowReviewDigest),
          );
          assert.deepEqual(checks, [], 'the scenarios ran again');
          assert.deepEqual(await proofs(), [
            { place: 'company', workflows: 1 },
            { place: 'trial', workflows: 0 },
          ]);
          // It may do what both it and whoever approved it may do, read when
          // the change goes live.
          const { rows: approvals } = await pool.query<{ id: string }>(
            `SELECT approving_human_id AS id FROM platform.release_approvals
              WHERE activation_attempt_id = $1`,
            [activationAttemptId],
          );
          await allow(approvals[0]!.id);
          await service.activate(draft.patchId);

          const visit = await world.create(VISITS, { name: 'Monday' });
          assert.equal(
            await new PostgresWorkflowConsumer(workerPool).claim(scope),
            1,
          );
          const execution = new PostgresWorkflowExecution(
            workerPool,
            runtimePool,
            gateways,
          );
          const run = async () =>
            (
              await pool.query<{
                run_id: string;
                status: string;
                reason: string;
              }>(
                `SELECT r.run_id, r.status, r.reason FROM platform.workflow_runs AS r
                   JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
                  WHERE i.workflow_id = $1 AND i.trigger_record_id = $2`,
                [WORKFLOW, visit.recordId],
              )
            ).rows[0]!;
          for (let step = 0; step < 5; step += 1)
            if ((await run()).status === 'RUNNABLE')
              await execution.step(scope, (await run()).run_id);
          assert.equal(
            (await run()).status,
            'COMPLETED',
            JSON.stringify(await run()),
          );
          const jobs = async () =>
            (await world.list(`${N}query.${JOBS}_list`))
              .map((r) => [r.values[TITLE], r.values[NUMBER]])
              .toSorted();
          const made = [
            ['By hand', 'J-0101'],
            ['By itself', 'J-0102'],
          ];
          assert.deepEqual(await jobs(), made);
          await execution.step(scope, (await run()).run_id).catch(() => null);
          assert.deepEqual(await jobs(), made, 'made twice');
          assert.ok(first.recordId);

          // STARTER-2: a live workflow whose stored body is damaged does not
          // take the Customize page away, nor the way back on it.
          const page = async () => {
            const shown = await renderCustomizeScreen(
              service,
              '/?customize',
              null,
            );
            assert.equal(shown.statusCode, 200, shown.html.slice(0, 2000));
            assert.match(shown.html, /Live workflows/u);
            assert.match(shown.html, /Roll back the latest change/u);
            return shown.html;
          };
          assert.match(await page(), /data-starter-id="distribution"/u);
          // The store holds body and digest together; here it no longer does.
          await pool.query(
            'ALTER TABLE platform.workflow_body_blobs DROP CONSTRAINT workflow_body_blobs_check',
          );
          for (const [damaged, code] of [
            ['{"body":"sdk.changed();"}', /sdk\.changed/u],
            ['not a workflow', /stored code of this workflow cannot be read/u],
          ] as const) {
            const client = await pool.connect();
            try {
              await client.query('SET session_replication_role = replica');
              const { rowCount } = await client.query(
                'UPDATE platform.workflow_body_blobs SET bundle=$1 WHERE body_digest=$2',
                [Buffer.from(damaged), bodyDigest],
              );
              assert.equal(rowCount, 1);
            } finally {
              await client.query('SET session_replication_role = origin');
              client.release();
            }
            const html = await page();
            assert.match(html, code);
            assert.match(html, /data-starter-unreadable/u);
            assert.doesNotMatch(html, /data-starter-id/u);
            const step = await service.draftStarter('distribution', [
              { step: 'purchase-orders', name: 'Purchase orders' },
            ]);
            assert.ok(step.outcome.status === 'refused');
            assert.match(step.outcome.message, /cannot be read now/u);
          }
        } finally {
          await workerPool.end();
          await runtimePool.end();
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
