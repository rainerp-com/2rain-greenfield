import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import type { staffDocumentGateway } from './staff-document-stock.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { field } from './staff-preview-client.js';
import { unseatOwner } from './staff-books-start.js';

const ns = 'northstar.app:';
const intake = 'custom_intake';
const returned = 'custom_send_back';
const counted = 'custom_bill_quantity';

// Author two new counted records against the previously published Intake.
// Both choices are real: selecting Dispatch instead must invalidate the review.
export async function publishProgressChain(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
) {
  const {
    active,
    pool,
    handle,
    builder,
    visit,
    tenantId,
    environmentId,
    actor,
    review,
  } = session;
  const before = await active();
  const grant = planGrant(f, before.permissions);
  const target = ns + 'entity.' + intake;
  const other = ns + 'entity.custom_dispatch';
  for (const local of [
    'custom_incoming_requests',
    'custom_outgoing_requests',
    intake,
    'custom_dispatch',
  ]) {
    await grant(ns + 'permission.' + local + '_read');
    if (local !== intake)
      await grant(ns + 'permission.' + local + '_lines_read');
  }
  // OWNER-SEAT-1: the seat holds the intake line read from the verified
  // design; unseat it so the Builder can be observed without it.
  await unseatOwner(
    pool,
    { tenantId, environmentId },
    ns + 'permission.' + intake + '_lines_read',
  );
  const formFor = (html: string) =>
    new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: field(html, 'previewBase'),
      previewLabel: 'Send back',
      previewChainTarget: target,
      previewChainNext: 'Bill quantity',
    });
  const choices = (html: string) =>
    html.match(
      /<select name="previewChainTarget"[^>]*>([\s\S]*?)<\/select>/u,
    )?.[1] ?? '';
  const hidden = await visit(builder);
  assert.ok(
    choices(hidden.html).includes(other),
    'the alternative progress chain is not available',
  );
  assert.equal(
    choices(hidden.html).includes(target),
    false,
    'a progress chain was offered without its entry read grant',
  );
  assert.equal(
    (await visit(builder, formFor(hidden.html))).status,
    422,
    'missing progress entry access allowed a proposal',
  );
  await grant(ns + 'permission.' + intake + '_lines_read');
  const opened = await visit(builder);
  assert.ok(
    choices(opened.html).includes(target),
    'readable intake was missing from the progress choices',
  );
  const form = formFor(opened.html);
  const substitute = new URLSearchParams(form);
  substitute.set('previewChainTarget', other);
  assert.equal(
    (await visit(builder, substitute)).status,
    200,
    'the alternate progress proposal must be valid',
  );
  const preview = await visit(builder, form);
  assert.equal(
    preview.status,
    200,
    'no preview of linked deductions and counts',
  );
  form.set('previewSave', field(preview.html, 'previewSave'));
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'could not save the progress chain');
  const token = field(saved.html, 'previewReview');
  form.delete('previewSave');
  form.set('previewReview', token);
  substitute.set('previewReview', token);
  assert.equal(
    (await visit(builder, substitute)).status,
    409,
    'review accepted a different progress source',
  );
  const sent = await visit(builder, form);
  assert.equal(sent.status, 200, 'could not submit the progress chain');
  assert.match(sent.html, /Sent for review/u);
  assert.equal(
    (await active()).release,
    before.release,
    'submission published progress before approval',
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
  assert.equal(terms.patches.length, 1);
  const parts = terms.patches[0].change.patches;
  assert.deepEqual(
    parts[3].progress.cap,
    { kind: 'net', from: target },
    'review lost the maximum quantity that can be given back',
  );
  assert.deepEqual(
    parts[7].progress.cap,
    { kind: 'net', from: target, minus: ns + 'entity.' + returned },
    'review lost the deduction from the next count',
  );
  const decision = await review.approve(terms.preparation, actor.principalId);
  assert.notEqual(decision.approver, actor.principalId);
  assert.equal((await review.activate(patchId)).status, 'activated');
  const live = await active();
  assert.equal(live.release, terms.candidate);
  assert.deepEqual(
    live.flows,
    before.flows,
    'adding counts changed stock planning',
  );
  return live;
}

