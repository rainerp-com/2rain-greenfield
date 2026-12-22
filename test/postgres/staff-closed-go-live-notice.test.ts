// postgres-suite: postgres-181 (estimate 420 s)
// BATCH-250C fix round 2 (review D2, D3, D4), through the staff worker, with
// the owner's words read from the served Customize page:
//  D2.1 an approved change closed because another went live first is shown,
//       although the live fence has moved past its approval;
//  D2.2 its author's own request line says it did not go live, and the list
//       no longer waits for it;
//  D2.3 one closed after its go-live ended with a recorded outcome is not
//       "refused 1 times";
//  D2.4 the page says what works to try it again;
//  N3.  (STORAGE-ON-1) the same for an approved change without storage, a staff
//       role another change overtook: its line no longer says for ever that the
//       staff worker makes it live;
//  D4.  the settle waits for a held pointer 5 s at most, then the next pass
//       settles it;
//  D3.  a switch that read its storage as ready before the settle took the
//       pointer does not switch once it gets the pointer.
import assert from 'node:assert/strict';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { type DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import {
  staffRequestEntry,
  withActivationVerifierTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const choiceField = (label: string, entity: string): unknown => ({
  kind: 'addField',
  entity: ns + entity,
  field: { type: 'choice', label, options: ['Open', 'Shut'] },
  screens: 'record',
});
/** As the publishing service opens its switch (staff-publisher.ts). */
const asVerifier = { transaction: withActivationVerifierTransaction };
const REDRAFT =
  'To try a change again, fix the cause and draft it again. If nothing else has gone live since, make some difference in it (for example its label): the same change is not reviewed twice.';

test('an approved change the worker closed says so in plain words, and a settled go-live never switches', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const handle = await ownerSession(f);
      const visit = transport(f, handle);
      const { builder } = previewPaths(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const live = async () => {
        const serving = await readVerifiedServing(review.runtime, owner);
        assert.ok(serving);
        return {
          pointerId: serving.pointerId,
          releaseId: serving.releaseId,
          fence: serving.fence,
        };
      };
      const drafted = async (change: unknown) => {
        const outcome = await review.drafting.draftStaffPreview(
          change,
          owner,
          await live(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      const pass = async () =>
        (await review.prepareRequested()).map((outcome) =>
          outcome.status === 'REFUSED' ? outcome.code : outcome.status,
        );
      const requestRow = async (patch: string) =>
        (
          await pool.query<{
            request_id: string;
            generation_id: string;
            preparation_id: string;
          }>(
            `SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`,
            [patch],
          )
        ).rows[0]!;
      /** Drafted, sent, prepared by the worker and approved. */
      const approved = async (change: unknown) => {
        const draft = await drafted(change);
        await review.drafting.requestStaffReview(
          draft.patchId,
          owner,
          await live(),
        );
        assert.deepEqual(await pass(), ['PREPARED']);
        const row = await requestRow(draft.patchId);
        const decided = await review.approve(
          row.preparation_id as never,
          owner.principalId,
        );
        return { draft, row, attempt: decided.attempt as string };
      };
      const state = async (generation: string) =>
        (
          await pool.query<{ state: string }>(
            `SELECT state FROM north_star_internal.module_storage_generations
              WHERE generation_id=$1`,
            [generation],
          )
        ).rows[0]?.state;
      const escaped = (text: string) =>
        text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      /** The words the owner reads about one closed change. */
      const shows = async (
        attempt: string,
        label: string,
        reason: string,
      ): Promise<void> => {
        const page = await visit(builder);
        assert.equal(page.status, 200);
        const notice =
          /<section[^>]*data-activation-given-up>.*?<\/section>/su.exec(
            page.html,
          )?.[0] ?? '';
        assert.match(
          notice,
          new RegExp(
            `“[^”]*${escaped(label)}[^”]*”</strong> \\(attempt <code>${attempt}</code>\\)\\. It did not go live and will not be retried: ${escaped(reason)}</p>`,
            'u',
          ),
          `the owner's page does not say why "${label}" did not go live: ${notice}`,
        );
        assert.doesNotMatch(notice, /It was refused/u);
        assert.ok(
          notice.includes(REDRAFT),
          `the page does not say how to try it again: ${notice}`,
        );
        const list =
          /<section[^>]*data-review-requests.*?<\/section>/su.exec(
            page.html,
          )?.[0] ?? '';
        assert.match(
          list,
          new RegExp(
            `<li data-review-request="NOT_LIVE"><strong>[^<]*${escaped(label)}[^<]*</strong>: Approved, but it did not go live: ${escaped(reason)}</li>`,
            'u',
          ),
          `the author's own line still says "${label}" will go live: ${list}`,
        );
        assert.doesNotMatch(
          list,
          /data-review-requests-waiting/u,
          'the list still waits for a change that never goes live',
        );
      };
      const onlyActivates = (attempt: string) => ({
        activationKernel: () =>
          new (class extends PostgresReleaseActivationService {
            override activate(
              ...args: Parameters<PostgresReleaseActivationService['activate']>
            ) {
              if (args[1].activationAttemptId !== attempt)
                throw new Error('held back by the test');
              return super.activate(...args);
            }
          })(review.verifier, asVerifier),
      });

      // D2.1. A choice field is approved; before it goes live, a staff role
      // approved on the same base does.
      const ramp = await approved(choiceField('Ramp state', 'entity.location'));
      const late = await approved({
        kind: 'saveStaffRole',
        role: {
          roleKey: 'overtaken-reader',
          label: 'overtaken reader',
          applicationPermissions: [
            `${ns}permission.inventory_transaction_read`,
          ],
        },
      });
      const role = await approved({
        kind: 'saveStaffRole',
        role: {
          roleKey: 'closed-notice-reader',
          label: 'closed notice reader',
          applicationPermissions: [
            `${ns}permission.inventory_transaction_read`,
          ],
        },
      });
      const outcomes = await review.activations({
        failures: new Map(),
        seams: onlyActivates(role.attempt),
      });
      assert.ok(
        outcomes.some((outcome) => outcome.status === 'SWAPPED_VERIFIED'),
        `the role did not go live: ${JSON.stringify(outcomes)}`,
      );

      // D4. A session hangs while it holds the pointer: the settle gives up
      // its wait (the pass goes on), and settles it on a later pass.
      const hung = await pool.connect();
      try {
        await hung.query('BEGIN');
        await hung.query(
          `SELECT 1 FROM platform.active_release_pointers
            WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE`,
          [tenantId, environmentId],
        );
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL ROLE north_star_activation_verifier');
          await client.query(
            `SELECT set_config('north_star.tenant_id', $1, true),
                    set_config('north_star.environment_id', $2, true),
                    -- Bounds the test, not the settle: a settle with no lock
                    -- limit ends here as 57014, not 55P03.
                    set_config('statement_timeout', '20s', true)`,
            [tenantId, environmentId],
          );
          await assert.rejects(
            client.query(
              'SELECT platform.staff_review_generation_released($1,$2,$3,$4)',
              [
                tenantId,
                environmentId,
                ramp.row.request_id,
                ramp.row.generation_id,
              ],
            ),
            { code: '55P03' },
            'the settle waited for a held pointer without its own limit',
          );
        } finally {
          await client.query('ROLLBACK').catch(() => undefined);
          client.release();
        }
      } finally {
        await hung.query('ROLLBACK').catch(() => undefined);
        hung.release();
      }
      assert.deepEqual(await pass(), []);
      assert.equal(await state(ramp.row.generation_id), 'EXPIRED');
      await shows(
        ramp.attempt,
        'Ramp state',
        'Another change went live before it, so the staff worker closed it.',
      );
      await shows(
        late.attempt,
        'overtaken reader',
        'Another change went live before it, so the staff worker closed it.',
      );
      // The role that did go live is not reported as closed.
      assert.equal(
        (
          await pool.query(
            'SELECT 1 FROM platform.staff_activation_give_ups WHERE activation_attempt_id=$1',
            [role.attempt],
          )
        ).rowCount,
        0,
        'a change that went live was reported as closed',
      );

      // D2.3. Its go-live ended with a recorded outcome while its approval
      // was still open (here: written by the test, triggers skipped).
      const bay = await approved(choiceField('Bay state', 'entity.item'));
      const forged = await pool.connect();
      try {
        await forged.query('BEGIN');
        await forged.query('SET LOCAL session_replication_role = replica');
        await forged.query(
          `INSERT INTO platform.release_activation_attempt_outcomes (
             tenant_id, environment_id, activation_attempt_id, outcome_id,
             outcome_version, outcome_code, pointer_outcome, verification_outcome,
             workflow_disposition, workflow_status, terminal, outcome_digest)
           SELECT tenant_id, environment_id, activation_attempt_id, gen_random_uuid(),
                  'northstar.release-activation-outcome/v1', 'APPROVER_REVOCATION',
                  'NOT_SWAPPED', 'NOT_RUN', 'CONSUMED', 'FAILED', true, sha256('ended')
             FROM platform.release_approvals WHERE activation_attempt_id = $1`,
          [bay.attempt],
        );
        await forged.query('COMMIT');
      } finally {
        forged.release();
      }
      assert.deepEqual(await pass(), []);
      assert.equal(await state(bay.row.generation_id), 'EXPIRED');
      await shows(
        bay.attempt,
        'Bay state',
        'Its go-live ended without switching it on, so the staff worker closed it.',
      );

      // D3. Two staff workers: one runs the go-live, whose switch has read
      // its storage as ready; the other has given it up and holds the
      // pointer while it settles it.
      const note = await approved({
        kind: 'addField',
        entity: `${ns}entity.location`,
        field: { type: 'text', label: 'Rung note' },
        screens: 'record',
      });
      const before = await live();
      let waited = false;
      class SettledWhileItWaits extends PostgresReleaseActivationService {
        override async activate(
          ...args: Parameters<PostgresReleaseActivationService['activate']>
        ) {
          assert.equal(await state(note.row.generation_id), 'READY_TO_SWAP');
          await pool.query(
            `INSERT INTO platform.staff_activation_give_ups
               (tenant_id, environment_id, activation_attempt_id, failures, reason)
             VALUES ($1,$2,$3,5,'given up by the other worker')`,
            [tenantId, environmentId, note.attempt],
          );
          const other = await pool.connect();
          try {
            await other.query('BEGIN');
            await other.query(
              `SELECT set_config('north_star.tenant_id', $1, true),
                      set_config('north_star.environment_id', $2, true)`,
              [tenantId, environmentId],
            );
            const settled = await other.query<{ released: boolean }>(
              'SELECT platform.staff_review_generation_released($1,$2,$3,$4) AS released',
              [
                tenantId,
                environmentId,
                note.row.request_id,
                note.row.generation_id,
              ],
            );
            assert.equal(settled.rows[0]?.released, true);
            const switching = super.activate(...args);
            // The switch read its record and now waits for the pointer.
            for (let tries = 0; tries < 80 && !waited; tries += 1) {
              await new Promise((resolve) => setTimeout(resolve, 50));
              waited =
                (
                  await pool.query(
                    `SELECT 1 FROM pg_stat_activity
                      WHERE wait_event_type = 'Lock'
                        AND query ~ 'active_release_pointers'
                        AND query ~ 'FOR UPDATE'`,
                  )
                ).rowCount !== 0;
            }
            await other.query('COMMIT');
            return await switching;
          } finally {
            await other.query('ROLLBACK').catch(() => undefined);
            other.release();
          }
        }
      }
      const raced = await review.activations({
        failures: new Map(),
        seams: {
          activationKernel: () =>
            new SettledWhileItWaits(review.verifier, asVerifier),
        },
      });
      assert.ok(waited, `the switch never waited: ${JSON.stringify(raced)}`);
      assert.deepEqual(
        await live(),
        before,
        'a switch went ahead on storage a settle had expired while it waited for the pointer',
      );
      assert.equal(await state(note.row.generation_id), 'EXPIRED');
      assert.deepEqual(
        (
          await pool.query(
            `SELECT outcome_code, pointer_outcome
               FROM platform.release_activation_attempt_outcomes
              WHERE activation_attempt_id=$1`,
            [note.attempt],
          )
        ).rows,
        [
          {
            outcome_code: 'DEFINITIVE_BLOCKING_FAILURE',
            pointer_outcome: 'NOT_SWAPPED',
          },
        ],
      );
    },
    { drafts: true },
  );
});
