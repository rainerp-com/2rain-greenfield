// postgres-suite: postgres-135 (estimate 489 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { bootstrapStaff, scoped } from '../../apps/api/src/staff-identity.js';
import {
  csrf,
  digest,
  type StaffRealm,
} from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { staffStartBooks } from '../helpers/staff-books-start.js';
import { pending } from '../helpers/staff-passkey-review.js';
import {
  planningSession,
  planningSessionFor,
} from '../helpers/staff-planning-session.js';
import {
  createLocation,
  field,
  ownerSession,
} from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { startStaffWorkerProcess } from '../helpers/staff-worker-process.js';

// SOLE-OWNER-APPROVAL-1 (ADR-0006 amendment, owner decision 2026-12-20:
// "Allow sole owner"). The author may approve their own design when, at the
// moment of the decision, they hold the tenant's owner seat and no other
// active person could approve it; the verifier asks again in the transaction
// that records the approval, under the approver lock. Nothing else loosens.

const ns = 'northstar.app:';
const SENTENCE =
  'You are the only person who can approve changes, so you are approving your own change. Nobody else has checked it. To have a second person check changes, name a reviewer.';

type Session = Awaited<ReturnType<typeof planningSession>>;

/** The own approval without its departures list (checked on its own). */
const withoutDepartures = (own: unknown) => {
  if (own === null || typeof own !== 'object') return own;
  return Object.fromEntries(
    Object.entries(own).filter(([key]) => key !== 'departures'),
  );
};

/** A refusal as the page tells it apart: the message, then any detail. */
const refusal = (error: Error & { detail?: string }) =>
  error.detail ? `${error.message} (${error.detail})` : error.message;
/** Another person could approve it now: the design waits for them. */
const WAITS =
  'decision requires a separate approver (another approver can now decide)';

