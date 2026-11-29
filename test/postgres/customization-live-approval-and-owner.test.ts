// postgres-suite: postgres-48 (estimate 241 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/purchase-order-approval-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { PostgresModuleRuntimeInterpreter } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { renderedDiffDigest } from '../../packages/customization/src/index.js';
import { NoSuchRegisteredQueryError } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  authoredPath,
  firstPartyAuthored,
  compiledApplication,
  migrationsDirectory,
  equipment,
  EQUIPMENT,
  startRuntime,
  listEquipment,
  createEquipment,
  pointerFence,
} from '../helpers/customization-fixture.js';

test(
  'an approved change goes live in a running runtime, rolls back keeping its rows, and returns',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-live',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const liveTenant = 'customize-live';
        let runtime = await startRuntime(databaseUrl, liveTenant);
        const opened = await openCustomizationService({
          acknowledgement: readUnboundPermissionAcknowledgementFor(
            authoredPath,
            'northstar.app:package.application',
          ),
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY,
          ],
          compiledApplication,
          databaseUrl,
          firstPartyAuthored,
          localDemoIdentity: true,
          migrationsDirectory,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          tenantSlug: liveTenant,
        });
        try {
          const firstPartyRelease = runtime.activeReleaseId;
          const drafted = await opened.service.draft(
            equipment,
            'declarativeEditor',
          );
          assert.equal(drafted.status, 'drafted');
          if (drafted.status !== 'drafted') return;
          await assert.rejects(
            listEquipment(runtime),
            NoSuchRegisteredQueryError,
            'a drafted change is not served',
          );
          await assert.rejects(
            opened.service.activate(drafted.patchId),
            /CUSTOMIZE_NOT_APPROVED|no current approval/u,
          );

          const approved = await opened.service.approve(drafted.patchId);
          assert.equal(approved.renderedDiff, drafted.renderedDiff);
          const preparation = await pool.query<{
            canonical_diff_digest: Buffer;
            rendered_diff_evidence_digest: Buffer;
            transition_plan_digest: Buffer | null;
          }>(
            `SELECT preparation.canonical_diff_digest,
                    preparation.rendered_diff_evidence_digest,
                    preparation.transition_plan_digest
               FROM platform.release_approvals AS approval
               JOIN platform.release_activation_preparations AS preparation
                 ON preparation.preparation_id = approval.preparation_id
              WHERE approval.activation_attempt_id = $1`,
            [approved.activationAttemptId],
          );
          assert.equal(
            preparation.rows[0]!.canonical_diff_digest.toString('hex'),
            drafted.canonicalDiffDigest,
            'the approval binds the canonical diff the approver was shown',
          );
          assert.equal(
            preparation.rows[0]!.rendered_diff_evidence_digest.toString('hex'),
            renderedDiffDigest(approved.renderedDiff),
            'the approval binds the plain-language text the approver read',
          );
          assert.notEqual(preparation.rows[0]!.transition_plan_digest, null);

          const activated = await opened.service.activate(drafted.patchId);
          assert.equal(activated.status, 'activated');
          assert.equal(activated.releaseId, drafted.releaseId);

          // A second process opening the same database -- the agent
          // terminal -- serves the live customization too and moves nothing.
          const fenceBefore = await pointerFence(
            pool,
            runtime.identity.tenantId,
          );
          const terminal = await startRuntime(databaseUrl, liveTenant);
          try {
            assert.equal(terminal.releaseRoot, drafted.releaseRoot);
          } finally {
            await terminal.close();
          }
          assert.equal(
            await pointerFence(pool, runtime.identity.tenantId),
            fenceBefore,
            'opening another runtime does not switch the active release',
          );

          // The SAME runtime, never restarted, now serves Equipment.
          const recordId = randomUUID();
          const created = await createEquipment(runtime, recordId);
          assert.equal(created.outcome, 'succeeded');
          assert.deepEqual(
            (await listEquipment(runtime)).records.map(
              (record) => record.recordId,
            ),
            [recordId],
          );

          const rolledBack = await opened.service.rollback();
          assert.equal(rolledBack.status, 'rolledBack');
          assert.equal(rolledBack.releaseId, firstPartyRelease);
          await assert.rejects(
            listEquipment(runtime),
            NoSuchRegisteredQueryError,
            'a rolled-back change is hidden',
          );
          await assert.rejects(
            opened.service.rollback(),
            /nothing|no customization/u,
          );

          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);
          assert.deepEqual(
            (await listEquipment(runtime)).records.map(
              (record) => record.recordId,
            ),
            [recordId],
            're-activation shows the rows kept through the rollback',
          );

          // Review F5: base -> A -> B, then roll back twice. The first goes
          // to A (the change B was built on, not whatever the last swap came
          // from). The second is refused by the reverse-transition policy,
          // which reverses only the activation that made the current release
          // live -- here B's rollback (filed).
          const choice = await opened.service.draft(
            {
              enumField: EQUIPMENT.status,
              kind: 'addChoice',
              option: 'Lost',
            },
            'declarativeEditor',
          );
          assert.equal(choice.status, 'drafted');
          if (choice.status !== 'drafted') return;
          await opened.service.approve(choice.patchId);
          await opened.service.activate(choice.patchId);
          const back = await opened.service.rollback();
          assert.equal(back.releaseId, drafted.releaseId);
          await assert.rejects(
            opened.service.rollback(),
            /CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE|rolling back past it is not supported/u,
          );
          assert.deepEqual(
            (await listEquipment(runtime)).records.map(
              (record) => record.recordId,
            ),
            [recordId],
          );

          await runtime.close();
          runtime = await startRuntime(databaseUrl, liveTenant);
          assert.equal(
            runtime.releaseRoot,
            drafted.releaseRoot,
            'a restart serves the live customization',
          );
          assert.deepEqual(
            (await listEquipment(runtime)).records.map(
              (record) => record.recordId,
            ),
            [recordId],
          );
        } finally {
          await opened.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'company-owned tenant record mutations follow the stored owner',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'custom-company',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'custom-company',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const type = 'custom_review';
          const field = `northstar.app:field.${type}_name`;
          const ordinaryField = `northstar.app:field.${type}_external_legal_entity_id`;
          const draft = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Review',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'External legal entity ID', type: 'text' },
                  ],
                },
                {
                  kind: 'declareLifecycle',
                  entity: `northstar.app:entity.${type}`,
                  initial: 'Pending',
                  states: [{ label: 'Pending' }, { label: 'Passed' }],
                  transitions: [
                    { label: 'Pass', from: 'Pending', to: 'Passed' },
                  ],
                },
              ],
            },
            'visualBuilder',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await opened.service.approve(draft.patchId);
          await opened.service.activate(draft.patchId);
          const world = worldOver(app.runtime, String(connection.database));
          const foreignCompany = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: foreignCompany,
            values: {
              'northstar.app:field.legal_entity_code': 'REVIEW-B',
              'northstar.app:field.legal_entity_name': 'Review B',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          });
          const foreign = randomUUID();
          await world.invoke(`${type}_create`, {
            legalEntityId: foreignCompany,
            recordId: foreign,
            values: { [field]: 'Foreign review' },
          });
          const local = await world.create(type, { name: 'Local review' });
          const buyer = { actor: 'buyer' } as const;
          const { tenantId, environmentId, principalId } = app.runtime.identity;
          const setBuyerCompany = (company: string) =>
            pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL',
              [tenantId, environmentId, principalId, company],
            );
          assert.ok((await setBuyerCompany(COMPANY)).rowCount);
          const foreignInput = { recordId: foreign, expectedRevision: 1 };
          const denied = { name: 'SemanticOperationPolicyDeniedError' };
          const scopedExecution = t.mock.method(
            PostgresModuleRuntimeInterpreter.prototype,
            'executeWithRecordCompany',
            { times: 1 },
          );
          await assert.rejects(
            world.invoke(
              `${type}_update`,
              {
                ...foreignInput,
                patch: { [ordinaryField]: COMPANY },
              },
              buyer,
            ),
            denied,
          );
          await t.test(
            'plain executor requires stored-owner authorization',
            async () => {
              // Use the exact request the gateway just declined for this buyer.
              const call = scopedExecution.mock.calls[0]!;
              assert.ok(call.this instanceof PostgresModuleRuntimeInterpreter);
              await assert.rejects(call.this.execute(call.arguments[0]), {
                code: 'MODULE_RECORD_COMPANY_AUTHORIZATION_REQUIRED',
              });
            },
          );
          for (const effect of ['action_pass', 'archive', 'restore']) {
            await assert.rejects(
              world.invoke(`${type}_${effect}`, foreignInput, buyer),
              denied,
            );
          }
          // A globally granted actor also cannot reassign ownership.
          await assert.rejects(
            world.invoke(`${type}_update`, {
              recordId: local.recordId,
              expectedRevision: 1,
              legalEntityId: foreignCompany,
              patch: { [field]: 'Moved review' },
            }),
            { code: 'MODULE_INPUT_MALFORMED' },
          );
          const idempotencyKey = randomUUID();
          const updateLocal = () =>
            world.invoke(
              `${type}_update`,
              {
                recordId: local.recordId,
                expectedRevision: 1,
                patch: { [field]: 'Edited review' },
              },
              { ...buyer, idempotencyKey },
            );
          const updated = await updateLocal();
          assert.equal(updated.readBack?.revision, 2);
          assert.deepEqual((await updateLocal()).trust, updated.trust);
          for (const [index, effect] of [
            'action_pass',
            'archive',
            'restore',
          ].entries()) {
            const result = await world.invoke(
              `${type}_${effect}`,
              {
                recordId: local.recordId,
                expectedRevision: index + 2,
              },
              buyer,
            );
            assert.equal(result.readBack?.revision, index + 3);
          }
          await setBuyerCompany(foreignCompany);
          await assert.rejects(
            updateLocal(),
            denied,
            'a replay also requires the stored company grant',
          );
          // Revision one is still current after every refused foreign write.
          assert.equal(
            (
              await world.invoke(`${type}_update`, {
                ...foreignInput,
                patch: { [field]: 'Manager edit' },
              })
            ).readBack?.revision,
            2,
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
