import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { field } from './staff-preview-client.js';
import { unseatOwner } from './staff-books-start.js';

const ns = 'northstar.app:';
const charge = ns + 'entity.custom_cost_check';
const target = ns + 'entity.custom_arrivals_lines';
const account = ns + 'entity.party';
const receiptLineRead = ns + 'permission.custom_arrivals_lines_read';
type Session = Awaited<ReturnType<typeof planningSession>>;

function proposal(handle: string, html: string) {
  return new URLSearchParams({
    _csrf: csrf(handle),
    previewBase: field(html, 'previewBase'),
    previewLabel: 'Cost check',
    chargeTarget: target,
    chargeAccount: account,
  });
}

function deliveryChoices(html: string) {
  return (
    html.match(/<select name="chargeTarget"[^>]*>([\s\S]*?)<\/select>/u)?.[1] ??
    ''
  );
}

// Check access before posting a receipt, which also needs this line grant.
export async function authorizeChargeSource(
  f: BrowserStaffFixture,
  session: Session,
) {
  const { builder, handle, visit, active } = session;
  // OWNER-SEAT-1: the verified design's receipt-line read is on the owner
  // seat; unseat it to observe the Builder without it (disclosed state).
  await unseatOwner(f.pool, f.realm, receiptLineRead);
  const hidden = await visit(builder);
  assert.equal(hidden.status, 200);
  assert.ok(
    !deliveryChoices(hidden.html).includes(target),
    'Builder exposed unreadable receipt lines',
  );
  assert.equal(
    (await visit(builder, proposal(handle, hidden.html))).status,
    422,
    'Builder accepted a charge against unreadable receipt lines',
  );
  await planGrant(f, (await active()).permissions)(receiptLineRead);
}

export async function publishChargeDesign(
  f: BrowserStaffFixture,
  session: Session,
) {
  const {
    active,
    actor,
    builder,
    handle,
    pool,
    review,
    tenantId,
    environmentId,
    visit,
  } = session;
  const before = await active();
  const opened = await visit(builder);
  assert.equal(opened.status, 200);
  assert.match(opened.html, /New charge draft/u);
  assert.ok(
    deliveryChoices(opened.html).includes(target),
    'Builder omitted the readable receipt',
  );
  const accounts = opened.html.match(
    /<select name="chargeAccount"[^>]*>([\s\S]*?)<\/select>/u,
  )?.[1];
  assert.ok(accounts?.includes(account), 'Builder omitted the account choice');
  const form = proposal(handle, opened.html);
  assert.match(
    opened.html,
    /name="chargeProduct" value="northstar.app:entity.item"/u,
    'the readable product link was not offered',
  );
  const product = ns + 'entity.item';
  form.set('chargeProduct', product);
  const invalidProduct = new URLSearchParams(form);
  invalidProduct.set('chargeProduct', account);
  assert.equal(
    (await visit(builder, invalidProduct)).status,
    422,
    'accepted another type as the receipt product',
  );
  const alternate = new URLSearchParams(form);
  alternate.set('chargeAccount', ns + 'entity.item');
  assert.equal(
    (await visit(builder, alternate)).status,
    200,
    'the alternate charge account must be valid',
  );
  const preview = await visit(builder, form);
  assert.equal(preview.status, 200, 'could not preview the charge draft');
  form.set('previewSave', field(preview.html, 'previewSave'));
  const noProduct = async () => {
    const changed = new URLSearchParams(form);
    changed.delete('chargeProduct');
    assert.equal(
      (await visit(builder, changed)).status,
      409,
      'the signed charge lost its product link',
    );
  };
  await noProduct();
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'could not save the charge design');
  const token = field(saved.html, 'previewReview');
  form.delete('previewSave');
  form.set('previewReview', token);
  await noProduct();
  alternate.set('previewReview', token);
  assert.equal(
    (await visit(builder, alternate)).status,
    409,
    'charge review accepted a different account target',
  );
  const sent = await visit(builder, form);
  assert.equal(sent.status, 200, 'could not submit the charge design');
  assert.match(sent.html, /Sent for review/u);
  assert.equal(
    (await active()).release,
    before.release,
    'charge submission published without approval',
  );
  const patchId = token.split('.')[0]!;
  const pending = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    [tenantId, environmentId, patchId],
  );
  assert.equal(pending.rowCount, 1);
  const terms = pending.rows[0].terms;
  assert.ok(
    terms.diff.includes(
      'New required link "Request" from Cost check lines to Source requests lines.',
    ),
    'submitted charge omitted the source request',
  );
  assert.ok(
    terms.diff.includes(
      'New required link "Delivery" from Cost check lines to Arrivals lines.',
    ),
    'submitted charge omitted the selected receipt',
  );
  assert.match(
    terms.diff,
    /New required link "Product" from Cost check lines to /u,
    'approval omitted the product link',
  );
  const decision = await review.approve(terms.preparation, actor.principalId);
  assert.notEqual(decision.approver, actor.principalId);
  assert.equal((await review.activate(patchId)).status, 'activated');
  const published = await active();
  assert.equal(published.release, terms.candidate);
  assert.notEqual(published.release, before.release);
  const { definition } = published;
  assert.ok(
    definition.languageVersion === 'v6' &&
      before.definition.languageVersion === 'v6',
  );
  assert.deepEqual(
    definition.openItems,
    before.definition.openItems,
    'charge draft changed open items',
  );
  assert.deepEqual(
    definition.progressLinks,
    before.definition.progressLinks,
    'charge draft changed progress accounting',
  );
  const existing = new Set(
    before.definition.operations.map((op) => op.operationId),
  );
  for (const op of definition.operations) {
    if (existing.has(op.operationId)) continue;
    assert.doesNotMatch(
      op.operationId,
      /_action_(issue|void)$/u,
      'charge draft installed issue or void',
    );
    assert.ok(
      !op.documentPosting &&
        !op.stockBinding &&
        !op.lineStock &&
        op.effect.kind !== 'registeredCapabilityEffect' &&
        op.effect.kind !== 'transitionStateEffect',
      'charge draft installed a posting or transition operation',
    );
  }
  const line = charge + '_lines';
  for (const [suffix, source, destination, ownership] of [
    ['account', charge, account, 'reference'],
    ['lines_parent', line, charge, 'parentScopedChild'],
    [
      'lines_request',
      line,
      ns + 'entity.custom_source_requests_lines',
      'reference',
    ],
    ['lines_delivery', line, target, 'reference'],
    ['lines_product', line, product, 'reference'],
  ] as const) {
    const relation: (typeof definition.relations)[number] | undefined =
      definition.relations.find(
        (r) => r.relationId === ns + 'relation.custom_cost_check_' + suffix,
      );
    assert.deepEqual(
      relation && [
        relation.sourceEntity.targetId,
        relation.targetEntity.targetId,
        relation.ownership,
        relation.required,
      ],
      [source, destination, ownership, true],
      'charge draft lost the required ' + suffix + ' link',
    );
  }
  const grant = planGrant(f, published.permissions);
  for (const suffix of [
    'create',
    'read',
    'lines_create',
    'lines_read',
    'lines_update',
  ])
    await grant(ns + 'permission.custom_cost_check_' + suffix);
}
