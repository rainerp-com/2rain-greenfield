// postgres-suite: postgres-154 (estimate 231 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import {
  openStaffPublisher,
  readStaffRelease,
} from '../../apps/api/src/staff-publisher.js';
import { scopeIdentitiesFor } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  PostgresCustomizationService,
  type DraftOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const roleRead = ns + 'permission.inventory_transaction_read';
const AUTHOR = [
  'northstar.runtime:permission.customize_author',
  'northstar.runtime:customization.application',
] as const;

// STAFF-DRAFTS-1 (vertical A of STAFF-DRAFTS-DESIGN-1, review R1-R6). In
// pilot mode, with real database logins and the production drafting service
// on the runtime login: an author drafts, requests a review, and the staff
// worker prepares it through the verifier-only definer function. Each check
// below is one claim of the record.
test('signed-in authors request reviews on the runtime login and only the staff worker makes them visible to reviewers', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      let ownerHandle = await ownerSession(f);
      let owner = await enter(ownerHandle);
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const role = (key: string): unknown => ({
        kind: 'saveStaffRole',
        role: {
          roleKey: key,
          label: key.replace(/-/gu, ' '),
          applicationPermissions: [roleRead],
        },
      });
      const drafted = async (
        change: unknown,
        actor = owner,
      ): Promise<Extract<DraftOutcome, { status: 'drafted' }>> => {
        const outcome = await review.drafting.draftStaffPreview(
          change,
          actor,
          await base(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      const request = async (patch: string, actor = owner) =>
        review.drafting.requestStaffReview(patch, actor, await base());
      const requests = async (patch: string) =>
        (
          await pool.query<{
            status: string;
            refusal_code: string | null;
            attempts: number;
            generation_id: string | null;
            generation_released: boolean;
            preparation_id: string | null;
          }>(
            `SELECT status, refusal_code, attempts, generation_id, generation_released, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at`,
            [patch],
          )
        ).rows;
      const preparations = async (patch: string) =>
        (
          await pool.query<{ preparation_id: string; reviewed: boolean }>(
            `SELECT p.preparation_id, p.reviewed_diff IS NOT NULL AS reviewed
               FROM platform.release_activation_preparations p
               JOIN platform.customization_patches k
                 ON (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
              WHERE k.patch_id=$1`,
            [patch],
          )
        ).rows;
      const account = async (author: boolean) => {
        const principal = randomUUID();
        await pool.query(
          "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Second person','attended','active')",
          [tenantId, environmentId, principal, randomBytes(32)],
        );
        const roleId = randomUUID();
        await pool.query(
          `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
          [tenantId, environmentId, roleId, 'drafts-check-' + roleId],
        );
        for (const grant of author
          ? [AUTHOR, [roleRead, ns + 'resource.none']]
          : [[roleRead, ns + 'resource.none']])
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             VALUES($1,$2,$3,$4,$5)`,
            [tenantId, environmentId, roleId, ...grant],
          );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
           VALUES($1,$2,$3,gen_random_uuid(),$4)`,
          [tenantId, environmentId, roleId, principal],
        );
        return enter(await sessionFor(f, principal));
      };
      const ownerAuthor = (revoked: boolean) =>
        pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=${revoked ? 'clock_timestamp()' : 'NULL'}
             FROM platform.current_policy_roles r
            WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$3`,
          [tenantId, environmentId, AUTHOR[0]],
        );
      const pass = async () => review.prepareRequested();

      // 2. A composed role (no storage): draft, request, worker prepares.
      const other = await account(true);
      const reader = await account(false);
      const first = await drafted(role('drafts-first'));
      // review-request-author: another author cannot request it; no row.
      await assert.rejects(
        request(first.patchId, other),
        { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' },
        'another author requested a review of the owner’s change',
      );
      assert.deepEqual(
        await requests(first.patchId),
        [],
        'another author requested a review of the owner’s change',
      );
      const asked = await request(first.patchId);
      assert.equal(asked.status, 'requested');
      // review-request-once: the same request twice is one request.
      assert.equal(
        (await request(first.patchId)).requestId,
        asked.requestId,
        'a repeated request made a second request',
      );
      assert.equal((await requests(first.patchId)).length, 1);
      const waiting = await review.drafting.staffReviewRequestStatus(
        first.patchId,
        owner,
      );
      assert.equal(waiting?.status, 'REQUESTED');
      // Ruling 7: the sole author learns that nobody else can review yet.
      assert.equal(waiting?.reviewerAvailable, false);
      assert.deepEqual(await preparations(first.patchId), []);
      // APP-SIZE-1: a claim is renewed by its own token alone, by the worker's
      // login alone, and never past the 15 minutes of its request.
      const claimed = async () =>
        (
          await pool.query<{ claim_token: string }>(
            'SELECT claim_token FROM platform.staff_claim_review_requests($1,$2,1)',
            [tenantId, environmentId],
          )
        ).rows[0]!.claim_token;
      const renewed = async (token: string) =>
        (
          await pool.query<{ renewed: boolean }>(
            'SELECT platform.staff_renew_review_claim($1,$2,$3,$4) AS renewed',
            [tenantId, environmentId, asked.requestId, token],
          )
        ).rows[0]!.renewed;
      const minutesAgo = (column: 'claimed_at' | 'requested_at', n: number) =>
        pool.query(
          `UPDATE platform.staff_customize_review_requests
              SET ${column}=clock_timestamp()-make_interval(mins=>$2) WHERE request_id=$1`,
          [asked.requestId, n],
        );
      const lapsed = await claimed();
      await minutesAgo('claimed_at', 4);
      assert.equal(await renewed(lapsed), true);
      // Renewed just now, so nobody else is given it; six minutes on, somebody is.
      assert.equal(
        (
          await pool.query(
            'SELECT FROM platform.staff_claim_review_requests($1,$2,1)',
            [tenantId, environmentId],
          )
        ).rowCount,
        0,
        'a renewed claim was given to another worker',
      );
      await minutesAgo('claimed_at', 6);
      const taken = await claimed();
      await minutesAgo('claimed_at', 3);
      const hold = () =>
        pool.query(
          'SELECT * FROM platform.staff_customize_review_requests WHERE request_id=$1',
          [asked.requestId],
        );
      const before = (await hold()).rows;
      assert.equal(
        await renewed(lapsed),
        false,
        'a worker that lost its claim renewed another one’s',
      );
      assert.deepEqual((await hold()).rows, before);
      assert.equal(await renewed(taken), true);
      const { rows: age } = await pool.query<{ requested_at: Date }>(
        'SELECT requested_at FROM platform.staff_customize_review_requests WHERE request_id=$1',
        [asked.requestId],
      );
      await minutesAgo('requested_at', 16);
      assert.equal(
        await renewed(taken),
        false,
        'a renewal kept a request beyond its 15 minutes',
      );
      await pool.query(
        `UPDATE platform.staff_customize_review_requests
            SET requested_at=$2,status='REQUESTED',claim_token=NULL,attempts=0 WHERE request_id=$1`,
        [asked.requestId, age[0]!.requested_at],
      );
      const prepared = await pass();
      assert.deepEqual(
        prepared.map((outcome) => outcome.status),
        ['PREPARED'],
        'the worker did not verify the candidate itself, so the inserting function found no witness for its evidence',
      );
      const [firstPrep] = await preparations(first.patchId);
      assert.ok(firstPrep?.reviewed, 'the worker made no review');
      assert.equal(
        (await review.drafting.staffReviewRequestStatus(first.patchId, owner))
          ?.status,
        'PREPARED',
      );
      assert.deepEqual(
        await pass(),
        [],
        'a prepared request was claimed again',
      );
      // SOLE-OWNER-APPROVAL-1: alone, the seated owner is told they may
      // approve it themself, and the terms reader offers it as their own.
      assert.equal(
        (await review.drafting.staffReviewRequestStatus(first.patchId, owner))
          ?.selfApprovable,
        true,
      );
      assert.equal(
        (
          await pool.query<{ item: { ownApproval?: { reason: string } } }>(
            `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
            [
              tenantId,
              environmentId,
              owner.principalId,
              firstPrep.preparation_id,
            ],
          )
        ).rows[0]!.item.ownApproval?.reason,
        'sole-owner',
      );
      await anotherApprover(pool, { tenantId, environmentId });
      // The separate-approver rule binds a worker-inserted preparation: its
      // author cannot decide it (0092), another approver is offered it.
      await assert.rejects(
        pool.query(
          `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)`,
          [
            tenantId,
            environmentId,
            owner.principalId,
            firstPrep.preparation_id,
          ],
        ),
        /separate approver/u,
        'the author could decide their own worker-prepared review',
      );
      const patchOnPrep = await pool.query(
        'SELECT staff_review_patch_id FROM platform.release_activation_preparations WHERE preparation_id=$1',
        [firstPrep.preparation_id],
      );
      assert.equal(patchOnPrep.rows[0]?.staff_review_patch_id, first.patchId);

      // 3. Review R1, proven: the runtime login tries to put a copy of this
      // review in front of reviewers under a description it wrote, with no
      // patch id. If it could, Decisions would show the forged text.
      const runtime = await review.runtime.connect();
      let forged: string | undefined;
      try {
        await runtime.query('BEGIN');
        await runtime.query(
          `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`,
          [tenantId, environmentId, owner.principalId],
        );
        const receipt = randomUUID();
        const forgedPrep = randomUUID();
        await runtime.query(
          `INSERT INTO platform.transition_preparation_receipts
           SELECT (jsonb_populate_record(r, jsonb_build_object('receipt_id',$2::uuid))).* FROM platform.transition_preparation_receipts r
            WHERE receipt_id=(SELECT transition_preparation_receipt_id FROM platform.release_activation_preparations WHERE preparation_id=$1)`,
          [firstPrep.preparation_id, receipt],
        );
        await runtime.query(
          `INSERT INTO platform.release_activation_preparations
           SELECT (jsonb_populate_record(p, jsonb_build_object('preparation_id',$2::uuid,'transition_preparation_receipt_id',$3::uuid,
             'staff_review_patch_id',NULL,'reviewed_diff','Fixes a typo in the invoice footer.',
             'rendered_diff_evidence_digest','\\x'||encode(sha256(convert_to('northstar.customization-rendered-diff/v1','UTF8')
               ||'\\x00'::bytea||convert_to('Fixes a typo in the invoice footer.','UTF8')),'hex')))).*
             FROM platform.release_activation_preparations p WHERE preparation_id=$1`,
          [firstPrep.preparation_id, forgedPrep, receipt],
        );
        await runtime.query('COMMIT');
        forged = (
          await pool.query<{ terms: { diff?: string } | null }>(
            `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
            [tenantId, environmentId, forgedPrep],
          )
        ).rows[0]?.terms?.diff;
      } catch (error) {
        await runtime.query('ROLLBACK');
        assert.match(String(error), /permission denied/u);
      } finally {
        runtime.release();
      }
      assert.equal(
        forged,
        undefined,
        'the runtime login inserted a forged review; a reviewer would read: ' +
          forged,
      );
      // runtime-cannot-mark-request: the ERP cannot refuse, prepare or claim.
      await assert.rejects(
        review.runtime.query(
          'SELECT platform.staff_mark_review_request($1,$2,$3,$4,$5)',
          [tenantId, environmentId, asked.requestId, randomUUID(), 'STALE'],
        ),
        /permission denied/u,
      );

      // The logins (review R1, R4): runtime cannot write a preparation or
      // its receipt, cannot call the worker's functions, cannot read the
      // request table; it can call the four session-bound functions.
      const privileges = await pool.query<Record<string, boolean>>(
        `SELECT
           has_table_privilege('north_star_runtime','platform.release_activation_preparations','INSERT') AS runtime_prepares,
           has_table_privilege('north_star_runtime','platform.transition_preparation_receipts','INSERT') AS runtime_receipts,
           has_table_privilege('north_star_runtime','platform.staff_customize_review_requests','SELECT') AS runtime_reads_requests,
           has_function_privilege('north_star_runtime','platform.staff_insert_review_preparation(uuid,uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS runtime_inserts,
           has_function_privilege('north_star_runtime','platform.staff_mark_review_request(uuid,uuid,uuid,uuid,text,text)','EXECUTE') AS runtime_marks,
           has_function_privilege('north_star_runtime','platform.staff_claim_review_requests(uuid,uuid,integer)','EXECUTE') AS runtime_claims,
           has_function_privilege('north_star_runtime','platform.staff_renew_review_claim(uuid,uuid,uuid,uuid)','EXECUTE') AS runtime_renews,
           has_function_privilege('north_star_activation_verifier','platform.staff_renew_review_claim(uuid,uuid,uuid,uuid)','EXECUTE') AS verifier_renews,
           has_function_privilege('north_star_activation_verifier','platform.staff_insert_review_preparation(uuid,uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS verifier_inserts,
           has_function_privilege('north_star_runtime','platform.staff_request_customize_review(uuid,uuid,bytea,uuid,uuid,uuid,bigint)','EXECUTE') AS runtime_requests,
           has_function_privilege('north_star_identity','platform.staff_request_customize_review(uuid,uuid,bytea,uuid,uuid,uuid,bigint)','EXECUTE') AS identity_requests,
           has_table_privilege('north_star_runtime','platform.release_approvals','INSERT') AS runtime_approves`,
      );
      assert.deepEqual(
        privileges.rows[0],
        {
          runtime_prepares: false,
          runtime_receipts: false,
          runtime_reads_requests: false,
          runtime_inserts: false,
          runtime_marks: false,
          runtime_claims: false,
          runtime_renews: false,
          verifier_renews: true,
          verifier_inserts: true,
          runtime_requests: true,
          identity_requests: false,
          // The other callers of the two insert helpers (in-process approve,
          // upgrade and boot) also need this, so they never run in pilot.
          runtime_approves: false,
        },
        'a pilot login holds a review authority it must not',
      );

      // 4. Two authors, the same bytes: the second gets a clear refusal.
      const raced = await review.drafting.draftStaffPreview(
        role('drafts-first'),
        other,
        await base(),
      );
      assert.equal(
        raced.status,
        'refused',
        'a second author was handed the first author’s change',
      );
      assert.equal(
        raced.status === 'refused' && raced.code,
        'CUSTOMIZE_DRAFTED_BY_ANOTHER',
        'a second author was handed the first author’s change',
      );

      // 5. Review R3, at preparation time, in the inserting transaction.
      // review-request-grant-lost: the author loses Customize author.
      const lost = await drafted(role('drafts-lost'));
      await request(lost.patchId);
      await ownerAuthor(true);
      try {
        assert.deepEqual(
          (await pass()).map((outcome) => outcome.code),
          ['GRANT_LOST'],
          'a review was prepared for an author who lost the grant',
        );
      } finally {
        await ownerAuthor(false);
      }
      assert.deepEqual(await preparations(lost.patchId), []);
      // review-request-epoch-moved: removed and given back before the pass.
      const moved = await drafted(role('drafts-moved'));
      await request(moved.patchId);
      await ownerAuthor(true);
      await ownerAuthor(false);
      assert.deepEqual(
        (await pass()).map((outcome) => outcome.status),
        ['PREPARED'],
      );
      // Withdraw (review R7): the author withdraws an undecided review; it
      // leaves Decisions at once.
      const [movedPrep] = await preparations(moved.patchId);
      assert.ok(movedPrep);
      assert.equal(
        await review.drafting.withdrawStaffReview(moved.patchId, owner),
        true,
      );
      assert.equal(
        (
          await pool.query(
            `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
            [tenantId, environmentId, movedPrep.preparation_id],
          )
        ).rows[0]?.terms,
        null,
        'a withdrawn review stayed on Decisions',
      );
      assert.equal(
        await review.drafting.withdrawStaffReview(moved.patchId, other),
        false,
      );
      // review-request-account-suspended.
      const suspended = await drafted(role('drafts-suspended'));
      await request(suspended.patchId);
      await pool.query(
        "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
        [owner.principalId],
      );
      try {
        assert.deepEqual(
          (await pass()).map((outcome) => outcome.code),
          ['ACCOUNT_INACTIVE'],
        );
      } finally {
        await pool.query(
          "UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1",
          [owner.principalId],
        );
      }
      // review-request-expired: older than the fixed bound (15 minutes).
      const late = await drafted(role('drafts-late'));
      await request(late.patchId);
      await pool.query(
        `UPDATE platform.staff_customize_review_requests SET requested_at=requested_at - interval '16 minutes'
          WHERE patch_id=$1`,
        [late.patchId],
      );
      assert.deepEqual(await pass(), []);
      assert.equal((await requests(late.patchId))[0]?.status, 'EXPIRED');
      // Ruling 4: at most three open requests per author.
      const open = [await drafted(role('drafts-cap-a'))];
      open.push(await drafted(role('drafts-cap-b')));
      for (const each of open) await request(each.patchId);
      const overCap = await drafted(role('drafts-cap-c'));
      await assert.rejects(request(overCap.patchId), {
        code: 'CUSTOMIZE_REVIEW_LIMIT',
      });
      for (const each of open)
        await review.drafting.withdrawStaffReview(each.patchId, owner);
      // review-request-session-revoked (sign-out); idle expiry alone is not.
      const idle = await drafted(role('drafts-idle'));
      await request(idle.patchId);
      await pool.query(
        `UPDATE platform.staff_sessions SET authenticated_at=now() - interval '41 minutes',
                last_activity=now() - interval '40 minutes',
                absolute_deadline=now() - interval '41 minutes' + interval '12 hours'
          WHERE application_digest=$1`,
        [digest(ownerHandle)],
      );
      assert.deepEqual(
        (await pass()).map((outcome) => outcome.status),
        ['PREPARED'],
        'a session that only idled out cancelled its request',
      );
      ownerHandle = await ownerSession(f);
      owner = await enter(ownerHandle);
      assert.equal(
        await review.drafting.withdrawStaffReview(idle.patchId, owner),
        true,
      );
      const signedOut = await drafted(role('drafts-signed-out'));
      await request(signedOut.patchId);
      await pool.query(
        'UPDATE platform.staff_sessions SET revoked_at=now() WHERE application_digest=$1',
        [digest(ownerHandle)],
      );
      assert.deepEqual(
        (await pass()).map((outcome) => outcome.code),
        ['SESSION_ENDED'],
        'a signed-out session’s request was prepared',
      );
      ownerHandle = await ownerSession(f);
      owner = await enter(ownerHandle);

      // 6. Review P1: the holder count needs a Customize author session.
      assert.ok(
        await review.drafting.staffRoleHolderLosses(owner, 'drafts-first', []),
      );
      await assert.rejects(
        review.drafting.staffRoleHolderLosses(reader, 'drafts-first', []),
        { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' },
        'a person without Customize author read holder counts',
      );

      // 7. Ruling 6: an AI employee's context is not a staff session; it
      // cannot draft in pilot, and nothing is recorded.
      const aiEmployee = await new AuthenticatedRequestEntryAdapter(
        async () => ({ tenantId, environmentId, principalId: randomUUID() }),
      ).enter({});
      const patchesBefore = (
        await pool.query(
          'SELECT count(*)::int AS n FROM platform.customization_patches',
        )
      ).rows[0]!.n;
      // Its draft reaches the patch insert, which pilot refuses to runtime.
      const aiField = {
        kind: 'addField',
        entity: ns + 'entity.location',
        field: { type: 'text', label: 'AI employee note' },
        screens: 'record',
      };
      await assert.rejects(
        review.drafting.draftByAi(aiField, aiEmployee),
        /permission denied/u,
        'an AI employee drafted a change in pilot',
      );
      assert.equal(
        (
          await review.drafting.draftStaffPreview(
            role('drafts-by-ai-employee'),
            aiEmployee,
            await base(),
          )
        ).status,
        'refused',
      );
      assert.equal(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM platform.customization_patches',
          )
        ).rows[0]!.n,
        patchesBefore,
        'an AI employee recorded a change',
      );

      // 8. Review P1: the drafting-only service has no installer pool.
      const drafter = new PostgresCustomizationService(
        {
          draftingOnly: true,
          identities: scopeIdentitiesFor(tenantId, environmentId),
          runtimePool: review.runtime,
        },
        {
          acknowledgement: (await release()).acknowledgement,
          compiledApplication: (await release()).compiled,
          firstPartyAuthored: (await release()).authored,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        },
      );
      await assert.rejects(drafter.prepareRequestedReviews(review.verifier), {
        code: 'CUSTOMIZE_DRAFTING_ONLY',
      });

      // 9. Review R6: a candidate the runtime login registered itself is
      // refused (forged evidence and admission rows before the worker).
      const forgedEvidence = await drafted(role('drafts-forged-evidence'));
      await request(forgedEvidence.patchId);
      const forgedRows = await review.runtime.connect();
      try {
        await forgedRows.query('BEGIN');
        await forgedRows.query(
          `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`,
          [tenantId, environmentId, owner.principalId],
        );
        await forgedRows.query(
          `INSERT INTO platform.release_verification_evidence
           SELECT (jsonb_populate_record(v, jsonb_build_object('verification_evidence_id',r.verification_evidence_id,
             'release_root',r.content_hash,'created_by',$3::uuid,
             'executed_environment_id',r.environment_id,'executed_evidence_id',r.verification_evidence_id))).*
             FROM platform.release_verification_evidence v
             JOIN platform.tenant_releases r ON r.release_id=$2
            WHERE v.verification_evidence_id=(SELECT verification_evidence_id FROM platform.release_activation_preparations
              WHERE preparation_id=$1)`,
          [
            firstPrep.preparation_id,
            forgedEvidence.releaseId,
            owner.principalId,
          ],
        );
        await forgedRows.query(
          `INSERT INTO platform.tenant_release_admissions(tenant_id,environment_id,release_id,verification_evidence_id,admitted_by)
           SELECT tenant_id,environment_id,release_id,verification_evidence_id,$2 FROM platform.tenant_releases WHERE release_id=$1`,
          [forgedEvidence.releaseId, owner.principalId],
        );
        await forgedRows.query('COMMIT');
      } finally {
        forgedRows.release();
      }
      assert.deepEqual(
        (await pass()).map((outcome) => outcome.code),
        ['NOT_REPRODUCIBLE'],
        'the worker trusted a candidate the runtime login admitted',
      );
      // A refusal the worker decides itself is recorded, not left claimed.
      assert.deepEqual(
        (await requests(forgedEvidence.patchId)).map((row) => [
          row.status,
          row.refusal_code,
        ]),
        [['REFUSED', 'NOT_REPRODUCIBLE']],
      );

      // 10. Storage: an added field. A pass cut between staging storage and
      // inserting the review leaves an orphan; the next pass retires it and
      // prepares the request (review R5).
      const field = await drafted({
        kind: 'addField',
        entity: ns + 'entity.location',
        field: { type: 'text', label: 'Dock instructions' },
        screens: 'record',
      });
      await request(field.patchId);
      const releaseFiles = await release();
      const cut = await openStaffPublisher(
        review.databaseUrl('postgres'),
        realm,
        review.verifier,
        releaseFiles,
        {
          seams: {
            afterReviewStorageStaged: async () => {
              throw new Error('cut after storage');
            },
          },
        },
      );
      try {
        assert.deepEqual(
          (await cut.publisher.prepareRequestedReviews()).map(
            (outcome) => outcome.status,
          ),
          ['RETRY'],
        );
      } finally {
        await cut.close();
      }
      const [orphaned] = await requests(field.patchId);
      assert.ok(orphaned?.generation_id, 'no generation was recorded');
      assert.equal(orphaned.status, 'REQUESTED');
      assert.deepEqual(
        (await pass()).map((outcome) => outcome.status),
        ['PREPARED'],
        'the next pass did not recover from the cut',
      );
      const retired = await pool.query(
        'SELECT state FROM north_star_internal.module_storage_generations WHERE generation_id=$1',
        [orphaned.generation_id],
      );
      assert.equal(retired.rows[0]?.state, 'EXPIRED', 'the orphan was kept');
      // A held release lock makes the pass wait a bounded time, not hang.
      const lockHolder = await pool.connect();
      const held = await drafted(role('drafts-held-lock'));
      await request(held.patchId);
      const waitingPublisher = await openStaffPublisher(
        review.databaseUrl('postgres'),
        realm,
        review.verifier,
        releaseFiles,
        { seams: { releaseLockTimeoutMilliseconds: 300 } },
      );
      try {
        await lockHolder.query(
          'SELECT pg_advisory_lock(hashtextextended($1, 0))',
          [`northstar.release-scope:${tenantId}:${environmentId}`],
        );
        const started = Date.now();
        const outcomes =
          await waitingPublisher.publisher.prepareRequestedReviews();
        assert.deepEqual(
          outcomes.map((outcome) => outcome.status),
          ['RETRY'],
        );
        assert.ok(Date.now() - started < 20_000, 'the pass hung on the lock');
      } finally {
        await lockHolder.query(
          'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
          [`northstar.release-scope:${tenantId}:${environmentId}`],
        );
        lockHolder.release();
        await waitingPublisher.close();
      }

      // 11. End to end: another person approves the field on Decisions and
      // the worker makes it live (the composed role's end to end is
      // staff-published-assignment's, now on this same path).
      const [fieldPrep] = await preparations(field.patchId);
      assert.ok(fieldPrep);
      await review.approve(
        fieldPrep.preparation_id as never,
        owner.principalId,
      );
      const live = await review.activations();
      assert.ok(
        live.filter((outcome) => outcome.status === 'SWAPPED_VERIFIED')
          .length >= 1,
        JSON.stringify(live),
      );
      assert.equal(
        (await review.drafting.staffReviewRequestStatus(field.patchId, owner))
          ?.status,
        'APPROVED',
      );
    },
    { drafts: true },
  );
});

let files: Awaited<ReturnType<typeof readStaffRelease>> | undefined;
async function release() {
  files ??= await readStaffRelease(
    'apps/web/release/app.authored.json',
    'apps/web/release/app.compiled',
  );
  return files;
}
