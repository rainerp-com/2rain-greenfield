import { readFile } from 'node:fs/promises';
import pg from 'pg';
import {
  ensureScope,
  rolePool,
} from '@north-star/postgres-provider/composed-application-runtime';
import {
  PostgresCustomizationService,
  type CustomizationServiceOptions,
  type UpgradeStagingMemory,
} from '@north-star/postgres-provider/customization-service';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { PostgresReleaseActivationService } from '@north-star/postgres-provider/release-activation-service';
import { withActivationVerifierTransaction } from '@north-star/postgres-provider/request-context';
import { readCompiledRelease } from '../../web/scripts/compiled-release-files.js';
import {
  readUnboundPermissionAcknowledgementFor,
  type UnboundPermissionAcknowledgementInput,
} from '../../web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import { check, type StaffRealm } from './staff-protocol.js';

/**
 * OWNER-ACTIVATION-1: the publishing service the staff worker makes approved
 * designs live through. It is the installer-owned `PostgresCustomizationService`
 * (the same class the publish path uses), opened without migrating, for the
 * realm's own tenant and environment only. Its swap and verification run on
 * the verifier login, as on the staff publish path; its storage worker runs on
 * the materializer login, checked here to be exactly that role and nothing more.
 * No ERP request reaches this object. It activates approved attempts,
 * reconciles serving, stages drafted platform upgrades (OWNER-SEAT-3) and
 * prepares the reviews signed-in authors requested (STAFF-DRAFTS-1).
 */
export async function openStaffPublisher(
  databaseUrl: string,
  realm: StaffRealm,
  verifier: pg.Pool,
  release: {
    authored: Readonly<Record<string, unknown>>;
    compiled: unknown;
    acknowledgement: ReturnType<typeof readUnboundPermissionAcknowledgementFor>;
  },
  options: {
    /**
     * OWNER-ACTIVATION-2: each derived login's own connection string
     * (`STAFF_WORKER_RUNTIME_DATABASE_URL`, `STAFF_MATERIALIZER_DATABASE_URL`,
     * `STAFF_MODULE_RUNTIME_DATABASE_URL`); absent, the role is derived from
     * the publishing URL with no password (trust authentication only).
     */
    logins?: {
      runtime?: string;
      materializer?: string;
      moduleRuntime?: string;
    };
    /** Test seams of the publishing service, never set by `staff worker`. */
    seams?: Pick<
      CustomizationServiceOptions,
      | 'activationKernel'
      | 'afterSwapBeforeScope'
      | 'afterStagedStorage'
      | 'afterUpgradePreparationInserted'
      | 'afterReviewStorageStaged'
      | 'afterReviewCandidateAdmitted'
      | 'releaseLockTimeoutMilliseconds'
      | 'setUpStop'
    >;
  } = {},
) {
  const adminPool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  adminPool.on('error', () => undefined);
  const pools: pg.Pool[] = [adminPool];
  const login = (url: string | undefined, role: string, max: number) => {
    if (!url) return rolePool(databaseUrl, role, max);
    const pool = new pg.Pool({ connectionString: url, max });
    pool.on('error', () => undefined);
    return pool;
  };
  try {
    // The publishing login reaches the same database and realm the verifier
    // was checked against (L8): same server, database and realm.
    await assertSameRealm(adminPool, verifier, realm);
    const slugs = await adminPool.query<{
      tenant: string;
      environment: string;
    }>(
      `SELECT tenant.slug AS tenant, environment.slug AS environment
         FROM platform.tenants AS tenant
         JOIN platform.environments AS environment ON environment.tenant_id = tenant.id
        WHERE tenant.id = $1 AND environment.id = $2`,
      [realm.tenantId, realm.environmentId],
    );
    check(slugs.rowCount === 1);
    const identities = await ensureScope(
      adminPool,
      slugs.rows[0]!.tenant,
      slugs.rows[0]!.environment,
    );
    check(
      identities.runtime.tenantId === realm.tenantId &&
        identities.runtime.environmentId === realm.environmentId,
    );
    const runtimePool = login(options.logins?.runtime, 'north_star_runtime', 4);
    const materializerPool = login(
      options.logins?.materializer,
      'north_star_module_materializer',
      2,
    );
    const modulePool = login(
      options.logins?.moduleRuntime,
      'north_star_module_runtime',
      2,
    );
    pools.push(runtimePool, materializerPool, modulePool);
    await assertExactLogin(runtimePool, 'north_star_runtime');
    await assertExactLogin(modulePool, 'north_star_module_runtime');
    // The storage login is checked here and, until a check has passed, again
    // before every go-live (OWNER-ACTIVATION-3, review D3): while it cannot
    // log in the worker reports WAITING and the approval stays usable, and a
    // login that starts working later is still checked before it is used.
    let materializerChecked = false;
    const checkMaterializer = async () => {
      if (materializerChecked) return;
      await assertMaterializerLogin(materializerPool);
      materializerChecked = true;
    };
    await checkMaterializer().catch((error: unknown) => {
      if (
        !/not permitted to log in|password authentication/iu.test(String(error))
      )
        throw error;
    });
    const service = new PostgresCustomizationService(
      { adminPool, identities, materializerPool, modulePool, runtimePool },
      {
        acknowledgement: release.acknowledgement,
        activationKernel: () =>
          new PostgresReleaseActivationService(verifier, {
            transaction: withActivationVerifierTransaction,
            ...(options.seams?.setUpStop !== undefined && {
              setUpStop: options.seams.setUpStop,
            }),
          }),
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        compiledApplication: release.compiled,
        firstPartyAuthored: release.authored,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        // STAFF-DRAFTS-1 (review R5): a held release lock makes the pass
        // report WAITING instead of hanging it.
        releaseLockTimeoutMilliseconds: 30_000,
        ...options.seams,
      },
    );
    return {
      publisher: {
        activateApprovedAttempt: async (attempt: string) => {
          await checkMaterializer();
          return service.activateApprovedAttempt(attempt);
        },
        reconcileServing: () => service.reconcileServing(),
        // PUBLISH-CLEAN-1: trial records a check that was cut off left live.
        clearUnfinishedChecks: () => service.clearUnfinishedChecks(),
        // OWNER-SEAT-3: drafted upgrades onto this release, staged for a
        // decision; the storage login is fully checked first (review fix 7).
        // STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review I1): the preparation
        // is inserted on the verifier login only, as for requested reviews.
        stageDraftedUpgrades: (
          memory?: UpgradeStagingMemory,
          now?: () => number,
        ) =>
          service.stageDraftedUpgrades({
            ...(memory && { memory }),
            ...(now && { now }),
            checkStorageLogin: checkMaterializer,
            verifier,
          }),
        // STAFF-DRAFTS-1: prepare requested reviews; the inserts go through
        // the verifier login's definer function only (review R1).
        prepareRequestedReviews: async () => {
          await checkMaterializer();
          return service.prepareRequestedReviews(verifier);
        },
        // OUTSIDE-1: written on the verifier login, as the reviews are.
        writeOutsideNotes: () => service.writeOutsideNotes(verifier),
        writeErasingNotes: () => service.writeErasingNotes(verifier),
      },
      close: async () => {
        await service.stop();
        return Promise.all(pools.map((pool) => pool.end()));
      },
    };
  } catch (error) {
    await Promise.all(pools.map((pool) => pool.end().catch(() => undefined)));
    throw error;
  }
}

