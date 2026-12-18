import { readFile } from 'node:fs/promises';
import pg from 'pg';
import {
  ensureScope,
  rolePool,
} from '@north-star/postgres-provider/composed-application-runtime';
import {
  PostgresCustomizationService,
  type CustomizationServiceOptions,
} from '@north-star/postgres-provider/customization-service';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { PostgresReleaseActivationService } from '@north-star/postgres-provider/release-activation-service';
import { withActivationVerifierTransaction } from '@north-star/postgres-provider/request-context';
import { readUnboundPermissionAcknowledgementFor } from '../../web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import { check, type StaffRealm } from './staff-protocol.js';

/**
 * OWNER-ACTIVATION-1: the publishing service the staff worker makes approved
 * designs live through. It is the installer-owned `PostgresCustomizationService`
 * (the same class the publish path uses), opened without migrating, for the
 * realm's own tenant and environment only. Its swap and verification run on
 * the verifier login, as on the staff publish path; its storage worker runs on
 * the materializer login, checked here to be exactly that role and nothing more.
 * No ERP request reaches this object; only `activateApprovedAttempt` is used.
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
      'activationKernel' | 'afterSwapBeforeScope'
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
    // was checked against (L8): same database, same realm, same live pointer.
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
    const runtimePool = login(
      options.logins?.runtime,
      'north_star_runtime',
      4,
    );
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
    // The storage login is checked on first use: while it cannot log in the
    // worker reports WAITING and the approval stays usable.
    await assertMaterializerLogin(materializerPool).catch((error: unknown) => {
      if (!/not permitted to log in|password authentication/iu.test(String(error)))
        throw error;
    });
    const service = new PostgresCustomizationService(
      { adminPool, identities, materializerPool, modulePool, runtimePool },
      {
        ...options.seams,
        acknowledgement: release.acknowledgement,
        activationKernel: () =>
          new PostgresReleaseActivationService(verifier, {
            transaction: withActivationVerifierTransaction,
          }),
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        compiledApplication: release.compiled,
        firstPartyAuthored: release.authored,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      },
    );
    return {
      publisher: {
        activateApprovedAttempt: (attempt: string) =>
          service.activateApprovedAttempt(attempt),
        reconcileServing: () => service.reconcileServing(),
      },
      close: () => Promise.all(pools.map((pool) => pool.end())),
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
) {
  const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
    string,
    unknown
  >;
  return {
    authored,
    compiled: JSON.parse(await readFile(compiledPath, 'utf8')) as unknown,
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

/** A derived login is exactly its role: no superuser, no other membership. */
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
  const read = `SELECT current_database() AS database,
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
  const pointer = `SELECT pointer_id FROM platform.active_release_pointers
     WHERE tenant_id = $1 AND environment_id = $2`;
  const p = await publishing.query<{ pointer_id: string }>(pointer, [
    realm.tenantId,
    realm.environmentId,
  ]);
  const client = await verifier.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [realm.tenantId, realm.environmentId],
    );
    const v = await client.query<{ pointer_id: string }>(pointer, [
      realm.tenantId,
      realm.environmentId,
    ]);
    await client.query('COMMIT');
    check(
      p.rowCount === 1 &&
        v.rowCount === 1 &&
        p.rows[0]!.pointer_id === v.rows[0]!.pointer_id,
    );
  } finally {
    client.release();
  }
}
