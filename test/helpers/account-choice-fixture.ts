import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

/** The app permission the released "Choose account" Task needs. */
export const ACCOUNT_CHOICE_APP_GRANT = [
  'northstar.app:permission.bookkeeping_account_choose',
  'northstar.app:entity.legal_entity',
] as const;

/**
 * TEST FIXTURE ONLY, LOCAL DEMO (ACCOUNT-MAP-1). No role receives "Choose
 * account" implicitly, the demo manager included. This names the app
 * permission on one fixture role for `principal` (tenant-wide), as a
 * published role naming it would. The ledger's own permission is not given.
 */
export async function nameAccountChoiceForDemoManager(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  principal: string,
): Promise<void> {
  const scope = [realm.tenantId, realm.environmentId];
  const role = randomUUID();
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
    [...scope, role, 'test-names-account-choice-' + role.slice(0, 8)],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
    [...scope, role, ...ACCOUNT_CHOICE_APP_GRANT],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,gen_random_uuid(),$3,$4)',
    [...scope, principal, role],
  );
}