/** The owner drafts one design on the served Builder and sends it for review. */
async function sendDesign(
  f: BrowserStaffFixture,
  session: Pick<Session, 'visit' | 'builder' | 'handle'>,
  label: string,
) {
  const { visit, builder, handle } = session;
  const form = new URLSearchParams({
    _csrf: csrf(handle),
    previewBase: field((await visit(builder)).html, 'previewBase'),
    previewHeaderLink: ns + 'entity.party',
    previewLink: ns + 'entity.item',
    previewLinkLabel: 'Product',
    previewLines: 'Entries',
    previewValue: 'Requested',
    previewType: 'exactDecimal',
    previewLabel: label,
    previewHeaderLinkLabel: 'Customer',
    previewStock: 'demandAndTakeWithCost',
  });
  const proposal = await visit(builder, form);
  assert.equal(proposal.status, 200, 'expected a stock proposal');
  form.set('previewSave', field(proposal.html, 'previewSave'));
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'expected a saved plan');
  form.delete('previewSave');
  const reviewToken = field(saved.html, 'previewReview');
  form.set('previewReview', reviewToken);
  const sent = await visit(builder, form);
  assert.match(sent.html, /Sent for review/u);
  const patch = reviewToken.split('.')[0]!;
  const preparation = (
    await f.pool.query<{ preparation_id: MintedUuid }>(
      `SELECT preparation_id FROM platform.release_activation_preparations
        WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
      [f.realm.tenantId, f.realm.environmentId, patch],
    )
  ).rows[0]?.preparation_id;
  assert.ok(preparation, 'the staff worker prepared no review');
  return { patch, preparation };
}

test('a sole owner may approve their own design only while nobody else could; every other case keeps the separate approver', async () => {
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = r;
      const { invoke } = await staffStockCommands(f, await ownerSession(f));
      const locationId = randomUUID();
      await invoke('location_create', {
        recordId: locationId,
        relations: {},
        values: {
          [ns + 'field.location_code']: 'NORTH',
          [ns + 'field.location_name']: 'North depot',
          [ns + 'field.location_type']: ns + 'option.warehouse',
        },
      });
      f.locationId = locationId;
      const session = await planningSession(f);
      const owner = session.actor.principalId;
      await staffStartBooks(
        f,
        session.handle,
        owner,
        f.company,
        '2026-01-01',
        [{ code: '1300', kind: 'inventory_asset', label: 'Inventory' }],
        'form',
      );
      const { patch, preparation } = await sendDesign(f, session, 'Dispatch');

      // The owner's identity session (as the passkey sign-in stores it).
      const handle = randomBytes(32).toString('base64url');
      await pool.query(
        `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
        [
          tenantId,
          environmentId,
          owner,
          digest(handle),
          randomBytes(32),
          randomBytes(32),
        ],
      );
      const choice = {
        kind: 'customize',
        company: null,
        targets: [preparation],
      };
      /** What the Decisions page's review shows (the registered terms reader). */
      const reviewTerms = () =>
        f.identity.review(choice, handle).then(
          (reviewed) =>
            (
              reviewed as {
                terms: { targets: { ownApproval?: unknown }[] };
              }
            ).terms.targets[0]!.ownApproval
              ? withoutDepartures(
                  (
                    reviewed as {
                      terms: { targets: { ownApproval?: unknown }[] };
                    }
                  ).terms.targets[0]!.ownApproval,
                )
              : 'offered without own approval',
          (error: Error & { detail?: string }) => refusal(error),
        );
      /** The press: the signing re-reads the terms under the approver lock. */
      const press = async () => {
        const reviewed = await f.identity.review(choice, handle);
        return scoped(
          f.identity.pool,
          r,
          async (client) =>
            (
              await client.query<{ id: MintedUuid }>(
                `SELECT platform.staff_issue_decision($1,$2,$3,$4,NULL,'customize',$5,$6,
                 clock_timestamp()+interval '5 minutes') AS id`,
                [
                  tenantId,
                  environmentId,
                  digest(handle),
                  owner,
                  [preparation],
                  reviewed.digest,
                ],
              )
            ).rows[0]!.id,
        );
      };
      const verifier = new pg.Pool({
        ...pool.options,
        user: 'north_star_activation_verifier',
      });
      verifier.on('error', () => undefined);
      review.onClose(() => verifier.end());
      const verify = async (proof: string) =>
        (await runDecisionVerifier(verifier, r))
          .filter((row) => 'proof' in row && row.proof === proof)
          .map((row) => row.status);
      const receipt = async (proof: string) =>
        (
          await pool.query<{ refusal: string | null; reason: string | null }>(
            'SELECT refusal, refusal_reason AS reason FROM platform.staff_decision_receipts WHERE proof_id=$1',
            [proof],
          )
        ).rows[0] ?? null;
      const approvals = async () =>
        (
          await pool.query<{
            approver: string;
            own: Record<string, unknown> | null;
            proof: string;
          }>(
            `SELECT approving_human_id::text AS approver, staff_own_approval AS own, staff_proof_id::text AS proof
               FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
            [tenantId, environmentId, preparation],
          )
        ).rows;
      const sole = (principal: string, scope = { tenantId, environmentId }) =>
        pool
          .query<{ answer: unknown }>(
            'SELECT north_star_internal.staff_sole_owner($1,$2,$3,$4) AS answer',
            [scope.tenantId, scope.environmentId, principal, preparation],
          )
          .then(({ rows }) => rows[0]!.answer);

      // A second person, signed up the operator's way (rows only): an
      // account in a status, an all-companies membership and eligibility.
      const person = async (status: 'pending' | 'active' | 'inactive') => {
        const principal = randomUUID();
        await pool.query(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,'Second person','attended',$5)`,
          [tenantId, environmentId, principal, randomBytes(32), status],
        );
        const role = randomUUID();
        await pool.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
          [tenantId, environmentId, role, 'decision-' + role],
        );
        await pool.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
          [tenantId, environmentId, principal, role],
        );
        return principal;
      };
      const eligibility = (principal: string, eligible: boolean) =>
        pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)',
          [tenantId, principal, eligible, owner, randomUUID()],
        );
      const setStatus = (principal: string, status: string) =>
        pool.query(
          'UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
          [tenantId, environmentId, principal, status],
        );
      /** A fixture row change past triggers and rules, rolled back. */
      const rolledBack = async <T>(
        work: (client: pg.PoolClient) => Promise<T>,
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          return await work(client);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const targetAs = (client: pg.PoolClient | pg.Pool, principal: string) =>
        client
          .query<{ item: { ownApproval?: unknown } | null }>(
            `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
            [tenantId, environmentId, principal, preparation],
          )
          .then(
            ({ rows }) =>
              rows[0]!.item?.ownApproval
                ? withoutDepartures(rows[0]!.item.ownApproval)
                : 'offered without own approval',
            (error: Error & { detail?: string }) => refusal(error),
          );

      // 1. Alone, the seated owner is offered their own design, said plainly.
      const offered = {
        reason: 'sole-owner',
        approvers: 1,
        draftedBy: 'author',
        sentence: SENTENCE,
      };
      assert.deepEqual(await reviewTerms(), offered, 'the sole owner');

      // 2. One enrolled approver: refused, and the design waits for them.
      const second = await person('active');
      await eligibility(second, true);
      assert.equal(
        await reviewTerms(),
        WAITS,
        'the owner with an enrolled approver reviewed their own design',
      );
      assert.equal(
        await targetAs(pool, owner),
        WAITS,
        'the owner with an enrolled approver',
      );
      assert.equal(await sole(owner), null);
      // Suspended, the approver no longer counts; active again, they do.
      await setStatus(second, 'inactive');
      assert.deepEqual(await reviewTerms(), offered, 'approver suspended');
      await setStatus(second, 'active');
      assert.equal(
        await targetAs(pool, owner),
        WAITS,
        'the approver active again',
      );
      // Removed (eligibility withdrawn), they no longer count.
      await eligibility(second, false);
      assert.deepEqual(await reviewTerms(), offered, 'approver removed');
      // Invited but not enrolled, with every grant: does not count.
      const invited = await person('pending');
      await eligibility(invited, true);
      assert.deepEqual(await reviewTerms(), offered, 'invited, not enrolled');

      // 3. The owner of another tenant, and this owner in another
      // environment, are never this tenant's sole owner.
      const other: StaffRealm = {
        ...r,
        tenantId: randomUUID(),
        environmentId: randomUUID(),
      };
      await pool.query(
        'INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)',
        [other.tenantId],
      );
      await pool.query(
        'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
        [other.tenantId, other.environmentId],
      );
      await bootstrapStaff(pool, other, {
        name: 'Other owner',
        contact: 'attended channel',
      });
      const otherOwner = (
        await pool.query<{ principal_id: string }>(
          `SELECT principal_id::text FROM platform.staff_accounts
            WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Other owner'`,
          [other.tenantId, other.environmentId],
        )
      ).rows[0]!.principal_id;
      assert.equal(await sole(otherOwner), null, 'another tenant owner');
      assert.equal(
        await sole(owner, other),
        null,
        'this owner in another tenant',
      );
      const otherEnvironment = randomUUID();
      await pool.query(
        'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
        [tenantId, otherEnvironment],
      );
      assert.equal(
        await sole(owner, { tenantId, environmentId: otherEnvironment }),
        null,
        'this owner in another environment',
      );
      assert.equal(
        await rolledBack(async (client) => {
          await client.query('SET LOCAL session_replication_role = origin');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          return client
            .query(
              `SELECT north_star_internal.staff_decision_terms($1::uuid,$2::uuid,$3::uuid,NULL::uuid,'customize',$4::uuid[],'approve')`,
              [tenantId, environmentId, otherOwner, [preparation]],
            )
            .then(
              () => 'offered',
              (error: Error) => error.message,
            );
        }),
        'decision authority refused',
        'another tenant owner decided this design',
      );

      // 4. An author who is not the owner and is alone: refused. The owner
      // keeps an all-companies approver membership, loses only the seat.
      const seat = await pool.query<{ membership_id: string }>(
        `SELECT m.membership_id::text FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
            AND role.role_key='staff-owner' AND m.revoked_at IS NULL`,
        [tenantId, environmentId, owner],
      );
      assert.equal(seat.rowCount, 1, 'the owner seat');
      const notOwner = await rolledBack(async (client) => {
        await client.query(
          'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1',
          [seat.rows[0]!.membership_id],
        );
        const role = randomUUID();
        await client.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
          [tenantId, environmentId, role, 'decision-' + role],
        );
        await client.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
          [tenantId, environmentId, owner, role],
        );
        return targetAs(client, owner);
      });
      assert.equal(
        notOwner,
        'decision requires a separate approver',
        'an author who is not the owner approved their own design alone',
      );

      // 5. A design someone else made and authored: the owner approves it as
      // before, with no own approval in its terms.
      assert.equal(
        await rolledBack(async (client) => {
          const someone = randomUUID();
          await client.query(
            `UPDATE platform.tenant_releases r SET created_by=$4 FROM platform.release_activation_preparations p
              WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($1,$2,$3)
                AND (r.tenant_id,r.environment_id,r.release_id)=(p.tenant_id,p.environment_id,p.target_release_id)`,
            [tenantId, environmentId, preparation, someone],
          );
          await client.query(
            'UPDATE platform.customization_patches SET authored_by=$4 WHERE (tenant_id,environment_id,patch_id)=($1,$2,$3)',
            [tenantId, environmentId, patch, someone],
          );
          return targetAs(client, owner);
        }),
        'offered without own approval',
        "someone else's design changed for the owner",
      );

      // A release the owner made carrying a patch someone else authored:
      // not their own design, so not theirs to approve.
      assert.equal(
        await rolledBack(async (client) => {
          await client.query(
            `UPDATE platform.tenant_releases r SET created_by=$4 FROM platform.release_activation_preparations p
              WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($1,$2,$3)
                AND (r.tenant_id,r.environment_id,r.release_id)=(p.tenant_id,p.environment_id,p.target_release_id)`,
            [tenantId, environmentId, preparation, owner],
          );
          await client.query(
            'UPDATE platform.customization_patches SET authored_by=$4 WHERE (tenant_id,environment_id,patch_id)=($1,$2,$3)',
            [tenantId, environmentId, patch, randomUUID()],
          );
          return targetAs(client, owner);
        }),
        'decision requires a separate approver',
        'a sole owner approved a patch someone else authored',
      );
      // A draft the assistant wrote for the owner counts as the owner's, and
      // the review says the assistant drafted it.
      assert.deepEqual(
        await rolledBack(async (client) => {
          await client.query(
            "UPDATE platform.customization_patches SET channel='conversationalAi' WHERE (tenant_id,environment_id,patch_id)=($1,$2,$3)",
            [tenantId, environmentId, patch],
          );
          return targetAs(client, owner);
        }),
        { ...offered, draftedBy: 'assistant' },
      );

      // 6. A platform upgrade that carries a change of the owner which is not
      // live: still refused (0481 allows one that replays the live design and
      // nothing else, `staff-sole-owner-upgrade`).
      assert.equal(
        await rolledBack(async (client) => {
          await client.query(
            `UPDATE platform.release_activation_preparations SET staff_review_patch_id=NULL
              WHERE (tenant_id,environment_id,preparation_id)=($1,$2,$3)`,
            [tenantId, environmentId, preparation],
          );
          await client.query(
            `INSERT INTO platform.customization_upgrades(tenant_id,environment_id,upgrade_id,source_release_id,base_release_id,
               candidate_release_id,candidate_revision_id,payload,payload_digest,authored_by)
             SELECT p.tenant_id,p.environment_id,gen_random_uuid(),p.expected_release_id,p.expected_release_id,
                    p.target_release_id,r.rev,convert_to(x.body,'UTF8'),encode(sha256(convert_to(x.body,'UTF8')),'hex'),$5
               FROM platform.release_activation_preparations p
               CROSS JOIN LATERAL (SELECT gen_random_uuid() AS rev) r
               CROSS JOIN LATERAL (SELECT jsonb_build_object('version','northstar.customization-upgrade/v1',
                 'sourceReleaseId',p.expected_release_id,'baseReleaseId',p.expected_release_id,
                 'candidateReleaseId',p.target_release_id,'candidateRevisionId',r.rev,
                 'patchIds',jsonb_build_array($4::text))::text AS body) x
              WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($1,$2,$3)`,
            [tenantId, environmentId, preparation, patch, owner],
          );
          return targetAs(client, owner);
        }),
        'decision requires a separate approver',
        'a sole owner was offered an upgrade with a change of theirs that is not live',
      );

      // 7. The runtime login, claiming to be the sole owner, reaches none of it.
      const runtime = new pg.Pool({
        ...pool.options,
        user: 'north_star_runtime',
      });
      runtime.on('error', () => undefined);
      try {
        for (const sql of [
          'SELECT north_star_internal.staff_sole_owner($1::uuid,$2::uuid,$3::uuid,$4::uuid)',
          `SELECT north_star_internal.staff_release_target($1::uuid,$2::uuid,$3::uuid,NULL::uuid,'customize','approve',$4::uuid)`,
          `SELECT * FROM platform.staff_review_decision($1::uuid,$2::uuid,'\\x00'::bytea,NULL::uuid,'customize',ARRAY[$4::uuid],'approve') WHERE $3::uuid IS NOT NULL`,
        ])
          await assert.rejects(
            runtime.query(sql, [tenantId, environmentId, owner, preparation]),
            /permission denied/u,
            'the runtime login called ' + sql,
          );
        await assert.rejects(
          runtime.query(
            `INSERT INTO platform.release_approvals(tenant_id,environment_id,approval_id,staff_own_approval)
             VALUES($1,$2,gen_random_uuid(),'{"reason":"sole-owner","approvers":1}')`,
            [tenantId, environmentId],
          ),
          /permission denied/u,
          'the runtime login inserted an approval row',
        );
      } finally {
        await runtime.end();
      }

      // 8. The press and an appointment at the same moment, both orders,
      // from two sessions. Press first: the appointment waits for it.
      const third = await person('active');
      const pressing = await pool.connect();
      const appointing = await pool.connect();
      const blocked = async (work: Promise<unknown>) =>
        Promise.race([
          work.then(() => 'finished'),
          new Promise((resolve) => setTimeout(() => resolve('waiting'), 1500)),
        ]);
      try {
        await pressing.query('BEGIN');
        assert.deepEqual(await targetAs(pressing, owner), offered);
        await appointing.query('BEGIN');
        const appointment = appointing.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [tenantId, third, owner, randomUUID()],
        );
        assert.equal(
          await blocked(appointment),
          'waiting',
          'an appointment did not wait for a press in flight',
        );
        await pressing.query('COMMIT');
        await appointment;
        await appointing.query('COMMIT');
        assert.equal(await targetAs(pool, owner), WAITS);
        // Appointment first (a removal, then an appointment in flight): the
        // press waits for it and then sees the new approver.
        await eligibility(third, false);
        await appointing.query('BEGIN');
        await appointing.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [tenantId, third, owner, randomUUID()],
        );
        await pressing.query('BEGIN');
        const late = targetAs(pressing, owner);
        assert.equal(
          await blocked(late),
          'waiting',
          'a press did not wait for an appointment in flight',
        );
        await appointing.query('COMMIT');
        assert.equal(
          await late,
          WAITS,
          'a press in flight missed the appointment',
        );
        await pressing.query('COMMIT');
      } finally {
        pressing.release();
        appointing.release();
      }

      // 9. Between the review and the press: the press is refused plainly.
      await eligibility(third, false);
      const reviewed = await f.identity.review(choice, handle);
      await eligibility(third, true);
      await assert.rejects(
        scoped(f.identity.pool, r, (client) =>
          client.query(
            `SELECT platform.staff_issue_decision($1,$2,$3,$4,NULL,'customize',$5,$6,clock_timestamp()+interval '5 minutes')`,
            [
              tenantId,
              environmentId,
              digest(handle),
              owner,
              [preparation],
              reviewed.digest,
            ],
          ),
        ),
        (error: Error & { detail?: string }) => refusal(error) === WAITS,
      );
      // After the press, before the verifier: terminally not applied, with
      // the reason, and the design keeps waiting for the other approver.
      await eligibility(third, false);
      const late = await press();
      await eligibility(third, true);
      assert.deepEqual(await verify(late), ['refused']);
      assert.deepEqual(
        await receipt(late),
        {
          refusal: 'not-applied',
          reason: 'decision waits for another approver',
        },
        'a press a second approver overtook was not refused for good',
      );
      assert.deepEqual(await approvals(), []);
      await eligibility(third, false);

      // 10. An owner who lost the seat after the press: not applied.
      const unseated = await press();
      await pool.query(
        'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1',
        [seat.rows[0]!.membership_id],
      );
      try {
        assert.deepEqual(await verify(unseated), ['refused']);
        assert.equal((await receipt(unseated))?.refusal, 'not-applied');
        assert.deepEqual(await approvals(), []);
      } finally {
        await pool.query(
          'UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE membership_id=$1',
          [seat.rows[0]!.membership_id],
        );
      }

      // 10b. Ruling 3 (owner question 2, safe default): a person who could
      // approve and is re-enrolling a lost passkey still counts; the owner is
      // told to wait or to remove them. A person invited and never enrolled
      // still does not count (step 2).
      const recovering = await person('pending');
      await eligibility(recovering, true);
      await pool.query(
        `INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,token_digest,kind,issuer_id,expires_at)
         VALUES($1,$2,$3,$4,'recover',$5,now()+interval '1 day')`,
        [tenantId, environmentId, recovering, randomBytes(32), owner],
      );
      const recoveryRefusal = await targetAs(pool, owner);
      assert.equal(
        recoveryRefusal,
        WAITS,
        'a person re-enrolling a lost passkey did not count as the second person',
      );
      const hint = await pool
        .query(
          `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)`,
          [tenantId, environmentId, owner, preparation],
        )
        .then(
          () => null,
          (error: Error & { hint?: string }) => error.hint ?? null,
        );
      assert.equal(
        hint,
        'Second person is re-enrolling a lost passkey and still counts as a person who can approve changes, so you cannot approve your own change. Wait until they have enrolled again and they can approve it, or remove them as an approver on Decisions.',
        'the refusal does not say to wait or remove the person in recovery',
      );
      // The owner removes them: alone again.
      await eligibility(recovering, false);
      assert.deepEqual(await targetAs(pool, owner), offered, 'removed');

      // Ruling 4 (owner question 1): no wait, but the own approval names
      // everyone who could approve and stopped counting in the last 30
      // days, with who did it and when, for each of the four ways.
      const departures = (client: pg.PoolClient | pg.Pool) =>
        client
          .query<{ item: { ownApproval?: { departures?: unknown } } | null }>(
            `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
            [tenantId, environmentId, owner, preparation],
          )
          .then(
            ({ rows }) =>
              (rows[0]!.item?.ownApproval?.departures ?? []) as {
                person: string;
                how: string;
                by: string;
                byName: string;
                at: string;
              }[],
          );
      const ownerName = (
        await pool.query<{ name: string }>(
          'SELECT display_name AS name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
          [tenantId, environmentId, owner],
        )
      ).rows[0]!.name;
      const named = (
        list: Awaited<ReturnType<typeof departures>>,
        principal: string,
      ) =>
        list
          .filter((row) => row.person === principal)
          .map((row) => [row.how, row.by, row.byName, /Z$/u.test(row.at)])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      // Removed as approver or as design reviewer: the eligibility event
      // whose id is the removal decision's proof.
      for (const [kind, how] of [
        ['approver', 'removed as approver'],
        ['reviewer', 'removed as design reviewer'],
      ] as const)
        assert.deepEqual(
          await rolledBack(async (client) => {
            // Triggers on (the eligibility event takes its policy version
            // from one); the removal's proof row is written past them.
            await client.query('SET LOCAL session_replication_role = origin');
            const gone = await person('active');
            await client.query(
              'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
              [tenantId, gone, owner, randomUUID()],
            );
            const removal = randomUUID();
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(
              `INSERT INTO platform.staff_decision_proofs
               SELECT (jsonb_populate_record(NULL::platform.staff_decision_proofs, to_jsonb(p) || $2::jsonb)).*
                 FROM platform.staff_decision_proofs p WHERE p.proof_id=$1`,
              [
                late,
                JSON.stringify({
                  proof_id: removal,
                  decision_kind: kind,
                  outcome: 'remove',
                  target_ids: [gone],
                }),
              ],
            );
            await client.query('SET LOCAL session_replication_role = origin');
            await client.query(
              'SELECT platform.set_release_approver_eligibility($1,$2,false,$3,$4)',
              [tenantId, gone, owner, removal],
            );
            return named(await departures(client), gone);
          }),
          [[how, owner, ownerName, true]],
          `the own approval does not name a person ${how}`,
        );
      // Deactivated, or sent to recovery and then removed: the sign-in audit.
      const audited = (
        event: 'deactivate' | 'recover',
        status: 'inactive' | 'pending',
      ) =>
        rolledBack(async (client) => {
          await client.query('SET LOCAL session_replication_role = origin');
          const gone = await person('active');
          await client.query(
            'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
            [tenantId, gone, owner, randomUUID()],
          );
          // Appointed two hours ago, the event an hour ago, removed now.
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            "UPDATE platform.release_approver_eligibility_events SET changed_at=changed_at-interval '2 hours' WHERE tenant_id=$1 AND principal_id=$2",
            [tenantId, gone],
          );
          await client.query('SET LOCAL session_replication_role = origin');
          await client.query(
            `INSERT INTO platform.staff_authentication_audit(tenant_id,environment_id,event_type,actor_id,subject_id,method,assurance,reason,occurred_at)
             VALUES($1,$2,$3,$4,$5,'webauthn','user-verified-passkey','left',now()-interval '1 hour')`,
            [tenantId, environmentId, event, owner, gone],
          );
          await client.query(
            'UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
            [tenantId, environmentId, gone, status],
          );
          if (event === 'recover')
            await client.query(
              'SELECT platform.set_release_approver_eligibility($1,$2,false,$3,$4)',
              [tenantId, gone, owner, randomUUID()],
            );
          return named(await departures(client), gone);
        });
      assert.deepEqual(
        await audited('deactivate', 'inactive'),
        [['deactivated', owner, ownerName, true]],
        'the own approval does not name a deactivated approver',
      );
      assert.deepEqual(
        await audited('recover', 'pending'),
        [
          ['approver eligibility removed', owner, ownerName, true],
          ['sent to recovery', owner, ownerName, true],
        ],
        'the own approval does not name an approver sent to recovery',
      );
      // Older than 30 days: no longer named.
      assert.deepEqual(
        await rolledBack(async (client) => {
          await client.query(
            "UPDATE platform.release_approver_eligibility_events SET changed_at=changed_at-interval '31 days' WHERE tenant_id=$1 AND principal_id=$2",
            [tenantId, recovering],
          );
          return named(await departures(client), recovering);
        }),
        [],
      );

      // 11. Two presses while alone: the first records the approval, for
      // ever, with its reason; the second and a replay record nothing more.
      const presses = [await press(), await press()];
      const results = await runDecisionVerifier(verifier, r);
      const status = (proof: string) =>
        results
          .filter((row) => 'proof' in row && row.proof === proof)
          .map((row) => row.status)
          .join();
      // Whichever the verifier takes first records; the other finds nothing.
      const first = presses.find((proof) => status(proof) === 'recorded')!;
      const twice = presses.find((proof) => proof !== first)!;
      assert.ok(first, 'neither press was recorded');
      assert.equal(status(twice), 'refused');
      assert.equal((await receipt(twice))?.refusal, 'not-applied');
      const signed = await pool.query<{
        own: { departures: { person: string; how: string }[] };
      }>(
        "SELECT terms#>'{targets,0,ownApproval}' AS own FROM platform.staff_decision_proofs WHERE proof_id=$1",
        [first],
      );
      const signedDepartures = signed.rows[0]!.own.departures;
      assert.deepEqual(
        signed.rows[0]!.own,
        { ...offered, departures: signedDepartures },
        'the signed reason',
      );
      // The people removed earlier in this test are named on the record.
      assert.deepEqual(
        [second, third, recovering].map((principal) =>
          signedDepartures.some(
            (row) =>
              row.person === principal &&
              row.how === 'approver eligibility removed',
          ),
        ),
        [true, true, true],
        'the signed own approval does not name the removed approvers',
      );
      const recorded = await approvals();
      assert.deepEqual(
        recorded,
        [
          {
            approver: owner,
            own: {
              reason: 'sole-owner',
              approvers: 1,
              draftedBy: 'author',
              departures: signedDepartures,
              author: owner,
              proof: first,
            },
            proof: first,
          },
        ],
        'the release history does not record the own approval and its reason',
      );
      assert.deepEqual(await verify(first), [], 'a replayed proof');
      assert.equal(
        await replay(verifier, r, first),
        'receipt',
        'a replayed proof was applied again',
      );
      assert.equal((await approvals()).length, 1, 'a replay approved twice');

      // 12. The trigger that writes the record is the last line, in the
      // transaction of the approval itself: a copy of the recorded approval
      // (the trigger alone firing) is stored while the owner is still alone,
      // refused under a proof whose terms carry no own approval, and refused
      // once another person could approve (the recheck).
      const forge = (prepare: (client: pg.PoolClient) => Promise<unknown>) =>
        rolledBack(async (client) => {
          await client.query(
            'ALTER TABLE platform.release_approvals ENABLE ALWAYS TRIGGER zzz_staff_own_approval',
          );
          await prepare(client);
          return client
            .query<{ own: unknown }>(
              `INSERT INTO platform.release_approvals
               SELECT (jsonb_populate_record(NULL::platform.release_approvals, to_jsonb(a) || $2::jsonb)).*
                 FROM platform.release_approvals a WHERE a.staff_proof_id=$1
               RETURNING staff_own_approval AS own`,
              [
                first,
                JSON.stringify({
                  approval_id: randomUUID(),
                  activation_attempt_id: randomUUID(),
                  staff_proof_id: twice,
                  staff_review_target: null,
                  staff_own_approval: null,
                }),
              ],
            )
            .then(
              ({ rows }) =>
                (rows[0]?.own as { proof?: string } | null)?.proof === twice
                  ? 'stored'
                  : 'stored without its record',
              (error: Error) => error.message,
            );
        });
      assert.equal(await forge(async () => undefined), 'stored');
      assert.equal(
        await forge((client) =>
          client.query(
            `UPDATE platform.staff_decision_proofs SET terms=jsonb_set(terms,'{targets,0}',(terms#>'{targets,0}')-'ownApproval')
              WHERE proof_id=$1`,
            [twice],
          ),
        ),
        'decision requires a separate approver',
        'an own approval stored without a proof that allowed it',
      );
      assert.equal(
        await forge((client) =>
          client.query(
            `UPDATE platform.staff_accounts SET status='active' WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
            [tenantId, environmentId, invited],
          ),
        ),
        'decision requires a separate approver',
        'the approval row did not recheck the sole owner',
      );
    },
    { drafts: true, blank: true },
  );
});

