import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type pg from 'pg';
import { readActiveRelease } from '../../packages/postgres-provider/src/active-release-root.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  ensureScope,
  parseCompiledApplication,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  applyCustomizationPatches,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  expectedActiveReleaseFrom,
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import {
  authoredPath,
  firstPartyAuthored,
  compiledApplication,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';

export function platformLabelVariant(
  label: string,
  baseline = false,
  columnLabel?: string,
  previous: unknown = compiledApplication,
  addPermission = false,
  optionalField = false,
  baseAuthored = firstPartyAuthored,
) {
  let authored = structuredClone(baseAuthored) as Record<string, unknown>;
  if (optionalField) {
    const changed = applyCustomizationPatches(authored, [
      {
        kind: 'addField',
        entity: 'northstar.app:entity.party',
        screens: 'record',
        field: { type: 'text', label: 'Dock note' },
      },
    ]);
    assert.equal(changed.status, 'applied');
    const party = authored.package;
    authored = { ...changed.authored, package: party };
  }
  const fields = authored.fields as { fieldId: string; label: string }[];
  fields.find(
    (field) => field.fieldId === 'northstar.app:field.item_sku',
  )!.label = label;
  if (columnLabel) {
    const list = (
      authored.surfaces as {
        surfaceId: string;
        list?: { columns: { field: string; label: string }[] };
      }[]
    ).find((s) => s.surfaceId === 'northstar.app:surface.item_list')!;
    list.list!.columns.find(
      (c) => c.field === 'northstar.app:field.item_name',
    )!.label = columnLabel;
  }
  const original = parseCompiledApplication(previous);
  const parent = baseline ? original.bootstrap : original.application;
  // Narrowed to this base's permissions: an earlier base (the compatibility
  // fixture) leaves out a later module's binding (Books).
  const checkedIn = narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    new Set(
      (authored.permissions as { permissionId: string }[]).map(
        (p) => p.permissionId,
      ),
    ),
  );
  const originalBinding = checkedIn.evaluatorBindings![0]!;
  const newId = 'northstar.app:permission.upgrade_review';
  const acknowledgement = addPermission
    ? {
        ...checkedIn,
        evaluatorBindings: [
          ...checkedIn.evaluatorBindings!,
          { ...originalBinding, permissionId: newId },
        ],
      }
    : checkedIn;
  if (addPermission) {
    const permissions = authored.permissions as { permissionId: string }[];
    const declared = permissions.find(
      (p) => p.permissionId === originalBinding.permissionId,
    )!;
    permissions.push({ ...declared, permissionId: newId });
  }
  const normalized = normalizeApplicationPackage(authored);
  const normalizedDefinitionBytes = new TextEncoder().encode(
    canonicalize(normalized),
  );
  const compiled = compileApplicationRelease(
    {
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(parent.compiled),
      kind: 'compilerInput',
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    acknowledgement,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.diagnostics),
  );
  if (compiled.status !== 'compiled') throw new Error('base did not compile');
  const parsed = original;
  return {
    authored,
    acknowledgement,
    envelope: {
      schemaVersion: 'northstar.web:compiled-application-release/v2',
      bootstrap: serializeRelease(parsed.bootstrap),
      applications: [
        ...(baseline ? [] : parsed.applications.map(serializeRelease)),
        serializeRelease({ compiled, normalizedDefinitionBytes }),
      ],
    },
  };
}

