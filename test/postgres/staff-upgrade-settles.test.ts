// postgres-suite: postgres-197 (estimate 300 s)
// STORAGE-ON-1 step 3, through the staff worker: a platform upgrade that adds
// storage, was approved and whose go-live failed.
//  1. while its approval can still run, another storage review waits
//     (ANOTHER_REVIEW_PENDING);
//  2. once that approval has ended, the review is prepared (measured before
//     the fix: ANOTHER_REVIEW_PENDING until an operator acted). The upgrade is
//     NOT closed: the live application is the one it was prepared for, so
//     Decisions still offers it and it can be approved again (one whose
//     storage was finished is refused then, and the owner reads that);
//  3. once the other change is live, the upgrade can never go live: the next
//     pass closes its storage, it is no live root any more, a company it does
//     not belong to can close nothing, and the owner reads what works;
//  4. the change that went live keeps its own storage.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import type pg from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { approveSubmittedField } from '../helpers/staff-decision-checks.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';

/** A go-live that fails before its switch, every time. */
class RefuseSwap extends PostgresReleaseActivationService {
  constructor(pool: pg.Pool) {
    super(pool);
  }
  override activate(): never {
    throw new Error('go-live refused before its switch');
  }
}

const note = (label: string) => ({
  kind: 'addField',
  entity: 'northstar.app:entity.item',
  field: { type: 'text', label },
  screens: 'record',
});

