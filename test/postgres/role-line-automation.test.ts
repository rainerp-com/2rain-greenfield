// postgres-suite: postgres-731 (estimate 200 s)
/**
 * ROLE-LINE-1: an automation that writes a record whose rule reads a shared
 * record is held to its own role: the tick of the list lets the rule read, no
 * tick stops the run, and a tick in another company is none.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';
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
import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  NS,
  appointmentName,
  trigger,
} from '../helpers/workflow-record-created-suite.js';

const id = (name: string) => `${NS}:${name}`;
const OFFER = id('entity.custom_offer');
const CREATE = id('operation.custom_offer_create');
const NAME = id('field.custom_offer_name');
const SAID = id('field.custom_offer_item_said');
const ITEM = id('entity.item');

test(
  'an automation reads for a rule what the tick of its role shows, in its company',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'role-line-automation',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'role-line-automation';
        const seeded = await startComposedApplication({
          databaseUrl,
          tenantSlug,
          port: 0,
          seedProfile: 'distributor',
        });
        await seeded.close();
        const options = { databaseUrl, tenantSlug };
        const runtime = await openComposedApplicationRuntime(options);
        const customization = await openCustomizeService(options);
        const workerPool = rolePool(
          databaseUrl,
          'north_star_workflow_worker',
          2,
        );
        const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
        try {
          const { tenantId, environmentId } = runtime.identity;
          const at = [tenantId, environmentId];
          const world = worldOver(runtime, 'postgres');
          const { service } = customization;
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
          const typed = (label: string, ...more: string[]) => ({
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: ['Name', ...more].map((one) => ({
              label: one,
              type: 'text',
            })),
          });
          const approval = await activate({
            kind: 'changeSet',
            patches: [
              typed('Appointment'),
              typed('Offer', 'Item said'),
              {
                kind: 'addLink',
                entity: OFFER,
                label: 'Product',
                target: ITEM,
                required: false,
              },
            ],
          });
          const target = (await service.targets()).validationTargets?.find(
            (one) => one.entityId === OFFER,
          );
          assert.ok(target);
          await activate(
            fieldComparisonValidationDraft(target, {
              fieldId: SAID,
              operator: 'equal',
              relationId: id('relation.custom_offer_product'),
              otherFieldId: id('field.item_name'),
              message: 'That is not the name of this product.',
            }),
          );
          const operator = await trustedContext({
            tenantId,
            environmentId,
            principalId: (
              await pool.query<{ id: string }>(
                `SELECT approving_human_id AS id FROM platform.release_approvals
                  WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`,
                [...at, approval.activationAttemptId],
              )
            ).rows[0]!.id,
          });
          const automation = workflowAutomationPrincipal(
            tenantId,
            environmentId,
            'offer-again',
          );
          const bindings = ['custom_offer', 'custom_appointment'].flatMap(
            (type) =>
              ['create', 'read'].map((action) => ({
                action,
                permissionId: id(`permission.${type}_${action}`),
                resourceId: id(`entity.${type}`),
              })),
          );
          await provisionLocalDemoAuthorization(
            pool,
            { tenantId, environmentId, principalId: automation },
            bindings,
            'role-line-automation',
          );
          // Whoever approves it may read items; the automation is one company's.
          await provisionLocalDemoAuthorization(
            pool,
            operator,
            [
              ...bindings,
              {
                action: 'read',
                permissionId: id('permission.item_read'),
                resourceId: ITEM,
              },
            ],
            'role-line-approver',
          );
          const role = (
            await pool.query<{ role: string }>(
              `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) RETURNING role_id AS role`,
              [...at, automation, COMPANY],
            )
          ).rows[0]!.role;

          const gateways = new PostgresWorkflowGateway(
            runtimePool,
            INVENTORY_WRITE_INVARIANTS,
          );
          const view = await gateways.loadView(operator);
          const event = {
            type: 'recordCreated' as const,
            eventId: randomUUID(),
            recordTypeId: trigger.recordTypeId,
            recordId: randomUUID(),
            legalEntityId: COMPANY,
          };
          const grants = { queries: [], operations: [CREATE] };
          const sdk = generateWorkflowSdk(
            view,
            grants,
            undefined,
            undefined,
            trigger,
          );
          const body = `sdk.operation(${JSON.stringify(CREATE)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(NAME)}: 'Again', ${JSON.stringify(SAID)}: 'Fuel pump' } });`;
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
                    event,
                    effects: [
                      {
                        call: {
                          kind: 'operation',
                          id: CREATE,
                          input: {
                            recordId: event.eventId,
                            legalEntityId: COMPANY,
                            values: { [NAME]: 'Again', [SAID]: 'Fuel pump' },
                          },
                        },
                        result: {
                          outcome: 'succeeded',
                          readBack: {
                            recordId: event.recordId,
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
                workflowId: 'offer-again',
                trigger,
                bodyDigest,
                grants,
              },
            },
            '',
          );

          const scope = { tenant_id: tenantId, environment_id: environmentId };
          const consumer = new PostgresWorkflowConsumer(workerPool);
          const execution = new PostgresWorkflowExecution(
            workerPool,
            runtimePool,
            gateways,
          );
          /** One appointment, and how the run it starts ends. */
          const run = async () => {
            const recordId = randomUUID();
            const made = await world.invoke('custom_appointment_create', {
              recordId,
              legalEntityId: COMPANY,
              values: { [appointmentName]: 'Visit' },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            assert.equal(await consumer.claim(scope), 1);
            const read = async () =>
              (
                await pool.query<{
                  run_id: string;
                  status: string;
                  reason: string | null;
                }>(
                  `SELECT r.run_id, r.status, r.reason FROM platform.workflow_runs r
                     JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id, workflow_id)
                    WHERE i.tenant_id = $1 AND i.trigger_record_id = $2`,
                  [tenantId, recordId],
                )
              ).rows[0]!;
            for (let step = 0; step < 4; step += 1) {
              const { run_id: runId, status } = await read();
              if (status !== 'RUNNABLE') break;
              await execution.step(scope, runId);
            }
            const { status, reason } = await read();
            return reason ? `${status}:${reason}` : status;
          };
          const tick = (to: string) =>
            pool.query(
              `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`,
              [...at, to, sharedRecordPermissionId(ITEM), ITEM],
            );
          const stopped = 'QUARANTINED:MODULE_VALIDATION_OPERAND_UNREADABLE';
          assert.equal(await run(), stopped, 'no tick');

          const elsewhere = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3, 'elsewhere')`,
            [...at, elsewhere],
          );
          await tick(elsewhere);
          await pool.query(
            `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, gen_random_uuid())`,
            [...at, automation, elsewhere],
          );
          assert.equal(await run(), stopped, 'a tick in another company');

          await tick(role);
          assert.equal(await run(), 'COMPLETED', 'the tick of its own role');

          // Both sides: whoever approved it may not read items any more.
          await pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = now()
               FROM platform.current_policy_memberships m
              WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                AND g.permission_id = $4 AND g.revoked_at IS NULL`,
            [...at, operator.principalId, id('permission.item_read')],
          );
          assert.equal(await run(), stopped, 'not the approver');
        } finally {
          await customization.close();
          await runtime.close();
          await workerPool.end();
          await runtimePool.end();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