/** A direct verifier replay of one proof: only its receipt comes back. */
async function replay(
  verifier: pg.Pool,
  r: StaffRealm,
  proof: string,
): Promise<'receipt' | 'applied'> {
  const client = await verifier.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
      [r.tenantId, r.environmentId],
    );
    const { rows } = await client.query<{ facts: { receipt?: unknown } }>(
      `SELECT platform.staff_apply_decision($1,$2,NULL,'customize',$3,gen_random_uuid()) AS facts`,
      [r.tenantId, r.environmentId, proof],
    );
    await client.query('ROLLBACK');
    return 'receipt' in rows[0]!.facts ? 'receipt' : 'applied';
  } finally {
    client.release();
  }
}

test('a blank company with one person: draft, send, review and approve alone on the served pages, and the worker makes it live', async () => {
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = r;
      const worker = startStaffWorkerProcess(f);
      const browser = await launchStaffBrowser(f);
      review.onClose(() => browser.close());
      const { context, page } = await ownerPageFor(browser, f);
      const cookie = (await context.cookies(r.erpOrigin)).find(
        (entry) => entry.name === '__Host-erp-session',
      );
      assert.ok(cookie?.value);
      f.locationId = await createLocation(f, cookie.value);
      const session = await planningSessionFor(f, cookie.value);
      const owner = session.actor.principalId;
      assert.equal(
        (
          await pool.query(
            "SELECT FROM platform.staff_accounts WHERE tenant_id=$1 AND environment_id=$2 AND status IN ('active','pending')",
            [tenantId, environmentId],
          )
        ).rowCount,
        1,
        'the company has one person',
      );
      await staffStartBooks(
        f,
        session.handle,
        owner,
        f.company,
        '2026-01-01',
        [{ code: '1300', kind: 'inventory_asset', label: 'Inventory' }],
        'form',
      );
      const before = await session.active();
      const { preparation } = await sendDesign(f, session, 'Orders');

      // While it waits, the author is told they can approve it themself.
      const waiting = await session.visit(session.builder);
      assert.match(
        waiting.html,
        /you can approve this yourself/u,
        'the waiting line still says nobody else can approve',
      );

      // The owner finds their own change on Decisions, reviews the exact
      // prepared content and approves it with a fresh passkey proof.
      const choices = await pending(page, r.identityOrigin);
      const index = choices
        .filter((row) => row.kind === 'customize')
        .findIndex((row) => row.target === preparation);
      assert.ok(index >= 0, 'the sole owner cannot find their own change');
      await page
        .getByRole('button', { name: /^customize ·/u })
        .nth(index)
        .click();
      await page.getByRole('button', { name: 'Review terms' }).click();
      const note = page.locator('#terms [data-own-approval]');
      await note.waitFor();
      assert.equal(
        (await note.textContent())?.trim(),
        SENTENCE,
        'the review does not say it is their own change',
      );
      assert.equal(
        await note
          .getByRole('link', { name: 'name a reviewer' })
          .getAttribute('href'),
        '/staff',
      );
      assert.equal(
        (
          await page.locator('#terms [data-own-approval-help]').textContent()
        )?.trim(),
        'Invite the person on Staff first, then name them a reviewer here on Decisions.',
        'the review does not say where naming a reviewer starts',
      );
      await page
        .locator('#terms')
        .getByText('Proposed changes', { exact: true })
        .waitFor();
      await page.getByRole('button', { name: 'Approve my own change' }).click();
      const confirmed = page.getByText(/Confirmed\. Decision reference /u);
      await confirmed.waitFor();
      const proof = (await confirmed.textContent())!
        .split('Decision reference ')[1]!
        .trim();

      // The deployed worker records it and makes it live; nobody calls a
      // publishing service.
      const live = async () =>
        (await session.active()).release !== before.release;
      await worker.until(live, 'the own approval did not go live');
      const recorded = await pool.query<{ own: Record<string, unknown> }>(
        `SELECT staff_own_approval AS own FROM platform.release_approvals
          WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
        [tenantId, environmentId, preparation],
      );
      assert.deepEqual(recorded.rows, [
        {
          own: {
            reason: 'sole-owner',
            approvers: 1,
            draftedBy: 'author',
            departures: [],
            author: owner,
            proof,
          },
        },
      ]);

      // The author's request history says so, for ever.
      const history = await session.visit(session.builder);
      assert.equal(history.status, 200);
      assert.match(
        history.html,
        /Approved by you, its author: you were the owner and the only person who could approve changes, so nobody else checked it\./u,
        'the history does not say it was their own approval',
      );
      // Ruling 5: the drafting screens, which everybody who may open
      // Customize sees (here the Customize overview is the Builder), name the
      // change approved by its own author.
      assert.match(
        history.html,
        /data-own-approvals><h2>Changes approved by their own author<\/h2><ul><li data-own-approval><strong>[^<]+<\/strong>: approved by its own author, the sole owner, on \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC; nobody else checked it<\/li>/u,
        'the Customize history does not say the change was self-approved',
      );
    },
    { drafts: true, blank: true },
  );
});
