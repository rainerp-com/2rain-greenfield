import { readFile } from 'node:fs/promises';
import pg from 'pg';
import {
  ensureScope,
  rolePool,
} from '@north-star/postgres-provider/composed-application-runtime';
import { PostgresCustomizationService } from '@north-star/postgres-provider/customization-service';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { PostgresReleaseActivationService } from '@north-star/postgres-provider/release-activation-service';
import { withActivationVerifierTransaction } from '@north-star/postgres-provider/request-context';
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
 * No ERP request reaches this object; only `activateApprovedAttempt` is used.
 */
export async function openStaffPublisher(
  databaseUrl: string,
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  verifier: pg.Pool,
  release: {
    authored: Readonly<Record<string, unknown>>;
    compiled: unknown;
    acknowledgement: ReturnType<typeof readUnboundPermissionAcknowledgementFor>;
  },
) {
  const adminPool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  adminPool.on('error', () => undefined);
  const pools: pg.Pool[] = [adminPool];
  try {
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
    const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
    const materializerPool = rolePool(
      databaseUrl,
      'north_star_module_materializer',
      2,
    );
    const modulePool = rolePool(databaseUrl, 'north_star_module_runtime', 2);
    pools.push(runtimePool, materializerPool, modulePool);
    await assertMaterializerLogin(materializerPool);
    const service = new PostgresCustomizationService(
      { adminPool, identities, materializerPool, modulePool, runtimePool },
      {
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
