/**
 * AI-BASE-1: a person of the demo who is no owner of the business, and the
 * words on the buttons only an owner has. Playwright loads this file itself, so
 * it takes nothing from the packages.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

const OWNERS = 'northstar.runtime:permission.ai_employee_manage';
export const COMPANY_PAGE = 'northstar.app:surface.legal_entity_detail';
export const ADD_LIMIT = 'Hold the AI back';
export const LIFT_LIMIT = 'Remove limit';

/** Every right there is from now on, but the one that makes an owner. */
export async function notAnOwner(
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  principalId: string,
) {
  const at = [scope.tenantId, scope.environmentId];
  const role = randomUUID();
  await pool.query(
    'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
    [principalId],
  );
  await pool.query(
    "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'all-but-owner')",
    [...at, role],
  );
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
      WHERE revoked_at IS NULL AND tenant_id=$1 AND permission_id<>$4`,
    [...at, role, OWNERS],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [...at, principalId, role],
  );
}
