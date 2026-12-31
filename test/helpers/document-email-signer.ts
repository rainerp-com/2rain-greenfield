/**
 * SEND-MAIL-1: a signed-in person who reviews and signs an approved email on
 * the identity side, over its own logins, as connection-core.test.ts signs a
 * connection. The passkey ceremony itself is proven by the staff-* tests; here
 * the proof is issued on the reviewed digest and consumed by the verifier.
 */
import { createHash, randomBytes } from 'node:crypto';

import pg from 'pg';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { StaffIdentity } from '../../apps/api/src/staff-identity.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

export async function openSigner(
  connection: object,
  admin: pg.Pool,
  [tenantId, environmentId, principal]: readonly string[],
  /** Another decision than the one that sends an email. */
  KIND = 'documentEmail',
) {
  const realm = {
    tenantId: tenantId!,
    environmentId: environmentId!,
    identityOrigin: 'https://localhost:6100',
    erpOrigin: 'https://erp.localhost:6101',
    rpId: 'localhost',
  };
  const handle = randomBytes(32).toString('base64url');
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Signer','attended','active') ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, principal, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
    [
      tenantId,
      environmentId,
      principal,
      digest(handle),
      randomBytes(32),
      randomBytes(32),
    ],
  );
  const login = (user: string) => {
    const pool = new pg.Pool({ ...connection, user, max: 2 });
    pool.on('error', () => undefined);
    return pool;
  };
  const identityPool = login('north_star_identity');
  const verifier = login('north_star_activation_verifier');
  const identity = new StaffIdentity(
    identityPool,
    realm as never,
    randomBytes(32),
  );
  const review = (company: string, id: string) =>
    identity.review({ kind: KIND, company, targets: [id] }, handle);
  return {
    async kinds() {
      return (await identity.decisionKinds()).map(({ kind }) => kind);
    },
    /** What the person reads before the passkey. */
    async review(company: string, id: string) {
      const { terms } = await review(company, id);
      return (terms as { targets: Record<string, string>[] }).targets[0]!;
    },
    async sign(company: string, id: string) {
      const reviewed = await review(company, id);
      const client = await identityPool.connect();
      let proof: string;
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [tenantId, environmentId],
        );
        proof = (
          await client.query<{ id: string }>(
            "SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes') AS id",
            [
              tenantId,
              environmentId,
              digest(handle),
              principal,
              company,
              KIND,
              [id],
              reviewed.digest,
            ],
          )
        ).rows[0]!.id;
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      await applyStaffDecision(verifier, realm as never, {
        proof_id: proof as never,
        decision_kind: KIND,
        company_id: company,
      });
    },
    async close() {
      await Promise.all([identityPool.end(), verifier.end()]);
    },
  };
}
