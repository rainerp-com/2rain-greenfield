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
export async function staffFreshInflow(
  f: BrowserStaffFixture,
  againstLines = false,
) {
  const mode = againstLines ? 'receiveAgainstLines' : 'receive';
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
      if (form.get('previewStock') !== mode) return;
      const plain = new URLSearchParams(form);
      if (againstLines) plain.set('previewStock', 'receive');
      else plain.delete('previewStock');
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

  const requests = await proposal('Source requests', 'Requested');
  if (againstLines) {
    requests.set('previewColumn1', 'Unit');
    requests.set('previewFormat1', 'shortCode');
  }
  const authorize = await publish(requests);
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
  if (againstLines) {
    const option = 'value="receiveAgainstLines"';
    assert.ok(
      !available.html.includes(option),
      'owner could bind a receipt without the source line grant',
    );
    const forced = new URLSearchParams(arrival);
    forced.set('previewStock', mode);
    assert.equal(
      (await visit(builder, forced)).status,
      422,
      'owner bypassed the source line grant on submit',
    );
    await authorize(ns + 'permission.' + source + '_lines_read');
    arrival.set(
      'previewBase',
      field((await visit(builder)).html, 'previewBase'),
    );
    assert.ok(
      (await visit(builder, arrival)).html.includes(option),
      'the line grant did not enable matched receipts',
    );
  }
  arrival.set('previewStock', mode);
  const grant = await publish(arrival);
  for (const permission of [
    source + '_create',
    ...(againstLines
      ? [source + '_lines_create', receipt + '_action_reopen']
      : []),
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
  const sourceLine = againstLines
    ? await create(
        source + '_lines',
        {
          description: 'First request line',
          line_number: '1',
          requested: '5',
          unit: 'EA',
        },
        { parent: origin, product: item },
      )
    : undefined;
  // Prior UTC day at noon stays inside the posting window and avoids
  // any gap or fold in the company's Edmonton business calendar.
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - 1);
  const draft = async (parent: string, product: string, quantity: string) => {
    const recordId = randomUUID();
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
        [ns + 'relation.' + receipt + '_source']: parent,
      },
    });
    const lineId = await create(
      line,
      {
        description: 'First batch',
        line_number: '1',
        arrived: quantity,
        unit: 'EA',
      },
      {
        parent: recordId,
        product,
        stock_location: f.locationId,
        ...(sourceLine && { origin: sourceLine }),
      },
    );
    return { recordId, lineId };
  };
  const ready = (recordId: string, expectedRevision = 1) =>
    invoke(receipt + '_action_mark_ready', { recordId, expectedRevision });
  const allocated = async () =>
    (
      await pool.query(
        `SELECT source_parent_id,source_line_id,target_header_id,target_line_id,
        trim_scale(quantity)::text AS quantity, unit_id
       FROM platform.progress_allocations
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND measure_id=$4
       ORDER BY header_revision`,
        [tenantId, environmentId, f.company, ns + 'measure.' + receipt],
      )
    ).rows;
  if (sourceLine) {
    const other = await create(
      source,
      { name: 'Request 2' },
      { location: f.locationId },
    );
    const anotherItem = randomUUID();
    await invoke('item_create', {
      recordId: anotherItem,
      values: {
        [ns + 'field.item_sku']: 'PART-AX20',
        [ns + 'field.item_name']: 'Second kit',
        [ns + 'field.item_base_unit']: 'EA',
        [ns + 'field.item_inventory_policy']:
          ns + 'option.item_inventory_policy_stocked',
      },
      relations: {},
    });
    // Each draft differs on only one reference. The linked line is valid
    // in this company, has the same unit and still has room for five.
    await assert.rejects(
      ready((await draft(other, item, '1')).recordId),
      { code: 'PROGRESS_ENDPOINT_UNAVAILABLE' },
      'a receipt counted against another source header',
    );
    await assert.rejects(
      ready((await draft(origin, anotherItem, '1')).recordId),
      { code: 'PROGRESS_ENDPOINT_UNAVAILABLE' },
      'a receipt counted another item against the source line',
    );
    await assert.rejects(
      ready((await draft(origin, item, '6')).recordId),
      { code: 'PROGRESS_QUANTITY_EXCEEDED' },
      'a receipt exceeded the source quantity',
    );
    assert.deepEqual(
      await allocated(),
      [],
      'a refused receipt left a quantity allocation',
    );
  }
  const { recordId, lineId } = await draft(origin, item, '4');
  const allocation = (quantity: string) => ({
    source_parent_id: origin,
    source_line_id: sourceLine,
    target_header_id: recordId,
    target_line_id: lineId,
    quantity,
    unit_id: 'EA',
  });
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
  await ready(recordId);
  const reopen = (expectedRevision: number) =>
    invoke(receipt + '_action_reopen', { recordId, expectedRevision });
  const holds = [allocation('5'), allocation('-5'), allocation('5')];
  if (sourceLine) {
    assert.deepEqual(
      await allocated(),
      holds.slice(0, 1),
      'ready did not reserve the source line',
    );
    await assert.rejects(
      ready((await draft(origin, item, '1')).recordId),
      { code: 'PROGRESS_QUANTITY_EXCEEDED' },
      'two ready receipts could spend the same quantity',
    );
    await reopen(2);
    assert.deepEqual(
      await allocated(),
      holds.slice(0, 2),
      'reopening did not release the reserved quantity',
    );
    await ready(recordId, 3);
    assert.deepEqual(
      await allocated(),
      holds,
      'marking ready again lost the source line',
    );
  }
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
  if (sourceLine) {
    assert.ok(first.readBack);
    await assert.rejects(
      reopen(first.readBack.revision),
      { code: 'MODULE_OPERATION_PRECONDITION_REFUSED' },
      'received stock released its source allocation',
    );
    await assert.rejects(
      ready((await draft(origin, item, '1')).recordId),
      { code: 'PROGRESS_QUANTITY_EXCEEDED' },
      'a posted receipt could spend the same source twice',
    );
    assert.deepEqual(
      await allocated(),
      holds,
      'posting or retrying changed the quantity already held',
    );
  }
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
