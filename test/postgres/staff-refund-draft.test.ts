// postgres-suite: postgres-96 (estimate 1000 s)
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  canonicalAuthoredProjection,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  bindOpenItems,
  isOpenItemIssue,
} from '../../packages/canonical-model/src/open-item.js';
import { matchesCustomerCreditRefund } from '../../packages/customization/src/index.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import { staffRefundDraft } from '../../packages/postgres-provider/src/staff-refund-draft.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

// BUILDER-REFUND-DRAFT-1: a customer credit refund through the staff draft
// workflow. The provider rebuilds the refund from the active release for the
// signed-in actor, shows only display fields with a token, and records the
// exact change only on an explicit save that repeats every check. It never
// submits, approves, activates or pays.

async function publishThroughReview(
  session: Awaited<ReturnType<typeof planningSession>>,
  form: URLSearchParams,
  what: string,
) {
  const { visit, builder } = session;
  const proposal = await visit(builder, form);
  assert.equal(proposal.status, 200, 'expected a ' + what + ' preview');
  form.set('previewSave', field(proposal.html, 'previewSave'));
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'expected a saved ' + what);
  form.delete('previewSave');
  const token = field(saved.html, 'previewReview');
  form.set('previewReview', token);
  const sent = await visit(builder, form);
  assert.equal(sent.status, 200);
  assert.match(sent.html, /Sent for review/u);
  return activateReviewed(session, token.split('.')[0]!);
}

// A priced customer bill, then a posted customer receipt applied to it.
async function publishCustomerCredit(f: BrowserStaffFixture) {
  const session = await planningSession(f);
  const { handle, visit, builder } = session;
  const ns = 'northstar.app:';
  const order = await publishThroughReview(
    session,
    new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: field((await visit(builder)).html, 'previewBase'),
      previewLabel: 'Dispatch orders',
      previewHeaderLink: ns + 'entity.party',
      previewHeaderLinkLabel: 'Customer',
      previewLink: ns + 'entity.item',
      previewLinkLabel: 'Product',
      previewLines: 'Entries',
      previewValue: 'Requested',
      previewType: 'exactDecimal',
      previewStock: 'demandAndTakeWithCost',
      previewStockLimit: 'Batch size',
      previewColumn1: 'Discount',
      previewFormat1: 'money',
      previewColumn2: 'Charge',
      previewFormat2: 'money',
      previewInvoice: 'Customer bill',
      previewInvoiceAmount: 'Charge',
      previewInvoicePrefix: 'CB',
    }),
    'priced order',
  );
  await planGrant(
    f,
    order.permissions,
  )(ns + 'permission.custom_customer_bill_read');
  const paid = await publishThroughReview(
    session,
    new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: field((await visit(builder)).html, 'previewBase'),
      previewLabel: 'Customer receipt',
      previewReceiptTarget: ns + 'entity.custom_customer_bill',
      previewReceiptPrefix: 'RC',
      previewApplication: 'Payment allocation',
      previewType: 'text',
    }),
    'customer receipt',
  );
  await planGrant(
    f,
    paid.permissions,
  )(ns + 'permission.custom_customer_receipt_read');
  return { session, paid };
}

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
            permission.endsWith('customize_author')
              ? 'preview-author'
              : 'staff-owner',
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
        /patch|desired_state|"change"|definition|postings/u,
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
        matchesCustomerCreditRefund(parent, JSON.parse(recorded.payload)),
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
      const { visit, builder } = session;
      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      assert.match(opened.html, /<summary>New customer refund<\/summary>/u);
      assert.ok(
        opened.html.includes(`<option value="${credit}">Customer receipt · `),
        'the Builder did not offer the readable customer credit',
      );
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
        matchesCustomerCreditRefund(parent, screenPatch),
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
      await assert.rejects(heldPointer.draft.save(heldPointer.draft.token), {
        code: 'CUSTOMIZE_ACTIVATION_UNVERIFIED',
      });
      assert.deepEqual(await stored(), after);
      assert.equal(await proposals(), submitted);
    },
    { drafts: true },
  );
});

async function activateReviewed(
  session: Awaited<ReturnType<typeof planningSession>>,
  patch: string,
) {
  const { pool, review, tenantId, environmentId, actor } = session;
  const pending = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    [tenantId, environmentId, patch],
  );
  assert.equal(pending.rowCount, 1, 'the patch was not prepared for review');
  const terms = pending.rows[0].terms;
  assert.equal(terms.patches[0].patch, patch);
  const before = await session.active();
  assert.equal(
    terms.source,
    before.release,
    'reviewed against another release',
  );
  assert.deepEqual(
    terms.patches.map((p: { author: string }) => p.author),
    [actor.principalId],
    'the reviewed patch has another author',
  );
  const decision = await review.approve(terms.preparation, actor.principalId);
  assert.notEqual(
    decision.approver,
    actor.principalId,
    'the author approved their own patch',
  );
  assert.equal((await review.activate(patch)).status, 'activated');
  const published = await session.active();
  assert.equal(published.release, terms.candidate);
  return published;
}

