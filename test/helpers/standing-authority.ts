/**
 * SCHED-3A test parts: a seated owner with a signed-in session (only the passkey
 * ceremony is a fixture, as in staff-decision-checks), the signature that makes a
 * standing authority live, and one leased occurrence of a saved schedule.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { scoped, StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { postgresScheduleWorkPort } from '../../packages/postgres-provider/src/schedules.js';
import { STANDING_AUTHORITY_DECISION } from '../../packages/postgres-provider/src/standing-authority.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type {
  ClaimedOccurrence,
  ScheduleScope,
} from '../../packages/runtime/src/schedule-work.js';

export interface SignedInOwner {
  readonly principalId: string;
  readonly handle: string;
  readonly context: Awaited<
    ReturnType<AuthenticatedRequestEntryAdapter['enter']>
  >;
}

export const personContext = (scope: ScheduleScope, principalId: string) =>
  new AuthenticatedRequestEntryAdapter(async () => ({
    ...scope,
    principalId,
  })).enter({});

/** An active account and session; `seat` also gives the tenant-wide owner's seat. */
export async function signedIn(
  admin: pg.Pool,
  scope: ScheduleScope,
  seat = true,
  principalId: string = randomUUID(),
): Promise<SignedInOwner> {
  const handle = secret();
  const { tenantId, environmentId } = scope;
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Owner','attended','active') ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, principalId, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
    [
      tenantId,
      environmentId,
      principalId,
      digest(handle),
      digest(secret()),
      randomBytes(32),
    ],
  );
  if (seat) {
    await admin.query(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       SELECT $1,$2,gen_random_uuid(),'staff-owner' WHERE NOT EXISTS (SELECT FROM platform.current_policy_roles
         WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner'))`,
      [tenantId, environmentId],
    );
    await giveRole(admin, scope, principalId, 'staff-owner', null);
  }
  return {
    principalId,
    handle,
    context: await personContext(scope, principalId),
  };
}

export async function giveRole(
  admin: pg.Pool,
  scope: ScheduleScope,
  principalId: string,
  roleKey: string,
  company: string | null,
) {
  await admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
     SELECT $1,$2,gen_random_uuid(),$3,role_id,$5 FROM platform.current_policy_roles
      WHERE (tenant_id,environment_id,role_key)=($1,$2,$4)`,
    [scope.tenantId, scope.environmentId, principalId, roleKey, company],
  );
}

/** The product's own decision route on the identity and verifier logins. */
export function decisionDesk(
  connection: pg.PoolConfig,
  scope: ScheduleScope,
  { kind, outcome } = { kind: STANDING_AUTHORITY_DECISION, outcome: 'grant' },
) {
  const identityPool = new pg.Pool({
    ...connection,
    user: 'north_star_identity',
  });
  const verifier = new pg.Pool({
    ...connection,
    user: 'north_star_activation_verifier',
  });
  const realm = {
    ...scope,
    identityOrigin: 'https://localhost:6100',
    erpOrigin: 'https://erp.localhost:6101',
    rpId: 'localhost',
  };
  const identity = new StaffIdentity(identityPool, realm, randomBytes(32));
  const review = (owner: SignedInOwner, company: string, authority: string) =>
    identity.review(
      {
        kind,
        outcome,
        company,
        targets: [authority],
      },
      owner.handle,
    );
  const issue = async (
    owner: SignedInOwner,
    company: string,
    authority: string,
  ) => {
    const reviewed = await review(owner, company, authority);
    return scoped(
      identityPool,
      realm,
      async (client) =>
        (
          await client.query<{ id: MintedUuid }>(
            `SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes',$9) AS id`,
            [
              scope.tenantId,
              scope.environmentId,
              digest(owner.handle),
              owner.principalId,
              company,
              kind,
              [authority],
              reviewed.digest,
              outcome,
            ],
          )
        ).rows[0]!.id,
    );
  };
  const apply = (proof: MintedUuid, company: string) =>
    applyStaffDecision(verifier, realm, {
      proof_id: proof,
      company_id: company,
      decision_kind: kind,
    });
  return {
    identity,
    review,
    issue,
    apply,
    sign: async (owner: SignedInOwner, company: string, authority: string) => {
      await apply(await issue(owner, company, authority), company);
    },
    close: () => Promise.all([identityPool.end(), verifier.end()]),
  };
}

/** Makes the schedule due now and leases its occurrence, as the worker does. */
export async function leaseOccurrence(
  admin: pg.Pool,
  worker: pg.Pool,
  scope: ScheduleScope,
  scheduleId: string,
  /** Days after today, so that each lease of one schedule has its own date. */
  day = 0,
): Promise<ClaimedOccurrence> {
  const dateOf = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  await admin.query(
    `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
            armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`,
    [scheduleId, dateOf(day)],
  );
  const claimed = await postgresScheduleWorkPort(worker).claim(
    scope,
    null,
    () => ({
      next: {
        key: dateOf(day + 1),
        dueAt: new Date(Date.now() + 86_400_000),
      },
    }),
  );
  const occurrence = claimed.find((row) => row.scheduleId === scheduleId);
  if (!occurrence?.leaseToken) throw new Error('nothing was leased');
  return occurrence;
}
