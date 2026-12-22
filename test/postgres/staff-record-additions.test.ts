// postgres-suite: postgres-181 (estimate 180 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { openWriter } from '../helpers/staff-ai-writer.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  activateReviewed,
  publishThroughReview,
} from '../helpers/staff-customer-credit.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { staffPages } from '../helpers/staff-record-pages.js';

// BUILDER-EXISTING-1: a record type published without the boxes, with a
// record in it. The assistant (a scripted model, never a live one) proposes
// clocked time and stock cost for it; the proposal opens in "Add to Jobs" on
// that record's Builder, filled in and with nothing to save or send; the
// author previews and saves it (the assistant's own patch, byte for byte) and
// sends it with the Builder's confirmation; another person approves it.
const ns = 'northstar.app:';
const JOBS = ns + 'entity.custom_jobs';

test('an assistant’s additions to a record type in use open in the form, and go live only as previewed', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, handle, visit, builder, actor, active } = session;
      const { tenantId, environmentId } = session;
      const made = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Jobs',
          previewLink: ns + 'entity.item',
          previewLinkLabel: 'Product',
          previewLines: 'Work lines',
          previewValue: 'Quantity',
          previewType: 'exactDecimal',
          previewStock: 'demandAndTakeWithCost',
        }),
        'plain record type',
      );
      const grant = planGrant(f, made.permissions);
      for (const name of ['read', 'create', 'update'])
        await grant(ns + 'permission.custom_jobs_' + name);
      const pages = await staffPages(f, visit);
      let job: string;
      try {
        const item = await pages.createItem();
        job = await pages.enterDocument(
          'Jobs',
          'custom_jobs',
          {
            values: { name: 'Job 1' },
            links: { location: { search: 'North depot', id: f.locationId } },
          },
          [
            {
              values: { description: 'Seals', quantity: '2' },
              links: { product: { search: 'Seal kit', id: item } },
            },
          ],
        );
      } finally {
        await pages.close();
      }
      const jobBuilder =
        '/?' +
        new URLSearchParams({
          surface: ns + 'surface.custom_jobs_detail_preview',
          record: job,
        });

      // By hand: time alone stores nothing new, so it is not sent for review
      // by itself, and the page says so; nothing can be saved from it.
      const plain = await visit(jobBuilder);
      assert.equal(plain.status, 200, 'no Builder on the job');
      assert.match(plain.html, /<summary>Add to Jobs<\/summary>/u);
      assert.match(
        plain.html,
        /cannot be sent for review by itself yet\. Tick it together with another choice here\./u,
      );
      assert.match(
        plain.html,
        /Customer invoice for its lines:<\/strong> not possible\. Its lines have no money field/u,
      );
      const ticked = (...boxes: string[]) =>
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(plain.html, 'previewBase'),
          previewLabel: 'Jobs',
          previewAdd: 'yes',
          ...Object.fromEntries(boxes.map((box) => [box, 'yes'])),
        });
      const alone = await visit(jobBuilder, ticked('previewAddTime'));
      assert.equal(alone.status, 422);
      assert.doesNotMatch(alone.html, /name="previewSave"/u);

      // The assistant proposes both.
      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const answers = [
        {
          name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
          input: { kinds: ['declareJournalCostObject'] },
        },
        {
          name: DRAFT_CUSTOMIZATION_TOOL,
          input: {
            kind: 'changeSet',
            selection: {
              kind: 'recordAdditions',
              target: JOBS,
              timeEntries: true,
              recordCost: true,
            },
          },
        },
      ];
      let asked = 0;
      const model: DraftingModel = {
        modelId: 'scripted-record-additions',
        next() {
          const answer = answers[asked++];
          assert.ok(answer, 'the drafter asked the model once too often');
          return Promise.resolve({
            text: '',
            toolCalls: [{ id: `m${String(asked)}`, ...answer }],
          });
        },
      };
      const opened = await openWriter(f, model);
      let proposal: string;
      try {
        const drafted = await entry.run({}, (view) =>
          opened.service.draftFromRequest(
            'Let people clock in on jobs and put the parts’ cost on them',
            undefined,
            trustedContextForRequestRuntimeView(view),
            { view, queries: queryGateway },
          ),
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        proposal = drafted.patchId;
      } finally {
        await opened.close();
      }

      // It opens filled in; opening offers nothing to save or send.
      const filled = await visit(jobBuilder);
      const section =
        /<summary>Saved additions to Jobs<\/summary>([\s\S]*?)<\/form>/u.exec(
          filled.html,
        )?.[1];
      assert.ok(section, 'the proposal does not open in the form');
      for (const box of ['previewAddTime', 'previewAddCost'])
        assert.ok(
          section.includes(`name="${box}" value="yes" checked`),
          box + ' is not ticked',
        );
      assert.doesNotMatch(filled.html, /name="preview(?:Save|Review)"/u);
      assert.ok(!filled.html.includes(proposal), 'the patch ID leaked');

      // Preview, then Save: the token stands for these two boxes only.
      const form = ticked('previewAddTime', 'previewAddCost');
      const previewed = await visit(jobBuilder, form);
      assert.equal(previewed.status, 200, 'no preview');
      assert.match(
        previewed.html,
        /They have no time from before this goes live\./u,
      );
      const token = field(previewed.html, 'previewSave');
      const other = ticked('previewAddCost');
      other.set('previewSave', token);
      assert.doesNotMatch(
        (await visit(jobBuilder, other)).html,
        /Draft (?:already )?saved/u,
        'a token saved other choices than those previewed',
      );
      form.set('previewSave', token);
      const saved = await visit(jobBuilder, form);
      assert.match(saved.html, /Draft already saved/u);
      const review = field(saved.html, 'previewReview');
      assert.equal(review.split('.')[0], proposal, 'not the assistant’s patch');

      // Send, with the confirmation of this very preview; other boxes with
      // the same review token send nothing.
      other.delete('previewSave');
      other.set('previewReview', review);
      assert.doesNotMatch(
        (await visit(jobBuilder, other)).html,
        /Sent for review/u,
        'a review token sent other choices than those shown',
      );
      form.delete('previewSave');
      form.set('previewReview', review);
      const sent = await visit(jobBuilder, form);
      assert.match(sent.html, /Sent for review/u);
      const live = await activateReviewed(session, proposal);
      assert.equal((await active()).release, live.release);
      const stored = await pool.query(
        `SELECT channel, authored_by FROM platform.customization_patches
          WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
        [tenantId, environmentId, proposal],
      );
      assert.deepEqual(stored.rows, [
        { channel: 'conversationalAi', authored_by: actor.principalId },
      ]);

      // Live: both are there on the old job's page, and not offered again.
      const after = await visit(jobBuilder);
      assert.equal(after.status, 200);
      assert.match(
        after.html,
        /Jobs already has clocked time and the cost of taken stock\./u,
      );
      assert.doesNotMatch(after.html, /name="previewAdd(?:Time|Cost)"/u);
    },
    { drafts: true },
  );
});
