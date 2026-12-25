/**
 * CLOCK-FIX-1: a person named for a right, as a published role that names it
 * and is given to them does.
 */
import { randomUUID } from 'node:crypto';

import { COMPANY, NS } from '../agent/agent-world.js';
import type { Person, TimeWorld } from './time-clock-world.js';

/** Gives a person a role that names these rights, in one company (null: in
 * all), as a published role does; the answer takes it away again. */
export async function named(
  w: TimeWorld,
  who: Person,
  grants: readonly (readonly [permission: string, type: string])[],
  company: string | null = COMPANY,
  key = 'time-corrector',
) {
  const role = randomUUID();
  await w.admin.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
    [
      w.tenant,
      w.environment,
      role,
      key === 'staff-owner' ? key : `${key}-${role}`,
    ],
  );
  for (const [permission, type] of grants)
    await w.admin.query(
      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
      [w.tenant, w.environment, role, permission, `${NS}:entity.${type}`],
    );
  await w.admin.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
    [w.tenant, w.environment, who.principal, role, company],
  );
  return () =>
    w.admin.query(
      'UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp() WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4)',
      [w.tenant, w.environment, who.principal, role],
    );
}

/** Named to correct the time of these record types. */
export const nameFor = (w: TimeWorld, who: Person, types: readonly string[]) =>
  named(
    w,
    who,
    types.map((local) => [`${NS}:permission.${local}_correct_time`, local]),
  );