// Quantity accounting only. These transitions neither receive physical stock
// nor create a payable. Compare the authorized remaining read with stored facts.
export async function checkProgressChain(
  f: BrowserStaffFixture,
  gateway: Awaited<ReturnType<typeof staffDocumentGateway>>,
  invoke: (op: string, input: ImmutableJsonValue) => Promise<void>,
  source: string,
) {
  const { entry, queryGateway } = gateway;
  const { tenantId, environmentId } = f.realm;
  const draft = async (local: string, quantity: string) => {
    const recordId = randomUUID();
    const line = local + '_lines';
    await invoke(local + '_create', {
      recordId,
      legalEntityId: f.company,
      values: {
        [ns + 'field.' + local + '_name']: local + ' ' + quantity,
        ...(local === intake && {
          [ns + 'field.' + intake + '_currency']: 'CAD',
        }),
      },
      relations: {},
    });
    await invoke(line + '_create', {
      recordId: randomUUID(),
      legalEntityId: f.company,
      values: {
        [ns + 'field.' + line + '_quantity']: quantity,
        [ns + 'field.' + line + '_line_number']: '1',
        [ns + 'field.' + line + '_unit']: 'EA',
        ...(local === intake && {
          [ns + 'field.' + line + '_received_rate']: '3.25',
        }),
      },
      relations: {
        [ns + 'relation.' + line + '_parent']: recordId,
        [ns + 'relation.' + line + '_origin']: source,
      },
    });
    return {
      confirm: () =>
        invoke(local + '_action_confirm', { recordId, expectedRevision: 1 }),
      reopen: () =>
        invoke(local + '_action_reopen', { recordId, expectedRevision: 2 }),
    };
  };
  const remaining = async (
    cap: string,
    consumed: string,
    available: string,
  ) => {
    const key = counted + '_remaining';
    const result = await entry.run({}, (view) =>
      queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: ns + 'query.' + key,
        arguments: {
          recordId: source,
          [ns + 'parameter.' + key + '_legal_entity_scope']: f.company,
        },
      }),
    );
    assert.equal(
      result.outcome,
      'exact',
      'the owner could not read the quantity remaining',
    );
    const value = result.records[0]!.values[ns + 'field.' + key] as Record<
      string,
      string
    >;
    assert.deepEqual(
      [value.cap, value.consumed, value.remaining],
      [cap, consumed, available],
      'remaining quantity did not follow confirmed progress less returns',
    );
  };
  const received = await draft(intake, '10');
  await received.confirm();
  await (await draft(returned, '2')).confirm();
  await (await draft(counted, '5')).confirm();
  await remaining('8', '5', '3');
  await assert.rejects(
    (await draft(counted, '4')).confirm(),
    { code: 'PROGRESS_QUANTITY_EXCEEDED' },
    'four passed against a remaining quantity of three',
  );
  await remaining('8', '5', '3');
  await (await draft(counted, '3')).confirm();
  await remaining('8', '8', '0');
  await assert.rejects(
    received.reopen(),
    { code: 'PROGRESS_FLOOR_BELOW_CONSUMED' },
    'reopening erased the source of a confirmed count',
  );
  // A real late return remains reportable. The negative balance prevents
  // further consumption until corrected, without changing the prior count.
  const late = await draft(returned, '1');
  await late.confirm();
  await remaining('7', '8', '-1');
  await assert.rejects((await draft(counted, '1')).confirm(), {
    code: 'PROGRESS_QUANTITY_EXCEEDED',
  });
  await late.reopen();
  await remaining('8', '8', '0');
  const stored = await f.pool.query(
    `SELECT measure_id, trim_scale(sum(quantity))::text AS net
       FROM platform.progress_allocations WHERE tenant_id=$1 AND environment_id=$2
         AND company_id=$3 AND source_line_id=$4 GROUP BY measure_id ORDER BY measure_id`,
    [tenantId, environmentId, f.company, source],
  );
  assert.deepEqual(
    stored.rows,
    [
      { measure_id: ns + 'measure.' + counted, net: '8' },
      { measure_id: ns + 'measure.' + intake, net: '10' },
      { measure_id: ns + 'measure.' + returned, net: '2' },
    ],
    'stored progress allocations changed after a refusal or reversal',
  );
}
