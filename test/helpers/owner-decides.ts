import { randomBytes } from 'node:crypto';

import type pg from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import type { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, type StaffRealm } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { shippedVersion } from './shipped-version.js';

/** OWNER-WHEN-STUCK-1: a server of ours starts with a newer version. */
export async function bootVersion(
  databaseUrl: string,
  tenantSlug: string,
  next: ReturnType<typeof shippedVersion>,
) {
  const booted = await createComposedApplicationRuntime({
    authenticateRequest: async () => null,
    compiledApplication: next.envelope,
    customization: {
      acknowledgement: next.acknowledgement,
      firstPartyAuthored: next.authored,
    },
    databaseUrl,
    tenantSlug,
    migrationsDirectory: 'db/migrations',
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
  });
  const drafted = booted.customizationUpgrade;
  await booted.close();
  return drafted;
}

/** Work with the guards that keep these rows aside, kept or undone. */
export async function aside<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
  end: 'COMMIT' | 'ROLLBACK' = 'ROLLBACK',
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica');
    const done = await work(client);
    await client.query(end);
    return done;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface OwnApproval {
  readonly reason: string;
  readonly approvers: number;
  readonly draftedBy: string;
  readonly sentence: string;
  readonly makers?: readonly {
    readonly person: string;
    readonly name: string;
  }[];
}
export type Refused = Error & { detail?: string; hint?: string };
export const refusal = (error: Refused) =>
  error.detail ? `${error.message} (${error.detail})` : error.message;

/** Somebody at the sign-in's own review and press, and the verifier's pass. */
export async function decidingPerson(
  pool: pg.Pool,
  realm: StaffRealm,
  identity: StaffIdentity,
  principal: string,
) {
  const { tenantId, environmentId } = realm;
  const handle = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
    [
      tenantId,
      environmentId,
      principal,
      digest(handle),
      randomBytes(32),
      randomBytes(32),
    ],
  );
  const review = (preparation: string) =>
    identity.review(
      { kind: 'customize', company: null, targets: [preparation] },
      handle,
    ) as Promise<{
      digest: string;
      terms: { targets: { ownApproval?: OwnApproval }[] };
    }>;
  return {
    handle,
    review,
    /** What the review offers: an own approval, an ordinary one, or why not. */
    offered: (preparation: string) =>
      review(preparation).then(
        ({ terms }) => terms.targets[0]!.ownApproval ?? 'as somebody else',
        refusal,
      ),
    /** What the page would say of the refusal. */
    told: (preparation: string) =>
      review(preparation).then(
        () => 'not refused',
        (error: Refused) => error.hint ?? '',
      ),
    press: async (preparation: string) => {
      const reviewed = await review(preparation);
      return scoped(
        identity.pool,
        realm,
        async (client) =>
          (
            await client.query<{ id: MintedUuid }>(
              `SELECT platform.staff_issue_decision($1,$2,$3,$4,NULL,'customize',$5,$6,clock_timestamp()+interval '5 minutes') AS id`,
              [
                tenantId,
                environmentId,
                digest(handle),
                principal,
                [preparation],
                reviewed.digest,
              ],
            )
          ).rows[0]!.id,
      );
    },
  };
}

export const verified = async (
  verifier: pg.Pool,
  realm: StaffRealm,
  proof: string,
) =>
  (await runDecisionVerifier(verifier, realm)).flatMap((row) =>
    'proof' in row && row.proof === proof ? [row.status] : [],
  );
