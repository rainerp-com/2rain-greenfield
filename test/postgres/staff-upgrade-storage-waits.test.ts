// postgres-suite: postgres-911 (estimate 150 s)
/**
 * UPGRADE-REPAIR-1, slice 1, in the real sign-in: a new version of ours brings
 * storage and waits for a decision. Its storage is the one that is prepared, so
 * a field somebody adds meanwhile cannot be; both are told so. A change
 * without storage goes its way.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { upgradeNotice } from '../../apps/web/src/customize-upgrade-answers.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';
import { approveSubmittedField } from '../helpers/staff-decision-checks.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';

const note = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  field: { type: 'text', label },
  screens: 'record',
});

test('a field added while a version with storage waits is told what it waits for', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const company = await firstCompany(f);
      const first = await company.send(note('First item note'));
      assert.deepEqual(await company.pass(), ['PREPARED']);
      await company.approve(first);
      assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);

      // Ours adds a field of its own, under the number every version has.
      const next = shippedVersion(withOurs([{ label: 'Dock note' }], '1.0.0'), {
        envelope: readCompiledRelease('apps/web/release/app.compiled'),
      });
      const booted = await createComposedApplicationRuntime({
        authenticateRequest: async () => null,
        compiledApplication: next.envelope,
        customization: {
          acknowledgement: next.acknowledgement,
          firstPartyAuthored: next.authored,
        },
        databaseUrl: review.databaseUrl('postgres'),
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      });
      const drafted = booted.customizationUpgrade;
      await booted.close();
      assert.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
      const release = {
        authored: next.authored,
        compiled: next.envelope,
        acknowledgement: next.acknowledgement,
      };

      // A person at the server that runs the new version.
      const handle = await ownerSession(f);
      const { tenantId, environmentId } = f.realm;
      const person = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const at = await openStaffDraftingService(
        review.databaseUrl('north_star_runtime'),
        f.realm,
        release,
      );
      review.onClose(() => at.close());
      const stands = async () =>
        (await at.customize.status(person)).upgradeStands;
      assert.deepEqual(await stands(), { state: 'prepared' });

      const staged: { status: string }[] = [];
      await review.activations({ release, staging: new Map(), staged });
      assert.equal(staged[0]?.status, 'prepared', JSON.stringify(staged));
      assert.deepEqual(await stands(), { state: 'waits', storage: true });
      assert.match(
        upgradeNotice(await stands()),
        /finds it under Decisions\. A change that adds a field or a record type can be sent for review once somebody has decided on the new version, or after 23 hours\./u,
      );

      await company.send(note('Shelf note'));
      assert.deepEqual(await company.pass(), ['ANOTHER_REVIEW_PENDING']);
      const visit = transport(f, handle);
      assert.match(
        (await visit(previewPaths(f).builder)).html,
        /it adds a field or a record type, and something else that does so waits for a decision: another change, or a new version of the application\. Only one can be prepared at a time; send it again once somebody has decided that one under Decisions, or after 23 hours/u,
      );

      // The 23 hours are over: the place is free, and the same upgrade can
      // still be decided and goes live.
      const { rows } = await f.pool.query<{ preparation: string }>(
        `SELECT preparation_id::text AS preparation
           FROM platform.release_activation_preparations
          WHERE target_release_id = (SELECT candidate_release_id
            FROM platform.customization_upgrades WHERE upgrade_id = $1)`,
        [drafted.upgradeId],
      );
      const preparation = rows[0]!.preparation;
      const later = await f.pool.connect();
      try {
        await later.query('BEGIN');
        await later.query('SET LOCAL session_replication_role = replica');
        for (const [table, columns] of [
          [
            'north_star_internal.module_storage_generations',
            ['created_at', 'expires_at'],
          ],
          ['platform.release_activation_preparations', ['created_at']],
        ] as const)
          await later.query(
            `UPDATE ${table} SET ${columns.map((one) => `${one} = ${one} - interval '24 hours'`).join(', ')}
              WHERE preparation_id = $1`,
            [preparation],
          );
        await later.query('COMMIT');
      } finally {
        later.release();
      }
      const again: { status: string; preparationId?: string }[] = [];
      await review.activations({ release, staging: new Map(), staged: again });
      assert.equal(again[0]?.preparationId, preparation);
      assert.deepEqual(await stands(), { state: 'waits' });
      await approveSubmittedField(
        f.pool,
        {
          host: '127.0.0.1',
          port: Number(new URL(review.databaseUrl('postgres')).port),
          database: 'postgres',
        },
        f.realm,
        preparation as never,
        randomUUID(),
        { upgrade: true },
      );
      assert.deepEqual(
        (await review.activations({ release, staging: new Map() })).map(
          ({ status }) => status,
        ),
        ['SWAPPED_VERIFIED'],
      );
      assert.equal(await stands(), undefined);
    },
    { drafts: true },
  );
});
