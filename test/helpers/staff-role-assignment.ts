import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import {
  scoped,
  type StaffIdentity,
} from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { withDecisionAccount } from './staff-decision-checks.js';

type RoleSelection = {
  kind: 'grant' | 'revoke';
  outcome: 'grant' | 'revoke';
  company: string;
  targets: string[];
};
export interface SignedInOwner {
  readonly identity: StaffIdentity;
  readonly handle: string;
  /** The signature: the terms are read again and must be the reviewed ones. */
  sign(selection: RoleSelection): Promise<MintedUuid>;
  /** The verifier's step: what became of it. */
  apply(
    selection: RoleSelection,
    proof: MintedUuid,
  ): ReturnType<typeof applyStaffDecision>;
}

/**
 * A seated owner (0192) who gives and takes published staff roles the way the
 * product does: a signed staff decision per person and company, applied by the
 * verifier (0118), so every membership names its company and its sealed role
 * version. Only the passkey ceremony and the account rows are fixtures.
 */
export async function withStaffOwner<T>(
  pool: pg.Pool,
  connection: pg.PoolConfig,
  scope: { tenantId: string; environmentId: string },
  work: (staff: {
    readonly owner: string;
    readonly erpHandle: string;
    /** SOLE-GIVER-1: the owner's sign-in, and the two halves of a decision. */
    readonly signedIn: SignedInOwner;
    /** An active staff account called `name`; its principal. */
    account(name: string, principal?: string): Promise<string>;
    /** The owner gives `person` the published role labelled `roleLabel`. */
    give(person: string, roleLabel: string, company?: string): Promise<void>;
    /** The owner takes the person's role in the first company away. */
    take(person: string): Promise<void>;
  }) => Promise<T>,
): Promise<T> {
  const { tenantId, environmentId } = scope;
  const owner = randomUUID();
  await pool.query(
    'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
    [tenantId, owner, randomUUID(), randomUUID()],
  );
  return withDecisionAccount(
    pool,
    connection,
    { tenantId, environmentId, principal: owner, company: null },
    async (a) => {
      await pool.query(
        `UPDATE platform.current_policy_roles SET role_key='staff-owner'
          WHERE (tenant_id,environment_id,role_id)=(SELECT tenant_id,environment_id,role_id
            FROM platform.current_policy_memberships WHERE membership_id=$1)`,
        [a.membership],
      );
      await pool.query(
        'SELECT north_star_internal.staff_owner_seat_sync($1,$2)',
        [tenantId, environmentId],
      );
      const account = async (
        name: string,
        principal: string = randomUUID(),
      ) => {
        await pool.query(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,$5,'attended handoff','active')
           ON CONFLICT (tenant_id,environment_id,principal_id) DO UPDATE SET display_name=$5`,
          [tenantId, environmentId, principal, randomBytes(32), name],
        );
        return principal;
      };
      await account('Olive Owner', owner);
      const decide = async (
        kind: 'grant' | 'revoke',
        company: string,
        targets: string[],
      ) => {
        const selection = { kind, outcome: kind, company, targets };
        await apply(selection, await sign(selection));
      };
      const sign = async (selection: RoleSelection) => {
        const { digest: binding } = await a.identity.review(
          selection,
          a.handle,
        );
        return scoped(
          a.identity.pool,
          a.realm,
          async (client) =>
            (
              await client.query<{ proof: MintedUuid }>(
                `SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
                   clock_timestamp()+interval '5 minutes',$9) AS proof`,
                [
                  tenantId,
                  environmentId,
                  digest(a.handle),
                  owner,
                  selection.company,
                  selection.kind,
                  selection.targets,
                  binding,
                  selection.outcome,
                ],
              )
            ).rows[0]!.proof,
        );
      };
      const apply = (selection: RoleSelection, proof: MintedUuid) =>
        applyStaffDecision(a.verifier, a.realm, {
          proof_id: proof,
          company_id: selection.company,
          decision_kind: selection.kind,
        });
      return work({
        owner,
        erpHandle: a.erpHandle,
        signedIn: { identity: a.identity, handle: a.handle, sign, apply },
        account,
        async give(person, roleLabel, company = COMPANY) {
          const version = (
            await a.identity.companyRoleChoices(company, a.handle)
          ).find(({ label }) => label === roleLabel)?.version;
          assert.ok(version, `no staff role ${roleLabel}`);
          await decide('grant', company, [person, version]);
        },
        take: (person) => decide('revoke', COMPANY, [person]),
      });
    },
  );
}
