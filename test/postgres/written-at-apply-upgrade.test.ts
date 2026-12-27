// postgres-suite: postgres-795 (estimate 420 s)
/**
 * WRITTEN-AT-APPLY-1, the platform upgrade: a company whose live design an
 * older version of ours worded gets the upgrade, reads our newer words in it,
 * and goes on from there. Its old chain is never made again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { beforeApprovedChanges } from '../helpers/before-approved-changes.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { olderWords } from '../helpers/older-words.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const recordType = (label: string) => ({
  kind: 'addRecordType',
  label,
  fields: [{ label: 'Name', type: 'text', required: true }],
});

test(
  'a company with our older words takes the platform upgrade, reads the newer ones, and saves again after it',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'written-at-apply-upgrade',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'older-words-upgrade',
        };
        const liveDesign = async () =>
          (
            await pool.query<{ design: Buffer }>(
              `SELECT v.desired_state AS design
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
                 JOIN platform.app_package_revisions v
                   ON v.tenant_id = r.tenant_id AND v.revision_id = r.app_package_revision_id`,
            )
          ).rows[0]!.design.toString('utf8');
        const first = await openComposedApplicationRuntime(options);
        const older = await openCustomizeService({
          ...options,
          sandboxLaunch: olderWords,
        });
        const published: string[] = [];
        let waiting: string;
        try {
          for (const change of [
            recordType('Crane'),
            {
              kind: 'narrowPermission',
              target: {
                kind: 'operation',
                id: 'northstar.app:operation.item_update',
              },
              roleKey: 'local-demo-manager',
            },
          ]) {
            const drafted = await older.service.draft(
              change,
              'declarativeEditor',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await older.service.approve(drafted.patchId);
            await older.service.activate(drafted.patchId);
            published.push(drafted.patchId);
          }
          const draft = await older.service.draft(
            recordType('Crate'),
            'declarativeEditor',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          waiting = draft.releaseId;
        } finally {
          await older.close();
          await first.close();
        }
        assert.ok((await liveDesign()).includes('"label":"Own records"'));

        const newer = {
          ...options,
          compiledApplication: platformLabelVariant('Stock code').envelope,
        };
        const runtime = await openComposedApplicationRuntime(newer);
        let today = await openCustomizeService(newer);
        let { service } = today;
        try {
          const prepared = runtime.customizationUpgrade;
          assert.ok(
            prepared?.status === 'drafted',
            `an older word stopped the upgrade: ${JSON.stringify(prepared)}`,
          );
          // The person reads what changes: the base's word, and ours.
          assert.match(prepared.renderedDiff, /Stock code/u);

          // The same upgrade as a server of the older version prepares it: it
          // is another one, only it is refused, and ours is still found.
          const before = await openCustomizeService({
            ...newer,
            sandboxLaunch: olderWords,
          });
          try {
            const other = await before.service.prepareUpgrade();
            assert.ok(other.status === 'drafted', JSON.stringify(other));
            assert.notEqual(other.upgradeId, prepared.upgradeId);
            await assert.rejects(service.approve(other.upgradeId), {
              code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
              message: /no longer gives the result that was prepared/u,
            });
          } finally {
            await before.close();
          }
          const found = await service.prepareUpgrade();
          assert.ok(found.status === 'drafted');
          assert.equal(found.upgradeId, prepared.upgradeId);

          // A row the ERP's login may write: an upgrade that leaves out the
          // narrowed right. Its list is not the live design's.
          const { rows: forged } = await pool.query<{ upgrade_id: string }>(
            `WITH body AS (
               SELECT u.*, gen_random_uuid() AS id, r.release_id, r.app_package_revision_id AS revision,
                      jsonb_build_object('version','northstar.customization-upgrade/v1','sourceReleaseId',u.source_release_id,
                        'baseReleaseId',u.base_release_id,'candidateReleaseId',r.release_id,
                        'candidateRevisionId',r.app_package_revision_id,'patchIds',jsonb_build_array($2::text)) AS says
                 FROM platform.customization_upgrades u, platform.tenant_releases r
                WHERE u.upgrade_id = $1 AND r.release_id = $3)
             INSERT INTO platform.customization_upgrades (tenant_id, environment_id, upgrade_id, source_release_id,
               base_release_id, candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by, compiler_acknowledgement)
             SELECT tenant_id, environment_id, id, source_release_id, base_release_id, release_id, revision,
                    convert_to(says::text,'UTF8'), encode(sha256(convert_to(says::text,'UTF8')),'hex'), authored_by, compiler_acknowledgement
               FROM body RETURNING upgrade_id`,
            [prepared.upgradeId, published[0], waiting],
          );
          await assert.rejects(
            service.approve(forged[0]!.upgrade_id),
            {
              code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
              message: /patch chain differs from its source release/u,
            },
            'an upgrade that leaves out a narrowed right was approved',
          );

          await service.approve(prepared.upgradeId);
          await service.activate(prepared.upgradeId);
          const upgraded = await liveDesign();
          assert.ok(upgraded.includes('"label":"Custom"'));
          assert.ok(!upgraded.includes('Own records'));

          // The chain from before the upgrade is only history now.
          const crate = await service.draft(
            recordType('Crate'),
            'declarativeEditor',
          );
          assert.ok(crate.status === 'drafted', JSON.stringify(crate));
          assert.doesNotMatch(crate.renderedDiff, /Crane|Stock code/u);
          await service.approve(crate.patchId);
          await service.activate(crate.patchId);

          // The same company, as this packet's migration finds it: published
          // changes and an approved upgrade, no approval that names any. It
          // saves, publishes, takes back and gets the next upgrade.
          await today.close();
          await beforeApprovedChanges(pool);
          today = await openCustomizeService(newer);
          service = today.service;
          const shed = await service.draft(
            recordType('Shed'),
            'declarativeEditor',
          );
          assert.ok(shed.status === 'drafted', JSON.stringify(shed));
          await service.approve(shed.patchId);
          await service.activate(shed.patchId);
          assert.ok((await liveDesign()).includes('"label":"Shed"'));
          await service.rollback();
          assert.ok(!(await liveDesign()).includes('"label":"Shed"'));
          const again = await openComposedApplicationRuntime({
            ...options,
            compiledApplication: platformLabelVariant(
              'Article code',
              false,
              undefined,
              newer.compiledApplication,
            ).envelope,
          });
          assert.equal(
            again.customizationUpgrade?.status,
            'drafted',
            JSON.stringify(again.customizationUpgrade),
          );
          await again.close();

          // The upgrade's approval names its changes, in their order, and a
          // change of before it cannot be exchanged.
          const { rows } = await pool.query<{ patches: string[] }>(
            `SELECT array(SELECT jsonb_array_elements(approved_changes)->>'patch') AS patches
               FROM platform.release_approvals WHERE customization_upgrade_id = $1`,
            [prepared.upgradeId],
          );
          assert.deepEqual(rows[0]?.patches, published);
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              'ALTER TABLE platform.customization_patches DISABLE RULE customization_patches_reject_update',
            );
            await client.query(
              `UPDATE platform.customization_patches
                  SET payload = convert_to(replace(convert_from(payload,'UTF8'),'Crane','Drone'),'UTF8'),
                      payload_digest = encode(sha256(convert_to(replace(convert_from(payload,'UTF8'),'Crane','Drone'),'UTF8')),'hex')
                WHERE patch_id = $1`,
              [published[0]],
            );
            await client.query(
              'ALTER TABLE platform.customization_patches ENABLE RULE customization_patches_reject_update',
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
          await assert.rejects(
            service.draft(recordType('Yard'), 'declarativeEditor'),
            {
              code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
              message: /is not the one that was approved/u,
            },
            'an altered change from before the upgrade was believed',
          );
        } finally {
          await today.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
