// postgres-suite: postgres-189 (estimate 378 s)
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
//  0. BATCH-250C (review R4): a record type revised after a lapse, through
//     the staff worker: with other lines it goes live; with another link of
//     its own its table held the admission probes, so the same label is
//     refused at once with the plain next step and another label goes live;
// The race of an approval against a lapse is staff-review-lapse-race.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { readFile } from 'node:fs/promises';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { draftLinkedDocument } from '../../packages/customization/src/index.js';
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

      // 0. BATCH-250C (review R4 / item 5): a record type (a linked
      // document with its lines) whose review lapsed, sent again revised.
      // The worker's admission check stored probe records in the prepared
      // tables, so they have held rows and are never converged. Since
      // ROLLBACK-DRIFT-2 its other lines get an ID of their own, so the same
      // label is prepared at once and goes live, and so does the record type
      // under another label.
      const authored = JSON.parse(
        await readFile('apps/web/release/app.authored.json', 'utf8'),
      ) as unknown;
      const palletMove = (label: string, valueLabel: string, more = {}) =>
        draftLinkedDocument(
          authored,
          ns + 'entity.location',
          label,
          'exactDecimal',
          { valueLabel, linesLabel: 'Pallets', ...more },
        );
      const pallet = await drafted(palletMove('Pallet move', 'Weight'));
      await request(pallet.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      await lapse(pallet.patchId);
      assert.deepEqual(await pass(), []);
      assert.ok(
        !(await roots()).includes(pallet.releaseId),
        'a lapsed review that can never go live is still a live root',
      );
      const palletAgain = await drafted(palletMove('Pallet move', 'Count'));
      await request(palletAgain.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'a record type whose review lapsed was refused when sent again with other lines',
      );
      await goesLive(palletAgain.patchId);
      const relabelled = await drafted(palletMove('Pallet transfer', 'Count'));
      await request(relabelled.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      await goesLive(relabelled.patchId);
      // Its own table keeps its ID: with another link of its own the table that
      // held the probes lacks a column, and it is never converged. Measured
      // before the fix: a database error, retried, finally INTERNAL.
      const crates = await drafted(palletMove('Crate move', 'Weight'));
      await request(crates.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      await lapse(crates.patchId);
      assert.deepEqual(await pass(), []);
      const cratesFor = (label: string) =>
        palletMove(label, 'Weight', {
          headerReference: { target: ns + 'entity.party', label: 'Haulier' },
        });
      const cratesAgain = await drafted(cratesFor('Crate move'));
      await request(cratesAgain.patchId);
      assert.deepEqual(
        await pass(),
        ['STORAGE_REFUSED'],
        'a refused record type that held rows was not refused with its plain next step',
      );
      const cratesElse = await drafted(cratesFor('Crate transfer'));
      await request(cratesElse.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      await goesLive(cratesElse.patchId);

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
