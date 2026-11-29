// postgres-suite: postgres-8 (estimate 342 s)
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY, worldOver, seededId } from '../agent/agent-world.js';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  createComposedApplicationRuntime,
  parseCompiledApplication,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/purchase-order-approval-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { recordedPatch } from '../helpers/customization-patch-record.js';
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
  activeReleaseId,
} from '../helpers/customization-fixture.js';
import { patchCount, tenantSlug } from '../helpers/customization-live-suite.js';

test(
  'a drafted change is recorded append-only beside its tenant revision and staged release, and nothing goes live',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-draft',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY,
          ],
          compiledApplication,
          databaseUrl,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          migrationsDirectory,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          tenantSlug,
        });
        try {
          const opened = await openCustomizationService({
            writeInvariants: INVENTORY_WRITE_INVARIANTS,
            acknowledgement: readUnboundPermissionAcknowledgementFor(
              authoredPath,
              'northstar.app:package.application',
            ),
            compiledApplication,
            databaseUrl,
            firstPartyAuthored,
            migrationsDirectory,
            tenantSlug,
          });
          try {
            // The model has finished, and the draft is waiting on the release lock.
            // Stop before releasing it; neither a candidate release nor a patch may appear.
            const stopped = new AbortController();
            const lock = await pool.connect();
            const counts = async () =>
              (
                await pool.query(
                  'SELECT (SELECT count(*) FROM platform.customization_patches) AS patches, (SELECT count(*) FROM platform.app_package_revisions) AS revisions',
                )
              ).rows;
            const before = await counts();
            let attempt: Promise<unknown>;
            try {
              await lock.query('BEGIN');
              await lock.query(
                'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
                [
                  `northstar.release-scope:${runtime.identity.tenantId}:${runtime.identity.environmentId}`,
                ],
              );
              attempt = opened.service.draft(
                equipment,
                'conversationalAi',
                stopped.signal,
              );
              const until = performance.now() + 90000;
              for (;;) {
                const wait = await pool.query(
                  "SELECT 1 FROM pg_locks waiter JOIN pg_locks holder USING (locktype,database,classid,objid,objsubid) WHERE holder.pid=$1 AND holder.granted AND NOT waiter.granted AND waiter.locktype='advisory'",
                  [
                    (await lock.query('SELECT pg_backend_pid() AS pid')).rows[0]
                      .pid,
                  ],
                );
                if (wait.rowCount) break;
                assert.ok(
                  performance.now() < until,
                  'draft never reached the held release lock',
                );
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
              stopped.abort();
            } finally {
              await lock.query('ROLLBACK');
              lock.release();
            }
            await assert.rejects(attempt!, /abort/iu);
            assert.deepEqual(await counts(), before);
            const drafted = await opened.service.draft(
              equipment,
              'declarativeEditor',
            );
            assert.equal(drafted.status, 'drafted');
            if (drafted.status !== 'drafted') return;
            assert.equal(drafted.reused, false);
            assert.match(
              drafted.renderedDiff,
              /New record type "Equipment" with 4 fields/u,
            );
            assert.equal(
              await activeReleaseId(pool, runtime.identity.tenantId),
              runtime.activeReleaseId,
              'drafting moves no pointer',
            );

            const tip =
              parseCompiledApplication(compiledApplication).application.compiled
                .releaseRoot;
            const row = await recordedPatch(pool, drafted.patchId);
            assert.equal(row.patch_kind, 'addRecordType');
            assert.equal(row.channel, 'declarativeEditor');
            assert.equal(row.authored_by, runtime.identity.principalId);
            assert.equal(row.base_release_root, tip);
            assert.equal(
              row.payload_digest,
              createHash('sha256').update(row.payload).digest('hex'),
            );
            assert.equal(row.resulting_revision_id, drafted.revisionId);
            assert.equal(row.resulting_release_id, drafted.releaseId);
            assert.equal(row.resulting_provenance, 'tenantAuthored');
            assert.equal(row.parent_revision_id, row.active_revision_id);
            assert.equal(
              row.resulting_parent_revision_id,
              row.parent_revision_id,
            );
            assert.equal(row.resulting_release_root, drafted.releaseRoot);

            const again = await opened.service.draft(
              equipment,
              'declarativeEditor',
            );
            assert.equal(again.status === 'drafted' && again.reused, true);
            assert.equal(
              again.status === 'drafted' && again.patchId,
              drafted.patchId,
            );
            assert.equal(
              again.status === 'drafted' && again.releaseRoot,
              drafted.releaseRoot,
              're-drafting the same change on the same base reproduces its release',
            );

            // Review F2: a second, older revision with the same content and
            // parent -- what two identical drafts racing leave behind. The
            // re-draft must record the revision its release is linked to.
            await pool.query(
              `INSERT INTO platform.app_package_revisions (
                 tenant_id, revision_id, parent_revision_id, schema_version,
                 language_version, normalization_profile_version,
                 canonicalization_profile_version, hash_algorithm,
                 content_hash, desired_state, provenance, created_by,
                 created_at
               )
               SELECT tenant_id, gen_random_uuid(), parent_revision_id,
                      schema_version, language_version,
                      normalization_profile_version,
                      canonicalization_profile_version, hash_algorithm,
                      content_hash, desired_state, provenance, created_by,
                      created_at - interval '1 minute'
                 FROM platform.app_package_revisions
                WHERE revision_id = $1`,
              [drafted.revisionId],
            );
            const raced = await opened.service.draft(
              equipment,
              'declarativeEditor',
            );
            assert.equal(
              raced.status === 'drafted' && raced.revisionId,
              drafted.revisionId,
              'a reused release returns the revision it is linked to',
            );
            assert.equal(
              (await opened.service.status()).patches.length,
              1,
              'status still reads the one recorded change',
            );

            const unsupported = await opened.service.draft(
              { kind: 'addWorkflow', label: 'Approve equipment purchases' },
              'declarativeEditor',
            );
            assert.equal(unsupported.status, 'unsupported');
            const refused = await opened.service.draft(
              {
                entity: 'northstar.app:entity.inventory_movement',
                field: { label: 'Note', type: 'text' },
                kind: 'addField',
              },
              'declarativeEditor',
            );
            assert.equal(
              refused.status === 'refused' && refused.code,
              'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
            );
            assert.equal(await patchCount(pool), 1, 'refusals record nothing');

            const status = await opened.service.status();
            assert.deepEqual(
              status.patches.map((patch) => patch.patchId),
              [drafted.patchId],
            );
            assert.deepEqual(status.activeChain, []);

            await assert.rejects(
              pool.query(
                `UPDATE platform.customization_patches SET channel = 'visualBuilder'`,
              ),
              /immutable_release_write_guard_reject/u,
            );
            await assert.rejects(
              pool.query(`DELETE FROM platform.customization_patches`),
              /immutable_release_write_guard_reject/u,
            );
            await assert.rejects(
              pool.query(
                `INSERT INTO platform.customization_patches
                   SELECT tenant_id, environment_id, gen_random_uuid(),
                          patch_version, patch_kind, payload,
                          repeat('0', 64), channel, authored_by,
                          base_package_id, base_package_version,
                          base_revision_id, base_release_root,
                          parent_revision_id, resulting_revision_id,
                          resulting_release_id, language_version,
                          normalization_profile_version, created_at
                     FROM platform.customization_patches`,
              ),
              /customization_patches_shape/u,
              'a payload whose digest does not match is refused by the database',
            );
            const insertPatch = (kind: string, payload: object) =>
              pool.query<{ patch_id: string }>(
                `INSERT INTO platform.customization_patches
                   SELECT tenant_id, environment_id, gen_random_uuid(),
                          patch_version, $2, $3::bytea,
                          encode(sha256($3::bytea), 'hex'), channel, authored_by,
                          base_package_id, base_package_version,
                          base_revision_id, base_release_root,
                          parent_revision_id, resulting_revision_id,
                          resulting_release_id, language_version,
                          normalization_profile_version, created_at
                     FROM platform.customization_patches WHERE patch_id = $1
                     RETURNING patch_id`,
                [drafted.patchId, kind, Buffer.from(JSON.stringify(payload))],
              );
            const invalidKind = 'a'.repeat(65);
            await assert.rejects(
              insertPatch(invalidKind, { kind: invalidKind }),
              /customization_patches_shape/u,
              'the database refuses an identifier over 64 characters',
            );
            await assert.rejects(
              insertPatch('addField', { kind: 'addChoice' }),
              /customization_patches_shape/u,
              'the database refuses an identifier that differs from the payload',
            );
            await assert.rejects(
              insertPatch('addField', {}),
              /customization_patches_shape/u,
              'the database refuses a missing payload kind',
            );
            assert.equal(await patchCount(pool), 1);

            // Review R4: two identical drafts at once record one change, and
            // both return exactly the release and revision that change
            // recorded.
            const vehicle = {
              fields: [{ label: 'Name', required: true, type: 'text' }],
              kind: 'addRecordType',
              label: 'Vehicle',
            };
            const duplicates = await Promise.all([
              opened.service.draft(vehicle, 'declarativeEditor'),
              opened.service.draft(vehicle, 'declarativeEditor'),
            ]);
            const vehiclePatchId =
              duplicates[0].status === 'drafted' ? duplicates[0].patchId : '';
            const vehicleRow = await recordedPatch(pool, vehiclePatchId);
            for (const outcome of duplicates) {
              assert.equal(outcome.status, 'drafted');
              if (outcome.status !== 'drafted') return;
              assert.equal(outcome.patchId, vehiclePatchId);
              assert.equal(outcome.releaseId, vehicleRow.resulting_release_id);
              assert.equal(
                outcome.revisionId,
                vehicleRow.resulting_revision_id,
              );
            }
            assert.deepEqual(
              duplicates
                .map(
                  (outcome) => outcome.status === 'drafted' && outcome.reused,
                )
                .sort(),
              [false, true],
            );
            assert.equal(await patchCount(pool), 2);

            const stranger = await trustedContext({
              environmentId: randomUUID(),
              principalId: randomUUID(),
              tenantId: randomUUID(),
            });
            const runtimeRole = rolePool(databaseUrl, 'north_star_runtime', 1);
            const visible = await withTrustedRequestTransaction(
              runtimeRole,
              stranger,
              async (client) =>
                client.query(
                  'SELECT count(*)::integer AS count FROM platform.customization_patches',
                ),
            ).finally(() => runtimeRole.end());
            assert.equal(
              (visible.rows[0] as { count: number }).count,
              0,
              'another tenant sees no patch',
            );

            const unknownKind = 'unrecognizedTestKind';
            const unknownPatch = { ...vehicle, kind: unknownKind };
            const refusedKind = await opened.service.draft(
              unknownPatch,
              'declarativeEditor',
            );
            assert.equal(
              refusedKind.status,
              'unsupported',
              'the write parser refuses the unrecognized patch kind',
            );
            assert.equal(
              refusedKind.status === 'unsupported' &&
                refusedKind.missingCapability,
              unknownKind,
            );
            assert.equal(await patchCount(pool), 2);

            // Model a newer writer's row with valid structural checks and digest.
            const {
              rows: [unknown],
            } = await insertPatch(unknownKind, unknownPatch);
            assert.ok(unknown);
            await assert.rejects(
              opened.service.approve(unknown.patch_id),
              {
                code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                message: /unrecognizedTestKind/u,
              },
              'replay names the unsupported kind and refuses approval',
            );
          } finally {
            await opened.close();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a purchase order extension reads back on its page and returns after rollback with the value the assistant set',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-po',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-po',
        };
        const app = await startComposedApplication({
          ...options,
          seedProfile: 'distributor',
          port: 0,
        });
        const opened = await openCustomizeService(options);
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const draft = await opened.service.draft(
            {
              kind: 'addField',
              entity: 'northstar.app:entity.purchase_order',
              field: { label: 'Person ordering', type: 'text' },
            },
            'visualBuilder',
          );
          assert.equal(draft.status, 'drafted');
          if (draft.status !== 'drafted') return;
          await opened.service.approve(draft.patchId);
          await opened.service.activate(draft.patchId);
          const field =
            'northstar.app:field.custom_purchase_order_person_ordering';
          const recordId = randomUUID();
          const created = await world.invoke('purchase_order_create', {
            recordId,
            legalEntityId: COMPANY,
            relations: {},
            values: {
              'northstar.app:field.purchase_order_supplier_party_id': seededId(
                'Cascade Fastener Works',
              ),
              'northstar.app:field.purchase_order_order_date':
                '2026-11-18T00:00:00.000Z',
              'northstar.app:field.purchase_order_currency': 'CAD',
              [field]: 'Robin',
            },
          });
          assert.equal(created.outcome, 'succeeded');
          const page = () => world.read('commercial_purchase_order', recordId);
          assert.equal((await page()).values[field], 'Robin');
          const agent = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            runtime: app.runtime,
            companyId: COMPANY,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            approve: () => Promise.resolve(true),
          });
          const read = await agent.call('erp_query', {
            queryId: 'purchase_order_get',
            arguments: { recordId },
            selection: [field],
          });
          assert.equal(read.isError, false);
          assert.match(JSON.stringify(read.content), /Robin/u);
          const plan = await agent.call('erp_plan', {
            intents: [
              {
                operationId: 'purchase_order_update',
                target: recordId,
                patch: { [field]: 'Morgan' },
              },
            ],
          });
          assert.equal(plan.isError, false, JSON.stringify(plan.content));
          const updated = await agent.call('erp_execute', {
            planId: (plan.content as { planId: string }).planId,
            executionIdempotencyKey: 'update-person',
          });
          assert.equal(updated.isError, false, JSON.stringify(updated.content));
          assert.equal((await page()).values[field], 'Morgan');
          await opened.service.rollback();
          assert.equal(Object.hasOwn((await page()).values, field), false);
          await opened.service.approve(draft.patchId);
          await opened.service.activate(draft.patchId);
          assert.equal((await page()).values[field], 'Morgan');
          const arrangement = await opened.service.draft(
            {
              kind: 'arrangeLayout',
              surface: 'northstar.app:surface.purchase_order_list',
              order: [field, 'northstar.app:field.purchase_order_notes'],
            },
            'visualBuilder',
          );
          assert.equal(arrangement.status, 'drafted');
          if (arrangement.status !== 'drafted') return;
          await opened.service.approve(arrangement.patchId);
          await opened.service.activate(arrangement.patchId);
          const columns = () =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => {
                const manifest = view.projections.surface
                  .payload as unknown as {
                  surfaces: {
                    surfaceId: string;
                    list?: { columns: { field: string }[] };
                  }[];
                };
                return manifest.surfaces
                  .find(
                    (s) =>
                      s.surfaceId ===
                      'northstar.app:surface.purchase_order_list',
                  )!
                  .list!.columns.map((c) => c.field);
              },
            );
          assert.deepEqual((await columns()).slice(0, 2), [
            field,
            'northstar.app:field.purchase_order_notes',
          ]);
          const rows = await world.list(
            'northstar.app:query.commercial_purchase_order_list',
          );
          assert.equal(
            rows.find((row) => row.recordId === recordId)?.values[field],
            'Morgan',
          );
          await opened.service.rollback();
          assert.equal((await columns()).includes(field), false);
          assert.equal(
            (await columns()).includes(
              'northstar.app:field.purchase_order_notes',
            ),
            false,
          );
          assert.equal((await page()).values[field], 'Morgan');
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
