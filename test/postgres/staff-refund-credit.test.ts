// postgres-suite: postgres-482 (estimate 274 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { staffRefundActivePreview } from '../../packages/postgres-provider/src/staff-field-preview.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffPreviewSnapshot as snapshot } from '../helpers/staff-builder-preview.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

// BUILDER-REFUND-LIVE-1: against an active release that holds a posted
// customer receipt, the signed-in preview offers that credit only while the
// actor can read both the credit and its customer, and saves nothing.
async function publishThroughReview(
  session: Awaited<ReturnType<typeof planningSession>>,
  form: URLSearchParams,
  what: string,
) {
  const { pool, review, visit, builder, tenantId, environmentId, actor } =
    session;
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
  const patch = token.split('.')[0]!;
  const pending = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    [tenantId, environmentId, patch],
  );
  assert.equal(pending.rowCount, 1);
  await review.approve(pending.rows[0].terms.preparation, actor.principalId);
  assert.equal((await review.activate(patch)).status, 'activated');
  return session.active();
}

test('staff refund preview offers a posted customer credit of the active release only while both reads are live', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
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
      const grant = planGrant(f, order.permissions);
      await grant(ns + 'permission.custom_customer_bill_read');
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

      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const preview = staffRefundActivePreview(pool, queryGateway);
      const target = {
        recordSurfaceId: ns + 'surface.location_detail',
        builderSurfaceId: ns + 'surface.location_detail_preview',
        queryId: ns + 'query.location_get',
        entityId: ns + 'entity.location',
      };
      const run = (refund?: unknown) =>
        withReadSnapshot(pool, () =>
          entry.run({}, (view) => preview(view, target, refund)),
        );
      const credit = ns + 'entity.custom_customer_receipt';
      const refund = {
        credit,
        label: 'Customer refund',
        applicationLabel: 'Refund application',
        prefix: 'RF',
      };

      const before = await snapshot(f);
      const offered = await run();
      assert.ok(offered && offered.status === 'ready');
      assert.deepEqual(
        offered.choices.map((choice) => [choice.credit, choice.label]),
        [[credit, 'Customer receipt']],
        'the posted customer receipt was not offered for a refund',
      );
      const shown = await run(refund);
      assert.ok(shown && shown.status === 'preview', 'no refund preview');
      assert.deepEqual(
        'refund' in shown && shown.refund,
        {
          label: 'Customer refund',
          applicationLabel: 'Refund application',
          prefix: 'RF',
          credit,
          creditLabel: 'Customer receipt',
          customerLabel: offered.choices[0]!.customerLabel,
          debitRoleId: 'northstar.ledger:role.receivable',
          creditRoleId: 'northstar.ledger:role.cash',
        },
        'refund preview lost the cash direction or the selected credit',
      );
      assert.deepEqual(Object.keys(shown).sort(), [
        'choices',
        'entityLabel',
        'refund',
        'status',
      ]);
      assert.doesNotMatch(
        JSON.stringify(shown),
        /patch|desired_state|"change"|definition|postings/u,
        'refund preview exposed the customization change',
      );
      assert.deepEqual(
        await snapshot(f),
        before,
        'a successful refund preview changed stored rows',
      );
      assert.equal((await session.active()).release, paid.release);

      // Withhold the read of the credit, then of its customer.
      const read = async (permission: string, enabled: boolean) => {
        const result = await f.pool.query(
          `UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$4`,
          [tenantId, environmentId, enabled, ns + 'permission.' + permission],
        );
        assert.ok((result.rowCount ?? 0) >= 1, 'no grant of ' + permission);
      };
      for (const permission of ['custom_customer_receipt_read', 'party_read']) {
        await read(permission, false);
        assert.deepEqual(
          (await run())?.choices,
          [],
          'refund offered a credit without ' + permission,
        );
        assert.equal(
          (await run(refund))?.status,
          'invalid',
          'refund previewed a credit without ' + permission,
        );
        await read(permission, true);
        assert.equal((await run(refund))?.status, 'preview');
      }
    },
    { drafts: true },
  );
});
