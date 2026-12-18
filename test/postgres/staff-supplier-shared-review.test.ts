// postgres-suite: postgres-84 (estimate 240 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  draftSupplierSettlement,
  savedSupplierSettlement,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffFieldPreview } from '../../packages/postgres-provider/src/staff-field-preview.js';
import {
  staffRequestEntry,
  withReadSnapshot,
} from '../../packages/postgres-provider/src/request-context.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const KEYS = [
  'previewPayableTarget',
  'previewLabel',
  'previewBillPrefix',
  'previewPayment',
  'previewPaymentPrefix',
  'previewAllocation',
] as const;

async function openWriter(f: { pool: unknown }, model?: DraftingModel) {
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
    ...(model && { draftingModel: () => Promise.resolve(model) }),
  });
}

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

// BUILDER-SUPPLIER-CONFIRM-1 negatives. Another author's AI-channel patch is
// neither filled in nor submittable, even when the Builder save reuses it; a
// stored payload whose digest matches but whose replay fails is refused; a
// changed choice saves its own Customize patch; a held review token is stale
// after a policy-epoch or release change; and a confirmation is single-use.
test('the supplier confirmation admits only the author, the exact saved change and one use', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, actor, active } = session;
      const { tenantId, environmentId } = session;
      const before = await active();
      const authored = canonicalAuthoredProjection(before.definition);
      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const stored = async (patchId: string) =>
        (
          await pool.query(
            `SELECT channel, authored_by FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
            [tenantId, environmentId, patchId],
          )
        ).rows[0] as { channel: string; authored_by: string } | undefined;
      const preparations = async () =>
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2`,
            [tenantId, environmentId],
          )
        ).rows[0].n as number;
      const section = (html: string) =>
        html.match(
          /<summary>Saved supplier bills and payments<\/summary>([\s\S]*?)<\/details>/u,
        )?.[1];
      const unavailable = (message: string) => (error: unknown) => {
        assert.ok(
          error instanceof Error &&
            'code' in error &&
            error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND',
          message + ': ' + String(error),
        );
        return true;
      };
      const terms = (label: string, prefix: string) => ({
        label,
        choice: {
          target: ns + 'entity.party',
          prefix,
          paymentLabel: label + ' payment',
          paymentPrefix: prefix + 'P',
          applicationLabel: label + ' allocation',
        },
      });
      const formFor = (
        base: string,
        { label, choice }: ReturnType<typeof terms>,
      ) =>
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: base,
          previewType: 'text',
          previewPayableTarget: choice.target,
          previewLabel: label,
          previewBillPrefix: choice.prefix,
          previewPayment: choice.paymentLabel,
          previewPaymentPrefix: choice.paymentPrefix,
          previewAllocation: choice.applicationLabel,
        });
      // Preview, save, return the review token from the page.
      const saveThrough = async (form: URLSearchParams) => {
        const previewed = await visit(builder, form);
        assert.equal(previewed.status, 200, 'no supplier preview');
        const saving = new URLSearchParams(form);
        saving.set('previewSave', field(previewed.html, 'previewSave'));
        const saved = await visit(builder, saving);
        assert.equal(saved.status, 200, 'no supplier save');
        return { html: saved.html, token: field(saved.html, 'previewReview') };
      };
      const target = (t: ReturnType<typeof terms>) => ({
        recordSurfaceId: ns + 'surface.location_detail',
        builderSurfaceId: ns + 'surface.location_detail_preview',
        queryId: ns + 'query.location_get',
        entityId: ns + 'entity.location',
        label: t.label,
        previewBase: 'direct',
        payable: t.choice,
      });

      // A second staff member holding the same author grant.
      const otherPrincipal = randomUUID();
      await f.pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Other author','attended','active')",
        [tenantId, environmentId, otherPrincipal, randomBytes(32)],
      );
      const joined = await f.pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         SELECT tenant_id,environment_id,role_id,gen_random_uuid(),$3
           FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key='preview-author'`,
        [tenantId, environmentId, otherPrincipal],
      );
      assert.equal(joined.rowCount, 1);
      const otherHandle = await sessionFor(f, otherPrincipal);
      const otherActor = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(otherHandle),
        foreground: false,
      })).enter({});
      const writer = await openWriter(f);
      const seeded: Record<'other' | 'tampered' | 'own', string> = {
        other: '',
        tampered: '',
        own: '',
      };
      const other = terms('Other supplier bill', 'OB');
      const tampered = terms('Tampered supplier bill', 'TB');
      const own = terms('Own supplier bill', 'WB');
      let tamperedOutcome: Awaited<ReturnType<typeof writer.service.draft>>;
      try {
        // Another principal's AI-channel save of an identical change.
        const otherDraft = await writer.service.draft(
          draftSupplierSettlement(authored, other.label, other.choice),
          'conversationalAi',
          undefined,
          otherActor,
        );
        assert.ok(otherDraft.status === 'drafted', JSON.stringify(otherDraft));
        seeded.other = otherDraft.patchId;
        // The author's own AI-channel save that is not a supplier settlement
        // the replay rebuilds: the same change plus one extra field.
        const clean = draftSupplierSettlement(
          authored,
          tampered.label,
          tampered.choice,
        ) as { kind: 'changeSet'; patches: unknown[] };
        const extra = {
          ...clean,
          patches: [
            ...clean.patches,
            {
              kind: 'addField',
              entity: ns + 'entity.party',
              field: { type: 'text', label: 'Tampered note' },
              screens: 'record',
            },
          ],
        };
        assert.equal(savedSupplierSettlement(authored, extra), undefined);
        tamperedOutcome = await writer.service.draft(
          extra,
          'conversationalAi',
          undefined,
          actor,
        );
        assert.ok(
          tamperedOutcome.status === 'drafted',
          JSON.stringify(tamperedOutcome),
        );
        seeded.tampered = tamperedOutcome.patchId;
      } finally {
        await writer.close();
      }
      assert.deepEqual(await stored(seeded.other), {
        channel: 'conversationalAi',
        authored_by: otherPrincipal,
      });
      const prepared = await preparations();

      // 1. Neither foreign nor tampered patch fills the Builder.
      const blank = await visit(builder);
      assert.equal(blank.status, 200);
      assert.equal(section(blank.html), undefined, 'a foreign patch filled');
      const base = field(blank.html, 'previewBase');

      // 2. Typing the other author's choices reuses their patch on save,
      // but the confirmed submit is refused by the ownership check.
      const foreign = await saveThrough(formFor(base, other));
      assert.equal(foreign.token.split('.')[0], seeded.other);
      const foreignForm = formFor(base, other);
      foreignForm.set('previewReview', foreign.token);
      assert.equal(
        (await visit(builder, foreignForm)).status,
        403,
        "another author's AI patch was submitted",
      );
      assert.equal(await preparations(), prepared);

      // 3. A screen whose save lands on the tampered patch confirms its own
      // rebuilt change; the stored bytes differ, so it is refused.
      const tamperedScreen = staffFieldPreview(review.runtime, queryGateway, {
        key: randomBytes(32),
        write: async () => tamperedOutcome,
        submit: review.prepare,
      });
      const shown = await withReadSnapshot(review.runtime, () =>
        entry.run({}, (view) => tamperedScreen(view, target(tampered))),
      );
      assert.ok(shown && 'draft' in shown && shown.draft.submit);
      const receipt = await shown.draft.save(shown.draft.token);
      assert.ok(typeof receipt === 'object' && 'reviewToken' in receipt);
      assert.equal(receipt.reviewToken.split('.')[0], seeded.tampered);
      await assert.rejects(
        shown.draft.submit(receipt.reviewToken),
        unavailable('a tampered AI patch was confirmed'),
      );
      assert.equal(await preparations(), prepared);

      // 4. The author's own clean AI save is filled in and reused.
      const ownWriter = await openWriter(f);
      try {
        const drafted = await ownWriter.service.draft(
          draftSupplierSettlement(authored, own.label, own.choice),
          'conversationalAi',
          undefined,
          actor,
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        seeded.own = drafted.patchId;
      } finally {
        await ownWriter.close();
      }
      const filled = await visit(builder);
      assert.ok(section(filled.html), 'the own AI patch was not filled in');
      const held = await saveThrough(formFor(base, own));
      assert.equal(held.token.split('.')[0], seeded.own);
      assert.match(held.html, /Draft already saved/u);

      // A changed choice cannot submit with the held token ...
      const changed = formFor(base, own);
      changed.set('previewPaymentPrefix', 'EDIT');
      changed.set('previewReview', held.token);
      assert.equal((await visit(builder, changed)).status, 409);
      // ... and saving it is a new Customize patch, not the AI one.
      changed.delete('previewReview');
      const edited = await saveThrough(changed);
      const editedPatch = edited.token.split('.')[0]!;
      assert.notEqual(editedPatch, seeded.own);
      assert.equal((await stored(editedPatch))?.channel, 'visualBuilder');
      assert.equal(await preparations(), prepared);

      // A policy-epoch change before submit makes the held token stale.
      // Revoke and restore one unrelated grant: same grants, newer epoch.
      const toggle = async (revoked: boolean) => {
        const result = await f.pool.query(
          `UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN now() ELSE NULL END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$4`,
          [tenantId, environmentId, revoked, ns + 'permission.item_read'],
        );
        assert.equal(result.rowCount, 1);
      };
      await toggle(true);
      await toggle(false);
      const stale = formFor(base, own);
      stale.set('previewReview', held.token);
      assert.equal((await visit(builder, stale)).status, 409);
      assert.equal(await preparations(), prepared);

      // 5. The confirmation is single-use: the service consumes it on the
      // first call, so a second call with the same proof, during or after
      // the submission, is refused.
      let captured: Parameters<typeof review.prepare> | undefined;
      let second: unknown;
      const screen = staffFieldPreview(review.runtime, queryGateway, {
        key: randomBytes(32),
        write: review.draft,
        submit: async (...args) => {
          captured = args;
          const result = await review.prepare(...args);
          second = await review
            .prepare(...args)
            .catch((error: unknown) => error);
          return result;
        },
      });
      const fresh = await withReadSnapshot(review.runtime, () =>
        entry.run({}, (view) => screen(view, target(own))),
      );
      assert.ok(fresh && 'draft' in fresh && fresh.draft.submit);
      const freshReceipt = await fresh.draft.save(fresh.draft.token);
      assert.ok(
        typeof freshReceipt === 'object' && 'reviewToken' in freshReceipt,
      );
      assert.equal(freshReceipt.status, 'reused');
      assert.equal(freshReceipt.reviewToken.split('.')[0], seeded.own);
      assert.equal(
        await fresh.draft.submit(freshReceipt.reviewToken),
        'submitted',
      );
      assert.equal(await preparations(), prepared + 1);
      unavailable('a confirmation was used twice')(second);
      const heldArgs = captured as
        Parameters<typeof review.prepare> | undefined;
      assert.ok(heldArgs?.[3], 'no confirmation reached the service');
      await assert.rejects(
        review.prepare(...heldArgs),
        unavailable('a held confirmation was replayed'),
      );
      assert.equal(await preparations(), prepared + 1);

      // 6. After approval and activation the held review token is stale.
      const pending = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, seeded.own],
      );
      assert.equal(pending.rowCount, 1);
      await review.approve(
        pending.rows[0].terms.preparation,
        actor.principalId,
      );
      assert.equal((await review.activate(seeded.own)).status, 'activated');
      assert.notEqual((await active()).release, before.release);
      const replay = formFor(base, own);
      replay.set('previewReview', held.token);
      assert.equal((await visit(builder, replay)).status, 409);
      assert.equal(await preparations(), prepared + 1);
    },
    { drafts: true },
  );
});
