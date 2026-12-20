// postgres-suite: postgres-161 (estimate 230 s)
// BATCH-250C (STORAGE-RETIRE-2 review, blocking item 3, J2, J3, item 6).
// A storage review that was approved and whose go-live then failed for good
// left its generation from the live release for ever: every later storage
// review of the company was ANOTHER_REVIEW_PENDING and only an operator
// cleared it. Through the staff worker, with no operator step:
//  1. approved, then its approval expired before any go-live ran (storage
//     never ran in an attempt): the next worker pass expires the generation,
//     the company's next storage review is PREPARED and goes live, and the
//     expired one's stored leftovers are accounted (measured before the fix:
//     ANOTHER_REVIEW_PENDING);
//  2. approved, then its go-live failed and the worker gave it up after its
//     storage ran: the generation is expired the same way and can never
//     swap; the company's next storage review is no longer
//     ANOTHER_REVIEW_PENDING;
//  3. item 6: releasing a lapsed review leaves its request closed (it no
//     longer reads as waiting for another 23 hours);
//  4. J2: a busy storage lock gives the claim back (WAIT, no attempt spent),
//     never STORAGE_REFUSED.
import assert from 'node:assert/strict';
import test from 'node:test';

import type pg from 'pg';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { type DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { MODULE_STORAGE_MIGRATION_LOCK } from '../../packages/platform-runtime/src/module-storage-transition.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

/** A go-live that fails before its switch, every time. */
class RefuseSwap extends PostgresReleaseActivationService {
  constructor(pool: pg.Pool) {
    super(pool);
  }
  override activate(): never {
    throw new Error('go-live refused before its switch');
  }
}

const ns = 'northstar.app:';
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

test('a storage review whose go-live failed for good is settled by the worker; the next storage review is prepared', async () => {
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
            generation_released: boolean;
            open: boolean;
            attempts: number;
            status: string;
          }>(
            `SELECT request_id, generation_id, preparation_id, generation_released,
                    north_star_internal.staff_review_request_open(r) AS open,
                    attempts, status
               FROM platform.staff_customize_review_requests r
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`,
            [patch],
          )
        ).rows[0]!;
      const generation = async (id: string | null) =>
        (
          await pool.query<{
            state: string;
            attempted: boolean;
            tightened: boolean;
          }>(
            `SELECT g.state,
                    EXISTS (SELECT FROM north_star_internal.module_storage_element_applications a
                             WHERE a.generation_id = g.generation_id
                               AND a.attempt_id IS NOT NULL) AS attempted,
                    EXISTS (SELECT FROM north_star_internal.module_storage_element_applications a
                              JOIN north_star_internal.module_storage_elements el USING (element_id)
                             WHERE a.generation_id = g.generation_id
                               AND a.attempt_id IS NOT NULL
                               AND el.element_kind <> 'addColumn') AS tightened
               FROM north_star_internal.module_storage_generations g
              WHERE g.generation_id = $1`,
            [id],
          )
        ).rows[0];
      const approved = async (patch: string) => {
        const row = await requestRow(patch);
        assert.ok(row.preparation_id, 'no review was prepared');
        const decided = await review.approve(
          row.preparation_id as never,
          owner.principalId,
        );
        return { row, attempt: decided.attempt as string };
      };
      const goesLive = async (patch: string) => {
        const { row } = await approved(patch);
        // An approval the worker will still run is never settled.
        assert.deepEqual(await pass(), []);
        assert.equal(
          (await generation(row.generation_id))?.state,
          'PREPARED',
          'the worker settled an approved go-live it was still going to run',
        );
        assert.deepEqual(
          (await review.activations()).map((outcome) => outcome.status),
          ['SWAPPED_VERIFIED'],
          'the next storage review did not go live',
        );
      };
      const everLive = async (release: string) =>
        (
          await pool.query<{ live: boolean }>(
            `SELECT EXISTS (SELECT FROM platform.release_activation_history h
                             WHERE $1::uuid IN (h.to_release_id, h.from_release_id)
                               AND h.pointer_outcome IN ('SWAPPED','SWAPPED_THEN_SUPERSEDED','AMBIGUOUS'))
                 OR EXISTS (SELECT FROM platform.active_release_pointers p WHERE p.release_id = $1::uuid) AS live`,
            [release],
          )
        ).rows[0]!.live;
      /** The approval's own window passes (the activation worker then never
       *  picks it up, staff-owner-activation-recovery). */
      const expireApproval = async (attempt: string) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `UPDATE platform.release_approvals
                SET decided_at = decided_at - interval '100 years',
                    expires_at = expires_at - interval '100 years'
              WHERE activation_attempt_id = $1`,
            [attempt],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };

      // 1. Approved; its approval expires before any go-live ran.
      const gate = await drafted(
        choiceField('Gate state', 'entity.location', ['Open', 'Shut']),
      );
      await request(gate.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      const gateApproved = await approved(gate.patchId);
      await expireApproval(gateApproved.attempt);
      assert.deepEqual(await review.activations(), []);
      const bay = await drafted(
        choiceField('Bay state', 'entity.item', ['Free', 'Taken']),
      );
      await request(bay.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'a review whose approved go-live can never run still blocks every storage review (ANOTHER_REVIEW_PENDING)',
      );
      assert.deepEqual(await generation(gateApproved.row.generation_id), {
        state: 'EXPIRED',
        attempted: false,
        tightened: false,
      });
      assert.equal((await requestRow(gate.patchId)).generation_released, true);
      await goesLive(bay.patchId);
      assert.equal(await everLive(gate.releaseId), false);

      // 2. Approved; its go-live fails and the worker gives it up after its
      // storage ran in the attempt.
      const crate = await drafted({
        kind: 'addField',
        entity: ns + 'entity.location',
        field: { type: 'text', label: 'Crate note' },
        screens: 'record',
      });
      await request(crate.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      const crateApproved = await approved(crate.patchId);
      const failures = new Map();
      const refused = {
        failures,
        retryLimit: 1,
        seams: { activationKernel: (pool: pg.Pool) => new RefuseSwap(pool) },
      };
      assert.deepEqual(
        (await review.activations(refused)).map((outcome) => outcome.status),
        ['FAILED'],
      );
      assert.deepEqual(
        (await review.activations(refused)).map((outcome) => outcome.status),
        ['GAVE_UP'],
      );
      const before = await generation(crateApproved.row.generation_id);
      // The worker's pass that gave it up also ran its settle step.
      assert.equal(
        before?.attempted,
        true,
        `the given-up go-live did not run its storage: ${JSON.stringify(before)}`,
      );
      const dock = await drafted(
        choiceField('Dock state', 'entity.item', ['Open', 'Closed']),
      );
      await request(dock.patchId);
      const after = await pass();
      assert.notDeepEqual(
        after,
        ['ANOTHER_REVIEW_PENDING'],
        'a given-up go-live still blocks every storage review',
      );
      assert.equal(
        (await generation(crateApproved.row.generation_id))?.state,
        'EXPIRED',
        'a given-up go-live was not settled by the worker',
      );
      assert.equal((await requestRow(crate.patchId)).generation_released, true);
      assert.equal(await everLive(crate.releaseId), false);
      // Its attempt only rebuilt the search key (a generated column), so its
      // storage is accounted and the next review is prepared and goes live.
      assert.equal(before?.tightened, false);
      assert.deepEqual(
        after,
        ['PREPARED'],
        'a settled go-live whose attempt only added generated columns still refuses the next review',
      );
      await goesLive(dock.patchId);

      // 4. J2: while another preparation holds the one storage lock, the
      // worker gives the claim back (no attempt spent) and prepares the
      // review on its next pass.
      const tag = await drafted(
        choiceField('Tag state', 'entity.location', ['New', 'Used']),
      );
      await request(tag.patchId);
      const holder = await pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          MODULE_STORAGE_MIGRATION_LOCK.key,
        ]);
        assert.deepEqual(
          await pass(),
          ['RETRY'],
          'a busy storage lock refused the review instead of waiting',
        );
        const waiting = await requestRow(tag.patchId);
        assert.equal(waiting.status, 'REQUESTED');
        assert.equal(
          waiting.attempts,
          0,
          'a busy storage lock spent an attempt',
        );
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }

      // 3. Item 6: a lapsed review released by the worker stays closed.
      const tagPass = await pass();
      if (tagPass[0] === 'PREPARED') {
        const row = await requestRow(tag.patchId);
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
        assert.equal((await requestRow(tag.patchId)).open, false);
        await pass();
        const released = await requestRow(tag.patchId);
        assert.equal(released.generation_released, true);
        assert.equal(
          released.open,
          false,
          'a released lapsed review reads as waiting again',
        );
      } else {
        assert.fail(`the item-6 review was not prepared: ${tagPass}`);
      }
    },
    { drafts: true },
  );
});
