/**
 * SETUP-CHECK-1: workflows that the first check said nothing of, run by the
 * shipped worker: each stands still, and the check now tells it. Run by hand:
 * `node --import tsx --test` this file.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  operation,
  permission,
  stages,
  type,
} from '../helpers/config-made-up.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('workflows', { timeout: 400_000 }, async () => {
  const design = designOf([
    type('Permit'),
    stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Ended', 'End']),
    type('Pass'),
    stages('pass', ['Asked', 'Given', 'Give']),
    { kind: 'requireApproval', entity: entity('pass'), action: 'Give' },
  ]);
  await withEphemeralPostgres(
    'proof-read-flow',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const compiledApplication = hireRelease(design) as never;
      const at = {
        compiledApplication,
        databaseUrl,
        tenantSlug: 'proof-read-flow',
      };
      await (await startComposedApplication({ ...at, port: 0 })).close();
      const runtime = await openComposedApplicationRuntime(at);
      const { service, close } = await openCustomizeService(at);
      const [workers, runners] = [
        rolePool(databaseUrl, 'north_star_workflow_worker', 2),
        rolePool(databaseUrl, 'north_star_runtime', 4),
      ];
      try {
        const { tenantId, environmentId } = runtime.identity;
        const scope = { tenant_id: tenantId, environment_id: environmentId };
        const world = worldOver(runtime, String(connection.database));
        const { principalId } = await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => ({ principalId: view.principalId as string }),
        );
        const operator = await trustedContext({
          tenantId,
          environmentId,
          principalId,
        } as never);
        const gateways = new PostgresWorkflowGateway(
          runners,
          INVENTORY_WRITE_INVARIANTS,
        );
        const flows = [
          [
            'give-at-once',
            'permit',
            'permit_action_give',
            'a plain first action',
          ],
          ['end-at-once', 'permit', 'permit_action_end', 'begins at Given'],
          ['give-pass', 'pass', 'pass_action_give', 'needs a yes'],
        ] as const;
        for (const [workflowId, local, act] of flows) {
          const op = (
            JSON.parse(JSON.stringify(design.operations)) as Row[]
          ).find((o) => o.operationId === operation(act))!;
          const right = (op.permission as Row).targetId as string;
          await provisionLocalDemoAuthorization(
            pool,
            {
              tenantId,
              environmentId,
              principalId: workflowAutomationPrincipal(
                tenantId,
                environmentId,
                workflowId,
              ),
            },
            [
              {
                action: (design.permissions as Row[]).find(
                  (p) => p.permissionId === right,
                )!.action as string,
                permissionId: right,
                resourceId: entity(local),
              },
              {
                action: 'read',
                permissionId: permission(`${local}_read`),
                resourceId: entity(local),
              },
            ] as never,
            `probe-${workflowId}`,
          );
          const trigger = {
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: entity(local),
          } as const;
          const grants = { queries: [], operations: [operation(act)] };
          const body = `sdk.operation(${JSON.stringify(operation(act))}, { recordId: event.recordId, expectedRevision: 1 });`;
          const view = await gateways.loadView(operator);
          const sdk = generateWorkflowSdk(
            view,
            grants,
            undefined,
            undefined,
            trigger as never,
          );
          const event = {
            type: 'recordCreated' as const,
            eventId: randomUUID(),
            recordTypeId: entity(local),
            recordId: randomUUID(),
            legalEntityId: COMPANY,
          };
          const bodyDigest = await withTrustedRequestTransaction(
            runners,
            operator,
            (client) =>
              storeWorkflowBundle(client, operator, {
                body,
                executable: compileWorkflowBody(body, sdk).executable,
                authoredBy: operator.principalId,
                fixtures: [
                  {
                    event,
                    effects: [
                      {
                        call: {
                          kind: 'operation',
                          id: operation(act),
                          input: {
                            recordId: event.recordId,
                            expectedRevision: 1,
                          },
                        },
                        result: {
                          outcome: 'succeeded',
                          readBack: {
                            recordId: event.recordId,
                            revision: 2,
                            values: {},
                          },
                        },
                      },
                    ],
                  } as never,
                ],
              }),
          );
          const workflow = {
            schemaVersion: 'v6',
            workflowId,
            trigger,
            bodyDigest,
            grants,
          };
          const report = checkConfig({ ...design, workflows: [workflow] });
          // What it does by itself takes a person: told, with the workflow's name.
          assert.equal(report.types.get(entity(local)), 'doesNotHold');
          assert.ok(
            report.findings.some(
              ({ subject, question, block }) =>
                subject === workflowId &&
                question === 'who' &&
                block === 'workflow',
            ),
          );
          const draft = await service.draft(
            { kind: 'saveWorkflow', workflow } as never,
            'conversationalAi',
          );
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          await service.approve(
            draft.patchId,
            (draft as { workflowReviewDigest?: string })
              .workflowReviewDigest as never,
          );
          await service.activate(draft.patchId);
        }
        for (const local of ['permit', 'pass']) {
          const r = await world.invoke(`custom_${local}_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [field(`${local}_name`)]: 'A name' },
          });
          assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
        }
        await new PostgresWorkflowConsumer(workers).claim(scope as never);
        const execution = new PostgresWorkflowExecution(
          workers,
          runners,
          gateways,
        );
        const { rows } = await pool.query<{
          run_id: string;
          workflow_id: string;
        }>('SELECT run_id, workflow_id FROM platform.workflow_runs');
        let stood = 0;
        for (const run of rows) {
          for (let n = 0; n < 4; n += 1)
            await execution
              .step(scope as never, run.run_id)
              .catch(() => undefined);
          const now = (
            await pool.query(
              'SELECT status, reason FROM platform.workflow_runs WHERE run_id=$1',
              [run.run_id],
            )
          ).rows[0] as Row;
          assert.deepEqual(
            [now.status, now.reason],
            ['SUSPENDED', 'confirmation-required'],
            run.workflow_id,
          );
          stood += 1;
        }
        assert.equal(stood, flows.length);
      } finally {
        await workers.end();
        await runners.end();
        await close();
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
