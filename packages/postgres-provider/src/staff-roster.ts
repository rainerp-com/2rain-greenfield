/**
 * PEOPLE-1. An internal read for an approved, complete list of companies and
 * the policy that let this owner see them. The identity login cannot make this
 * read. No login acquires a right to it. Only the isolated proof connects it.
 */
import type { PoolClient } from 'pg';
import type { Company } from '../../canonical-model/src/config-contract.js';
import type { SetUpPin } from './setup-findings.js';
import type { HeldRole, PeopleJob, Seat } from './setup-people.js';

export interface CheckedOwner {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly principal: string;
}
export type StaffChange =
  | { readonly kind: 'present' }
  | { readonly kind: 'deactivate'; readonly subject: string }
  | {
      readonly kind: 'role';
      readonly subject: string;
      readonly company: string;
      readonly previous: string | null;
      readonly revision: number;
      readonly give:
        | (HeldRole & { readonly release: string; readonly fence: number })
        | null;
    };
export interface StaffScope extends SetUpPin {
  /** Supplied by the trusted caller, never by the form. */
  readonly companies: ReadonlyMap<string, Company>;
  readonly hidden: (companyId: string, finding: unknown) => boolean;
}
export interface StaffSnapshot {
  readonly job: PeopleJob;
  readonly hidden: (at: number, finding: unknown) => boolean;
}
export type StaffReader = (
  owner: CheckedOwner,
  change: StaffChange,
  remaining: () => number,
) => Promise<StaffSnapshot | null>;

interface Member {
  readonly selected: boolean;
  readonly owner: boolean;
  readonly roles: readonly (HeldRole & {
    readonly company: string;
    readonly version: string;
  })[];
}

/** No name, account key, record or session leaves this query. Use the grants
 * actually sealed with each role, not the latest version by the same name.
 * Re-read the design, role holders and their rights in one statement. */
const STAFF_SQL = `
  WITH live AS (
    SELECT design.desired_state
    FROM platform.active_release_pointers p
    JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
    JOIN platform.app_package_revisions design
      ON design.tenant_id = r.tenant_id AND design.revision_id = r.app_package_revision_id
    JOIN platform.current_policy_epochs epoch
      ON (epoch.tenant_id,epoch.environment_id)=(p.tenant_id,p.environment_id)
    WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence,epoch.policy_version)
        = ($1,$2,$4,$5,$6,$7)
      AND platform.staff_has_role($1,$2,$3,'staff-owner')
      AND EXISTS (
        SELECT FROM platform.release_activation_swap_receipts s
        JOIN platform.release_activation_verification_receipts v
          USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
        WHERE (s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)
            = (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)
          AND v.status = 'SWAPPED_VERIFIED')
  ), held AS (
    SELECT m.principal_id, m.legal_entity_id, m.role_id, r.role_key,
      COALESCE(jsonb_agg(jsonb_build_array(g.permission_id,g.resource_id))
        FILTER (WHERE g.permission_id IS NOT NULL),'[]') AS grants
    FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    LEFT JOIN platform.current_policy_permission_grants g
      ON (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
      AND g.revoked_at IS NULL
    WHERE m.tenant_id = $1 AND m.environment_id = $2
      AND m.staff_company_assignment AND r.staff_role_version
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL
      AND m.legal_entity_id = ANY($10::uuid[])
    GROUP BY m.principal_id, m.legal_entity_id, m.role_id, r.role_key
  )
  SELECT live.desired_state,
    (SELECT COALESCE(sum(staff_assignment_revision),0)::text
       FROM platform.current_policy_memberships
       WHERE (tenant_id, environment_id, principal_id, legal_entity_id) = ($1,$2,$8,$9)
         AND staff_company_assignment) AS revision,
    (SELECT jsonb_agg(jsonb_build_object(
        'owner', platform.staff_has_role($1,$2,a.principal_id,'staff-owner'),
        'selected', a.principal_id IS NOT DISTINCT FROM $8,
        'roles', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'company',h.legal_entity_id,'key',h.role_key,'version',h.role_id,'grants',h.grants))
          FROM held h WHERE h.principal_id=a.principal_id),'[]')))
     FROM platform.staff_accounts a
     WHERE a.tenant_id = $1 AND a.environment_id = $2 AND a.status='active') AS members
  FROM live`;

/** An attendant application must already have checked the owner's session,
 * reviewed the role terms, or verified that they may manage this account. */
export async function readStaffRoster(
  client: Pick<PoolClient, 'query'>,
  owner: CheckedOwner,
  change: StaffChange,
  scope: StaffScope,
): Promise<StaffSnapshot | null> {
  const ids =
    change.kind === 'role' ? [change.company] : [...scope.companies.keys()];
  if (!ids.length || ids.some((id) => !scope.companies.has(id))) return null;
  if (
    change.kind === 'role' &&
    change.give &&
    (scope.releaseId !== change.give.release ||
      scope.fence !== change.give.fence)
  )
    return null;
  const {
    rows: [row],
  } = await client.query<{
    desired_state: Buffer;
    revision: string;
    members: readonly Member[] | null;
  }>(STAFF_SQL, [
    owner.tenantId,
    owner.environmentId,
    owner.principal,
    scope.pointerId,
    scope.releaseId,
    scope.fence,
    scope.policyEpoch,
    change.kind === 'present' ? null : change.subject,
    change.kind === 'role' ? change.company : null,
    ids,
  ]);
  const members = row?.members;
  if (!members?.some((one) => one.owner)) return null;
  const chosen = members.find((one) => one.selected);
  if (change.kind !== 'present' && !chosen) return null;
  if (change.kind === 'deactivate' && chosen?.owner) return null;
  if (change.kind === 'role') {
    const prior = chosen?.roles.find((one) => one.company === change.company);
    if (
      (prior?.version ?? null) !== change.previous ||
      String(change.revision) !== row!.revision
    )
      return null;
  }
  const companies = ids.map((id) => {
    const seats = (after: boolean): Seat[] =>
      members.flatMap((one) => {
        const changes = after && one.selected;
        if (changes && change.kind === 'deactivate') return [];
        const role =
          changes && change.kind === 'role'
            ? change.give
            : one.roles.find((held) => held.company === id);
        return [
          {
            owner: one.owner,
            role: role ? { key: role.key, grants: role.grants } : null,
          },
        ];
      });
    return {
      company: scope.companies.get(id)!,
      before: seats(false),
      ...(change.kind !== 'present' && { after: seats(true) }),
    };
  });
  return {
    job: { design: row!.desired_state, companies },
    hidden: (at, finding) => scope.hidden(ids[at]!, finding),
  };
}
