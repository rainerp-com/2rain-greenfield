import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';

/**
 * SOLE-OWNER-APPROVAL-1: a seated owner who is the only person able to approve
 * changes may approve their own design. Tests that check the separate-approver
 * rule for the owner first add another person who could approve designs (an
 * operator-provisioned active account with an all-companies membership and
 * release approver eligibility), so the rule they observe is the one that
 * holds whenever a second approver exists.
 */
export async function anotherApprover(
  pool: pg.Pool,
  scope: { tenantId: string; environmentId: string },
  name = 'Second approver',
): Promise<string> {
  const { tenantId, environmentId } = scope;
  const principal = randomUUID();
  const role = randomUUID();
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,$5,'attended handoff','active')`,
    [tenantId, environmentId, principal, randomBytes(32), name],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
    [tenantId, environmentId, role, 'decision-' + role],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
    [tenantId, environmentId, principal, role],
  );
  await pool.query(
    'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
    [tenantId, principal, randomUUID(), randomUUID()],
  );
  return principal;
}
