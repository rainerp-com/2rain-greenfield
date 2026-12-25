import { randomBytes, randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { MANAGER, type prepareLineStockWorld } from './line-stock-world.js';

type World = Awaited<ReturnType<typeof prepareLineStockWorld>>;

/** Opened or closed by name with a ruling, as the installer's command does it. */
export async function openDailyStock(
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  kinds: readonly ('lotExpiry' | 'pickList')[],
  opened = true,
): Promise<void> {
  await pool.query(
    "INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING",
    [scope.tenantId, scope.environmentId],
  );
  await recordStaffKinds(pool, scope as never, opened, {
    kinds,
    ruling: 'test ruling: the owner on daily stock',
  });
}

/** The demo manager also holds the owner seat, under a name of their own. */
export async function managerIsOwner(
  w: Pick<World, 'app'>,
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
): Promise<string> {
  const principal = await w.app.runtime.entry.run(MANAGER, (view) =>
    Promise.resolve(view.principalId),
  );
  const role = randomUUID();
  await pool.query(
    "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-owner')",
    [scope.tenantId, scope.environmentId, role],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [scope.tenantId, scope.environmentId, principal, role],
  );
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Kim Specimen','attended handoff','active')`,
    [scope.tenantId, scope.environmentId, principal, randomBytes(32)],
  );
  return principal;
}
