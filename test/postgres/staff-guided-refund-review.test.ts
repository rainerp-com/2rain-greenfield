// postgres-suite: postgres-21 (estimate 692 s)
import '../helpers/use-orders-design.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { staffRefundDraft } from '../../packages/postgres-provider/src/staff-refund-draft.js';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  canonicalAuthoredProjection,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  bindOpenItems,
  isOpenItemTargetIssue,
} from '../../packages/canonical-model/src/open-item.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { staffRefundPreview } from '../../packages/postgres-provider/src/staff-field-preview.js';
import { planGrant } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  matchesCustomerCreditRefund,
  withoutEngineButtons,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  withReadSnapshot,
  withTrustedRequestRead,
} from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  activateReviewed,
  publishCustomerCredit,
} from '../helpers/staff-customer-credit.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// BUILDER-AI-REVIEW-1: can a saved guided AI refund cross into the signed-in
// staff review route? A signed-in author drafts a listed customer refund in
// plain English through the real service (scripted model), then submits the
// saved patch through the same service call the signed-in "Send for review"
// uses (prepareStaffReview), with the generation read from the author's own
// issued view. Without a fresh Builder confirmation the AI
// proposal is refused: nothing is prepared, approved or activated. The
// smallest missing link is in docs/execution/audits/BUILDER-AI-REVIEW-1-boundary.md.
test('a saved guided AI refund is refused by the signed-in staff review route, and nothing is prepared or published', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const ns = 'northstar.app:';
      const credit = ns + 'entity.custom_customer_receipt';
      const { session, paid } = await publishCustomerCredit(f);
      const { entry, queryGateway } = await staffDocumentGateway(
        f,
        session.handle,
      );

      // The scripted model: choose the open-item kinds, then send the listed
      // refund selection. It never writes a member or an unlisted ID.
      const answers = [
        {
          name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
          input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        {
          name: DRAFT_CUSTOMIZATION_TOOL,
          input: {
            kind: 'changeSet',
            selection: {
              kind: 'customerCreditRefund',
              credit,
              label: 'Guided refund',
              applicationLabel: 'Guided refund application',
              prefix: 'GR',
            },
          },
        },
      ];
      let turn = 0;
      const model: DraftingModel = {
        modelId: 'guided-refund-review',
        next() {
          const answer = answers[turn];
          turn += 1;
          assert.ok(answer, 'the drafter asked the model once too often');
          return Promise.resolve({
            text: '',
            toolCalls: [{ id: `t${String(turn)}`, ...answer }],
          });
        },
      };
      const authoredPath = 'apps/web/release/app.authored.json';
      const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as {
        package: { packageId: string };
      };
      const port = (f.pool as unknown as { options: { port: number } }).options
        .port;
      const opened = await openCustomizationService({
        acknowledgement: readUnboundPermissionAcknowledgementFor(
          authoredPath,
          authored.package.packageId,
        ),
        firstPartyAuthored: authored,
        compiledApplication: readCompiledRelease(
          'apps/web/release/app.compiled',
        ),
        databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        draftingModel: () => Promise.resolve(model),
      });
      try {
        const preparations = async () =>
          (
            await f.pool.query(
              `SELECT count(*)::int AS n FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2`,
              [tenantId, environmentId],
            )
          ).rows[0].n as number;
        const approvals = async () =>
          (
            await f.pool.query(
              `SELECT count(*)::int AS n FROM platform.release_approvals
                WHERE tenant_id=$1 AND environment_id=$2`,
              [tenantId, environmentId],
            )
          ).rows[0].n as number;
        const prepared = await preparations();
        const approved = await approvals();

        // 1. The signed-in author's guided AI draft is saved.
        const drafted = await entry.run({}, (view) =>
          opened.service.draftFromRequest(
            'Refund a customer their available credit in cash',
            undefined,
            trustedContextForRequestRuntimeView(view),
            { view, queries: queryGateway },
          ),
        );
        assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
        assert.ok(drafted.status === 'drafted');
        const saved = (
          await f.pool.query(
            `SELECT channel, authored_by, patch_kind, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
            [tenantId, environmentId, drafted.patchId],
          )
        ).rows[0] as {
          channel: string;
          authored_by: string;
          patch_kind: string;
          payload: string;
        };
        assert.equal(saved.channel, 'conversationalAi');
        assert.equal(saved.authored_by, session.actor.principalId);
        assert.equal(saved.patch_kind, 'changeSet');
        const parent = canonicalAuthoredProjection(
          (await session.active()).definition,
        ) as unknown as Record<string, unknown>;
        // The saved proposal is exactly a refund staff review would replay.
        assert.ok(
          matchesCustomerCreditRefund(
            parent,
            withoutEngineButtons(JSON.parse(saved.payload)),
          ),
          'the guided refund would not pass the staff review replay',
        );

        // 2. The author submits it through the staff review service call,
        // with the generation their own issued view and read snapshot give.
        const submit = () =>
          entry.run({}, async (view) => {
            const actor = trustedContextForRequestRuntimeView(view);
            const policyEpoch = await withReadSnapshot(pool, () =>
              withTrustedRequestRead(pool, actor, (_client, snapshot) =>
                Promise.resolve(snapshot?.policyVersion),
              ),
            );
            assert.ok(policyEpoch, 'no policy epoch for the signed-in view');
            return f.review!.prepare(drafted.patchId, actor, {
              pointerId: view.pointer.pointerId,
              releaseId: view.release.releaseId,
              fence: view.pointer.fence,
              policyEpoch,
            });
          });
        await assert.rejects(
          submit(),
          (error: unknown) => {
            assert.ok(
              error instanceof Error &&
                'code' in error &&
                error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND',
              'review: the guided AI refund crossed into staff review',
            );
            return true;
          },
          'review: the guided AI refund crossed into staff review',
        );

        // 3. Nothing was prepared, approved or published.
        assert.equal(await preparations(), prepared, 'a review was prepared');
        assert.equal(await approvals(), approved, 'an approval was recorded');
        assert.equal(
          (await session.active()).release,
          paid.release,
          'the guided refund was published',
        );
      } finally {
        await opened.close();
      }
    },
    { drafts: true },
  );
});

// BUILDER-SHARED-REVIEW-1: the same saved guided AI refund reaches review
// only through the person's own fresh signed-in Builder confirmation. They
// enter the identical choices on the existing refund form; the save reuses
// the AI patch (same parent and digest); the refund screen verifies its own
// signed review token and confirms the change it rebuilt, which the service
// proves byte for byte against the stored patch. Submission by ID alone, a
// different change, a changed choice and an older policy epoch are refused.
// A different staff member then approves, and activation publishes it.
test('a fresh signed-in Builder confirmation of the identical guided refund reuses it, submits it and publishes it after independent review', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const review = f.review;
      const pool = review.runtime;
      const { tenantId, environmentId } = f.realm;
      const ns = 'northstar.app:';
      const credit = ns + 'entity.custom_customer_receipt';
      const names = {
        label: 'Guided refund',
        application: 'Guided refund application',
        prefix: 'GR',
      };
      const { session, paid } = await publishCustomerCredit(f);
      const { visit, builder, handle } = session;
      const { entry, queryGateway } = await staffDocumentGateway(
        f,
        session.handle,
      );
      const answers = [
        {
          name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
          input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        {
          name: DRAFT_CUSTOMIZATION_TOOL,
          input: {
            kind: 'changeSet',
            selection: {
              kind: 'customerCreditRefund',
              credit,
              label: names.label,
              applicationLabel: names.application,
              prefix: names.prefix,
            },
          },
        },
      ];
      let turn = 0;
      const model: DraftingModel = {
        modelId: 'guided-refund-shared-review',
        next() {
          const answer = answers[turn];
          turn += 1;
          assert.ok(answer, 'the drafter asked the model once too often');
          return Promise.resolve({
            text: '',
            toolCalls: [{ id: `s${String(turn)}`, ...answer }],
          });
        },
      };
      const authoredPath = 'apps/web/release/app.authored.json';
      const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as {
        package: { packageId: string };
      };
      const port = (f.pool as unknown as { options: { port: number } }).options
        .port;
      const opened = await openCustomizationService({
        acknowledgement: readUnboundPermissionAcknowledgementFor(
          authoredPath,
          authored.package.packageId,
        ),
        firstPartyAuthored: authored,
        compiledApplication: readCompiledRelease(
          'apps/web/release/app.compiled',
        ),
        databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        draftingModel: () => Promise.resolve(model),
      });
      try {
        const stored = async (patchId: string) =>
          (
            await f.pool.query(
              `SELECT channel, authored_by FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
              [tenantId, environmentId, patchId],
            )
          ).rows[0] as { channel: string; authored_by: string };
        const preparedFor = async (patchId: string) =>
          (
            await f.pool.query(
              `SELECT count(*)::int AS n FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
              [tenantId, environmentId, patchId],
            )
          ).rows[0].n as number;
        const unavailable = (message: string) => (error: unknown) => {
          assert.ok(
            error instanceof Error &&
              'code' in error &&
              error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND',
            message,
          );
          return true;
        };

        // BUILDER-SHARED-REOPEN-1: the Builder's refund form, as served.
        const reopened = (html: string) =>
          html.match(
            /<summary>Saved customer refund<\/summary>([\s\S]*?)<\/details>/u,
          )?.[1];
        const filled = (section: string, key: string) => {
          const value =
            key === 'previewRefundCredit'
              ? section.match(/<option value="([^"]+)" selected>/u)?.[1]
              : section.match(
                  new RegExp('name="' + key + '"[^>]*value="([^"]*)"', 'u'),
                )?.[1];
          assert.ok(value, 'reopen: the saved refund did not fill ' + key);
          return value;
        };
        const blank = await visit(builder);
        assert.equal(blank.status, 200);
        assert.equal(
          reopened(blank.html),
          undefined,
          'reopen: a refund was filled in before any was saved',
        );

        // 1. The guided AI draft is saved for the signed-in author.
        const drafted = await entry.run({}, (view) =>
          opened.service.draftFromRequest(
            'Refund a customer their available credit in cash',
            undefined,
            trustedContextForRequestRuntimeView(view),
            { view, queries: queryGateway },
          ),
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        const aiPatch = drafted.patchId;
        assert.deepEqual(await stored(aiPatch), {
          channel: 'conversationalAi',
          authored_by: session.actor.principalId,
        });

        // 2. The review service call, with the author's own generation,
        // refuses both the ID alone and a copy of the exact change that
        // did not come from a confirmed screen.
        const generation = async (
          view: Parameters<Parameters<typeof entry.run>[1]>[0],
        ) => {
          const actor = trustedContextForRequestRuntimeView(view);
          const policyEpoch = await withReadSnapshot(pool, () =>
            withTrustedRequestRead(pool, actor, (_client, snapshot) =>
              Promise.resolve(snapshot?.policyVersion),
            ),
          );
          assert.ok(policyEpoch, 'no policy epoch for the signed-in view');
          return {
            actor,
            base: {
              pointerId: view.pointer.pointerId,
              releaseId: view.release.releaseId,
              fence: view.pointer.fence,
              policyEpoch,
            },
          };
        };
        await assert.rejects(
          entry.run({}, async (view) => {
            const { actor, base } = await generation(view);
            return review.prepare(aiPatch, actor, base);
          }),
          unavailable('shared: the AI refund was submitted by its ID alone'),
          'shared: the AI refund was submitted by its ID alone',
        );
        await assert.rejects(
          entry.run({}, async (view) => {
            const { actor, base } = await generation(view);
            const other = await staffRefundPreview(
              queryGateway,
              view,
              (await session.active())
                .definition as unknown as VersionedNormalizedApplicationPackage,
              {
                credit,
                label: names.label,
                applicationLabel: names.application,
                prefix: names.prefix,
              },
            );
            assert.ok(other.status === 'preview');
            return review.prepare(aiPatch, actor, base, {
              patchId: aiPatch,
              change: other.change,
            });
          }),
          unavailable('shared: plain data was accepted as screen confirmation'),
          'shared: plain data was accepted as screen confirmation',
        );
        // Simulate a save returning the wrong patch ID. Even a real review
        // token for those other choices must fail the byte comparison.
        const otherScreen = staffRefundDraft(pool, queryGateway, {
          key: randomBytes(32),
          write: async () => drafted,
          submit: review.prepare,
        });
        const other = await withReadSnapshot(pool, () =>
          entry.run({}, (view) =>
            otherScreen(
              view,
              {
                recordSurfaceId: ns + 'surface.location_detail',
                builderSurfaceId: ns + 'surface.location_detail_preview',
                queryId: ns + 'query.location_get',
                entityId: ns + 'entity.location',
              },
              {
                credit,
                label: names.label,
                applicationLabel: names.application,
                prefix: 'GX',
              },
            ),
          ),
        );
        assert.ok(other && 'draft' in other && other.draft.submit);
        const receipt = await other.draft.save(other.draft.token);
        assert.ok(typeof receipt === 'object' && 'reviewToken' in receipt);
        await assert.rejects(
          other.draft.submit(receipt.reviewToken),
          unavailable('shared: a different refund confirmed the AI patch'),
          'shared: a different refund confirmed the AI patch',
        );
        assert.equal(await preparedFor(aiPatch), 0);

        // 3. BUILDER-SHARED-REOPEN-1: the author opens the Builder and the
        // saved proposal is filled in. The form posts back exactly what the
        // page shows, never the test's own choices: preview, then save,
        // which reuses the AI patch and offers its review token.
        const confirm = async () => {
          const page = await visit(builder);
          assert.equal(page.status, 200);
          const section = reopened(page.html);
          assert.ok(section, 'reopen: the saved AI refund was not filled in');
          assert.match(section, /Your saved refund draft is filled in/u);
          assert.doesNotMatch(
            section,
            /previewSave|previewRefundReview/u,
            'reopen: the filled form offered a save or review token',
          );
          assert.ok(!section.includes(aiPatch), 'reopen: the patch ID leaked');
          const shown = {
            previewLabel: filled(section, 'previewLabel'),
            previewRefundCredit: filled(section, 'previewRefundCredit'),
            previewRefundPrefix: filled(section, 'previewRefundPrefix'),
            previewRefundApplication: filled(
              section,
              'previewRefundApplication',
            ),
          };
          assert.deepEqual(
            shown,
            {
              previewLabel: names.label,
              previewRefundCredit: credit,
              previewRefundPrefix: names.prefix,
              previewRefundApplication: names.application,
            },
            'reopen: the filled form differs from the saved proposal',
          );
          const form = (extra: Record<string, string> = {}) =>
            new URLSearchParams({
              _csrf: csrf(handle),
              previewBase: field(page.html, 'previewBase'),
              ...shown,
              ...extra,
            });
          const previewed = await visit(builder, form());
          assert.equal(previewed.status, 200, 'no Builder preview');
          const saved = await visit(
            builder,
            form({ previewSave: field(previewed.html, 'previewSave') }),
          );
          assert.equal(saved.status, 200, 'no Builder save');
          assert.match(saved.html, /Draft already saved/u);
          const token = field(saved.html, 'previewRefundReview');
          assert.equal(
            token.split('.')[0],
            aiPatch,
            'shared: the Builder saved another patch than the AI refund',
          );
          return { form, token };
        };
        const held = await confirm();
        // A changed choice cannot use this confirmation.
        const changed = await visit(
          builder,
          held.form({
            previewRefundPrefix: 'GX',
            previewRefundReview: held.token,
          }),
        );
        assert.equal(changed.status, 409, 'a changed choice submitted');
        // A changed choice is a new preview that must be saved on its own:
        // it offers a save, never the saved patch's review.
        const repreview = await visit(
          builder,
          held.form({ previewRefundPrefix: 'GX' }),
        );
        assert.equal(repreview.status, 200);
        assert.ok(field(repreview.html, 'previewSave'));
        assert.doesNotMatch(
          repreview.html,
          /name="previewRefundReview"/u,
          'reopen: a changed choice offered the saved patch for review',
        );
        // A policy change makes the held confirmation stale. OWNER-SEAT-1:
        // the seat already holds this read, so unseat it first; the grant
        // then restores it and bumps the policy epoch either way.
        await unseatOwner(
          f.pool,
          f.realm,
          ns + 'permission.custom_payment_allocation_read',
        );
        await planGrant(
          f,
          paid.permissions,
        )(ns + 'permission.custom_payment_allocation_read');
        const old = await visit(
          builder,
          held.form({ previewRefundReview: held.token }),
        );
        assert.equal(old.status, 409, 'an older policy epoch submitted');
        assert.equal(await preparedFor(aiPatch), 0);
        // Without the live read of the credit the saved refund is not
        // reopened; restoring the read reopens it.
        const receiptRead = async (enabled: boolean) => {
          const result = await f.pool.query(
            `UPDATE platform.current_policy_permission_grants AS g
                SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
               FROM platform.current_policy_roles AS r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                AND g.permission_id=$4`,
            [
              tenantId,
              environmentId,
              enabled,
              ns + 'permission.custom_customer_receipt_read',
            ],
          );
          assert.equal(result.rowCount, 1);
        };
        await receiptRead(false);
        const hidden = await visit(builder);
        assert.equal(hidden.status, 200);
        assert.equal(
          reopened(hidden.html),
          undefined,
          'reopen: a refund of an unreadable credit was filled in',
        );
        await receiptRead(true);

        // 4. A fresh confirmation submits the same patch for review. It is
        // not live until a different staff member approves it.
        const fresh = await confirm();
        const sent = await visit(
          builder,
          fresh.form({ previewRefundReview: fresh.token }),
        );
        assert.equal(sent.status, 200, 'the fresh confirmation was refused');
        assert.match(sent.html, /Sent for review/u);
        assert.equal(
          await preparedFor(aiPatch),
          1,
          'shared: the confirmed AI refund was not prepared for review',
        );
        assert.equal(
          (await session.active()).release,
          paid.release,
          'the refund went live without approval',
        );
        const published = await activateReviewed(session, aiPatch);
        assert.notEqual(published.release, paid.release);
        // A released refund is no longer a saved proposal to reopen.
        const after = await visit(builder);
        assert.equal(after.status, 200);
        assert.equal(
          reopened(after.html),
          undefined,
          'reopen: the released refund was filled in again',
        );

        // 5. The released definition binds the refund to the credit.
        const definition = published.definition;
        const refund = definition.entities.find((e) => e.label === names.label);
        const application = definition.entities.find(
          (e) => e.label === names.application,
        );
        assert.ok(refund && application, 'the refund was not published');
        const bound = bindOpenItems(definition);
        assert.ok(bound.status === 'bound');
        const operations = [...bound.binding.operations.values()];
        const issue = operations.find(
          (b) =>
            isOpenItemTargetIssue(b) &&
            b.issue.item.entityId === refund.entityId,
        );
        assert.ok(issue && isOpenItemTargetIssue(issue));
        assert.deepEqual(
          [
            issue.issue.item.direction,
            issue.issue.item.side,
            issue.issue.item.number.prefix,
            issue.issue.item.lines,
            issue.issue.item.posting?.counterRole.defaultRoleId,
            issue.issue.item.posting?.counterRole.allowedRoleIds,
          ],
          [
            'receivable',
            'debit',
            names.prefix,
            undefined,
            'northstar.ledger:role.cash',
            ['northstar.ledger:role.cash'],
          ],
        );
        const apply = operations.find(
          (b) =>
            b.bindingVersion === 'openItem.apply/v1' &&
            b.target.entityId === refund.entityId,
        );
        assert.ok(apply && apply.bindingVersion === 'openItem.apply/v1');
        assert.deepEqual(issue.apply, apply);
        assert.equal(
          bound.binding.operations.get(issue.applyOperationId),
          apply,
        );
        assert.equal(apply.source.entityId, credit);
        assert.equal(apply.application.entityId, application.entityId);
        // Provenance stays the AI draft's.
        assert.deepEqual(await stored(aiPatch), {
          channel: 'conversationalAi',
          authored_by: session.actor.principalId,
        });
      } finally {
        await opened.close();
      }
    },
    { drafts: true },
  );
});
