import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { ObservabilityMetrics } from '../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type ImmutableJsonValue,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  composeServingGateways,
  readVerifiedServing,
  loadServingRelease,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

export async function staffDocumentGateway(
  f: BrowserStaffFixture,
  handle: string,
) {
  assert.ok(f.review);
  const pool = f.review.runtime;
  const { tenantId, environmentId } = f.realm;
  const service = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId,
    environmentId,
    principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
  })).enter({});
  const pointer = await readVerifiedServing(pool, service);
  assert.ok(pointer);
  const serving = await loadServingRelease(pool, service, pointer.releaseId);
  const { policy, operationGateway, operationMediation } =
    composeServingGateways(
      pool,
      pool,
      service,
      serving,
      new ObservabilityMetrics(),
      {
        approvalPool: f.review.approvals,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      },
    );
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    staffRequestEntry(pool, () => ({
      tenantId,
      environmentId,
      digest: digest(handle),
      foreground: false,
    })),
    new PostgresRequestRuntimeViewService(pool),
    policy,
  );
  return { entry, operationMediation, operationGateway };
}
// Exercise the activated release through the same staff entry and gateways as
// the two TLS hosts. The test submits the review grant on behalf of the user.
// Only reads of stored effects below use the fixture's inspection connection.
export async function issueFromStaffDocument(
  f: BrowserStaffFixture,
  handle: string,
  recordId: string,
  item: string,
  stock: ReturnType<typeof deriveLineStockIds>,
  withCost: boolean,
) {
  const { tenantId, environmentId } = f.realm;
  const { entry, operationMediation, operationGateway } =
    await staffDocumentGateway(f, handle);
  const invoke = async (
    operationId: string,
    input: ImmutableJsonValue,
    confirm?: string | true,
  ) => {
    const reviewed =
      typeof confirm === 'string'
        ? await entry.run({}, (view) =>
            operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              confirm,
              f.company,
            ),
          )
        : null;
    if (operationId === stock.issueOperationId) {
      assert.ok(reviewed);
      assert.equal(
        reviewed.review.columns.includes('Frozen value'),
        withCost,
        'review columns did not match stock costing',
      );
      if (withCost) {
        assert.equal(reviewed.review.rows.length, 1);
        // The setup adjustment carries no purchase price. Show the uncovered
        // portion to the reviewer instead of fabricating an amount.
        assert.ok(reviewed.review.columns.includes('Uncovered quantity'));
        assert.ok(
          reviewed.review.rows[0]?.includes('Unstated'),
          'unfunded opening balance was assigned a price',
        );
      }
    }
    const result = await entry.run({}, (view) =>
      operationGateway.invoke(
        view,
        {
          operationId,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          input: reviewed?.review.input ?? input,
          idempotencyKey: randomUUID(),
          // The opening adjustment may use the ordinary confirmation flow.
          // A stock slip always needs a grant for its exact reviewed image.
          confirmationGrant:
            confirm === true
              ? operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                )
              : (reviewed?.grant ?? null),
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(
      result.outcome,
      'succeeded',
      operationId + ' ' + JSON.stringify(result),
    );
  };
  const ns = 'northstar.app:';
  const opening = randomUUID();
  const effective = new Date().toISOString();
  const create = (
    kind: string,
    id: string,
    values: Record<string, string>,
    relations: Record<string, string> = {},
  ) =>
    invoke(ns + 'operation.' + kind + '_create', {
      recordId: id,
      legalEntityId: f.company,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          ns + 'field.' + kind + '_' + name,
          value,
        ]),
      ),
      relations,
    });
  await create('inventory_transaction', opening, {
    actor_id: 'fixture',
    effective_at: effective,
    recorded_at: effective,
    reason_code: 'SETUP',
    reason_narrative: 'Opening balance',
    source_id: opening,
    source_type: 'inventoryTransaction',
    state: ns + 'option.inventory_transaction_state_draft',
    type: ns + 'option.inventory_transaction_type_adjustment',
  });
  await create(
    'inventory_transaction_line',
    randomUUID(),
    {
      item_id: item,
      to_location_id: f.locationId,
      line_number: '1',
      quantity: '20',
      unit_id: 'EA',
    },
    { [ns + 'relation.inventory_transaction_line_transaction']: opening },
  );
  const post = ns + 'operation.inventory_transaction_post';
  const reviewOpening = await entry.run({}, async (view) =>
    requiresIssueReview(view, post),
  );
  await invoke(
    post,
    { recordId: opening, expectedRevision: 1 },
    reviewOpening ? opening : true,
  );
  const scope = [tenantId, environmentId, f.company];
  const table = (entity: string) =>
    'north_star_module.' + physicalNameFor('table', entity);
  const balance = (column: string) =>
    physicalNameFor('column', ns + 'field.posted_stock_balance_' + column);
  const onHand = async () => {
    const result = await f.pool.query(
      `SELECT trim_scale(${balance('posted_quantity')})::text AS quantity
 FROM ${table(ns + 'entity.posted_stock_balance')} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND ${balance('item_id')}=$4 AND ${balance('location_id')}=$5`,
      [...scope, item, f.locationId],
    );
    assert.equal(
      result.rowCount,
      1,
      'missing or duplicate balance for the chosen material at the chosen location',
    );
    return result.rows[0].quantity as string;
  };
  assert.equal(await onHand(), '20', 'the opening stock was not posted');
  await invoke(stock.takeOperationId, { recordId });
  const slips = await f.pool.query<{ record_id: string }>(
    `SELECT record_id FROM ${table(stock.slipEntityId)}
 WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3`,
    scope,
  );
  assert.equal(
    slips.rowCount,
    1,
    'the work log did not prepare one stock slip',
  );
  assert.equal(
    await onHand(),
    '20',
    'preparing the slip took stock before confirmation',
  );
  const slip = slips.rows[0]!.record_id;
  await invoke(stock.issueOperationId, { recordId: slip }, slip);
  assert.equal(
    await onHand(),
    '3',
    'confirmed issue did not take the 17 units selected in the signed-in document',
  );
  const movement = (column: string) =>
    physicalNameFor('column', ns + 'field.inventory_movement_' + column);
  const movements = await f.pool.query<{ delta: string }>(
    `SELECT trim_scale(${movement('quantity_delta')})::text AS delta
     FROM ${table(ns + 'entity.inventory_movement')}
    WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
      AND ${movement('item_id')}=$4 AND ${movement('location_id')}=$5
    ORDER BY ${movement('quantity_delta')}`,
    [...scope, item, f.locationId],
  );
  assert.deepEqual(
    movements.rows.map((row) => row.delta),
    ['-17', '20'],
    'the two stock movements must reconcile to the stored balance',
  );
}
