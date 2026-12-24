// postgres-suite: postgres-249 (estimate 200 s)
// STORAGE-RETIRE-2 (review F2), the race. An approval and a lapse in two
// sessions: whichever commits first wins, never both. An approval held open
// while the worker releases the lapsed storage keeps it PREPARED (the release
// waits on the request rows' lock and then reads the approval); a release
// committed first makes the later approval refused. The revise-after-lapse
// cases are staff-revise-after-lapse.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { type DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const textField = (label: string, entity: string): unknown => ({
  kind: 'addField',
  entity: ns + entity,
  field: { type: 'text', label },
  screens: 'record',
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
      /** The worker's release step, in its own company's session scope (the
       *  function answers no other company, BATCH-250C review S6). */
      const releaseAsWorker = async (row: {
        request_id: string;
        generation_id: string;
      }) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id', $1, true),
                    set_config('north_star.environment_id', $2, true)`,
            [tenantId, environmentId],
          );
          const { rows } = await client.query<{ released: boolean }>(
            `SELECT platform.staff_review_generation_released($1,$2,$3,$4) AS released`,
            [tenantId, environmentId, row.request_id, row.generation_id],
          );
          await client.query('COMMIT');
          return rows[0]!.released;
        } finally {
          client.release();
        }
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
      assert.equal(await releaseAsWorker(lapsedFirst), true);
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
                    'staff_review_target', $2::uuid,
                    -- BATCH-250C: approved while the review was open, so
                    -- at the live fence (A's copy names the fence A moved;
                    -- the worker settles an approval it never runs).
                    'expected_pointer_id', ptr.pointer_id,
                    'expected_fence', ptr.fence))).*
             FROM platform.release_approvals a
             JOIN platform.release_activation_preparations p
               ON p.preparation_id = $2::uuid
             JOIN platform.active_release_pointers ptr
               ON (ptr.tenant_id, ptr.environment_id) = (a.tenant_id, a.environment_id)
            WHERE a.preparation_id = $1::uuid`,
          [approvedFirst.preparation_id, held.preparation_id],
        );
        released = releaseAsWorker(held);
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
