// postgres-suite: postgres-108 (estimate 359 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  draftSupplierSettlement,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { openWriter } from '../helpers/staff-ai-writer.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const KEYS = [
  'previewPayableTarget',
  'previewLabel',
  'previewBillPrefix',
  'previewPayment',
  'previewPaymentPrefix',
  'previewAllocation',
] as const;

// BUILDER-SUPPLIER-CONFIRM-1: a supplier settlement saved for the signed-in
// author through the AI channel is reopened in the Builder, previewed, saved
// (reusing the AI patch) and submitted with the Builder's own single-use
// confirmation. Before this packet the submit was refused
// (CUSTOMIZE_CHANGE_NOT_FOUND): the supplier screen sent no confirmation.
async function aiSupplierJourney(seed: 'service' | 'scriptedModel') {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, actor, active } = session;
      const { tenantId, environmentId } = session;
      const before = await active();
      const choice = {
        target: ns + 'entity.party',
        prefix: 'AB',
        paymentLabel: 'AI supplier payment',
        paymentPrefix: 'AP',
        applicationLabel: 'AI supplier allocation',
      };
      const label = 'AI supplier bill';
      const expected = {
        previewPayableTarget: choice.target,
        previewLabel: label,
        previewBillPrefix: choice.prefix,
        previewPayment: choice.paymentLabel,
        previewPaymentPrefix: choice.paymentPrefix,
        previewAllocation: choice.applicationLabel,
      };
      const stored = async (patchId: string) =>
        (
          await pool.query(
            `SELECT channel, authored_by FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
            [tenantId, environmentId, patchId],
          )
        ).rows[0] as { channel: string; authored_by: string } | undefined;
      const preparedFor = async (patchId: string) =>
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, patchId],
          )
        ).rows[0].n as number;
      const section = (html: string) =>
        html.match(
          /<summary>Saved supplier bills and payments<\/summary>([\s\S]*?)<\/details>/u,
        )?.[1];

      // 1. Seed: the author's AI-channel save of the exact supplier change,
      // either through the service's draft call or a scripted model turn.
      let aiPatch: string;
      if (seed === 'service') {
        const opened = await openWriter(f);
        try {
          const patch = draftSupplierSettlement(
            canonicalAuthoredProjection(before.definition),
            label,
            choice,
          );
          assert.ok(patch, 'no supplier settlement draft');
          const drafted = await opened.service.draft(
            patch,
            'conversationalAi',
            undefined,
            actor,
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          aiPatch = drafted.patchId;
        } finally {
          await opened.close();
        }
      } else {
        // The scripted model picks only a supplier type it was offered.
        const { entry, queryGateway } = await staffDocumentGateway(f, handle);
        const seen: unknown[] = [];
        const answers = [
          {
            name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
          },
          {
            name: DRAFT_CUSTOMIZATION_TOOL,
            input: {
              kind: 'changeSet',
              selection: { kind: 'supplierSettlement', label, ...choice },
            },
          },
        ];
        const model: DraftingModel = {
          modelId: 'scripted-supplier-settlement',
          next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            assert.ok(answer, 'the drafter asked the model once too often');
            return Promise.resolve({
              text: '',
              toolCalls: [{ id: `m${String(seen.length)}`, ...answer }],
            });
          },
        };
        const opened = await openWriter(f, model);
        try {
          const drafted = await entry.run({}, (view) =>
            opened.service.draftFromRequest(
              'Set up supplier bills and payments',
              undefined,
              trustedContextForRequestRuntimeView(view),
              { view, queries: queryGateway },
            ),
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          aiPatch = drafted.patchId;
        } finally {
          await opened.close();
        }
        const offered = JSON.stringify(seen[1]);
        assert.match(offered, /supplierSettlement/u, 'no supplier offered');
        assert.ok(offered.includes(choice.target), 'party not offered');
      }
      assert.deepEqual(await stored(aiPatch), {
        channel: 'conversationalAi',
        authored_by: actor.principalId,
      });

      // 2. A plain Builder visit fills the seeded choices; the form posts
      // back only what the page shows.
      const confirm = async () => {
        const page = await visit(builder);
        assert.equal(page.status, 200);
        const saved = section(page.html);
        assert.ok(saved, 'reopen: the AI supplier settlement was not filled');
        assert.doesNotMatch(saved, /previewSave|previewReview/u);
        assert.ok(!saved.includes(aiPatch), 'reopen: the patch ID leaked');
        const shown = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(saved, 'previewBase'),
        });
        for (const key of KEYS) {
          const value: string | undefined =
            key === 'previewPayableTarget'
              ? saved.match(/<option value="([^"]+)" selected>/u)?.[1]
              : saved.match(
                  new RegExp('name="' + key + '"[^>]*value="([^"]*)"', 'u'),
                )?.[1];
          assert.equal(value, expected[key], 'reopen: wrong ' + key);
          shown.set(key, value!);
        }
        const previewed = await visit(builder, shown);
        assert.equal(previewed.status, 200, 'no supplier preview');
        for (const key of KEYS.slice(1))
          assert.match(
            previewed.html,
            new RegExp('name="' + key + '"[^>]*value="' + expected[key] + '"'),
            'preview: changed ' + key,
          );
        const form = new URLSearchParams(shown);
        form.set('previewSave', field(previewed.html, 'previewSave'));
        const savedPage = await visit(builder, form);
        assert.equal(savedPage.status, 200, 'no supplier save');
        assert.match(savedPage.html, /Draft already saved/u);
        const token = field(savedPage.html, 'previewReview');
        assert.equal(token.split('.')[0], aiPatch, 'save: not the AI patch');
        form.delete('previewSave');
        return { form, token };
      };
      const held = await confirm();
      held.form.set('previewReview', held.token);
      assert.equal((await active()).release, before.release);

      // 3. Submit: the reused AI patch is sent for review.
      const sent = await visit(builder, held.form);
      assert.equal(sent.status, 200, 'the confirmed AI supplier was refused');
      assert.match(sent.html, /Sent for review/u);
      assert.equal(await preparedFor(aiPatch), 1);
      assert.equal((await active()).release, before.release);

      // 4. A different reviewer sees the expected terms and approves.
      const pending = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, aiPatch],
      );
      assert.equal(pending.rowCount, 1);
      const terms = pending.rows[0].terms;
      for (const name of [label, choice.paymentLabel, choice.applicationLabel])
        assert.ok(String(terms.diff).includes(name), 'terms lost ' + name);
      const { approver } = await review.approve(
        terms.preparation,
        actor.principalId,
      );
      assert.notEqual(approver, actor.principalId);
      assert.equal((await review.activate(aiPatch)).status, 'activated');
      const model = await active();
      assert.equal(model.release, terms.candidate);
      // Provenance stays the AI draft's.
      assert.deepEqual(await stored(aiPatch), {
        channel: 'conversationalAi',
        authored_by: actor.principalId,
      });
    },
    { drafts: true },
  );
}

test('a saved AI-channel supplier settlement reopened in the Builder reuses its patch, submits with a fresh confirmation and is approved by another reviewer', () =>
  aiSupplierJourney('service'));

// Step 5: the scripted (never live) provider is offered the same supplier
// choices the Builder offers; its save takes the same reviewed path.
test('a scripted AI supplier settlement is reopened by hand, reused and independently reviewed', () =>
  aiSupplierJourney('scriptedModel'));
