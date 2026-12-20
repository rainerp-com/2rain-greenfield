// postgres-suite: postgres-174 (estimate 150 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { startStaffWorkerProcess } from '../helpers/staff-worker-process.js';

const ns = 'northstar.app:';

// BATCH-250B (OWNER-JOURNEYS-5 review R4/F4): an owner waits for a go-live
// on Customize, and the request list there fetches the same page every few
// seconds. Customize opened while the worker switches the release must serve
// the old or the new release, never "Page not found". The test opens
// Customize in a loop, before, across and after one worker pass that makes
// an approved design live, and requires every answer to be the page.
test('Customize answers with the page on every request across a go-live, never Page not found (F4)', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, tenantId, environmentId } =
        session;
      assert.ok(review);
      const author = session.actor.principalId;
      const before = await session.active();
      // The deployment's own worker process (1-second passes) prepares the
      // review and makes the approved design live.
      const worker = startStaffWorkerProcess(f);
      review.onClose(async () => {
        await worker.stop();
      });

      // The owner designs a supplier bill and payment and sends it.
      const form = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field((await visit(builder)).html, 'previewBase'),
        previewLabel: 'Supplier bill',
        previewType: 'text',
        previewPayableTarget: ns + 'entity.party',
        previewBillPrefix: 'SB',
        previewPayment: 'Supplier payment',
        previewPaymentPrefix: 'SP',
        previewAllocation: 'Supplier allocation',
      });
      const preview = await visit(builder, form);
      assert.equal(preview.status, 200, 'expected a supplier bill preview');
      form.set('previewSave', field(preview.html, 'previewSave'));
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200, 'expected a saved proposal');
      form.delete('previewSave');
      const token = field(saved.html, 'previewReview');
      form.set('previewReview', token);
      const sent = await visit(builder, form);
      assert.match(sent.html, /Sent for review/u);
      let preparation: MintedUuid | undefined;
      for (const wait = Date.now() + 90_000; !preparation;) {
        preparation = (
          await pool.query<{ preparation_id: MintedUuid }>(
            `SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, token.split('.')[0]],
          )
        ).rows[0]?.preparation_id;
        assert.ok(
          preparation || Date.now() < wait,
          'the staff worker prepared no review in 90 s',
        );
        if (!preparation) await new Promise((r) => setTimeout(r, 500));
      }
      await anotherApprover(pool, { tenantId, environmentId });

      // Customize in three loops at once, as waiting lists fetch it, against
      // the ERP process: before the approval, while the worker makes the
      // design live, and five times more each after.
      const live = async () =>
        (await readVerifiedServing(review.runtime, session.actor))
          ?.releaseId !== before.release;
      const answers: { status: number; at: string; shows: string }[] = [];
      let phase: 'before' | 'during' | 'after' = 'before';
      const deadline = Date.now() + 120_000;
      const loop = async () => {
        for (let after = 0; after < 5;) {
          const at = phase;
          const page = await visit(builder);
          answers.push({
            status: page.status,
            at,
            shows: /<h1[^>]*>([^<]*)</u.exec(page.html)?.[1] ?? '',
          });
          if (at === 'after') after++;
          assert.ok(
            Date.now() < deadline,
            'the design did not go live in 120 s',
          );
        }
      };
      const loops = Promise.all([loop(), loop(), loop()]);
      while (answers.length < 6) await new Promise((r) => setTimeout(r, 50));
      const { attempt } = await review.approve(preparation, author);
      phase = 'during';
      while (!(await live())) {
        assert.ok(Date.now() < deadline, 'the design did not go live in 120 s');
        await new Promise((r) => setTimeout(r, 100));
      }
      phase = 'after';
      await loops;
      t.diagnostic(
        `opened ${String(answers.length)} times; worker: ${worker.output().slice(-2000)}`,
      );
      const outcome = await pool.query<{ status: string }>(
        `SELECT status FROM platform.release_activation_verification_receipts
          WHERE activation_attempt_id=$1`,
        [attempt],
      );
      assert.deepEqual(
        outcome.rows.map((row) => row.status),
        ['SWAPPED_VERIFIED'],
      );
      const during = answers.filter((a) => a.at === 'during');
      assert.ok(during.length >= 3, 'Customize was opened during the switch');
      assert.deepEqual(
        answers.filter((a) => a.status !== 200 || a.shows !== 'Customize'),
        [],
        `every one of ${String(answers.length)} openings shows Customize`,
      );
    },
    { drafts: true, deployed: true },
  );
});