// BUILDER-REFUND-PUBLISH-1: a reviewer other than the author approves the
// submitted refund through the existing staff review fixture, and activation
// publishes exactly that design. The active release then binds the refund as
// a receivable debit paid out in cash, applied from the chosen credit, with
// its own operations. A second credit source, published from the same
// receipt blocks under its own name, then refunds under its own names
// through the same Builder steps, leaving the first refund intact.
test('a reviewed signed-in customer refund publishes bound to its credit, and a second credit source refunds under its own names', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const ns = 'northstar.app:';
      const { session, paid } = await publishCustomerCredit(f);
      const { visit, builder, handle } = session;
      type Names = {
        credit: string;
        label: string;
        application: string;
        prefix: string;
      };
      const publishRefund = async (names: Names) => {
        const page = await visit(builder);
        assert.equal(page.status, 200);
        const base = field(page.html, 'previewBase');
        const form = (extra: Record<string, string> = {}) =>
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: base,
            previewLabel: names.label,
            previewRefundCredit: names.credit,
            previewRefundPrefix: names.prefix,
            previewRefundApplication: names.application,
            ...extra,
          });
        const previewed = await visit(builder, form());
        assert.equal(previewed.status, 200, 'no preview of ' + names.label);
        const saved = await visit(
          builder,
          form({ previewSave: field(previewed.html, 'previewSave') }),
        );
        assert.equal(saved.status, 200, 'no saved ' + names.label);
        assert.match(saved.html, /Draft saved for review/u);
        const reviewToken = field(saved.html, 'previewRefundReview');
        const before = await session.active();
        const sent = await visit(
          builder,
          form({ previewRefundReview: reviewToken }),
        );
        assert.equal(sent.status, 200, 'no submission of ' + names.label);
        assert.match(sent.html, /Sent for review/u);
        assert.equal(
          (await session.active()).release,
          before.release,
          'a submitted refund went live before its review',
        );
        const published = await activateReviewed(
          session,
          reviewToken.split('.')[0]!,
        );
        assert.notEqual(published.release, before.release);
        return published;
      };
      // Read the refund back from the active release alone.
      const published = (
        definition: VersionedNormalizedApplicationPackage,
        names: Names,
      ) => {
        const entity = definition.entities.find((e) => e.label === names.label);
        const application = definition.entities.find(
          (e) => e.label === names.application,
        );
        assert.ok(entity && application, 'not published: ' + names.label);
        const bound = bindOpenItems(definition);
        assert.equal(bound.status, 'bound');
        const operations = [
          ...(bound.status === 'bound' ? bound.binding.operations : []),
        ];
        const issues = operations.filter(
          ([, binding]) =>
            isOpenItemIssue(binding) &&
            binding.item.entityId === entity.entityId,
        );
        assert.equal(issues.length, 1, 'no single issue of ' + names.label);
        const [issueId, issue] = issues[0]!;
        assert.ok(isOpenItemIssue(issue));
        const item = issue.item;
        assert.deepEqual(
          [item.direction, item.side, item.number.prefix, item.lines],
          ['receivable', 'debit', names.prefix, undefined],
          'the refund is not a line-less receivable debit',
        );
        assert.deepEqual(
          [
            item.posting?.counterRole.defaultRoleId,
            item.posting?.counterRole.allowedRoleIds,
          ],
          ['northstar.ledger:role.cash', ['northstar.ledger:role.cash']],
          'the refund does not pay out in cash alone',
        );
        const applies = operations.filter(
          ([, binding]) =>
            binding.bindingVersion === 'openItem.apply/v1' &&
            binding.target.entityId === entity.entityId,
        );
        assert.equal(applies.length, 1, 'no single application into refund');
        const [applyId, apply] = applies[0]!;
        assert.ok(apply.bindingVersion === 'openItem.apply/v1');
        assert.equal(
          apply.source.entityId,
          names.credit,
          'not applied from the chosen credit',
        );
        assert.equal(apply.application.entityId, application.entityId);
        // The refund's customer is the credit's customer type.
        const customerOf = (relationId: string) =>
          definition.relations.find((r) => r.relationId === relationId)
            ?.targetEntity.targetId;
        assert.ok(customerOf(item.counterpartyRelationId));
        assert.equal(
          customerOf(item.counterpartyRelationId),
          customerOf(apply.source.counterpartyRelationId),
          'the refund and its credit name different customer types',
        );
        for (const operationId of [issueId, applyId])
          assert.ok(
            definition.operations.some((o) => o.operationId === operationId),
            'the active release lacks ' + operationId,
          );
        return entity.entityId;
      };

      const first = {
        credit: ns + 'entity.custom_customer_receipt',
        label: 'Customer refund',
        application: 'Refund application',
        prefix: 'RF',
      };
      const afterFirst = await publishRefund(first);
      assert.notEqual(afterFirst.release, paid.release);
      const firstRefund = published(afterFirst.definition, first);

      // A second credit source, published with the same receipt blocks
      // under its own name, then a second refund with its own names and
      // prefix from it, on the release that now holds the first refund.
      const deposits = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Customer deposit',
          previewReceiptTarget: ns + 'entity.custom_customer_bill',
          previewReceiptPrefix: 'DP',
          previewApplication: 'Deposit allocation',
          previewType: 'text',
        }),
        'customer deposit',
      );
      await planGrant(
        f,
        deposits.permissions,
      )(ns + 'permission.custom_customer_deposit_read');
      const second = {
        credit: ns + 'entity.custom_customer_deposit',
        label: 'Deposit return',
        application: 'Deposit return application',
        prefix: 'DR',
      };
      assert.notEqual(first.credit, second.credit);
      const afterSecond = await publishRefund(second);
      assert.notEqual(afterSecond.release, deposits.release);
      const secondRefund = published(afterSecond.definition, second);
      assert.notEqual(secondRefund, firstRefund);
      assert.equal(
        published(afterSecond.definition, first),
        firstRefund,
        'the second refund changed the first',
      );
    },
    { drafts: true },
  );
});
