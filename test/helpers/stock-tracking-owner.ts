import { randomBytes, randomUUID } from 'node:crypto';

import type pg from 'pg';

import { STOCK_TRACKING_SETTING } from '../../packages/domain/src/inventory/contracts.js';
import { enableStockTracking } from '../../packages/postgres-provider/src/stock-tracking-switch.js';

type Scope = Readonly<{ tenantId: string; environmentId: string }>;

/**
 * LOT-SERIAL-2: an active staff account in a role of its own. `staff-owner`
 * is the owner seat; any other key is a colleague, here given every
 * permission the runtime knows, to show that no permission opens the switch.
 */
export async function seatStaffAccount(
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
  roleKey: string,
): Promise<string> {
  const principal = randomUUID();
  const role = randomUUID();
  const known = await pool.query<{ role_id: string }>(
    'SELECT role_id FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,$3) AND revoked_at IS NULL',
    [tenantId, environmentId, roleKey],
  );
  if (!known.rows[0])
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [tenantId, environmentId, role, roleKey],
    );
  const roleId = known.rows[0]?.role_id ?? role;
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,permission_id,resource_id
       FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id)=($1,$2)
     ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, roleId],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [tenantId, environmentId, principal, roleId],
  );
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Tracking specimen','attended handoff','active')`,
    [tenantId, environmentId, principal, randomBytes(32)],
  );
  return principal;
}

/** The switch, through the runtime role exactly as the app calls it. */
export async function switchStockTracking(
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
  principal: string,
  company: string,
  confirmation: string = STOCK_TRACKING_SETTING.confirmation,
): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE north_star_runtime');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
      [tenantId, environmentId, principal],
    );
    const at = await enableStockTracking(client, company, confirmation);
    await client.query('COMMIT');
    return at;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
