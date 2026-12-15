import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { planningSession, planGrant } from './staff-planning-session.js';
import { createMaterial, field } from './staff-preview-client.js';
import { staffStockCommands } from './staff-priced-receipt.js';

const ns = 'northstar.app:';
const source = 'custom_source_requests';
const receipt = 'custom_arrivals';
const line = receipt + '_lines';
const action = receipt + '_action_receive_stock';

// Both documents come from the signed-in builder. The first supplies an
// owner-defined company record for the second document's cost object.
export async function staffFreshInflow(f: BrowserStaffFixture) {
  const {
    active,
    visit,
    builder,
    handle,
    actor,
    review,
    pool,
    tenantId,
    environmentId,
  } = await planningSession(f);
  const proposal = async (label: string, quantity: string) =>
    new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: field((await visit(builder)).html, 'previewBase'),
      previewLabel: label,
      previewLines: 'Entries',
      previewValue: quantity,
      previewType: 'exactDecimal',
      previewLink: ns + 'entity.item',
      previewLinkLabel: 'Product',
    });
  const publish = async (form: URLSearchParams) => {
    const before = await active();
    const preview = await visit(builder, form);
    assert.equal(
      preview.status,
      200,
      'no preview for ' + form.get('previewLabel'),
    );
    const switched = async () => {
      if (form.get('previewStock') !== 'receive') return;
      const plain = new URLSearchParams(form);
      plain.delete('previewStock');
      assert.equal(
        (await visit(builder, plain)).status,
        409,
        'signed proposal lost its stock action',
      );
    };
    form.set('previewSave', field(preview.html, 'previewSave'));
    await switched();
    const saved = await visit(builder, form);
    assert.equal(
      saved.status,
      200,
      'the owner could not save the proposed document',
    );
    form.delete('previewSave');
    const token = field(saved.html, 'previewReview');
    form.set('previewReview', token);
    await switched();
    const sent = await visit(builder, form);
    assert.equal(sent.status, 200, 'the owner could not submit the document');
    assert.match(sent.html, /Sent for review/u);
    assert.equal(
      (await active()).release,
      before.release,
      'submission published a document without approval',
    );
    const patch = token.split('.')[0]!;
    const pending = await pool.query(
      `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
      [tenantId, environmentId, patch],
    );
    assert.equal(pending.rowCount, 1);
    const terms = pending.rows[0].terms;
    const decision = await review.approve(terms.preparation, actor.principalId);
    assert.notEqual(decision.approver, actor.principalId);
    assert.equal((await review.activate(patch)).status, 'activated');
    const model = await active();
    assert.equal(model.release, terms.candidate);
    assert.notEqual(model.release, before.release);
    assert.deepEqual(model.flows, before.flows, 'a receipt added a stock plan');
    return planGrant(f, model.permissions);
  };

  const authorize = await publish(
    await proposal('Source requests', 'Requested'),
  );
  const arrival = await proposal('Arrivals', 'Arrived');
  arrival.set('previewHeaderLink', ns + 'entity.' + source);
  arrival.set('previewHeaderLinkLabel', 'Source');
  assert.equal(
    (await visit(builder, arrival)).status,
    422,
    'an unreadable source was available for receipt design',
  );
  await authorize(ns + 'permission.' + source + '_read');
  // The read grant changes the policy generation in the preview digest.
  arrival.set('previewBase', field((await visit(builder)).html, 'previewBase'));
  const available = await visit(builder, arrival);
  assert.equal(
    available.status,
    200,
    'a readable company record was unavailable',
  );
  assert.ok(
    available.html.includes('value="receive"'),
    'signed-in owner could not choose to receive stock',
  );
  arrival.set('previewStock', 'receive');
  const grant = await publish(arrival);
  for (const permission of [
    source + '_create',
    receipt + '_create',
    receipt + '_read',
    receipt + '_action_mark_ready',
    line + '_create',
    line + '_read',
    line + '_update',
  ])
    await grant(ns + 'permission.' + permission);

  const item = await createMaterial(f, handle);
  const { create, invoke } = await staffStockCommands(f, handle);
  const origin = await create(
    source,
    { name: 'Request 1' },
    { location: f.locationId },
  );
  const recordId = randomUUID();
  // Prior UTC day at noon stays inside the posting window and avoids
  // any gap or fold in the company's Edmonton business calendar.
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - 1);
  await invoke(receipt + '_create', {
    recordId,
    legalEntityId: f.company,
    values: {
      [ns + 'field.' + receipt + '_name']: 'First delivery',
      [ns + 'field.' + receipt + '_received_at']: {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: day.toISOString().slice(0, 10) + 'T12:00',
      },
    },
    relations: {
      [ns + 'relation.' + receipt + '_location']: f.locationId,
      [ns + 'relation.' + receipt + '_source']: origin,
    },
  });
  const lineId = await create(
    line,
    { description: 'First batch', line_number: '1', arrived: '4', unit: 'EA' },
    { parent: recordId, product: item, stock_location: f.locationId },
  );
  const edit = (expectedRevision: number, quantity: string) =>
    invoke(line + '_update', {
      recordId: lineId,
      expectedRevision,
      patch: { [ns + 'field.' + line + '_arrived']: quantity },
    });
  await assert.rejects(
    edit(1, '0'),
    { code: 'MODULE_VALIDATION_REFUSED' },
    'a receipt accepted a zero quantity',
  );
  await assert.rejects(
    invoke(line + '_update', {
      recordId: lineId,
      expectedRevision: 1,
      patch: { [ns + 'field.' + line + '_unit']: 'BOX' },
    }),
    { code: 'MODULE_VALIDATION_REFUSED' },
    'a receipt accepted another unit',
  );
  // Use the same editor with a current revision after posting.
  await edit(1, '5');
  await invoke(receipt + '_action_mark_ready', {
    recordId,
    expectedRevision: 1,
  });
  const { entry, operationGateway, operationMediation, queryGateway } =
    await staffDocumentGateway(f, handle);
  const operationId = ns + 'operation.' + action;
  const prepare = () =>
    entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        f.company,
      ),
    );
  await assert.rejects(
    prepare,
    { code: 'SEMANTIC_OPERATION_POLICY_DENIED' },
    'publishing granted permission to post',
  );
  await grant(ns + 'permission.' + action);
  const decision = await prepare();
  assert.match(
    decision.review.summary,
    /^Receive stock without a cost effective /u,
  );
  assert.deepEqual(
    decision.review.rows,
    [[item, f.locationId, '5', 'EA', origin]],
    'the review lost the source, item, location or quantity',
  );
  const key = randomUUID();
  const post = (confirmationGrant: string | null) =>
    entry.run({}, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: decision.review.input,
          confirmationGrant,
          idempotencyKey: key,
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  await assert.rejects(post(null), /confirmation grant/i);
  const onHand = async (expected: number) => {
    const horizon = new Date().toISOString();
    const total = await entry.run({}, (view) =>
      queryGateway.invokeAggregate(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: ns + 'query.inventory_movement_on_hand',
        arguments: {
          [ns + 'parameter.on_hand_at_time']: horizon,
          [ns + 'parameter.on_hand_recorded_at_horizon']: horizon,
          [ns + 'parameter.on_hand_legal_entity_id']: f.company,
          [ns + 'parameter.on_hand_item_id']: item,
          [ns + 'parameter.on_hand_location_id']: f.locationId,
        },
      }),
    );
    assert.equal(
      Number(total.value.value),
      expected,
      'on hand did not follow the confirmed receipt',
    );
  };
  await onHand(0);
  const first = await post(decision.grant);
  assert.equal(
    first.outcome,
    'succeeded',
    'the signed-in receipt failed to post',
  );
  assert.ok(first.trust?.invocationId);
  assert.equal(
    first.readBack?.values[ns + 'derived_state_field.machine.' + receipt],
    ns + 'state.' + receipt + '_received',
  );
  assert.deepEqual(
    (await post(decision.grant)).trust,
    first.trust,
    'retry created another stock transaction',
  );
  await assert.rejects(
    edit(2, '6'),
    { code: 'MODULE_OPERATION_PRECONDITION_REFUSED' },
    'a received line remained editable',
  );
  await onHand(5);
  const values = await entry.run({}, (view) => {
    const query = registeredSemanticQueryFromPinnedView(
      view,
      ns + 'query.inventory_value_get',
    )!;
    return queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: item,
        includeArchived: false,
        [query.legalEntityScope!.operand.parameterId]: f.company,
      },
    });
  });
  const figures = values.records[0]!.values;
  assert.equal(figures[ns + 'metric.on_hand'], '5');
  assert.equal(
    figures[ns + 'metric.unvalued_quantity'],
    '5',
    'fresh stock acquired a value without a price',
  );
  assert.equal(figures[ns + 'metric.average_cost'], null);
  const facts = await pool.query(
    `SELECT operation_id, source_entity_id, source_record_id, source_line_id,
      cost_object_entity_id, cost_object_record_id, effect, disposition, trim_scale(quantity_delta)::text AS quantity,
      reversal_of_movement_id
     FROM platform.inventory_movement_facts
     WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4 AND location_id=$5`,
    [tenantId, environmentId, f.company, item, f.locationId],
  );
  assert.deepEqual(
    facts.rows,
    [
      {
        operation_id: operationId,
        source_entity_id: ns + 'entity.' + receipt,
        source_record_id: recordId,
        source_line_id: lineId,
        cost_object_entity_id: ns + 'entity.' + source,
        cost_object_record_id: origin,
        effect: 'receive',
        disposition: 'quantityOnly',
        quantity: '5',
        reversal_of_movement_id: null,
      },
    ],
    'expected exactly one physical receipt linked to the chosen source',
  );
}
