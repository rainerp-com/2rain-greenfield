import type { Pool } from 'pg';

import { companyRoleKey } from '../../canonical-model/src/role-reads.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * FIRST-PAGE-1: the company's own keys of the roles this person holds in one
 * company, from the live policy. The person comes from the verified request.
 * It only chooses which page is drawn: every part of it asks its own right.
 */
export interface HeldRolesGateway {
  read(
    view: RequestRuntimeView,
    company: string | null,
  ): Promise<readonly string[]>;
}

export const createHeldRolesGateway = (pool: Pool): HeldRolesGateway => ({
  async read(view, company) {
    const context = trustedContextForRequestRuntimeView(view);
    const { rows } = await withTrustedRequestRead(pool, context, (client) =>
      client.query<{ role_key: string }>(
        `SELECT DISTINCT role.role_key
           FROM platform.current_policy_memberships AS membership
           JOIN platform.current_policy_roles AS role
             ON (role.tenant_id, role.environment_id, role.role_id)
              = (membership.tenant_id, membership.environment_id, membership.role_id)
            AND role.revoked_at IS NULL
          WHERE membership.tenant_id = $1 AND membership.environment_id = $2
            AND membership.principal_id = $3 AND membership.revoked_at IS NULL
            AND (membership.legal_entity_id IS NULL
                 OR membership.legal_entity_id = $4::uuid)`,
        [context.tenantId, context.environmentId, context.principalId, company],
      ),
    );
    return [...new Set(rows.map((row) => companyRoleKey(row.role_key)))].sort();
  },
});