test('a failed platform upgrade stops blocking once its approval ended, and is closed only when it can never go live', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const company = await firstCompany(f);

      const authored = JSON.parse(
        await readFile('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      const next = platformLabelVariant(
        'Upgraded stock code',
        false,
        undefined,
        readCompiledRelease('apps/web/release/app.compiled'),
        false,
        true,
        {
          ...authored,
          package: {
            ...(authored.package as Record<string, unknown>),
            version: '1.0.1',
          },
        },
      );
      // An upgrade is drafted from a customized application only.
      const first = await company.send(note('First item note'));
      assert.deepEqual(await company.pass(), ['PREPARED']);
      await company.approve(first);
      assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);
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
      const staged: { status: string; preparationId?: string }[] = [];
      await review.activations({ release, staging: new Map(), staged });
      const preparation = staged[0]?.preparationId;
      assert.ok(preparation, JSON.stringify(staged));

      const upgrade = async () =>
        (
          await pool.query<{ generation_id: string; state: string }>(
            `SELECT generation_id, state FROM north_star_internal.module_storage_generations
              WHERE preparation_id = $1`,
            [preparation],
          )
        ).rows[0]!;
      const target = (
        await pool.query<{ release: string }>(
          `SELECT target_release_id::text AS release FROM platform.release_activation_preparations
            WHERE preparation_id = $1`,
          [preparation],
        )
      ).rows[0]!.release;
      /** One statement in a company's own session scope. */
      const scoped = async <R extends pg.QueryResultRow>(
        scope: { tenantId: string; environmentId: string },
        sql: string,
        values: unknown[],
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id', $1, true),
                    set_config('north_star.environment_id', $2, true)`,
            [scope.tenantId, scope.environmentId],
          );
          const { rows } = await client.query<R>(sql, values);
          await client.query('COMMIT');
          return rows;
        } finally {
          client.release();
        }
      };
      const isRoot = async () =>
        (
          await scoped<{ release_id: string }>(
            realm,
            'SELECT release_id::text FROM north_star_internal.module_storage_read_kernel_live_roots($1,$2)',
            [tenantId, environmentId],
          )
        ).some((root) => root.release_id === target);

      // Approved; its go-live runs its storage, fails, and is given up.
      const { attempt } = await approveSubmittedField(
        pool,
        {
          host: '127.0.0.1',
          port: Number(new URL(review.databaseUrl('postgres')).port),
          database: 'postgres',
        },
        realm,
        preparation as never,
        randomUUID(),
        { upgrade: true },
      );
      const failing = {
        failures: new Map(),
        release,
        retryLimit: 1,
        seams: { activationKernel: (own: pg.Pool) => new RefuseSwap(own) },
        staging: new Map(),
      };
      for (const expected of ['FAILED', 'GAVE_UP'])
        assert.deepEqual(
          (await review.activations(failing)).map((outcome) => outcome.status),
          [expected],
          'an upgrade that can still go live was closed',
        );
      assert.equal(
        (await upgrade()).state,
        'READY_TO_SWAP',
        'an upgrade that can still go live was closed',
      );

      // The owner reads what a second approval can and cannot do (note 2).
      const visit = transport(f, await ownerSession(f));
      assert.match(
        (await visit(previewPaths(f).builder)).html,
        /have it approved again on Decisions\. If that is refused because its storage was already finished, approving it once more does not help: send another change/u,
      );

      // 1. An operator can still run that approval, so a review waits for it.
      await company.send(note('Early item note'));
      assert.deepEqual(
        await company.pass(),
        ['ANOTHER_REVIEW_PENDING'],
        'a review was prepared beside an upgrade whose approval can still run',
      );

      // 2. The approval's own window passes.
      const expire = await pool.connect();
      try {
        await expire.query('BEGIN');
        await expire.query('SET LOCAL session_replication_role = replica');
        await expire.query(
          `UPDATE platform.release_approvals
              SET decided_at = decided_at - interval '100 years',
                  expires_at = expires_at - interval '100 years'
            WHERE activation_attempt_id = $1`,
          [attempt],
        );
        await expire.query('COMMIT');
      } finally {
        expire.release();
      }
      const second = await company.send(note('Second item note'));
      assert.deepEqual(
        await company.pass(),
        ['PREPARED'],
        'a failed upgrade nobody can run any more still blocks every storage review',
      );
      assert.equal(
        (await upgrade()).state,
        'READY_TO_SWAP',
        'an upgrade that can still go live was closed',
      );

      // 3. The other change goes live. N4: while a storage step of the upgrade
      // runs (its runner holds the generation's lock), a pass leaves it alone.
      await company.approve(second);
      const running = await pool.connect();
      try {
        await running.query(
          `SELECT pg_advisory_lock(hashtext('north-star:module-storage-generation:v1'), hashtext($1))`,
          [(await upgrade()).generation_id],
        );
        assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);
        assert.equal(
          (await upgrade()).state,
          'READY_TO_SWAP',
          'a generation whose storage steps are running was closed',
        );
      } finally {
        await running.query('SELECT pg_advisory_unlock_all()');
        running.release();
      }
      const { generation_id: generation } = await upgrade();
      await scoped(
        { tenantId: randomUUID(), environmentId: randomUUID() },
        'SELECT platform.staff_review_generation_released($1,$2,NULL,$3)',
        [tenantId, environmentId, generation],
      );
      assert.equal(
        (await upgrade()).state,
        'READY_TO_SWAP',
        "another company closed this company's upgrade",
      );
      assert.deepEqual(await company.pass(), []);
      assert.equal(
        (await upgrade()).state,
        'EXPIRED',
        'an upgrade that can never go live was not closed',
      );
      assert.equal(await isRoot(), false, 'a closed upgrade is a live root');
      const page = await visit(previewPaths(f).builder);
      assert.equal(page.status, 200);
      // Its approval was given up, so the owner reads that while the live
      // fence is the approval's; no advice sends them to Decisions any more.
      assert.doesNotMatch(
        page.html,
        /have it approved again on Decisions/u,
        'the page still offers an upgrade that can never go live',
      );

      // 4. The live change's own storage is left alone, and the next review
      // is prepared.
      const row = await company.row(second);
      assert.equal(
        (
          await pool.query<{ state: string }>(
            'SELECT state FROM north_star_internal.module_storage_generations WHERE generation_id=$1',
            [row.generation_id],
          )
        ).rows[0]!.state,
        'READY_TO_SWAP',
      );
      await company.send(note('Third item note'));
      assert.deepEqual(await company.pass(), ['PREPARED']);
    },
    { drafts: true },
  );
});
