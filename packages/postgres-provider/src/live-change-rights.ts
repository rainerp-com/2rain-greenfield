import type { PoolClient } from 'pg';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '@north-star/canonical-model';
import type { RestoredRights } from '../../customization/src/live-rights.js';
import type { TrustedRequestContext } from '@north-star/runtime';

/**
 * Called inside the author's trusted transaction. Every grant, including
 * resource-specific choices and shared names, has to fit the same scope.
 * The owner seat alone never supplies a missing permission.
 */
export async function restoredRightsProblem(
  client: PoolClient,
  author: TrustedRequestContext,
  rights: RestoredRights,
): Promise<string | null> {
  if (rights.problem) return rights.problem;
  const { rows } = await client.query<{ owner: boolean; held: boolean }>(
    `WITH held AS MATERIALIZED (
       SELECT m.legal_entity_id AS company, g.permission_id, g.resource_id,
              m.legal_entity_id IS NULL OR EXISTS (
                SELECT FROM platform.current_policy_permission_grants mark
                 WHERE (mark.tenant_id,mark.environment_id,mark.role_id) =
                       (r.tenant_id,r.environment_id,r.role_id)
                   AND mark.permission_id=$5 AND mark.resource_id=$6 AND mark.revoked_at IS NULL
              ) AS shared
         FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
     ), needed AS (
       SELECT * FROM jsonb_to_recordset($4::jsonb)
       AS n(permission text,resource text,shared boolean,global boolean)
     ), scope AS (
       SELECT NULL::uuid AS company UNION SELECT company FROM held
     )
     SELECT platform.staff_activation_settings_owner() AS owner,
            EXISTS (SELECT FROM scope WHERE NOT EXISTS (
              SELECT FROM needed n WHERE NOT EXISTS (
                SELECT FROM held h WHERE h.permission_id=n.permission
                  AND h.resource_id=n.resource
                  AND (h.company IS NULL OR h.company=scope.company)
                  AND (n.shared IS NOT TRUE OR h.shared)
                  AND (n.global IS NOT TRUE OR h.company IS NULL)
              )
            )) AS held`,
    [
      author.tenantId,
      author.environmentId,
      author.principalId,
      JSON.stringify(rights.grants),
      SHARED_NAMES_PERMISSION_ID,
      SHARED_NAMES_RESOURCE_ID,
    ],
  );
  if (rights.owner && !rows[0]?.owner)
    return `${rights.sentence} Only an owner can ask for this change.`;
  if (!rows[0]?.held && rights.grants.some((grant) => grant.global))
    return `${rights.sentence} To allow manual entry again, the person asking must be able to create and edit these records across the whole workspace. They must also hold any other permissions this change needs together in one company or across the workspace.`;
  if (!rows[0]?.held)
    return `${rights.sentence} The person asking for the change must hold all these permissions together in one company or across the whole workspace.`;
  return null;
}
