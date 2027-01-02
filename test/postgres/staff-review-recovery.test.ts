// postgres-suite: postgres-172 (estimate 455 s)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import {
  openStaffPublisher,
  readStaffRelease,
} from '../../apps/api/src/staff-publisher.js';
import {
  CustomizationServiceRefusal,
  type DraftOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  cleanupReports,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { verificationRowsFault } from '../../packages/postgres-provider/src/release-verification-service.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const roleRead = ns + 'permission.inventory_transaction_read';
const AUTHOR = [
  'northstar.runtime:permission.customize_author',
  'northstar.runtime:customization.application',
] as const;

// STAFF-APPROVAL-MERGE-1: the recovery and trust fixes of the STAFF-DRAFTS-1
// review on the merged tree (pilot mode, real logins, the production drafting
// service on the runtime login, the staff worker's request step):
//  B1  a worker process killed mid-preparation is recovered by later passes;
//  B2  an admission the runtime login forges while the worker stages is never
//      trusted, and the worker's own admission after a cut is accepted;
//  N6  the inserting function checks the request's author itself;
//  N7  a lapsed review is sent again on the same base without a redraft;
//  M1  well-formed evidence the worker did not produce (its witness differs)
//      is refused;
//  M2  a request no worker picks up reads as such after 15 minutes, stops
//      counting against the limits, and can be withdrawn;
//  M3  a refusal no closed code names spends attempts and is refused with
//      its own code, not shown as lapsed;
//  FORCE RLS: the definer functions owned by a non-superuser installer.
test('the staff worker recovers a killed pass, never trusts a forged admission, and lets a lapsed review be sent again', async () => {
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
      const owner = await enter(await ownerSession(f));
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
      // Each storage step adds its field to its own record type: an expired
      // generation's inert column stays in its table until a lineage reset.
      const field = (label: string, entity = 'entity.location'): unknown => ({
        kind: 'addField',
        entity: ns + entity,
        field: { type: 'text', label },
        screens: 'record',
      });
      const drafted = async (
        change: unknown,
      ): Promise<Extract<DraftOutcome, { status: 'drafted' }>> => {
        const outcome = await review.drafting.draftStaffPreview(
          change,
          owner,
          await base(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      const request = async (patch: string) =>
        review.drafting.requestStaffReview(patch, owner, await base());
      const requests = async (patch: string) =>
        (
          await pool.query<{
            request_id: string;
            status: string;
            refusal_code: string | null;
            attempts: number;
            generation_id: string | null;
            generation_released: boolean;
            candidate_admitted: boolean;
          }>(
            `SELECT request_id, status, refusal_code, attempts, generation_id,
                    generation_released, candidate_admitted
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at, request_id`,
            [patch],
          )
        ).rows;
      const preparations = async (patch: string) =>
        (
          await pool.query<{ preparation_id: string }>(
            `SELECT p.preparation_id FROM platform.release_activation_preparations p
               JOIN platform.customization_patches k
                 ON (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
              WHERE k.patch_id=$1 AND p.reviewed_diff IS NOT NULL ORDER BY p.created_at`,
            [patch],
          )
        ).rows.map((row) => row.preparation_id);
      const offered = async (preparation: string) =>
        (
          await pool.query<{ terms: unknown }>(
            `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
            [tenantId, environmentId, preparation],
          )
        ).rows[0]?.terms ?? null;
      const generation = async (id: string) =>
        (
          await pool.query<{ state: string }>(
            'SELECT state FROM north_star_internal.module_storage_generations WHERE generation_id=$1',
            [id],
          )
        ).rows[0]?.state;
      const pass = async () =>
        (await review.prepareRequested()).map((outcome) =>
          outcome.status === 'REFUSED' ? outcome.code : outcome.status,
        );
      const releaseFiles = await readStaffRelease(
        'apps/web/release/app.authored.json',
        'apps/web/release/app.compiled',
      );
      const seamed = async (
        seams: Parameters<typeof openStaffPublisher>[4] extends infer O
          ? O extends { seams?: infer S }
            ? S
            : never
          : never,
      ) => {
        const opened = await openStaffPublisher(
          review.databaseUrl('postgres'),
          realm,
          review.verifier,
          releaseFiles,
          { seams },
        );
        try {
          return (await opened.publisher.prepareRequestedReviews()).map(
            (outcome) =>
              outcome.status === 'REFUSED' ? outcome.code : outcome.status,
          );
        } finally {
          await opened.close();
        }
      };

      // 1. A prepared review: its evidence is the template a forger copies.
      const template = await drafted(role('recovery-template'));
      await request(template.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'the worker did not verify the candidate itself, so the inserting function found no witness for its evidence',
      );
      const [templatePrep] = await preparations(template.patchId);
      assert.ok(templatePrep);

      // 2. Review B1: a real worker process is killed after it staged storage
      // for a request and before it inserted the review. The row stays
      // PREPARING with that generation; once the claim lapses (5 minutes),
      // the next pass gives it back but does not claim it while the storage
      // is staged, and the pass after retires the storage and prepares it.
      const killed = await drafted(field('Killed dock note'));
      await request(killed.patchId);
      const child = spawn(
        process.execPath,
        [
          '--import',
          'tsx',
          'test/helpers/staff-review-worker-child.ts',
          review.databaseUrl('postgres'),
          review.databaseUrl('north_star_activation_verifier'),
          JSON.stringify(realm),
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let output = '';
      let errors = '';
      child.stderr.on('data', (chunk: Buffer) => {
        errors += chunk.toString();
      });
      const exited = new Promise<NodeJS.Signals | number | null>((resolve) =>
        child.once('exit', (code, signal) => resolve(signal ?? code)),
      );
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('the worker never staged: ' + errors)),
          240_000,
        );
        child.stdout.on('data', (chunk: Buffer) => {
          output += chunk.toString();
          if (output.includes('STAGED\n')) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.once('exit', () => {
          clearTimeout(timer);
          void requests(killed.patchId).then((rows) =>
            reject(
              new Error(
                'the worker exited before staging: ' +
                  output +
                  errors +
                  JSON.stringify(rows),
              ),
            ),
          );
        });
      });
      child.kill('SIGKILL');
      assert.equal(await exited, 'SIGKILL');
      const [cut] = await requests(killed.patchId);
      assert.equal(cut?.status, 'PREPARING');
      assert.ok(
        cut?.generation_id,
        'no generation was recorded before staging',
      );
      assert.equal(await generation(cut.generation_id), 'PREPARED');
      await pool.query(
        `UPDATE platform.staff_customize_review_requests SET claimed_at=claimed_at - interval '6 minutes'
          WHERE request_id=$1`,
        [cut.request_id],
      );
      assert.deepEqual(
        await pass(),
        [],
        'a returned claim was claimed again while its own storage was staged',
      );
      assert.equal((await requests(killed.patchId))[0]?.status, 'REQUESTED');
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'a request whose worker was killed was not recovered',
      );
      assert.equal(
        await generation(cut.generation_id),
        'EXPIRED',
        'the killed pass left its storage staged',
      );
      const [killedPrep] = await preparations(killed.patchId);
      assert.ok(killedPrep && (await offered(killedPrep)));

      // The recovered field goes live (another person approves it), so the
      // next storage change starts from a catalog that accounts for it.
      await review.approve(killedPrep as never, owner.principalId);
      assert.ok(
        (await review.activations()).some(
          (outcome) => outcome.status === 'SWAPPED_VERIFIED',
        ),
        'the recovered field did not go live',
      );

      // 3. Review B2, scenario A: the runtime login forges verification
      // evidence and an admission for the candidate while the worker stages
      // its storage (after any check made before staging). The worker
      // verifies the candidate itself and refuses it.
      const forged = await drafted(field('Forged item note', 'entity.item'));
      await request(forged.patchId);
      const forge = async () => {
        const runtime = await review.runtime.connect();
        try {
          await runtime.query('BEGIN');
          await runtime.query(
            `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true)`,
            [tenantId, environmentId, owner.principalId],
          );
          await runtime.query(
            `INSERT INTO platform.release_verification_evidence
             SELECT (jsonb_populate_record(v, jsonb_build_object('verification_evidence_id',r.verification_evidence_id,
               'release_root',r.content_hash,'created_by',$3::uuid,
               'executed_environment_id',r.environment_id,'executed_evidence_id',r.verification_evidence_id))).*
               FROM platform.release_verification_evidence v
               JOIN platform.tenant_releases r ON r.release_id=$2
              WHERE v.verification_evidence_id=(SELECT verification_evidence_id FROM platform.release_activation_preparations
                WHERE preparation_id=$1)`,
            [templatePrep, forged.releaseId, owner.principalId],
          );
          await runtime.query(
            `INSERT INTO platform.tenant_release_admissions(tenant_id,environment_id,release_id,verification_evidence_id,admitted_by)
             SELECT tenant_id,environment_id,release_id,verification_evidence_id,$2 FROM platform.tenant_releases WHERE release_id=$1`,
            [forged.releaseId, owner.principalId],
          );
          await runtime.query('COMMIT');
        } finally {
          runtime.release();
        }
      };
      let forgedDuringStaging = false;
      assert.deepEqual(
        await seamed({
          afterReviewStorageStaged: async () => {
            await forge();
            forgedDuringStaging = true;
          },
        }),
        ['NOT_REPRODUCIBLE'],
        'the worker trusted an admission the runtime login forged while it staged storage',
      );
      assert.ok(forgedDuringStaging, 'the forgery did not run during staging');
      assert.deepEqual(await preparations(forged.patchId), []);
      const [forgedRow] = await requests(forged.patchId);
      assert.deepEqual(
        [forgedRow?.status, forgedRow?.refusal_code],
        ['REFUSED', 'NOT_REPRODUCIBLE'],
      );
      // Its storage is retired by the next pass (nothing else to claim).
      assert.deepEqual(await pass(), []);
      assert.equal(await generation(forgedRow!.generation_id!), 'EXPIRED');

      // 4. Review B2, scenario B: the worker verifies and admits a candidate,
      // then is cut before it records that it did. The next pass verifies it
      // again, finds its own evidence reproduced, and prepares the review.
      const resumed = await drafted(role('recovery-resumed'));
      await request(resumed.patchId);
      assert.deepEqual(
        await seamed({
          afterReviewCandidateAdmitted: async () => {
            throw new Error('cut after admission');
          },
        }),
        ['RETRY'],
      );
      const [unflagged] = await requests(resumed.patchId);
      assert.equal(unflagged?.candidate_admitted, false);
      assert.equal(
        (
          await pool.query(
            'SELECT 1 FROM platform.tenant_release_admissions WHERE release_id=$1',
            [resumed.releaseId],
          )
        ).rowCount,
        1,
        'the cut pass did not admit the candidate',
      );
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'the worker refused its own admission after a cut',
      );

      // 4b. STAFF-APPROVAL-MERGE-1 review M1: evidence that is well formed
      // (a real verification run produced it, so its header, rows and digest
      // agree) but that is not what the worker recorded in its witness is
      // refused. A compromised ERP holds the candidate and the digest
      // function, so well-formed evidence is what it would write; here the
      // installer changes the witness after the worker's own run instead.
      const foreign = await drafted(role('recovery-foreign'));
      await request(foreign.patchId);
      assert.deepEqual(
        await seamed({
          afterReviewCandidateAdmitted: async () => {
            throw new Error('cut after admission');
          },
        }),
        ['RETRY'],
      );
      const changedWitness = await pool.query(
        `UPDATE platform.staff_worker_evidence_witness
            SET result_set_digest=encode(sha256(convert_to(result_set_digest,'UTF8')),'hex')
          WHERE release_id=$1`,
        [foreign.releaseId],
      );
      assert.equal(changedWitness.rowCount, 1, 'the worker wrote no witness');
      assert.deepEqual(
        await pass(),
        ['NOT_REPRODUCIBLE'],
        'the worker accepted well-formed evidence it did not produce',
      );
      assert.deepEqual(await preparations(foreign.patchId), []);

      // 4c. Review M3: a refusal no closed code names is not a waiting
      // condition. It spends one of the three attempts each pass and is then
      // refused, shown with its own code (it used to wait without spending
      // attempts and read "Lapsed" after 15 minutes).
      const unnamed = await drafted(role('recovery-unnamed'));
      await request(unnamed.patchId);
      const refusing = {
        afterReviewCandidateAdmitted: async () => {
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
            'refused in the test',
          );
        },
      };
      assert.deepEqual(await seamed(refusing), ['RETRY']);
      assert.deepEqual(await seamed(refusing), ['RETRY']);
      assert.deepEqual(
        await seamed(refusing),
        ['INTERNAL'],
        'an unclassified refusal waited instead of spending its attempts',
      );
      const unnamedStatus = await review.drafting.staffReviewRequestStatus(
        unnamed.patchId,
        owner,
      );
      assert.deepEqual(
        [
          unnamedStatus?.status,
          unnamedStatus?.refusalCode,
          unnamedStatus?.refusalDetail,
        ],
        ['REFUSED', 'INTERNAL', 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED'],
      );

      // 5. Review N6: the inserting function checks the author itself. A
      // request row for another Customize author, written behind the
      // request function's back, naming the owner's patch, is refused.
      const other = randomUUID();
      await pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Other author','attended','active')",
        [tenantId, environmentId, other, randomBytes(32)],
      );
      const roleId = randomUUID();
      await pool.query(
        'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
        [tenantId, environmentId, roleId, 'recovery-author-' + roleId],
      );
      for (const grant of [AUTHOR, [roleRead, ns + 'resource.none']])
        await pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           VALUES($1,$2,$3,$4,$5)`,
          [tenantId, environmentId, roleId, ...grant],
        );
      await pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         VALUES($1,$2,$3,gen_random_uuid(),$4)`,
        [tenantId, environmentId, roleId, other],
      );
      const otherHandle = await sessionFor(f, other);
      const smuggled = await drafted(role('recovery-smuggled'));
      const live = await base();
      await pool.query(
        `INSERT INTO platform.staff_customize_review_requests(tenant_id,environment_id,patch_id,principal_id,session_family_id,
           expected_pointer_id,expected_release_id,expected_fence,candidate_release_id)
         SELECT $1,$2,$3,$4,s.family_id,$5,$6,$7,$8 FROM platform.staff_sessions s WHERE s.application_digest=$9`,
        [
          tenantId,
          environmentId,
          smuggled.patchId,
          other,
          live.pointerId,
          live.releaseId,
          live.fence,
          smuggled.releaseId,
          digest(otherHandle),
        ],
      );
      assert.deepEqual(
        await pass(),
        ['STALE'],
        'a review was prepared for a person who did not author the change',
      );
      assert.deepEqual(await preparations(smuggled.patchId), []);

      // 6. Review N7 and STEP 4: a prepared review that nobody decided within
      // its window lapses; its author sends it again on the same base
      // without redrafting. The lapsed review leaves Decisions; the new one
      // is offered instead.
      const [resumedPrep] = await preparations(resumed.patchId);
      assert.ok(resumedPrep && (await offered(resumedPrep)));
      await pool.query(
        `UPDATE platform.staff_customize_review_requests SET updated_at=updated_at - interval '24 hours'
          WHERE patch_id=$1`,
        [resumed.patchId],
      );
      assert.equal(
        (await review.drafting.staffReviewRequestStatus(resumed.patchId, owner))
          ?.status,
        'EXPIRED',
      );
      assert.equal(
        await offered(resumedPrep),
        null,
        'a lapsed review stayed on Decisions',
      );
      const again = await request(resumed.patchId);
      assert.equal(again.status, 'requested');
      assert.deepEqual(await pass(), ['PREPARED']);
      const resent = (await preparations(resumed.patchId)).filter(
        (id) => id !== resumedPrep,
      );
      assert.equal(resent.length, 1, 'the re-sent review was not prepared');
      assert.ok(await offered(resent[0]!), 'the re-sent review is not offered');
      assert.equal(
        (await review.drafting.staffReviewRequestStatus(resumed.patchId, owner))
          ?.status,
        'PREPARED',
      );
      // An offered review is not sent twice.
      assert.equal((await request(resumed.patchId)).requestId, again.requestId);
      // STEP 4: the drafting screens' status line, the author's own
      // requests in plain words (newest first, at most five).
      const lines = new Map(
        ((await review.drafting.staffReviewRequestLines(owner)) ?? []).map(
          (line) => [line.patchId, line],
        ),
      );
      assert.equal(lines.get(resumed.patchId)?.status, 'PREPARED');
      assert.match(
        lines.get(resumed.patchId)!.sentence,
        /^Ready for a reviewer/u,
      );
      assert.equal(
        lines.get(resumed.patchId)!.label,
        'Staff role recovery resumed',
      );
      // OWNER-JOURNEYS-5 (merged in BATCH-250B): an approved request whose
      // activation verified reads LIVE; the recovered field went live above.
      assert.equal(lines.get(killed.patchId)?.status, 'LIVE');
      assert.equal(
        lines.get(killed.patchId)!.sentence,
        'Live: approved and made live by the staff worker.',
      );
      assert.equal(
        lines.get(killed.patchId)!.label,
        'New field Killed dock note',
      );
      assert.equal(lines.get(forged.patchId)?.status, 'REFUSED');
      assert.match(
        lines.get(forged.patchId)!.sentence,
        /^Refused: the staff worker could not rebuild and verify it exactly as saved\. Open the change again and choose Send for review to send it again on the same base, without redrafting it\.$/u,
      );
      assert.ok(lines.size <= 5);
      // A refused request (the forged one, above) reads why.
      const forgedLine = (
        await review.drafting.staffReviewRequestStatus(forged.patchId, owner)
      )?.refusalCode;
      assert.equal(forgedLine, 'NOT_REPRODUCIBLE');

      // 6a. PUBLISH-CLEAN-1: cut between the proof in the trial place and the
      // company's own. The next pass takes the one that is there, for its witness
      // holds that digest, and runs no scenario again. Where the witness holds
      // another, nobody of the worker made it, and the candidate is refused.
      const betweenProofs = async (key: string) => {
        const change = await drafted(role(key));
        await request(change.patchId);
        assert.deepEqual(
          await verificationRowsFault.run(
            () => {
              throw new Error('cut between the two proofs');
            },
            () => pass(),
          ),
          ['RETRY'],
        );
        const proofs = await pool.query<{ trial: boolean }>(
          `SELECT e.trial_of IS NOT NULL AS trial
             FROM platform.release_verification_evidence v
             JOIN platform.environments e ON (e.tenant_id, e.id) = (v.tenant_id, v.environment_id)
            WHERE v.release_root = (SELECT content_hash FROM platform.tenant_releases WHERE release_id=$1)`,
          [change.releaseId],
        );
        assert.deepEqual(
          proofs.rows,
          [{ trial: true }],
          'the cut did not leave the proof of the trial place alone',
        );
        return change;
      };
      const between = await betweenProofs('recovery-between');
      const checks: CleanupReport[] = [];
      assert.deepEqual(
        await cleanupReports.run(checks, () => pass()),
        ['PREPARED'],
        'the worker refused its own proof in the trial place',
      );
      assert.deepEqual(checks, [], 'the scenarios ran again');
      assert.equal((await preparations(between.patchId)).length, 1);
      // A person may have three changes waiting; this one makes room again.
      assert.equal(
        await review.drafting.withdrawStaffReview(between.patchId, owner),
        true,
      );
      const unproven = await betweenProofs('recovery-between-foreign');
      await pool.query(
        `UPDATE platform.staff_worker_evidence_witness
            SET result_set_digest=encode(sha256(convert_to(result_set_digest,'UTF8')),'hex')
          WHERE release_id=$1`,
        [unproven.releaseId],
      );
      assert.deepEqual(
        await pass(),
        ['NOT_REPRODUCIBLE'],
        'the worker took a proof in the trial place that it did not make',
      );
      assert.deepEqual(await preparations(unproven.patchId), []);

      // 6b. Review M2: with no staff worker running, requests are never
      // picked up. After 15 minutes the author reads that the staff worker
      // did not pick them up, they stop counting against the limit (three
      // open requests per author), and an undecided one can be withdrawn.
      const stalled = [
        await drafted(role('recovery-stalled-one')),
        await drafted(role('recovery-stalled-two')),
      ];
      for (const change of stalled) await request(change.patchId);
      await assert.rejects(
        async () => request((await drafted(role('recovery-over'))).patchId),
        /Withdraw one under Your review requests/u,
        'the author limit did not hold while the requests were young',
      );
      await pool.query(
        `UPDATE platform.staff_customize_review_requests SET requested_at=requested_at - interval '16 minutes'
          WHERE patch_id = ANY($1::uuid[])`,
        [stalled.map((change) => change.patchId)],
      );
      const unattended = await review.drafting.staffReviewRequestStatus(
        stalled[0]!.patchId,
        owner,
      );
      assert.equal(unattended?.status, 'UNATTENDED');
      const stalledLine = (
        (await review.drafting.staffReviewRequestLines(owner)) ?? []
      ).find((line) => line.patchId === stalled[0]!.patchId);
      assert.match(
        stalledLine?.sentence ?? '',
        /^Lapsed: the staff worker did not pick it up within 15 minutes, so it is probably not running\. It no longer counts against your limit\./u,
      );
      const later = await drafted(role('recovery-after-stall'));
      assert.equal(
        (
          await request(later.patchId).catch((error: Error) => ({
            status: error.message,
          }))
        ).status,
        'requested',
        'requests no worker picked up still counted against the limit',
      );
      assert.deepEqual(
        (await requests(stalled[0]!.patchId)).map((row) => row.status),
        ['EXPIRED'],
      );
      // The status line's Withdraw button (the screen posts to this).
      assert.equal(
        await review.drafting.withdrawStaffReview(later.patchId, owner),
        true,
      );
      assert.equal(
        (await review.drafting.staffReviewRequestStatus(later.patchId, owner))
          ?.status,
        'WITHDRAWN',
      );

      // 7. FORCE RLS probe (STAFF-DRAFTS-1 review check 6). Every schema,
      // table, view, sequence and function the installer created is handed to
      // a non-superuser installer without BYPASSRLS. The install fails closed:
      // a signed-in request is refused at the session check (0047's
      // staff_session_principal reads tables whose FORCE ROW LEVEL SECURITY
      // policies name the service logins, not the owner), before any review
      // function runs, and nothing is requested or prepared. Probed in this
      // lane: BYPASSRLS gets past sign-in, and the worker's candidate
      // verification then fails closed in module storage the materializer
      // owns. So the installer must be a superuser (docs/operations/staff-signin.md).
      const installer = 'north_star_installer_probe';
      await pool.query(
        `CREATE ROLE ${installer} NOSUPERUSER NOBYPASSRLS NOLOGIN`,
      );
      await pool.query(`DO $$ DECLARE o record; BEGIN
        FOR o IN SELECT n.nspname FROM pg_namespace n WHERE n.nspowner='postgres'::regrole
          AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname NOT IN ('information_schema','public') LOOP
          EXECUTE format('ALTER SCHEMA %I OWNER TO ${installer}', o.nspname); END LOOP;
        FOR o IN SELECT c.oid::regclass AS name, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE c.relowner='postgres'::regrole AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname<>'information_schema'
            AND c.relkind IN ('r','p','v','m','S')
            AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype IN ('a','i','e')) LOOP
          EXECUTE format('ALTER %s %s OWNER TO ${installer}',
            CASE o.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, o.name); END LOOP;
        FOR o IN SELECT p.oid::regprocedure AS name, p.prokind FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE p.proowner='postgres'::regrole AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname<>'information_schema'
            AND p.prokind IN ('f','p')
            AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e') LOOP
          EXECUTE format('ALTER %s %s OWNER TO ${installer}',
            CASE o.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, o.name); END LOOP; END $$`);
      const owned = await pool.query<{ superuser: boolean; bypass: boolean }>(
        `SELECT r.rolsuper AS superuser, r.rolbypassrls AS bypass FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
          WHERE p.oid='platform.staff_insert_review_preparation(uuid,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure`,
      );
      assert.deepEqual(owned.rows[0], { superuser: false, bypass: false });
      const before = (
        await pool.query<{ requests: number; preparations: number }>(
          `SELECT (SELECT count(*)::integer FROM platform.staff_customize_review_requests) AS requests,
                  (SELECT count(*)::integer FROM platform.release_activation_preparations) AS preparations`,
        )
      ).rows[0];
      await assert.rejects(
        drafted(role('recovery-installer-probe')),
        /staff session expired/u,
        'a non-superuser installer without BYPASSRLS did not fail closed at sign-in',
      );
      assert.deepEqual(await pass(), []);
      assert.deepEqual(
        (
          await pool.query<{ requests: number; preparations: number }>(
            `SELECT (SELECT count(*)::integer FROM platform.staff_customize_review_requests) AS requests,
                    (SELECT count(*)::integer FROM platform.release_activation_preparations) AS preparations`,
          )
        ).rows[0],
        before,
        'an uncovered installer let a request or a preparation through',
      );
    },
    { drafts: true },
  );
});
