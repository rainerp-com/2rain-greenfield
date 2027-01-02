// postgres-suite: postgres-333 (estimate 289 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import {
  withArchivedCustomizationRuntime,
  archivedRuntimeRead,
} from '../helpers/archived-runtime-process.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftLayoutRevision,
} from '../../packages/customization/src/index.js';
import {
  layoutDigest,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  equipment,
  listEquipment,
  createEquipment,
} from '../helpers/customization-fixture.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';

test(
  'a tenant with Equipment and a purchase-order layout takes a platform upgrade without changing its patch rows',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'upgrade-layout-survival',
      async ({ connection, pool }) => {
        const compatibility = applicationBeforeStockCountWorkflow();
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'upgrade-layout',
          compiledApplication: compatibility.release,
        };
        const old = await openComposedApplicationRuntime(options);
        const service = await openCustomizeService(options);
        const patches = () =>
          pool
            .query<{ row: unknown }>(
              `SELECT to_jsonb(p) AS row FROM platform.customization_patches p WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at,patch_id`,
              [old.identity.tenantId, old.identity.environmentId],
            )
            .then((r) => r.rows);
        // The upgrade also brings a field on the purchase order.
        const noted = applyCustomizationPatches(compatibility.authored, [
          {
            kind: 'addField',
            entity: 'northstar.app:entity.purchase_order',
            screens: 'record',
            field: { type: 'text', label: 'Dock note' },
          },
        ]);
        assert.equal(noted.status, 'applied');
        const successor = platformLabelVariant(
          'Stock identifier',
          false,
          undefined,
          compatibility.release,
          false,
          false,
          {
            ...noted.authored,
            package: compatibility.authored.package,
          } as typeof compatibility.authored,
        );
        const target = () =>
          service.service
            .targets()
            .then((t) =>
              t.layouts!.find(
                (l) =>
                  l.body.surfaceId.endsWith(':surface.purchase_order_form') &&
                  l.body.mode === 'create',
              )!,
            );
        const save = async (change: unknown) => {
          const draft = await service.service.draft(
            change,
            'declarativeEditor',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await service.service.approve(draft.patchId);
          return service.service.activate(draft.patchId);
        };
        const delivery = 'tenant-section/2ea905ad-e361-41fa-bb3f-13571d071b94';
        let source: string;
        let before: Awaited<ReturnType<typeof patches>>;
        let chain: string[];
        const recordId = randomUUID();
        let parentId: string;
        try {
          await save(equipment);
          assert.equal(
            (await createEquipment(old, recordId)).outcome,
            'succeeded',
          );
          const sourceLayout = await target();
          const newLayout = customizationTargets(
            normalizeApplicationPackage(successor.authored),
          ).layouts!.find(
            (l) =>
              l.body.surfaceId === sourceLayout.body.surfaceId &&
              l.body.mode === 'create',
          )!;
          const baseSection = newLayout.body.sections.find((s) =>
            s.fields.some((f) => f.label.text === 'Dock note'),
          )!;
          const index = baseSection.fields.findIndex(
            (f) => f.label.text === 'Dock note',
          );
          assert.ok(index > 0);
          parentId = baseSection.fields[index - 1]!.id;
          const originalSection = sourceLayout.body.sections.find((s) =>
            s.fields.some((f) => f.id === parentId),
          )!;
          source = (
            await save(
              draftLayoutRevision(sourceLayout, [
                {
                  kind: 'createSection',
                  schemaVersion: 'v6',
                  id: delivery,
                  parent: sourceLayout.body.slotId,
                  position: { edge: 'last' },
                  label: { schemaVersion: 'v6', text: 'Delivery' },
                },
                {
                  kind: 'move',
                  schemaVersion: 'v6',
                  id: parentId,
                  parent: originalSection.id,
                  destination: delivery,
                  position: { edge: 'last' },
                },
              ]),
            )
          ).releaseId;
          before = await patches();
          chain = (await service.service.status()).activeChain.map(
            (p) => p.patchId,
          );
        } finally {
          await service.close();
          await old.close();
        }
        const next = { ...options, compiledApplication: successor.envelope };
        const boot = await openComposedApplicationRuntime(next);
        const newer = await openCustomizeService(next);
        try {
          const prepared = boot.customizationUpgrade;
          assert.ok(prepared?.status === 'drafted', JSON.stringify(prepared));
          assert.equal(boot.activeReleaseId, source);
          assert.ok(prepared.report);
          assert.deepEqual(await patches(), before);
          assert.equal(prepared.report.approvalMode, 'Manual');
          assert.deepEqual(prepared.report.findings, []);
          await assert.rejects(newer.service.activate(prepared.upgradeId), {
            code: 'CUSTOMIZE_NOT_APPROVED',
          });
          await newer.service.approve(prepared.upgradeId);
          const activate = () => newer.service.activate(prepared.upgradeId);
          const live = process.env.CI
            ? await withArchivedCustomizationRuntime(
                '8e3603b8e734a14ed350f2f2f7f64d1e2b034eb7',
                async (run) => {
                  const read = () =>
                    archivedRuntimeRead(run, {
                      databaseUrl: options.databaseUrl,
                      identity: boot.identity,
                    });
                  const { REPLAYED_LAYOUT_READER } =
                    await import('../../packages/canonical-model/src/index.js');
                  assert.equal((await read()).outcome, 'loaded');
                  const activated = await activate();
                  const refused = await read();
                  assert.equal(
                    refused.code,
                    'UNSUPPORTED_RUNTIME_CAPABILITY',
                    JSON.stringify(refused),
                  );
                  assert.match(
                    refused.message ?? '',
                    new RegExp(
                      `surface-manifest requires version ${REPLAYED_LAYOUT_READER}`,
                      'u',
                    ),
                  );
                  return activated;
                },
              )
            : await activate();
          const status = await newer.service.status();
          assert.equal(status.activeReleaseId, live.releaseId);
          assert.deepEqual(
            status.activeChain.map((p) => p.patchId),
            chain,
          );
          assert.deepEqual(await patches(), before);
          const layout = (await newer.service.targets()).layouts!.find(
            (l) =>
              l.body.surfaceId.endsWith(':surface.purchase_order_form') &&
              l.body.mode === 'create',
          )!;
          const section = layout.body.sections.find((s) => s.id === delivery)!;
          assert.deepEqual(
            section.fields.map((f) => f.id),
            [parentId, 'northstar.app:field.custom_purchase_order_dock_note'],
          );
          const evidence = await pool.query<{ payload: Buffer }>(
            `SELECT payload FROM platform.customization_upgrades WHERE upgrade_id=$1 AND candidate_release_id=$2 AND source_release_id=$3`,
            [prepared.upgradeId, live.releaseId, source],
          );
          const binding = JSON.parse(
            evidence.rows[0]!.payload.toString('utf8'),
          );
          assert.deepEqual(binding.patchIds, chain);
          assert.ok(
            binding.layoutEvidence.some(
              (l: {
                placementRuleVersion: number;
                resultLayoutDigest: string;
              }) =>
                l.placementRuleVersion === 1 &&
                l.resultLayoutDigest === layoutDigest(layout.body),
            ),
          );
          assert.deepEqual(
            (await listEquipment(boot)).records.map((r) => r.recordId),
            [recordId],
          );
          const later = await newer.service.draft(
            draftLayoutRevision(layout, [
              {
                kind: 'rename',
                schemaVersion: 'v6',
                id: delivery,
                parent: layout.body.slotId,
                label: { schemaVersion: 'v6', text: 'Receiving dock' },
              },
            ]),
            'declarativeEditor',
          );
          assert.ok(later.status === 'drafted', JSON.stringify(later));
          const withDraft = await patches();
          assert.deepEqual(
            withDraft.filter(
              ({ row }) =>
                (row as { patch_id: string }).patch_id !== later.patchId,
            ),
            before,
          );
          assert.equal(
            (
              await newer.service.rollback(
                live.releaseId,
                String(status.activeFence),
              )
            ).releaseId,
            source,
          );
          assert.deepEqual(await patches(), withDraft);
        } finally {
          await newer.close();
          await boot.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
