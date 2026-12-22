import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { planGrant, planningSession } from './staff-planning-session.js';
import { field } from './staff-preview-client.js';

export async function publishThroughReview(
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
  // OWNER-JOURNEYS-4: the Builder form above was assembled by the test.
  session.debts?.record('designsPostedNotClicked');
  return activateReviewed(session, token.split('.')[0]!);
}

// A priced customer bill, then a posted customer receipt applied to it.
export async function publishCustomerCredit(
  f: BrowserStaffFixture,
  start = planningSession,
) {
  const session = await start(f);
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

export async function activateReviewed(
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
  const requests = await pool.query(
    `SELECT status, refusal_code, attempts FROM platform.staff_customize_review_requests
      WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
    [tenantId, environmentId, patch],
  );
  assert.equal(
    pending.rowCount,
    1,
    'the patch was not prepared for review: ' + JSON.stringify(requests.rows),
  );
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
  // OWNER-JOURNEYS-2: the staff worker process already made it live.
  if (!decision.live)
    assert.equal((await review.activate(patch)).status, 'activated');
  const published = await session.active();
  assert.equal(published.release, terms.candidate);
  return published;
}