export // Replay the corrective migration against an approval in the exact on-disk
// shape left by 0035. The transaction restores the original schema and rows.
async function assertLegacyApprovalReconciliation(
  pool: pg.Pool,
  attemptId: string,
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`ALTER TABLE platform.release_approvals DISABLE RULE release_approvals_reject_update;
      ALTER TABLE platform.release_approvals DROP COLUMN IF EXISTS customization_reconciliation_required;
      ALTER TABLE platform.customization_patches DROP COLUMN IF EXISTS compiler_acknowledgement;
      ALTER TABLE platform.customization_upgrades DROP COLUMN IF EXISTS compiler_acknowledgement;
      DROP TRIGGER IF EXISTS customization_upgrade_patch_refs ON platform.customization_upgrades;
      DROP FUNCTION IF EXISTS platform.check_customization_patch_refs();
      DROP FUNCTION IF EXISTS platform.customization_patch_refs_valid(uuid,uuid,bytea)`);
    await client.query(
      'UPDATE platform.release_approvals SET source_decision_id=NULL,customization_upgrade_id=NULL WHERE activation_attempt_id=$1',
      [attemptId],
    );
    const original = readFileSync(
      resolve(migrationsDirectory, '0035_customization_upgrade_bindings.sql'),
      'utf8',
    );
    const backfill =
      /UPDATE platform\.release_approvals AS a SET customization_upgrade_id[\s\S]*?;/u.exec(
        original,
      )![0];
    await client.query(backfill);
    const approval = () =>
      client.query<{
        customization_upgrade_id: string | null;
        ambiguous: boolean | null;
      }>(
        `SELECT customization_upgrade_id,(to_jsonb(a)->>'customization_reconciliation_required')::boolean AS ambiguous FROM platform.release_approvals a WHERE activation_attempt_id=$1`,
        [attemptId],
      );
    assert.ok(
      (await approval()).rows[0]!.customization_upgrade_id,
      '0035 inferred the id from the release pair',
    );
    await client.query(
      'ALTER TABLE platform.release_approvals ENABLE RULE release_approvals_reject_update',
    );
    const correction = readdirSync(migrationsDirectory).find((name) =>
      name.endsWith('_verified_release_history.sql'),
    );
    if (correction)
      await client.query(
        readFileSync(resolve(migrationsDirectory, correction), 'utf8'),
      );
    assert.deepEqual(
      (await approval()).rows[0],
      { customization_upgrade_id: null, ambiguous: true },
      'an approval with no original action evidence requires reconciliation',
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

export async function assertUpgradePersistence(
  pool: pg.Pool,
  databaseUrl: string,
  tenantSlug: string,
  upgradeId: string,
) {
  const identities = await ensureScope(pool, tenantSlug, 'production');
  const foreign = await ensureScope(pool, 'upgrade-foreign', 'production');
  const otherEnvironment = await ensureScope(pool, tenantSlug, 'staging');
  const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 2);
  try {
    const refusals = await withTrustedRequestTransaction(
      runtimePool,
      await trustedContext(identities.runtime),
      (client) =>
        client.query(
          'SELECT diagnostic FROM platform.customization_upgrade_refusals',
        ),
    );
    assert.equal(refusals.rows[0]?.diagnostic.code, 'FIELD_COLLISION');
    for (const identity of [foreign.runtime, otherEnvironment.runtime]) {
      await withTrustedRequestTransaction(
        runtimePool,
        await trustedContext(identity),
        async (client) => {
          const refused = await client.query(
            'SELECT diagnostic FROM platform.customization_upgrade_refusals',
          );
          assert.equal(
            refused.rowCount,
            0,
            'upgrade refusals must be tenant and environment scoped',
          );
          const rows = await client.query(
            'SELECT * FROM platform.customization_upgrades',
          );
          assert.equal(
            rows.rowCount,
            0,
            'upgrade rows must be tenant and environment scoped',
          );
        },
      );
    }
    await withTrustedRequestTransaction(
      runtimePool,
      await trustedContext(identities.runtime),
      async (client) => {
        assert.equal(
          (
            await client.query(
              'SELECT * FROM platform.customization_upgrades WHERE upgrade_id = $1',
              [upgradeId],
            )
          ).rowCount,
          1,
        );
      },
    );
    const original = await pool.query<{
      tenant_id: string;
      environment_id: string;
      source_release_id: string;
      base_release_id: string;
      candidate_release_id: string;
      candidate_revision_id: string;
      payload: Buffer;
      payload_digest: string;
      authored_by: string;
    }>('SELECT * FROM platform.customization_upgrades WHERE upgrade_id = $1', [
      upgradeId,
    ]);
    const row = original.rows[0]!;
    for (const identity of [foreign.runtime, otherEnvironment.runtime]) {
      await assert.rejects(
        withTrustedRequestTransaction(
          runtimePool,
          await trustedContext(identity),
          async (client) => {
            await client.query(
              `INSERT INTO platform.customization_upgrades (
             tenant_id, environment_id, upgrade_id, source_release_id, base_release_id,
             candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
              [
                row.tenant_id,
                row.environment_id,
                randomUUID(),
                row.source_release_id,
                row.base_release_id,
                row.candidate_release_id,
                row.candidate_revision_id,
                row.payload,
                row.payload_digest,
                identity.principalId,
              ],
            );
          },
        ),
        /row-level security/u,
      );
    }
    for (const query of [
      'UPDATE platform.customization_upgrades SET payload_digest = payload_digest',
      'DELETE FROM platform.customization_upgrades',
    ])
      await assert.rejects(
        pool.query(query),
        /immutable_release_write_guard_reject/u,
      );
    await assert.rejects(
      pool.query(
        `INSERT INTO platform.customization_upgrades
       SELECT tenant_id, environment_id, gen_random_uuid(), source_release_id, base_release_id,
              candidate_release_id, candidate_revision_id, payload, repeat('0',64), authored_by, created_at
         FROM platform.customization_upgrades WHERE upgrade_id = $1`,
        [upgradeId],
      ),
      /customization_upgrades_binding/u,
    );
    const firstParty = await pool.query<{ release_id: string }>(
      `SELECT r.release_id FROM platform.tenant_releases r JOIN platform.app_package_revisions v ON v.tenant_id=r.tenant_id AND v.revision_id=r.app_package_revision_id WHERE r.tenant_id=$1 AND r.environment_id=$2 AND v.provenance='firstParty' AND NOT EXISTS (SELECT 1 FROM platform.customization_upgrades u WHERE u.tenant_id=r.tenant_id AND u.environment_id=r.environment_id AND u.base_release_id=r.release_id) LIMIT 1`,
      [row.tenant_id, row.environment_id],
    );
    const firstPartyId = firstParty.rows[0]!.release_id;
    const originalIds = (
      JSON.parse(row.payload.toString()) as { patchIds: string[] }
    ).patchIds;
    for (const ids of [
      [42],
      [originalIds[0], originalIds[0]],
      [randomUUID()],
    ]) {
      const payload = Buffer.from(
        canonicalize({
          ...(JSON.parse(row.payload.toString()) as object),
          baseReleaseId: firstPartyId,
          patchIds: ids,
        }),
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO platform.customization_upgrades (tenant_id, environment_id, upgrade_id, source_release_id, base_release_id, candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by)
         VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,$8,$9)`,
          [
            row.tenant_id,
            row.environment_id,
            row.source_release_id,
            firstPartyId,
            row.candidate_release_id,
            row.candidate_revision_id,
            payload,
            createHash('sha256').update(payload).digest('hex'),
            row.authored_by,
          ],
        ),
        /invalid customization patch references/u,
      );
    }
    for (const [baseId, revisionId] of [
      [row.source_release_id, row.candidate_revision_id],
      [
        firstPartyId,
        (
          await pool.query(
            'SELECT app_package_revision_id FROM platform.tenant_releases WHERE release_id=$1',
            [firstPartyId],
          )
        ).rows[0]!.app_package_revision_id as string,
      ],
    ]) {
      const payload = Buffer.from(
        canonicalize({
          ...(JSON.parse(row.payload.toString('utf8')) as object),
          baseReleaseId: baseId,
          candidateRevisionId: revisionId,
        }),
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO platform.customization_upgrades(tenant_id, environment_id, upgrade_id, source_release_id, base_release_id, candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            row.tenant_id,
            row.environment_id,
            randomUUID(),
            row.source_release_id,
            baseId,
            row.candidate_release_id,
            revisionId,
            payload,
            createHash('sha256').update(payload).digest('hex'),
            row.authored_by,
          ],
        ),
        /customization upgrade release binding is invalid/u,
        'a valid digest cannot substitute another base or revision',
      );
    }
    const grants = await pool.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
        WHERE table_schema = 'platform' AND table_name = 'customization_upgrades' AND grantee = 'north_star_runtime'
        ORDER BY privilege_type`,
    );
    assert.deepEqual(
      grants.rows.map((row) => row.privilege_type),
      ['INSERT', 'SELECT'],
    );
  } finally {
    await runtimePool.end();
  }
}

export async function assertCycleRejected(
  pool: pg.Pool,
  options: { databaseUrl: string; tenantSlug: string },
  envelope: unknown,
  id: string,
) {
  // Corrupt just the historical edge in the disposable database. Restore the
  // same immutable bytes and constraints before exercising normal rollback.
  const original = (
    await pool.query<{
      base_release_id: string;
      payload: Buffer;
      payload_digest: string;
    }>(`SELECT * FROM platform.customization_upgrades WHERE upgrade_id=$1`, [
      id,
    ])
  ).rows[0]!;
  const constraint = (
    await pool.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='platform.customization_upgrades'::regclass AND conname='customization_upgrades_binding'`,
    )
  ).rows[0]!.definition;
  await pool.query(
    'ALTER TABLE platform.customization_upgrades DISABLE RULE customization_upgrades_reject_update',
  );
  await pool.query(
    'ALTER TABLE platform.customization_upgrades DROP CONSTRAINT customization_upgrades_binding',
  );
  try {
    await pool.query(
      'UPDATE platform.customization_upgrades SET base_release_id=candidate_release_id WHERE upgrade_id=$1',
      [id],
    );
    await assert.rejects(
      readActiveRelease(options),
      /lineage contains a cycle/u,
    );
    const runtime = await openComposedApplicationRuntime({
      ...options,
      compiledApplication: envelope,
    });
    const service = await openCustomizeService({
      ...options,
      compiledApplication: envelope,
    });
    try {
      const diagnostic = runtime.customizationUpgrade;
      assert.ok(diagnostic?.status === 'refused');
      assert.match(diagnostic.message, /lineage contains a cycle/u);
      const status = await service.service.status();
      assert.equal(
        status.upgradeRefusal?.code,
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
      );
      assert.equal(status.activeReleaseId, runtime.activeReleaseId);
      assert.equal(status.historyUnavailable, true);
      assert.equal(
        status.rollbackAvailable,
        true,
        'verified rollback survives unreadable replay metadata',
      );
      const page = await renderCustomizeScreen(
        service.service,
        '/?customize',
        null,
      );
      assert.match(page.html, /customization history is unavailable/u);
      assert.match(page.html, /Roll back the latest change/u);
      assert.match(page.html, /data-starter-unreadable/u);
      const rolled = await service.service.rollback(
        status.activeReleaseId,
        String(status.activeFence),
      );
      assert.equal(
        rolled.releaseId,
        (
          await pool.query<{ source_release_id: string }>(
            'SELECT source_release_id FROM platform.customization_upgrades WHERE upgrade_id=$1',
            [id],
          )
        ).rows[0]!.source_release_id,
      );
    } finally {
      await service.close();
      await runtime.close();
    }
  } finally {
    // UPGRADE-REPAIR-1: the step back found no upgrade to this version while
    // the row was broken and prepared it once more. The row is right again now,
    // so that one is one too many.
    await pool.query(
      `ALTER TABLE platform.customization_upgrades DISABLE RULE customization_upgrades_reject_delete;
       DELETE FROM platform.customization_upgrades again USING platform.customization_upgrades kept
        WHERE kept.upgrade_id='${id}' AND again.upgrade_id<>kept.upgrade_id
          AND again.source_release_id=kept.source_release_id AND again.candidate_release_id=kept.candidate_release_id
          AND again.base_release_id='${original.base_release_id}';
       ALTER TABLE platform.customization_upgrades ENABLE RULE customization_upgrades_reject_delete`,
    );
    await pool.query(
      'UPDATE platform.customization_upgrades SET base_release_id=$1 WHERE upgrade_id=$2',
      [original.base_release_id, id],
    );
    await pool.query(
      `ALTER TABLE platform.customization_upgrades ADD CONSTRAINT customization_upgrades_binding ${constraint}`,
    );
    await pool.query(
      'ALTER TABLE platform.customization_upgrades ENABLE RULE customization_upgrades_reject_update',
    );
  }
}
