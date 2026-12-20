// postgres-suite: postgres-168 (estimate 240 s)
// STORAGE-RETIRE-2 (review F2). On the real review path an approver's "No"
// is a review that lapses or is withdrawn: there is no decline outcome. The
// staff worker then expires the generation, but the preparation row stays,
// and a preparation with no approval was read as a live root for ever. The
// revised design was then refused. Reproduced here through the staff worker:
//  1. a choice field prepared for review (Open, On hold), then lapsed (past
//     its recorded expiry), then sent again as Open, Paused, is prepared and
//     goes live (measured before the fix: STORAGE_REFUSED, LIVE_SET_SHAPE_
//     CONFLICT, because the lapsed preparation was still a live root);
//  2. the same with a withdrawn review;
//  3. an approval and a lapse in two sessions: whichever commits first wins,
//     never both (an approval held open while the worker releases the lapsed
//     storage keeps it PREPARED; a release committed first makes the later
//     approval refused).
import assert from 'node:assert/strict';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import {
  staffReviewRequestSentence,
  type DraftOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
/** A choice field on an existing record type (the approver asks for other
 *  options; the author sends the same field again). */
const choiceField = (
  label: string,
  entity: string,
  options: readonly string[],
): unknown => ({
  kind: 'addField',
  entity: ns + entity,
  field: { type: 'choice', label, options },
  screens: 'record',
});
const textField = (label: string, entity: string): unknown => ({
  kind: 'addField',
  entity: ns + entity,
  field: { type: 'text', label },
  screens: 'record',
});

test('a choice field whose review lapsed or was withdrawn is sent again with other options and goes live', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const drafted = async (change: unknown) => {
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
      const pass = async () =>
        (await review.prepareRequested()).map((outcome) =>
          outcome.status === 'REFUSED' ? outcome.code : outcome.status,
        );
      const requestRow = async (patch: string) =>
        (
          await pool.query<{
            request_id: string;
            generation_id: string | null;
            preparation_id: string | null;
          }>(
            `SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`,
            [patch],
          )
        ).rows[0]!;
      const goesLive = async (patch: string) => {
        const row = await requestRow(patch);
        assert.ok(row.preparation_id, 'no review was prepared');
        await review.approve(row.preparation_id as never, owner.principalId);
        assert.deepEqual(
          (await review.activations()).map((outcome) => outcome.status),
          ['SWAPPED_VERIFIED'],
          'the revised design did not go live',
        );
      };
      const roots = async () =>
        (await pool.query<{ release_id: string }>(
          `SELECT set_config('north_star.tenant_id', $1, false),
                    set_config('north_star.environment_id', $2, false)`,
          [tenantId, environmentId],
        ),
        await pool.query<{ release_id: string }>(
          `SELECT release_id::text FROM north_star_internal.module_storage_read_kernel_live_roots($1,$2)`,
          [tenantId, environmentId],
        )).rows.map((row) => row.release_id);
      /** The review window and the generation's own recorded expiry pass. */
      const lapse = async (patch: string) => {
        const row = await requestRow(patch);
        await pool.query(
          `UPDATE platform.staff_customize_review_requests
              SET updated_at = clock_timestamp() - interval '24 hours'
            WHERE request_id = $1`,
          [row.request_id],
        );
        await pool.query(
          `UPDATE north_star_internal.module_storage_generations
              SET created_at = clock_timestamp() - interval '25 hours',
                  expires_at = clock_timestamp() - interval '1 hour'
            WHERE generation_id = $1`,
          [row.generation_id],
        );
      };

      // 1. Lapsed. "Dock state" (Open, On hold) is prepared; nobody decides.
      const first = await drafted(
        choiceField('Dock state', 'entity.location', ['Open', 'On hold']),
      );
      await request(first.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      await lapse(first.patchId);
      // The next pass releases its storage (the generation is EXPIRED).
      assert.deepEqual(await pass(), []);
      assert.ok(
        !(await roots()).includes(first.releaseId),
        'a lapsed review that can never go live is still a live root',
      );
      // The approver had asked for "Paused"; the author sends it again.
      const revised = await drafted(
        choiceField('Dock state', 'entity.location', ['Open', 'Paused']),
      );
      await request(revised.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'a choice field whose review lapsed was refused when sent again revised',
      );
      await goesLive(revised.patchId);

      // 2. Withdrawn. "Yard state" is prepared, then withdrawn by its author.
      const yard = await drafted(
        choiceField('Yard state', 'entity.item', ['Open', 'Sealed']),
      );
      await request(yard.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      assert.equal(
        await review.drafting.withdrawStaffReview(yard.patchId, owner),
        true,
      );
      assert.deepEqual(await pass(), []);
      const yardAgain = await drafted(
        choiceField('Yard state', 'entity.item', ['Open', 'Locked']),
      );
      await request(yardAgain.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'a choice field whose review was withdrawn was refused when sent again revised',
      );
      await goesLive(yardAgain.patchId);

      // 3. Review F8: a refused storage review tells its author the plain
      // next step, and names nothing of another company.
      const sentence = staffReviewRequestSentence({
        status: 'REFUSED',
        refusalCode: 'STORAGE_REFUSED',
        requestedAt: new Date(0).toISOString(),
        reviewerAvailable: true,
      } as never);
      assert.match(sentence, /another label/u);
      assert.doesNotMatch(sentence, /generation|[0-9a-f]{8}-[0-9a-f]{4}/u);
    },
    { drafts: true },
  );
});

test('an approval and a lapse in two sessions: never both', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const send = async (change: unknown) => {
        const outcome = (await review.drafting.draftStaffPreview(
          change,
          owner,
          await base(),
        )) as Extract<DraftOutcome, { status: 'drafted' }>;
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        await review.drafting.requestStaffReview(
          outcome.patchId,
          owner,
          await base(),
        );
        assert.deepEqual(
          (await review.prepareRequested()).map((each) => each.status),
          ['PREPARED'],
        );
        return (
          await pool.query<{
            request_id: string;
            generation_id: string;
            preparation_id: string;
          }>(
            `SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC LIMIT 1`,
            [outcome.patchId],
          )
        ).rows[0]!;
      };
      /** The review window and the generation's own recorded expiry pass
       *  (they are set 23 hours after preparing, together). */
      const lapse = async (row: {
        request_id: string;
        generation_id: string;
      }) => {
        await pool.query(
          `UPDATE platform.staff_customize_review_requests
              SET updated_at = clock_timestamp() - interval '24 hours'
            WHERE request_id = $1`,
          [row.request_id],
        );
        await pool.query(
          `UPDATE north_star_internal.module_storage_generations
              SET created_at = clock_timestamp() - interval '25 hours',
                  expires_at = clock_timestamp() - interval '1 hour'
            WHERE generation_id = $1`,
          [row.generation_id],
        );
      };
      const generationState = async (generation: string) =>
        (
          await pool.query<{ state: string }>(
            `SELECT state FROM north_star_internal.module_storage_generations WHERE generation_id=$1`,
            [generation],
          )
        ).rows[0]!.state;
      const approvals = async (preparation: string) =>
        Number(
          (
            await pool.query<{ n: string }>(
              `SELECT count(*) AS n FROM platform.release_approvals WHERE preparation_id=$1`,
              [preparation],
            )
          ).rows[0]!.n,
        );
      // B: the lapse commits first; the approval that comes after is
      // refused (its terms need a PREPARED, unexpired generation and an open
      // request), so a review the reader no longer counts as a root can
      // never be approved.
      const lapsedFirst = await send(
        textField('Seal log note', 'entity.party'),
      );
      await lapse(lapsedFirst);
      assert.equal(
        (
          await pool.query<{ released: boolean }>(
            `SELECT platform.staff_review_generation_released($1,$2,$3,$4) AS released`,
            [
              tenantId,
              environmentId,
              lapsedFirst.request_id,
              lapsedFirst.generation_id,
            ],
          )
        ).rows[0]!.released,
        true,
      );
      assert.equal(await generationState(lapsedFirst.generation_id), 'EXPIRED');
      await assert.rejects(
        review.approve(lapsedFirst.preparation_id as never, owner.principalId),
        'a review whose storage lapsed was approved after the lapse',
      );
      assert.equal(await approvals(lapsedFirst.preparation_id), 0);

      // A: an approval commits first and goes live (it is also the shape the
      // held approval below copies).
      const approvedFirst = await send(
        textField('Gate log note', 'entity.party'),
      );
      await review.approve(
        approvedFirst.preparation_id as never,
        owner.principalId,
      );
      assert.deepEqual(
        (await review.activations()).map((outcome) => outcome.status),
        ['SWAPPED_VERIFIED'],
      );

      // C: an approval whose own checks passed while the review was open is
      // still uncommitted, holding the request row (as the claim trigger
      // does), when the review window has passed and the worker releases the
      // storage in another session. The release waits for the lock, then
      // reads the approval: the generation stays PREPARED, and the approved
      // review stays a root. (The approval row is copied from A's, with its
      // triggers skipped: only the lock and the row matter here.)
      const held = await send(textField('Dock log note', 'entity.party'));
      await lapse(held);
      const holder = await pool.connect();
      let released: Promise<unknown> | undefined;
      try {
        await holder.query('BEGIN');
        await holder.query(
          `SELECT 1 FROM platform.staff_customize_review_requests
            WHERE request_id=$1 FOR UPDATE`,
          [held.request_id],
        );
        await holder.query("SET LOCAL session_replication_role = 'replica'");
        await holder.query(
          `INSERT INTO platform.release_approvals
           SELECT (jsonb_populate_record(a, jsonb_build_object(
                    'approval_id', gen_random_uuid(),
                    'activation_attempt_id', gen_random_uuid(),
                    'preparation_id', $2::uuid,
                    'target_release_id', p.target_release_id,
                    'staff_review_target', $2::uuid))).*
             FROM platform.release_approvals a
             JOIN platform.release_activation_preparations p
               ON p.preparation_id = $2::uuid
            WHERE a.preparation_id = $1::uuid`,
          [approvedFirst.preparation_id, held.preparation_id],
        );
        released = pool.query(
          `SELECT platform.staff_review_generation_released($1,$2,$3,$4) AS released`,
          [tenantId, environmentId, held.request_id, held.generation_id],
        );
        // The release must be waiting on the request row now.
        await new Promise((resolve) => setTimeout(resolve, 500));
        await holder.query('COMMIT');
      } finally {
        holder.release();
      }
      await released;
      assert.equal(
        await generationState(held.generation_id),
        'PREPARED',
        'a lapse expired the storage of a review approved before it',
      );
      assert.equal(await approvals(held.preparation_id), 1);
    },
    { drafts: true },
  );
});
