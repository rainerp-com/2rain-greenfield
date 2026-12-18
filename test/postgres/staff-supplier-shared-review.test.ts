// postgres-suite: postgres-84 (estimate 240 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import { draftSupplierSettlement } from '../../packages/customization/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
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

async function openWriter(f: { pool: unknown }) {
  const authoredPath = 'apps/web/release/app.authored.json';
  const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as {
    package: { packageId: string };
  };
  const port = (f.pool as { options: { port: number } }).options.port;
  return openCustomizationService({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      authored.package.packageId,
    ),
    firstPartyAuthored: authored,
    compiledApplication: JSON.parse(
      await readFile('apps/web/release/app.compiled.json', 'utf8'),
    ),
    databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
    tenantSlug: 'staff-browser',
    migrationsDirectory: 'db/migrations',
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
}

// BUILDER-SUPPLIER-CONFIRM-1: a supplier settlement saved for the signed-in
// author through the AI channel is reopened in the Builder, previewed, saved
// (reusing the AI patch) and submitted with the Builder's own single-use
// confirmation. Before this packet the submit was refused
// (CUSTOMIZE_CHANGE_NOT_FOUND): the supplier screen sent no confirmation.
test('a saved AI-channel supplier settlement reopened in the Builder reuses its patch, submits with a fresh confirmation and is approved by another reviewer', async () => {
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

      // 1. Seed: the author's AI-channel save of the exact supplier change.
      const opened = await openWriter(f);
      let aiPatch: string;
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
          const value =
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
});
