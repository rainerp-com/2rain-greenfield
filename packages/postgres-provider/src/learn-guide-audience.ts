/**
 * LEARN-1 S1: what the viewer of a role guide holds (design note §2, C2).
 *
 * One read of current policy for the request's own principal: the staff role
 * versions held through live memberships (role key
 * `staff-business:<roleKey>:<version>`, 0118:171-173), whether the principal
 * manages staff, and every permission id held through a live membership of a
 * live role -- the same three revocation checks `readPrincipalGrants`
 * (current-policy.ts) applies. The principal comes from the trusted context,
 * never from the request.
 */
import type { PoolClient } from 'pg';

import type { GuideAudience } from '@north-star/customization';
import type { TrustedRequestContext } from '@north-star/runtime';

const STAFF_MANAGE_PERMISSION =
  'northstar.runtime:permission.staff_company_manage';
const STAFF_ROLE_KEY =
  /^staff-business:([a-z][a-z0-9-]{0,63}):([0-9a-f-]{36})$/u;

export async function readGuideAudience(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<GuideAudience> {
  const { rows } = await client.query<{
    role_key: string;
    role_id: string;
    permission_id: string | null;
  }>(
    `SELECT role.role_key, role.role_id::text AS role_id, permission_grant.permission_id
       FROM platform.current_policy_memberships AS membership
       JOIN platform.current_policy_roles AS role
         ON role.tenant_id = membership.tenant_id
        AND role.environment_id = membership.environment_id
        AND role.role_id = membership.role_id
        AND role.revoked_at IS NULL
       LEFT JOIN platform.current_policy_permission_grants AS permission_grant
         ON permission_grant.tenant_id = role.tenant_id
        AND permission_grant.environment_id = role.environment_id
        AND permission_grant.role_id = role.role_id
        AND permission_grant.revoked_at IS NULL
      WHERE membership.tenant_id = $1
        AND membership.environment_id = $2
        AND membership.principal_id = $3
        AND membership.revoked_at IS NULL`,
    [context.tenantId, context.environmentId, context.principalId],
  );
  const held = new Map<string, { roleKey: string; version: string }>();
  const granted = new Set<string>();
  let managesStaff = false;
  for (const row of rows) {
    const staff = STAFF_ROLE_KEY.exec(row.role_key);
    if (staff && staff[2] === row.role_id)
      held.set(row.role_id, { roleKey: staff[1]!, version: staff[2]! });
    if (row.role_key === 'staff-owner') managesStaff = true;
    if (row.permission_id === null) continue;
    granted.add(row.permission_id);
    if (row.permission_id === STAFF_MANAGE_PERMISSION) managesStaff = true;
  }
  return Object.freeze({
    heldRoles: Object.freeze([...held.values()]),
    managesStaff,
    grantedPermissionIds: granted,
  });
}
