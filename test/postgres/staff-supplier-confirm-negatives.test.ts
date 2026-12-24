// postgres-suite: postgres-157 (estimate 180 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import {
  draftSupplierSettlement,
  savedSupplierSettlement,
} from '../../packages/customization/src/index.js';
import { staffFieldPreview } from '../../packages/postgres-provider/src/staff-field-preview.js';
import {
  staffRequestEntry,
  withReadSnapshot,
} from '../../packages/postgres-provider/src/request-context.js';
import { openWriter } from '../helpers/staff-ai-writer.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';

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

      // A second staff member holding the same author grant (OWNER-SEAT-1:
      // the author grant is a row of the owner seat, so they join that role;
      // there is no separate preview-author role any more; batch 245).
      const otherPrincipal = randomUUID();
      await f.pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Other author','attended','active')",
        [tenantId, environmentId, otherPrincipal, randomBytes(32)],
      );
      const joined = await f.pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         SELECT tenant_id,environment_id,role_id,gen_random_uuid(),$3
           FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`,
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

      // 2. Typing the other author's choices no longer hands this author
      // their patch (STAFF-DRAFTS-1, review P2): the save is refused as
      // someone else's change, so there is nothing to submit.
      const foreignPreview = await visit(builder, formFor(base, other));
      assert.equal(foreignPreview.status, 200, 'no supplier preview');
      const foreignSave = formFor(base, other);
      foreignSave.set('previewSave', field(foreignPreview.html, 'previewSave'));
      assert.equal(
        (await visit(builder, foreignSave)).status,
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
