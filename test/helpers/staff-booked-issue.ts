import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationRequestEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { enrolBuilderBooks } from './builder-stock-books.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffDocumentGateway } from './staff-document-stock.js';

export async function staffBookedIssue(
  f: BrowserStaffFixture,
  handle: string,
  item: string,
  recordId: string,
  stock: ReturnType<typeof deriveLineStockIds>,
  books: Awaited<ReturnType<typeof enrolBuilderBooks>>,
): Promise<void> {
  const { entry, operationGateway, operationMediation } =
    await staffDocumentGateway(f, handle);
  const invoke = async (request: SemanticOperationRequestEnvelope) => {
    const result = await entry.run({}, (view) =>
      operationGateway.invoke(
        view,
        request,
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(
      result.outcome,
      'succeeded',
      request.operationId + ' ' + JSON.stringify(result),
    );
    return result;
  };
  const scope = [
    f.realm.tenantId,
    f.realm.environmentId,
    f.company,
    item,
    f.locationId,
  ];
  const table = physicalNameFor(
    'table',
    'northstar.app:entity.posted_stock_balance',
  );
  const field = (suffix: string) =>
    physicalNameFor(
      'column',
      'northstar.app:field.posted_stock_balance_' + suffix,
    );
  const onHand = async (expected: string) => {
    const balance = await f.pool.query(
      `SELECT trim_scale(${field('posted_quantity')})::text AS quantity
       FROM north_star_module.${table}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
         AND ${field('item_id')}=$4 AND ${field('location_id')}=$5`,
      scope,
    );
    assert.deepEqual(
      balance.rows,
      [{ quantity: expected }],
      'unexpected physical stock for the published plan',
    );
  };

  // Put back names the confirmed slip, never a caller-provided quantity.
  let source = recordId;
  for (const stage of ['issue', 'return'] as const) {
    const issue = stage === 'issue';
    const draft = await invoke({
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId: issue ? stock.takeOperationId : stock.putBackOperationId,
      input: { recordId: source },
      confirmationGrant: null,
      idempotencyKey: randomUUID(),
    });
    const slip = draft.readBack?.recordId;
    assert.ok(slip, 'the signed-in user could not open the prepared ' + stage);
    const operationId = issue
      ? stock.issueOperationId
      : stock.returnOperationId;
    const prepare = () =>
      entry.run({}, (view) =>
        operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          slip,
          f.company,
        ),
      );
    await assert.rejects(
      prepare,
      { code: 'INVENTORY_DOCUMENT_UNAVAILABLE' },
      'publication alone enabled a journal',
    );
    await books.enable(operationId);
    const { review, grant } = await prepare();
    assert.deepEqual(
      review.rows,
      [
        [
          item,
          f.locationId,
          '6',
          'EA',
          recordId,
          'complete',
          issue ? 'CAD -15.00' : 'CAD 15.00',
          '0/1',
        ],
      ],
      'the signed-in review omitted the priced line or its demand record',
    );
    assert.match(
      review.summary,
      issue
        ? /Debit cost of sales and credit inventory/u
        : /Restore inventory and reverse the original cost of sales/u,
      'the signed-in review omitted the journal direction',
    );
    await onHand(issue ? '10' : '4');
    const request = {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input: review.input,
      confirmationGrant: grant,
      idempotencyKey: randomUUID(),
    } as const;
    const posted = await invoke(request);
    assert.ok(posted.trust?.invocationId);
    assert.deepEqual(
      (await invoke(request)).trust,
      posted.trust,
      'retry created a second stock transaction',
    );
    await onHand(issue ? '4' : '10');
    const movement = await f.pool.query<{ movement_id: string }>(
      `SELECT movement_id FROM platform.inventory_movement_facts
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4 AND location_id=$5
         AND source_record_id=$6 AND cost_object_record_id=$7 AND operation_id=$8 AND quantity_delta=$9`,
      [...scope, slip, recordId, operationId, issue ? '-6' : '6'],
    );
    assert.equal(
      movement.rowCount,
      1,
      'expected one movement linked to the published plan',
    );
    await books.check(stage, movement.rows[0]!.movement_id);
    source = slip;
  }
}
