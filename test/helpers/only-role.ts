import type { Pool } from 'pg';

interface Who {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly principalId: string;
}

/** `to` holds one role of the company and no other, by its real key, with all
 * that `from` may, but for what `without` names: else only what the design keeps
 * from that role sets them apart. What it answers with gives `to` back the roles
 * held before. */
export async function onlyRole(
  pool: Pick<Pool, 'query'>,
  { tenantId, environmentId, principalId: to }: Who,
  from: Who,
  key: string,
  without = '',
): Promise<() => Promise<void>> {
  const at = [tenantId, environmentId];
  const none = () =>
    pool.query<{ id: string }>(
      `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL
        RETURNING membership_id::text AS id`,
      [...at, to],
    );
  const { rows: held } = await none();
  const { rows } = await pool.query<{ role: string }>(
    `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
     SELECT $1, $2, id, 'staff-business:' || $3 || ':' || id::text FROM (SELECT gen_random_uuid() AS id) made
     RETURNING role_id::text AS role`,
    [...at, key],
  );
  const { role } = rows[0]!;
  if (without) {
    const { rowCount } = await pool.query(
      `SELECT FROM platform.current_policy_permission_grants WHERE permission_id LIKE '%' || $1 || '%' LIMIT 1`,
      [without],
    );
    if (!rowCount) throw new Error(`Nobody holds ${without}`);
  }
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT DISTINCT g.tenant_id, g.environment_id, $3::uuid, g.permission_id, g.resource_id
       FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
      WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL
        AND ($5 = '' OR g.permission_id NOT LIKE '%' || $5 || '%')`,
    [...at, role, from.principalId, without],
  );
  await pool.query(
    `INSERT INTO platform.current_policy_memberships
       (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
     VALUES ($1, $2, gen_random_uuid(), $3, $4, NULL)`,
    [...at, to, role],
  );
  return async () => {
    await none();
    await pool.query(
      `UPDATE platform.current_policy_memberships SET revoked_at = NULL
        WHERE membership_id = ANY($1::uuid[])`,
      [held.map(({ id }) => id)],
    );
  };
}