/** The release files the installer deployed, as the publish path reads them. */
export async function readStaffRelease(
  authoredPath: string,
  compiledPath: string,
): Promise<{
  authored: Record<string, unknown>;
  compiled: unknown;
  acknowledgement: UnboundPermissionAcknowledgementInput;
}> {
  const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
    string,
    unknown
  >;
  return {
    authored,
    compiled: readCompiledRelease(compiledPath) as unknown,
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      String((authored.package as Record<string, unknown>).packageId),
    ),
  };
}

/** The storage worker's login is exactly its role: no superuser, no elevation. */
export async function assertMaterializerLogin(pool: pg.Pool) {
  const { rows } = await pool.query<{ safe: boolean }>(
    `SELECT current_user = 'north_star_module_materializer' AND session_user = current_user
        AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
        AND NOT pg_has_role(current_user, 'north_star_activation_verifier', 'MEMBER')
        AND NOT pg_has_role(current_user, 'north_star_runtime', 'MEMBER')
        AND NOT pg_has_role(current_user, 'north_star_approval_issuer', 'MEMBER')
        AND NOT pg_has_role(current_user, 'north_star_identity', 'MEMBER') AS safe
       FROM pg_roles WHERE rolname = current_user`,
  );
  check(rows[0]?.safe);
}

/** A derived login is exactly its role: no superuser, no other staff role. */
export async function assertExactLogin(pool: pg.Pool, role: string) {
  const { rows } = await pool.query<{ safe: boolean }>(
    `SELECT current_user = $1 AND session_user = current_user
        AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
        AND NOT EXISTS (
          SELECT FROM pg_roles other
           WHERE other.rolname IN ('north_star_activation_verifier', 'north_star_runtime',
                   'north_star_module_runtime', 'north_star_module_materializer',
                   'north_star_approval_issuer', 'north_star_identity')
             AND other.rolname <> current_user
             -- The runtime role includes the module runtime role by design.
             AND NOT (current_user = 'north_star_runtime'
                      AND other.rolname = 'north_star_module_runtime')
             AND pg_has_role(current_user, other.oid, 'MEMBER')) AS safe
       FROM pg_roles WHERE rolname = current_user`,
    [role],
  );
  check(rows[0]?.safe);
}

/**
 * The installer-owned publishing login is not a pilot login (it owns the
 * schema), so `assertPilotDatabase` cannot run on it. Instead it must reach
 * the database and realm the verifier login was checked against: the same
 * database name, the configured staff realm, and the same live pointer.
 */
export async function assertSameRealm(
  publishing: pg.Pool,
  verifier: pg.Pool,
  realm: StaffRealm,
) {
  // Same server (its start time), same database (its oid), same realm.
  const read = `SELECT (SELECT oid FROM pg_database WHERE datname = current_database())::text
         || '@' || pg_postmaster_start_time()::text AS database,
       platform.staff_realm_configured($1, $2, $3, $4, $5) AS configured`;
  const values = [
    realm.tenantId,
    realm.environmentId,
    realm.rpId,
    realm.identityOrigin,
    realm.erpOrigin,
  ];
  const [mine, theirs] = await Promise.all([
    publishing.query<{ database: string; configured: boolean }>(read, values),
    verifier.query<{ database: string; configured: boolean }>(read, values),
  ]);
  check(
    mine.rows[0]?.configured === true &&
      theirs.rows[0]?.configured === true &&
      mine.rows[0].database === theirs.rows[0].database,
  );
}
