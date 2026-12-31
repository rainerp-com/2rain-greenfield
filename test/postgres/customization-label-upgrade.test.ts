// postgres-suite: postgres-141 (estimate 221 s)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { readActiveRelease } from '../../packages/postgres-provider/src/active-release-root.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { upgradeLogFields } from '../../packages/postgres-provider/src/customization-service.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  compiledApplication,
  startRuntime,
  pointerFence,
} from '../helpers/customization-fixture.js';
import {
  assertCycleRejected,
  assertLegacyApprovalReconciliation,
  assertUpgradePersistence,
  platformLabelVariant,
} from '../helpers/customization-upgrade-suite.js';

test(
  'a platform label upgrade preserves the field and layout, waits for approval, activates and rolls back',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-upgrade',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'upgrade-proof';
        const options = { databaseUrl, tenantSlug };
        let runtime = await openComposedApplicationRuntime(options);
        const old = await openCustomizeService(options);
        const fieldId = 'northstar.app:field.custom_item_shelf_code';
        const savedColumns = [
          'northstar.app:list_column.item_list_item',
          'northstar.app:list_column.item_list_sku',
        ];
        let sourceRoot: string;
        let sourceFence: string;
        try {
          for (const patch of [
            {
              kind: 'addField',
              entity: 'northstar.app:entity.item',
              field: { label: 'Shelf code', type: 'text' },
            },
            {
              kind: 'arrangeLayout',
              surface: 'northstar.app:surface.item_list',
              relabel: [
                {
                  field: 'northstar.app:field.item_name',
                  label: 'Warehouse name',
                },
              ],
            },
            {
              kind: 'saveListView',
              surface: 'northstar.app:surface.item_list',
              label: 'Warehouse lookup',
              columns: savedColumns,
              sort: [{ column: savedColumns[0]!, direction: 'ascending' }],
              filters: [],
            },
            {
              kind: 'addMetricCard',
              surface: 'northstar.app:surface.item_list',
              label: 'Catalog prices in CAD',
              sumField: 'northstar.app:field.item_price_cad',
            },
          ]) {
            const drafted = await old.service.draft(patch, 'declarativeEditor');
            assert.equal(drafted.status, 'drafted');
            if (drafted.status !== 'drafted') return;
            await old.service.approve(drafted.patchId);
            await old.service.activate(drafted.patchId);
            if (patch.kind === 'addField') {
              const extended = platformLabelVariant(
                'Stock code',
                false,
                undefined,
                compiledApplication,
                true,
              );
              const newer = await startRuntime(databaseUrl, tenantSlug, {
                compiledApplication: extended.envelope,
                customization: {
                  acknowledgement: extended.acknowledgement,
                  firstPartyAuthored: extended.authored,
                },
              });
              try {
                assert.equal(newer.activeReleaseId, drafted.releaseId);
                assert.equal(
                  newer.customizationUpgrade?.status,
                  'drafted',
                  'a new active permission must allow the field-only historical chain to upgrade',
                );
              } finally {
                await newer.close();
              }
            }
          }
          sourceRoot = (await old.service.status()).activeReleaseRoot;
          sourceFence = await pointerFence(pool, runtime.identity.tenantId);
        } finally {
          await old.close();
          await runtime.close();
        }
        // The first-party field now collides with the tenant's field label.
        const conflict = platformLabelVariant('Shelf code');
        runtime = await openComposedApplicationRuntime({
          ...options,
          compiledApplication: conflict.envelope,
        });
        try {
          assert.equal(runtime.releaseRoot, sourceRoot);
          const diagnostic = runtime.customizationUpgrade;
          assert.equal(diagnostic?.status, 'rejected');
          assert.ok(diagnostic && diagnostic.status === 'rejected');
          assert.equal(diagnostic.code, 'FIELD_COLLISION');
          assert.match(
            JSON.stringify(diagnostic.issues),
            /northstar.app:field.item_sku/u,
          );
          assert.match(JSON.stringify(diagnostic.issues), /Shelf code/u);
          assert.deepEqual(
            upgradeLogFields(diagnostic),
            {
              status: 'rejected',
              code: 'FIELD_COLLISION',
              sourceReleaseId: runtime.activeReleaseId,
              baseReleaseRoot: parseCompiledApplication(conflict.envelope)
                .application.compiled.releaseRoot,
            },
            'bootstrap logs must contain only opaque identifiers and diagnostic codes',
          );
          assert.equal(
            await pointerFence(pool, runtime.identity.tenantId),
            sourceFence,
          );
          const again = await openComposedApplicationRuntime({
            ...options,
            compiledApplication: conflict.envelope,
          });
          try {
            // UPGRADE-REPAIR-1: what the company is asked is worked out behind the
            // start, so it may stand there by now; the report is the same one.
            const found = again.customizationUpgrade;
            assert.ok(found?.status === 'rejected');
            const { asks = [], ...report } = found;
            assert.deepEqual(report, diagnostic);
            for (const ask of asks)
              assert.equal(ask.title, 'Adds the field “Shelf code” (Item)');
          } finally {
            await again.close();
          }
        } finally {
          await runtime.close();
        }

        // The tenant relabels this column. Both proposed platform labels
        // disappear in the replay, leaving one candidate for different bases.
        const discardedBase = platformLabelVariant(
          'Stock number',
          false,
          'Office item',
        );
        const discarded = await openComposedApplicationRuntime({
          ...options,
          compiledApplication: discardedBase.envelope,
        });
        const pending = discarded.customizationUpgrade;
        await discarded.close();
        assert.ok(pending?.status === 'drafted');
        const intermediate = platformLabelVariant(
          'Stock number',
          false,
          'Catalog item',
        );
        // Two distinct first-party releases carry this same package revision.
        const upgraded = platformLabelVariant(
          'Stock number',
          false,
          'Catalog item',
          intermediate.envelope,
        );
        runtime = await openComposedApplicationRuntime({
          ...options,
          compiledApplication: upgraded.envelope,
        });
        const service = await openCustomizeService({
          ...options,
          compiledApplication: upgraded.envelope,
        });
        try {
          const prepared = runtime.customizationUpgrade;
          assert.ok(prepared && prepared.status === 'drafted');
          assert.equal(
            await pointerFence(pool, runtime.identity.tenantId),
            sourceFence,
            'boot must not activate a replay',
          );
          const state = await service.service.status();
          assert.equal(
            state.upgrades.filter((u) => u.state === 'drafted').length,
            2,
          );
          const upgrade = state.upgrades.find(
            (u) => u.upgradeId === prepared.upgradeId,
          )!;
          const other = state.upgrades.find(
            (u) => u.upgradeId === pending.upgradeId,
          )!;
          assert.equal(other.candidateRevisionId, upgrade.candidateRevisionId);
          assert.notEqual(other.baseReleaseId, upgrade.baseReleaseId);
          assert.equal(upgrade.upgradeId, prepared.upgradeId);
          assert.equal(upgrade.state, 'drafted');
          await assert.rejects(
            service.service.activate(upgrade.upgradeId),
            /approve it first/u,
          );
          const candidate = await pool.query<{ desired_state: Buffer }>(
            `SELECT desired_state FROM platform.app_package_revisions WHERE revision_id = $1`,
            [upgrade.candidateRevisionId],
          );
          const definition = JSON.parse(
            candidate.rows[0]!.desired_state.toString('utf8'),
          ) as {
            fields: { fieldId: string; label: string }[];
            surfaces: {
              surfaceId: string;
              list?: {
                columns: { label: string }[];
                views: { label: string; layout?: { columns: string[] } }[];
              };
              launcher?: {
                metrics?: { label: string; sumField?: string }[];
              };
            }[];
          };
          assert.equal(
            definition.fields.find((field) => field.fieldId === fieldId)?.label,
            'Shelf code',
          );
          assert.equal(
            definition.fields.find(
              (field) => field.fieldId === 'northstar.app:field.item_sku',
            )?.label,
            'Stock number',
          );
          assert.ok(
            definition.surfaces
              .find(
                (surface) =>
                  surface.surfaceId === 'northstar.app:surface.item_list',
              )
              ?.list?.columns.some(
                (column) => column.label === 'Warehouse name',
              ),
          );
          assert.deepEqual(
            definition.surfaces
              .find(
                (surface) =>
                  surface.surfaceId === 'northstar.app:surface.item_list',
              )
              ?.list?.views.find((view) => view.label === 'Warehouse lookup')
              ?.layout?.columns,
            savedColumns,
          );
          assert.equal(
            definition.surfaces
              .find(
                (surface) =>
                  surface.surfaceId === 'northstar.app:surface.inventory_today',
              )
              ?.launcher?.metrics?.find(
                (metric) => metric.label === 'Catalog prices in CAD',
              )?.sumField,
            'northstar.app:field.item_price_cad',
          );
          await assertUpgradePersistence(
            pool,
            databaseUrl,
            tenantSlug,
            upgrade.upgradeId,
          );
          await pool.query(
            'ALTER TABLE platform.customization_upgrades DISABLE RULE customization_upgrades_reject_update',
          );
          const history = (await service.service.status()).upgrades.map(
            (record) => record.upgradeId,
          );
          assert.ok(history.includes(other.upgradeId));
          assert.ok(history.includes(upgrade.upgradeId));
          const oldPayload = (
            await pool.query<{ payload: Buffer }>(
              'SELECT payload FROM platform.customization_upgrades WHERE upgrade_id=$1',
              [other.upgradeId],
            )
          ).rows[0]!.payload;
          const setPayload = (bytes: Buffer) =>
            pool.query(
              'UPDATE platform.customization_upgrades SET payload=$2,payload_digest=$3 WHERE upgrade_id=$1',
              [
                other.upgradeId,
                bytes,
                createHash('sha256').update(bytes).digest('hex'),
              ],
            );
          try {
            await setPayload(
              Buffer.from(
                canonicalize({
                  ...(JSON.parse(oldPayload.toString()) as object),
                  patchIds: [42],
                }),
              ),
            );
            const isolated = await service.service.status();
            assert.deepEqual(
              isolated.upgrades.map((record) => record.upgradeId),
              history.filter((id) => id !== other.upgradeId),
            );
          } finally {
            await setPayload(oldPayload);
            await pool.query(
              'ALTER TABLE platform.customization_upgrades ENABLE RULE customization_upgrades_reject_update',
            );
          }
          const approval = await service.service.approve(upgrade.upgradeId);
          await assertLegacyApprovalReconciliation(
            pool,
            approval.activationAttemptId,
          );
          assert.match(approval.renderedDiff, /Stock number/u);
          assert.equal(
            (
              await pool.query(
                'SELECT customization_upgrade_id FROM platform.release_approvals WHERE activation_attempt_id=$1',
                [approval.activationAttemptId],
              )
            ).rows[0]?.customization_upgrade_id,
            upgrade.upgradeId,
          );
          await assert.rejects(
            service.service.activate(other.upgradeId),
            /no current approval/,
            'approval must select the requested upgrade',
          );
          await assert.rejects(
            service.service.rollback(upgrade.candidateReleaseId),
            /live release changed/iu,
            'rollback must match the displayed release',
          );
          assert.equal(
            await pointerFence(pool, runtime.identity.tenantId),
            sourceFence,
          );
          const laterCheckout = await openCustomizeService({
            ...options,
            compiledApplication: discardedBase.envelope,
          });
          try {
            await assert.rejects(
              laterCheckout.service.activate(upgrade.upgradeId),
              { code: 'CUSTOMIZE_BASE_MOVED' },
            );
            assert.equal(
              await pointerFence(pool, runtime.identity.tenantId),
              sourceFence,
            );
          } finally {
            await laterCheckout.close();
          }
          await service.service.activate(upgrade.upgradeId);
          assert.equal(
            (await service.service.status()).activeReleaseRoot,
            prepared.releaseRoot,
          );
          assert.equal(
            (await readActiveRelease(options))?.baseReleaseRoot,
            parseCompiledApplication(upgraded.envelope).application.compiled
              .releaseRoot,
            'the agent guard follows the new first-party base after activation',
          );
          const roots = await pool.query<{ content_hash: string }>(
            `SELECT content_hash FROM platform.tenant_releases
            WHERE tenant_id=$1 AND environment_id=$2 AND app_package_revision_id =
            (SELECT app_package_revision_id FROM platform.tenant_releases WHERE release_id=$3)`,
            [
              runtime.identity.tenantId,
              runtime.identity.environmentId,
              upgrade.baseReleaseId,
            ],
          );
          assert.ok(
            roots.rows.some(
              (row) =>
                row.content_hash ===
                parseCompiledApplication(intermediate.envelope).application
                  .compiled.releaseRoot,
            ),
          );
          assert.notEqual(
            parseCompiledApplication(intermediate.envelope).application.compiled
              .releaseRoot,
            parseCompiledApplication(upgraded.envelope).application.compiled
              .releaseRoot,
          );
          const restarted = await openComposedApplicationRuntime({
            ...options,
            compiledApplication: upgraded.envelope,
          });
          try {
            assert.equal(restarted.releaseRoot, prepared.releaseRoot);
            assert.equal(restarted.customizationUpgrade?.status, 'current');
          } finally {
            await restarted.close();
          }
          const predecessorReceipt = (
            await pool.query<{
              verification_receipt_id: string;
              fence: string;
            }>(
              `SELECT proof.verification_receipt_id, proof.fence FROM platform.release_activation_verification_receipts AS proof
                JOIN platform.release_approvals AS approval USING (tenant_id, environment_id)
               WHERE proof.tenant_id=$1 AND proof.environment_id=$2 AND proof.activated_release_id=$3
                 AND approval.activation_attempt_id=$4 AND approval.expected_pointer_id=proof.pointer_id
                 AND approval.expected_release_id=proof.activated_release_id AND approval.expected_fence=proof.fence`,
              [
                runtime.identity.tenantId,
                runtime.identity.environmentId,
                upgrade.sourceReleaseId,
                approval.activationAttemptId,
              ],
            )
          ).rows[0]!;
          await pool.query(
            'ALTER TABLE platform.release_activation_verification_receipts DISABLE RULE release_activation_verification_receipts_reject_update',
          );
          try {
            await pool.query(
              'UPDATE platform.release_activation_verification_receipts SET fence=fence+100 WHERE verification_receipt_id=$1',
              [predecessorReceipt.verification_receipt_id],
            );
            await assert.rejects(service.service.rollback(), {
              code: 'ROLLBACK_FORWARD_ACTIVATION_NOT_VERIFIED',
            });
          } finally {
            await pool.query(
              'UPDATE platform.release_activation_verification_receipts SET fence=$2 WHERE verification_receipt_id=$1',
              [
                predecessorReceipt.verification_receipt_id,
                predecessorReceipt.fence,
              ],
            );
            await pool.query(
              'ALTER TABLE platform.release_activation_verification_receipts ENABLE RULE release_activation_verification_receipts_reject_update',
            );
          }
          // A later pre-tenant baseline omits the old first-party releases from
          // the file. Their immutable database artifacts still reproduce intent.
          const nextBase = platformLabelVariant('Platform stock number', true);
          const nextRuntime = await openComposedApplicationRuntime({
            ...options,
            compiledApplication: nextBase.envelope,
          });
          const nextService = await openCustomizeService({
            ...options,
            compiledApplication: nextBase.envelope,
          });
          try {
            assert.equal(nextRuntime.customizationUpgrade?.status, 'drafted');
            assert.equal(
              (await nextService.service.status()).activeReleaseRoot,
              prepared.releaseRoot,
            );
            await assertCycleRejected(
              pool,
              options,
              upgraded.envelope,
              upgrade.upgradeId,
            );
          } finally {
            await nextService.close();
            await nextRuntime.close();
          }
          assert.equal(
            (await service.service.status()).activeReleaseRoot,
            sourceRoot,
            'rollback must restore the exact prior tenant release',
          );
          assert.notEqual(
            await pointerFence(pool, runtime.identity.tenantId),
            sourceFence,
            'rollback advances the fence',
          );
        } finally {
          await service.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
