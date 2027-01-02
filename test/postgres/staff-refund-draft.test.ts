// postgres-suite: postgres-14 (estimate 737 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import { readFile } from 'node:fs/promises';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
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
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { readableRefundReferences } from '../../packages/postgres-provider/src/staff-field-preview.js';
import {
  ReadSnapshotPolicyChangedError,
  withReadSnapshot,
} from '../../packages/postgres-provider/src/request-context.js';
import { staffRefundDraft } from '../../packages/postgres-provider/src/staff-refund-draft.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { publishCustomerCredit } from '../helpers/staff-customer-credit.js';
import { field } from '../helpers/staff-preview-client.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// BUILDER-REFUND-DRAFT-1: a customer credit refund through the staff draft
// workflow. The provider rebuilds the refund from the active release for the
// signed-in actor, shows only display fields with a token, and records the
// exact change only on an explicit save that repeats every check. It never
// submits, approves, activates or pays.

test('a signed-in author saves a refund draft of a live customer credit only through an unchanged preview', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const ns = 'northstar.app:';
      const { session, paid } = await publishCustomerCredit(f);
      const { entry, queryGateway } = await staffDocumentGateway(
        f,
        session.handle,
      );
      const draft = staffRefundDraft(pool, queryGateway, {
        key: randomBytes(32),
        write: f.review.draft,
      });
      const target = {
        recordSurfaceId: ns + 'surface.location_detail',
        builderSurfaceId: ns + 'surface.location_detail_preview',
        queryId: ns + 'query.location_get',
        entityId: ns + 'entity.location',
      };
      const credit = ns + 'entity.custom_customer_receipt';
      const refund = {
        credit,
        label: 'Customer refund',
        applicationLabel: 'Refund application',
        prefix: 'RF',
      };
      // One signed-in request each, inside one read snapshot.
      const call = (choice: unknown = refund, paired = target) =>
        withReadSnapshot(pool, () =>
          entry.run({}, (view) => draft(view, paired, choice)),
        );
      const offered = async (choice?: unknown) => {
        const result = await call(choice);
        assert.ok(result && 'draft' in result, 'no refund draft offered');
        return result;
      };
      const stored = async () =>
        (
          await f.pool.query(
            `SELECT patch_id, channel, patch_kind, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at, patch_id`,
            [tenantId, environmentId],
          )
        ).rows as {
          patch_id: string;
          channel: string;
          patch_kind: string;
          payload: string;
        }[];
      const proposals = async () =>
        (
          await f.pool.query(
            'SELECT count(*)::int AS n FROM platform.release_activation_preparations WHERE tenant_id=$1 AND environment_id=$2',
            [tenantId, environmentId],
          )
        ).rows[0].n as number;
      const grantRead = async (permission: string, enabled: boolean) => {
        const result = await f.pool.query(
          `UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key=$5
              AND g.permission_id=$4`,
          [
            tenantId,
            environmentId,
            enabled,
            permission,
            // OWNER-SEAT-1: the author grant is a seat row too.
            'staff-owner',
          ],
        );
        assert.ok((result.rowCount ?? 0) >= 1, 'no grant of ' + permission);
      };
      const read = (local: string, enabled: boolean) =>
        grantRead(ns + 'permission.' + local, enabled);

      const patches = await stored();
      let submitted = await proposals();

      // The preview is display only: the credit, its customer, the cash
      // direction and a token. It writes nothing.
      const first = await offered();
      assert.equal(first.status, 'preview');
      assert.equal(first.entityLabel, 'Location');
      assert.deepEqual(first.refund, {
        label: 'Customer refund',
        applicationLabel: 'Refund application',
        prefix: 'RF',
        credit,
        creditLabel: 'Customer receipt',
        customerLabel: first.choices[0]!.customerLabel,
        debitRoleId: 'northstar.ledger:role.receivable',
        creditRoleId: 'northstar.ledger:role.cash',
      });
      assert.match(first.draft.token, /^[a-f0-9]{64}$/u);
      assert.doesNotMatch(
        JSON.stringify(first),
        /(?<!dis)patch|desired_state|"change"|definition|postings/iu,
        'refund draft preview exposed the change',
      );
      assert.deepEqual(await stored(), patches, 'refund preview saved');

      // Changed choices, a malformed token, or a request the actor cannot
      // make are refused without a draft.
      const other = await offered({ ...refund, label: 'Other refund' });
      assert.equal(
        await other.draft.save(first.draft.token),
        'stale',
        'refund draft saved with changed choices',
      );
      assert.equal(await other.draft.save('not-a-token'), 'refused');
      assert.equal(
        await call(refund, {
          ...target,
          recordSurfaceId: target.builderSurfaceId,
          builderSurfaceId: target.recordSurfaceId,
        }),
        null,
        'refund draft accepted a mismatched target',
      );
      assert.deepEqual(
        await call({ ...refund, credit: ns + 'entity.custom_customer_bill' }),
        {
          status: 'invalid',
          entityLabel: 'Location',
          choices: first.choices,
          // DEPOSIT-HOLD-1: the record types money can be held for.
          heldTargets: [
            {
              target: ns + 'entity.custom_dispatch_orders',
              label: 'Dispatch orders',
            },
          ],
        },
        'refund draft accepted a credit that is not one',
      );
      assert.deepEqual(await stored(), patches);

      // Each picker read is checked at preview and again at save: a preview
      // held across a change of the actor's reads is stale.
      for (const local of ['custom_customer_receipt_read', 'party_read']) {
        const held = await offered();
        await read(local, false);
        const hidden = await call();
        assert.equal(
          hidden?.status,
          'invalid',
          'refund draft offered without ' + local,
        );
        assert.ok(hidden && !('draft' in hidden));
        assert.equal(
          await held.draft.save(held.draft.token),
          'stale',
          'refund draft saved after ' + local + ' was withheld',
        );
        await read(local, true);
        assert.equal(
          await held.draft.save(held.draft.token),
          'stale',
          'refund draft saved across a change of ' + local,
        );
      }
      await read('location_read', false);
      assert.equal(
        await call(),
        null,
        'refund draft opened without a read of the target record type',
      );
      await read('location_read', true);
      assert.deepEqual(await stored(), patches, 'a refused save wrote rows');

      const { visit, builder } = session;
      const initialPage = await visit(builder);
      assert.equal(initialPage.status, 200);
      assert.match(
        initialPage.html,
        /<summary>New customer refund<\/summary>/u,
      );
      assert.ok(
        initialPage.html.includes(
          `<option value="${credit}">Customer receipt · `,
        ),
        'the Builder did not offer the readable customer credit',
      );

      // An explicit save of an unchanged preview records the exact refund
      // once, through the guarded draft service, and publishes nothing.
      const reviewed = await offered();
      assert.equal(
        await (await offered()).draft.save(reviewed.draft.token),
        'saved',
      );
      let after = await stored();
      assert.equal(after.length, patches.length + 1);
      const recorded = after.at(-1)!;
      assert.equal(recorded.channel, 'visualBuilder');
      assert.equal(recorded.patch_kind, 'changeSet');
      const parent = canonicalAuthoredProjection(
        (await session.active()).definition,
      ) as unknown as Record<string, unknown>;
      assert.ok(
        matchesCustomerCreditRefund(
          parent,
          withoutEngineButtons(JSON.parse(recorded.payload)),
        ),
        'the saved refund would not pass staff review',
      );
      assert.equal((await session.active()).release, paid.release);
      assert.equal(await proposals(), submitted, 'the refund was submitted');
      const again = await offered();
      assert.equal(await again.draft.save(again.draft.token), 'reused');
      assert.deepEqual(await stored(), after);

      // BUILDER-REFUND-SCREEN-1: the same refund through the signed-in
      // Builder. Preview shows the terms and a save offer and writes nothing;
      // an explicit save records it once and a retry reuses it.
      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      assert.match(opened.html, /<summary>Saved customer refund<\/summary>/u);
      assert.ok(
        opened.html.includes(
          `<option value="${credit}" selected>Customer receipt · `,
        ),
        'the saved Customize draft did not select its readable credit',
      );
      assert.match(
        opened.html,
        /name="previewLabel"[^>]*value="Customer refund"/u,
      );
      assert.match(opened.html, /name="previewRefundPrefix"[^>]*value="RF"/u);
      assert.match(
        opened.html,
        /name="previewRefundApplication"[^>]*value="Refund application"/u,
      );
      assert.deepEqual(await stored(), after, 'reopening saved another draft');
      const screen = (base: string, extra: Record<string, string> = {}) =>
        new URLSearchParams({
          _csrf: csrf(session.handle),
          previewBase: base,
          previewLabel: 'Screen refund',
          previewRefundCredit: credit,
          previewRefundPrefix: 'SR',
          previewRefundApplication: 'Screen application',
          ...extra,
        });
      const base = field(opened.html, 'previewBase');
      const shown = await visit(builder, screen(base));
      assert.equal(shown.status, 200, 'the Builder refused a refund preview');
      assert.match(shown.html, /debits receivables and credits cash/u);
      assert.match(shown.html, /<strong>Customer receipt<\/strong> credit/u);
      assert.doesNotMatch(
        shown.html,
        /desired_state|changeSet|declareOpenItem|northstar\.ledger:role/u,
        'the Builder exposed the refund change',
      );
      assert.doesNotMatch(shown.html, /name="previewReview"/u);
      const token = field(shown.html, 'previewSave');
      assert.deepEqual(await stored(), after, 'the refund screen saved early');
      const escaped = await visit(
        builder,
        screen(base, { previewLabel: 'Refund <west>' }),
      );
      assert.equal(escaped.status, 200);
      assert.match(escaped.html, /Refund &lt;west&gt;/u);
      assert.doesNotMatch(
        escaped.html,
        /Refund <west>/u,
        'the Builder rendered an unescaped refund name',
      );
      assert.equal(
        (
          await visit(
            builder,
            screen(base, {
              previewReview: after.at(-1)!.patch_id + '.' + token,
            }),
          )
        ).status,
        400,
        'the Builder accepted a refund with a review token',
      );
      const changedScreen = await visit(
        builder,
        screen(base, { previewRefundPrefix: 'SX', previewSave: token }),
      );
      assert.notEqual(
        changedScreen.status,
        403,
        'the Builder denied the refund token before checking changed choices',
      );
      assert.equal(
        changedScreen.status,
        409,
        'changed refund choices must require another preview',
      );
      assert.deepEqual(await stored(), after);
      const savedScreen = await visit(
        builder,
        screen(base, { previewSave: token }),
      );
      assert.equal(savedScreen.status, 200, 'the Builder refund save failed');
      assert.match(savedScreen.html, /Draft saved for review/u);
      const screenRows = await stored();
      assert.equal(screenRows.length, after.length + 1);
      const screenPatch = JSON.parse(screenRows.at(-1)!.payload);
      assert.ok(
        matchesCustomerCreditRefund(parent, withoutEngineButtons(screenPatch)),
        'the saved Builder refund would not pass staff review',
      );
      assert.match(screenRows.at(-1)!.payload, /Screen refund/u);
      const retried = await visit(
        builder,
        screen(base, { previewSave: token }),
      );
      assert.equal(retried.status, 200, 'a refund save retry failed');
      assert.match(retried.html, /Draft already saved/u);
      assert.deepEqual(await stored(), screenRows, 'a retry saved twice');
      assert.equal((await session.active()).release, paid.release);
      assert.equal(await proposals(), submitted, 'the refund was submitted');
      // Without a read of the credit, the Builder offers no refund.
      await read('custom_customer_receipt_read', false);
      const withheld = await visit(builder);
      assert.equal(withheld.status, 200);
      assert.doesNotMatch(
        withheld.html,
        /previewRefundCredit/u,
        'the Builder offered a refund of an unreadable credit',
      );
      const refused = await visit(
        builder,
        screen(field(withheld.html, 'previewBase')),
      );
      assert.equal(refused.status, 422);
      assert.doesNotMatch(refused.html, /name="previewSave"/u);
      await read('custom_customer_receipt_read', true);
      assert.deepEqual(await stored(), screenRows);
      after = screenRows;

      // BUILDER-REFUND-SUBMIT-1: a saved refund is sent for review only with
      // its own review token, on a request that rebuilds the same refund from
      // the same release, record, choices and access. A retry adds nothing.
      const resave = async () => {
        const page = await visit(builder);
        const pageBase = field(page.html, 'previewBase');
        const previewed = await visit(builder, screen(pageBase));
        const saveToken = field(previewed.html, 'previewSave');
        const resaved = await visit(
          builder,
          screen(pageBase, { previewSave: saveToken }),
        );
        assert.equal(resaved.status, 200);
        assert.match(resaved.html, /Draft already saved/u);
        assert.doesNotMatch(resaved.html, /name="previewReview"/u);
        return {
          base: pageBase,
          save: saveToken,
          review: field(resaved.html, 'previewRefundReview'),
        };
      };
      let current = await resave();
      const send = (extra: Record<string, string> = {}, at = current.base) =>
        visit(
          builder,
          screen(at, { previewRefundReview: current.review, ...extra }),
        );
      const savedId = current.review.split('.')[0]!;
      assert.equal(savedId, screenRows.at(-1)!.patch_id);
      assert.equal(
        (await send({ previewRefundReview: savedId + '.' + current.save }))
          .status,
        409,
        'a refund save token submitted the refund',
      );
      const fieldSubmit = await visit(
        builder,
        new URLSearchParams({
          _csrf: csrf(session.handle),
          previewBase: current.base,
          previewLabel: 'Dock instructions',
          previewReview: current.review,
        }),
      );
      assert.ok(
        [403, 409].includes(fieldSubmit.status),
        'a refund review token submitted a field: ' + fieldSubmit.status,
      );
      assert.equal(
        (
          await visit(
            builder,
            screen(current.base, { previewReview: current.review }),
          )
        ).status,
        400,
        'the Builder accepted a refund with the field review control',
      );
      assert.equal(
        (await send({ previewSave: current.save })).status,
        400,
        'the Builder accepted a refund save and submission together',
      );
      assert.equal(
        (await send({ previewRefundPrefix: 'SX' })).status,
        409,
        'the Builder submitted a refund with changed choices',
      );
      assert.equal(
        await proposals(),
        submitted,
        'a refused refund submission prepared a review',
      );
      await read('custom_customer_receipt_read', false);
      const lost = await visit(builder);
      assert.equal(
        (await send({}, field(lost.html, 'previewBase'))).status,
        403,
        'the Builder submitted a refund without a read of the credit',
      );
      await read('custom_customer_receipt_read', true);
      const regained = await visit(builder);
      assert.equal(
        (await send({}, field(regained.html, 'previewBase'))).status,
        409,
        'a refund review token survived a change of access',
      );
      assert.equal(await proposals(), submitted);
      current = await resave();
      const sent = await send();
      assert.equal(sent.status, 200, 'the Builder refund submission failed');
      assert.match(sent.html, /Sent for review/u);
      assert.equal(await proposals(), submitted + 1);
      const pendingRefund = async () =>
        (
          await f.pool.query<{ preparation_id: string }>(
            `SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, savedId],
          )
        ).rows;
      const pending = await pendingRefund();
      assert.equal(
        pending.length,
        1,
        'the review did not reference the saved refund',
      );
      const resent = await send();
      assert.equal(resent.status, 200, 'a refund submission retry failed');
      assert.equal(
        await proposals(),
        submitted + 1,
        'a refund submission retry prepared a second review',
      );
      assert.deepEqual(
        await pendingRefund(),
        pending,
        'a retry replaced the refund review',
      );
      assert.deepEqual(await stored(), screenRows, 'submission saved a draft');
      assert.equal((await session.active()).release, paid.release);
      submitted += 1;

      // The draft service repeats the author check: a preview held across a
      // revoked author grant cannot save, and a new request sees nothing.
      const heldAuthor = await offered();
      await grantRead('northstar.runtime:permission.customize_author', false);
      assert.equal(await call(), null, 'revoked author reopened a refund');
      await assert.rejects(
        heldAuthor.draft.save(heldAuthor.draft.token),
        /customization author grant required/u,
      );
      await grantRead('northstar.runtime:permission.customize_author', true);

      // A pointer moved outside verified activation: a new request finds no
      // active release, and a preview held from before cannot save.
      const heldPointer = await offered();
      await f.pool.query(
        'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap',
      );
      try {
        const moved = await f.pool.query(
          `UPDATE platform.active_release_pointers SET fence = fence + 1
            WHERE tenant_id = $1 AND environment_id = $2`,
          [tenantId, environmentId],
        );
        assert.equal(moved.rowCount, 1);
      } finally {
        await f.pool.query(
          'ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap',
        );
      }
      assert.equal(
        await withReadSnapshot(pool, () =>
          entry.run({}, (view) => draft(view, target, refund)),
        ).catch(() => null),
        null,
        'refund draft offered over a moved pointer',
      );
      assert.deepEqual(await heldPointer.draft.save(heldPointer.draft.token), {
        status: 'notSent',
        message: 'A change is still going live. Try again in a minute.',
      });
      assert.deepEqual(await stored(), after);
      assert.equal(await proposals(), submitted);
    },
    { drafts: true },
  );
});

// BUILDER-REFUND-CHOICE-LIVE-1: the plain-English drafter offers the listed
// refund choice to a signed-in staff author only through the real service,
// with the author's issued view and the live query gateway. The scripted
// model sees the credit the author may refund, never chooses an ID that was
// not listed, and a guided result saves only against the generation its
// choices were offered from.
test('a signed-in author drafts a listed customer refund in plain English, and a mid-turn revocation saves nothing', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const { tenantId, environmentId } = f.realm;
      const ns = 'northstar.app:';
      const credit = ns + 'entity.custom_customer_receipt';
      const { session, paid } = await publishCustomerCredit(f);
      const { entry, queryGateway } = await staffDocumentGateway(
        f,
        session.handle,
      );
      // One model turn is a scripted function per call: the kind choice,
      // then the draft, which may first change the world.
      type Turn = Parameters<DraftingModel['next']>[0];
      let script: ((turn: Turn) => Promise<unknown>)[] = [];
      const turns: Turn[] = [];
      const model: DraftingModel = {
        modelId: 'refund-choice-live',
        async next(turn) {
          turns.push(turn);
          const step = script.shift();
          assert.ok(step, 'the drafter asked the model once too often');
          const input = (await step(turn)) as { name: string; input: unknown };
          return {
            text: '',
            toolCalls: [{ id: `t${String(turns.length)}`, ...input }],
          };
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
        const { service } = opened;
        const choose = () =>
          Promise.resolve({
            name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
          });
        const refund = (label: string) => ({
          name: DRAFT_CUSTOMIZATION_TOOL,
          input: {
            kind: 'changeSet',
            selection: {
              kind: 'customerCreditRefund',
              credit,
              label,
              applicationLabel: label + ' application',
              prefix: 'RF',
            },
          },
        });
        // BUILDER-SUPPLIER-CONFIRM-1: the guided turn may also list supplier
        // choices, so read the refund variant of the selection schema.
        type Variant = {
          properties: {
            kind?: { const?: string };
            credit?: { enum: string[] };
          };
        };
        const offered = (turn: Turn) => {
          const selection = (
            turn.tools[0]!.inputSchema.properties as {
              selection?: Variant & { oneOf?: Variant[]; anyOf?: Variant[] };
            }
          ).selection;
          if (!selection) return undefined;
          return (selection.oneOf ?? selection.anyOf ?? [selection]).find(
            (v) => v.properties.kind?.const === 'customerCreditRefund',
          )?.properties.credit?.enum;
        };
        // One signed-in request each. The service holds its own read
        // snapshot for the release and epoch; the model turn runs outside it.
        const ask = (guided: boolean) =>
          entry.run({}, (view) =>
            service.draftFromRequest(
              'Refund a customer their available credit in cash',
              undefined,
              trustedContextForRequestRuntimeView(view),
              guided ? { view, queries: queryGateway } : undefined,
            ),
          );
        const patches = async () =>
          (
            await f.pool.query(
              `SELECT channel, convert_from(payload,'UTF8') AS payload
                 FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at, patch_id`,
              [tenantId, environmentId],
            )
          ).rows as { channel: string; payload: string }[];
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
          assert.ok((result.rowCount ?? 0) >= 1, 'no receipt read grant');
        };
        const before = await patches();

        // Without the signed-in view nothing is offered, and a selection
        // the model sends anyway is refused.
        // An invalid draft gets the service's two repair turns.
        const thrice = (label: string) =>
          [1, 2, 3].map(() => () => Promise.resolve(refund(label)));
        script = [choose, ...thrice('Plain refund')];
        const closed = await ask(false);
        assert.equal(offered(turns.at(-1)!), undefined);
        assert.doesNotMatch(turns.at(-1)!.system, /refunded in cash/u);
        assert.equal(closed.status, 'invalid');
        assert.deepEqual(await patches(), before, 'a closed request saved');

        // The author sees the credit they may refund. The receipt read is
        // revoked while the model drafts: the guided result is stale and
        // nothing is saved.
        script = [
          choose,
          async (turn) => {
            assert.deepEqual(offered(turn), [credit]);
            assert.match(turn.system, /refunded in cash/u);
            assert.ok(turn.system.includes(JSON.stringify(credit)));
            await receiptRead(false);
            return refund('Revoked refund');
          },
        ];
        const revoked = await ask(true);
        assert.equal(
          revoked.status === 'refused' ? revoked.code : revoked.status,
          'CUSTOMIZE_DRAFT_STALE',
          'live: a guided refund saved after the author lost the credit read',
        );
        assert.deepEqual(await patches(), before, 'a revoked refund saved');
        // The next request no longer offers it.
        script = [choose, ...thrice('Hidden refund')];
        assert.equal(
          (await ask(true)).status,
          'invalid',
          'live: a revoked credit was offered again',
        );
        assert.equal(offered(turns.at(-1)!), undefined);
        assert.deepEqual(await patches(), before);
        await receiptRead(true);

        // Keep a caller's old picker read open on the gateway pool. The
        // service uses a second pool. Its newer epoch must never certify the
        // older choices, even though finishing the caller also refuses.
        const gatewayPool = f.review.runtime;
        const live = await session.active();
        script = [choose, ...thrice('Earlier view refund')];
        await assert.rejects(
          withReadSnapshot(
            gatewayPool,
            () =>
              entry.run({}, async (view) => {
                const eligible = await readableRefundReferences(
                  queryGateway,
                  view,
                  canonicalAuthoredProjection(live.definition),
                );
                assert.ok(eligible.some((choice) => choice.target === credit));
                await receiptRead(false);
                await service.draftFromRequest(
                  'Refund a customer their available credit in cash',
                  undefined,
                  trustedContextForRequestRuntimeView(view),
                  { view, queries: queryGateway },
                );
              }),
            { retry: false },
          ),
          ReadSnapshotPolicyChangedError,
        );
        assert.deepEqual(
          await patches(),
          before,
          'live: an earlier picker read authorized a new draft',
        );
        assert.equal(
          script.length,
          0,
          'the stale caller did not exercise drafting',
        );
        assert.equal(offered(turns.at(-1)!), undefined);
        await receiptRead(true);

        // With the read restored, one guided draft is saved as an AI draft
        // that staff review would replay; nothing is submitted or activated.
        script = [
          choose,
          (turn) => {
            assert.deepEqual(offered(turn), [credit]);
            return Promise.resolve(refund('Customer refund'));
          },
        ];
        const saved = await ask(true);
        assert.equal(saved.status, 'drafted', JSON.stringify(saved));
        assert.ok(saved.status === 'drafted' && !saved.reused);
        const after = await patches();
        assert.equal(after.length, before.length + 1);
        assert.equal(after.at(-1)!.channel, 'conversationalAi');
        const active = await session.active();
        assert.equal(active.release, paid.release, 'the refund was activated');
        assert.ok(
          matchesCustomerCreditRefund(
            canonicalAuthoredProjection(active.definition) as unknown as Record<
              string,
              unknown
            >,
            withoutEngineButtons(JSON.parse(after.at(-1)!.payload)),
          ),
          'the guided refund would not pass staff review',
        );
        assert.equal(script.length, 0);
      } finally {
        await opened.close();
      }
    },
    { drafts: true },
  );
});
