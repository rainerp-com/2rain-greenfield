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
  split?: {
    lineId: string;
    sourceLink: string;
    afterFirst: () => Promise<void>;
    check: (
      onOrder: number,
      committed: number,
      onHand: number,
    ) => Promise<void>;
  },
  // UI-GAPS-1: how the review names the item, location and demand record.
  names: { item: string; location: string; record: string } = {
    item: 'Seal kit (PART-AX19)',
    location: 'North depot (NORTH)',
    record: 'Order 1',
  },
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
  const take = () =>
    ({
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId: stock.takeOperationId,
      input: { recordId },
      confirmationGrant: null,
      idempotencyKey: randomUUID(),
    }) as const;
  const post = async (
    quantity: number,
    onHandBefore: number,
    original?: { slip: string; movement: string },
  ) => {
    const issue = !original;
    const stage = issue ? 'issue' : 'return';
    const draftRequest = original
      ? {
          ...take(),
          operationId: stock.putBackOperationId,
          input: { recordId: original.slip },
        }
      : take();
    const draft = await invoke(draftRequest);
    const slip = draft.readBack?.recordId;
    assert.ok(slip, 'the signed-in user could not open the prepared ' + stage);
    if (split && issue) {
      assert.equal(
        (await invoke(draftRequest)).readBack?.recordId,
        slip,
        'retry prepared a different batch',
      );
      await assert.rejects(invoke(take()), {
        code: 'LINE_STOCK_DRAFT_REFUSED',
        message: /is waiting/u,
      });
      const lines = physicalNameFor('table', stock.slipLineEntityId);
      const link = (name: string) =>
        physicalNameFor('column', name + '/target-record-id');
      const parent = link(
        stock.slipLineEntityId.replace(':entity.', ':relation.') + '_parent',
      );
      const origin = await f.pool.query(
        `SELECT ${link(split.sourceLink)} AS original FROM north_star_module.${lines}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND ${parent}=$4`,
        [...scope.slice(0, 3), slip],
      );
      assert.deepEqual(
        origin.rows,
        [{ original: split.lineId }],
        'the batch must refer to its own order line',
      );
    }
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
    if (!split) {
      await assert.rejects(
        prepare,
        { code: 'INVENTORY_STOCK_ACTION_NOT_ENABLED' },
        'publication alone enabled a journal',
      );
      await books.enable(operationId);
    }
    const { review, grant } = await prepare();
    if (split && issue)
      assert.equal(
        review.rows[0]?.[2],
        String(quantity),
        quantity === 4
          ? 'the first issue must stop at the configured batch size'
          : 'the second issue must take only the outstanding quantity',
      );
    const cents = quantity * 250;
    assert.deepEqual(
      review.rows,
      [
        [
          names.item,
          names.location,
          String(quantity),
          'EA',
          names.record,
          'complete',
          'CAD ' + (issue ? '-' : '') + (cents / 100).toFixed(2),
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
    await onHand(String(onHandBefore));
    await split?.check(0, onHandBefore - 4, onHandBefore);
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
    const delta = issue ? -quantity : quantity;
    const after = onHandBefore + delta;
    await onHand(String(after));
    await split?.check(0, after - 4, after);
    const movement = await f.pool.query<{ movement_id: string }>(
      `SELECT movement_id FROM platform.inventory_movement_facts
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4 AND location_id=$5
         AND source_record_id=$6 AND cost_object_record_id=$7 AND operation_id=$8 AND quantity_delta=$9`,
      [...scope, slip, recordId, operationId, String(delta)],
    );
    assert.equal(
      movement.rowCount,
      1,
      'expected one movement linked to the published plan',
    );
    const id = movement.rows[0]!.movement_id;
    await books.check(
      stage,
      id,
      split
        ? {
            amount: String(cents),
            balance: String(after * 250),
            ...(original ? { reverses: original.movement } : {}),
          }
        : undefined,
    );
    return { slip, movement: id };
  };
  if (!split) {
    const full = await post(6, 10);
    await post(6, 4, full);
    return;
  }
  const first = await post(4, 10);
  await split.afterFirst();
  await split.check(0, 2, 6);
  const second = await post(2, 6);
  assert.notEqual(first.slip, second.slip);
  await assert.rejects(
    invoke(take()),
    {
      code: 'LINE_STOCK_DRAFT_REFUSED',
      message: 'Nothing on this record is left to take from stock.',
    },
    'a third batch would over-issue this order',
  );
  await onHand('4');
  // Reverse the earlier issue first so a mirror cannot simply choose the latest.
  await post(4, 4, first);
  await post(2, 8, second);
}
