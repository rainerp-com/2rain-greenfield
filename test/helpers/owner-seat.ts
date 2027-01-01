/** The person who made a change gets an active account and the owner's seat in
 * a disposable tenant, for a service opened with `reviewLiveRights`. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

export async function ownerOf(admin: Pool, patch: string) {
  const {
    rows: [who],
  } = await admin.query<{
    tenant_id: string;
    environment_id: string;
    authored_by: string;
  }>(
    'SELECT tenant_id,environment_id,authored_by FROM platform.customization_patches WHERE patch_id=$1',
    [patch],
  );
  assert.ok(who);
  const scope = [who.tenant_id, who.environment_id, who.authored_by];
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
    VALUES($1,$2,$3,$4,'Example owner','attended','active') ON CONFLICT DO NOTHING`,
    [...scope, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
    SELECT $1,$2,gen_random_uuid(),'staff-owner'
    WHERE NOT EXISTS (SELECT FROM platform.current_policy_roles
      WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL)`,
    scope.slice(0, 2),
  );
  await admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
    SELECT $1,$2,gen_random_uuid(),$3,role_id,NULL FROM platform.current_policy_roles
    WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL
      AND NOT platform.staff_has_role($1,$2,$3,'staff-owner')`,
    scope,
  );
  await admin.query(
    'SELECT north_star_internal.staff_owner_seat_sync($1,$2)',
    scope.slice(0, 2),
  );
}
