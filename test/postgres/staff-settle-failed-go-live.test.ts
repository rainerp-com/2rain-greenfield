// postgres-suite: postgres-161 (estimate 500 s)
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
// Fix round 1 (BATCH-250C review):
//  S6. the settle functions answer only the caller's own company;
//  S3. settling waits for a switch that holds the pointer;
//  S5. a settled approval is shown on the drafting screen's notices;
//  J2. a busy storage lock during go-live is a WAIT: no attempt is spent, so
//      lock contention alone never gives an approval up;
//  3.  a go-live whose outcome says it switched is never settled, and one
//      that went live is left alone by later passes;
//  S1. on the staff path: a choice field whose pass was cut after staging is
//      staged again (a second generation of one release), approved and given
//      up after its storage ran. STORAGE-ON-1: its check stands on a column no
//      live design names, so only a design with other options for that field is
//      refused; every other storage review is prepared.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import {
  openStaffPublisher,
  readStaffRelease,
} from '../../apps/api/src/staff-publisher.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { type DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { MODULE_STORAGE_MIGRATION_LOCK } from '../../packages/platform-runtime/src/module-storage-transition.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { activationGiveUps } from '../../packages/postgres-provider/src/staff-field-preview.js';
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
      /** A statement in one company's session scope, on the worker's login
       *  (or the admin's, for a reader the worker cannot call). */
      const scoped = async <R extends pg.QueryResultRow>(
        scope: { tenantId: string; environmentId: string },
        sql: string,
        values: unknown[],
        role: string | null = 'north_star_activation_verifier',
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          if (role) await client.query(`SET LOCAL ROLE ${role}`);
          await client.query(
            `SELECT set_config('north_star.tenant_id', $1, true),
                    set_config('north_star.environment_id', $2, true)`,
            [scope.tenantId, scope.environmentId],
          );
          const { rows } = await client.query<R>(sql, values);
          await client.query('COMMIT');
          return rows;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      };
      const settle = (
        scope: { tenantId: string; environmentId: string },
        row: { request_id: string; generation_id: string | null },
      ) =>
        scoped<{ released: boolean }>(
          scope,
          'SELECT platform.staff_review_generation_released($1,$2,$3,$4) AS released',
          [tenantId, environmentId, row.request_id, row.generation_id],
        ).then((rows) => rows.map((released) => released.released));
      const isRoot = async (release: string) =>
        (
          await scoped<{ release_id: string }>(
            realm,
            'SELECT release_id FROM north_star_internal.module_storage_read_kernel_live_roots($1,$2)',
            [tenantId, environmentId],
            null,
          )
        ).some((root) => root.release_id === release);
      const giveUps = async (attempt: string) =>
        (
          await pool.query(
            'SELECT 1 FROM platform.staff_activation_give_ups WHERE activation_attempt_id=$1',
            [attempt],
          )
        ).rowCount;
      const releaseFiles = await readStaffRelease(
        'apps/web/release/app.authored.json',
        'apps/web/release/app.compiled',
      );
      /** One request pass of a worker whose publishing service is cut at a
       *  test seam. */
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

      // 1. Approved; its approval expires before any go-live ran.
      const gate = await drafted(
        choiceField('Gate state', 'entity.location', ['Open', 'Shut']),
      );
      await request(gate.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      const gateApproved = await approved(gate.patchId);
      await expireApproval(gateApproved.attempt);
      // (The worker's own pass would settle it at once; the steps below call
      // its settle step by hand first.)
      // S6: a caller scoped to another company names this company's ids;
      // nothing is listed and nothing changes.
      const elsewhere = { tenantId: randomUUID(), environmentId: randomUUID() };
      assert.deepEqual(
        await scoped(
          elsewhere,
          'SELECT * FROM platform.staff_review_generations_to_release($1,$2)',
          [tenantId, environmentId],
        ),
        [],
        "the settle list answered for a company other than the caller's own",
      );
      assert.deepEqual(
        await settle(elsewhere, gateApproved.row),
        [false],
        "a settle scoped to another company changed this company's review",
      );
      assert.equal(
        (await generation(gateApproved.row.generation_id))?.state,
        'PREPARED',
      );
      // S3: a switch holds the pointer FOR UPDATE until it commits; the
      // settle waits for it, then reads what it committed (here: nothing).
      const switching = await pool.connect();
      try {
        await switching.query('BEGIN');
        await switching.query(
          `SELECT 1 FROM platform.active_release_pointers
            WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE`,
          [tenantId, environmentId],
        );
        let done = false;
        const settling = settle(realm, gateApproved.row).then(
          (released) => {
            done = true;
            return released;
          },
          (error: unknown) => {
            done = true;
            return error;
          },
        );
        await new Promise((resolve) => setTimeout(resolve, 1500));
        assert.equal(
          done,
          false,
          'the settle did not wait for a switch holding the pointer',
        );
        await switching.query('ROLLBACK');
        assert.deepEqual(
          await settling,
          [true],
          'the worker did not settle a review whose approved go-live can never run',
        );
      } finally {
        await switching.query('ROLLBACK').catch(() => undefined);
        switching.release();
      }
      // S5: the owner is told why it did not go live, on the drafting
      // screen's notices (the live fence is still the approval's).
      const notices = await activationGiveUps(
        pool,
        { tenantId, environmentId } as never,
        (await base()).fence,
      );
      assert.ok(
        notices.some(
          (notice) =>
            notice.attempt === gateApproved.attempt &&
            notice.closed === true &&
            notice.reason ===
              'Its approval lapsed before it went live, so the staff worker closed it.',
        ),
        `a settled approved change tells nobody it did not go live: ${JSON.stringify(notices)}`,
      );
      // The worker never runs the lapsed approval.
      assert.deepEqual(await review.activations(), []);
      const bay = await drafted(
        choiceField('Bay state', 'entity.item', ['Free', 'Taken']),
      );
      await request(bay.patchId);
      const bayPass = await pass();
      assert.equal(
        (await generation(gateApproved.row.generation_id))?.state,
        'EXPIRED',
        'the worker did not settle a review whose approved go-live can never run',
      );
      assert.equal(
        await isRoot(gate.releaseId),
        false,
        'a settled go-live is still a live root',
      );
      assert.deepEqual(
        bayPass,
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

      // J2, go-live half (on Dock state): while another preparation holds
      // the one storage lock, an approved change's go-live waits; no attempt
      // is spent, so a worker whose retry limit is 1 never gives it up, the
      // settle step leaves it alone, and it goes live once the lock is free.
      const lockApproved = await approved(dock.patchId);
      const lockFailures = new Map();
      const lockHolder = await pool.connect();
      try {
        await lockHolder.query('BEGIN');
        await lockHolder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          MODULE_STORAGE_MIGRATION_LOCK.key,
        ]);
        for (let tries = 0; tries < 3; tries += 1)
          assert.deepEqual(
            (
              await review.activations({
                failures: lockFailures,
                retryLimit: 1,
              })
            ).map((outcome) => outcome.status),
            ['WAITING'],
            'a busy storage lock during go-live spent an attempt',
          );
        assert.deepEqual(await pass(), []);
        assert.equal(
          await giveUps(lockApproved.attempt),
          0,
          'a go-live that only waited for the storage lock was given up',
        );
        assert.notEqual(
          (await generation(lockApproved.row.generation_id))?.state,
          'EXPIRED',
          'a go-live that only waited for the storage lock was settled',
        );
      } finally {
        await lockHolder.query('ROLLBACK');
        lockHolder.release();
      }
      assert.deepEqual(
        (
          await review.activations({ failures: lockFailures, retryLimit: 1 })
        ).map((outcome) => outcome.status),
        ['SWAPPED_VERIFIED'],
        'a go-live that waited for the storage lock did not go live',
      );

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

      // Review section 3: an attempt whose outcome says its switch committed
      // (cut before its verification) is never settled, even once its
      // approval lapsed. The outcome is written by the test (triggers
      // skipped: no swap receipt or history), so this guard alone holds it.
      const forgeOutcome = async (sql: string, values: unknown[]) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(sql, values);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      const flip = await drafted(
        choiceField('Flip state', 'entity.location', ['On', 'Off']),
      );
      await request(flip.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      const flipApproved = await approved(flip.patchId);
      await forgeOutcome(
        `INSERT INTO platform.release_activation_attempt_outcomes (
           tenant_id, environment_id, activation_attempt_id, outcome_id,
           outcome_version, outcome_code, pointer_outcome, verification_outcome,
           workflow_disposition, workflow_status, terminal, outcome_digest)
         SELECT tenant_id, environment_id, activation_attempt_id, gen_random_uuid(),
                'northstar.release-activation-outcome/v1', 'SWAPPED', 'SWAPPED',
                'NOT_RUN', 'CONSUMED', 'RUNNING', false, sha256('cut before its verification')
           FROM platform.release_approvals WHERE activation_attempt_id = $1`,
        [flipApproved.attempt],
      );
      await expireApproval(flipApproved.attempt);
      await pass();
      assert.equal(
        (await generation(flipApproved.row.generation_id))?.state,
        'PREPARED',
        'the worker settled a go-live whose outcome says its switch committed',
      );
      assert.equal((await requestRow(flip.patchId)).generation_released, false);
      // The test takes its forged outcome back; the lapsed approval is then
      // settled by the next pass, so the company's next review is not held.
      await forgeOutcome(
        `DELETE FROM platform.release_activation_attempt_outcomes
          WHERE activation_attempt_id = $1`,
        [flipApproved.attempt],
      );
      await pass();
      assert.equal(
        (await generation(flipApproved.row.generation_id))?.state,
        'EXPIRED',
      );

      // A review that went live is left alone by every later pass: its
      // approval has a terminal outcome, and only the switch guards keep it.
      for (const live of [bay, dock]) {
        const row = await requestRow(live.patchId);
        assert.equal(
          (await generation(row.generation_id))?.state,
          'READY_TO_SWAP',
          'a later pass settled a review that went live',
        );
        assert.equal(row.generation_released, false);
      }

      // S1 on the staff path: a choice field whose worker pass is cut after
      // staging is staged again by the next pass (a second generation of the
      // same release), approved, and given up after its storage added the
      // check to the live table. The sibling generation that never entered
      // go-live does not account it: the same field with other options is
      // refused. Nobody else is (STORAGE-ON-1; before, every company was).
      const latch = await drafted(
        choiceField('Latch state', 'entity.location', ['Up', 'Down']),
      );
      await request(latch.patchId);
      assert.deepEqual(
        await seamed({
          afterReviewStorageStaged: async () => {
            throw new Error('cut after staging');
          },
        }),
        ['RETRY'],
      );
      assert.deepEqual(await pass(), ['PREPARED']);
      const siblings = await pool.query<{ state: string }>(
        `SELECT state FROM north_star_internal.module_storage_generations
          WHERE target_release_id = $1 ORDER BY generation_number`,
        [latch.releaseId],
      );
      assert.deepEqual(
        siblings.rows.map((row) => row.state),
        ['EXPIRED', 'PREPARED'],
        'the cut pass was not staged again as a second generation',
      );
      const latchApproved = await approved(latch.patchId);
      const latchFailures = new Map();
      const latchRefused = {
        failures: latchFailures,
        retryLimit: 1,
        seams: { activationKernel: (pool: pg.Pool) => new RefuseSwap(pool) },
      };
      assert.deepEqual(
        (await review.activations(latchRefused)).map((o) => o.status),
        ['FAILED'],
      );
      assert.deepEqual(
        (await review.activations(latchRefused)).map((o) => o.status),
        ['GAVE_UP'],
      );
      assert.equal(
        (await generation(latchApproved.row.generation_id))?.tightened,
        true,
        'the given-up go-live did not change the live table',
      );
      const again = await drafted(
        choiceField('Latch state', 'entity.location', ['Up', 'Ajar']),
      );
      await request(again.patchId);
      const logged: string[] = [];
      const error = console.error;
      console.error = (...args: unknown[]) => {
        logged.push(JSON.stringify(args));
      };
      let againPass: (string | undefined)[];
      try {
        againPass = await pass();
      } finally {
        console.error = error;
      }
      assert.equal(
        (await generation(latchApproved.row.generation_id))?.state,
        'EXPIRED',
      );
      assert.deepEqual(
        againPass,
        ['STORAGE_REFUSED'],
        'a design was prepared over the options a failed go-live left in the check',
      );
      assert.match(logged.join('\n'), /INERT_STORAGE_CONFLICT.*another label/u);
      const hinge = await drafted(
        choiceField('Hinge state', 'entity.item', ['Left', 'Right']),
      );
      await request(hinge.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'what a failed go-live left on a column no live design names refuses every review',
      );
    },
    { drafts: true },
  );
});
