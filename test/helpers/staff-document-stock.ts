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
import type { MergePair } from '../../packages/postgres-provider/src/record-merge.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { serviceSendsOwnerCommand } from './from-blank-debts.js';

import type { QueryPolicyNarrowingGateway } from '../../packages/runtime/src/semantic-query-gateway.js';

export async function staffDocumentGateway(
  f: BrowserStaffFixture,
  handle: string,
  queryPolicyNarrowing?: QueryPolicyNarrowingGateway,
  /** With files, as the staff server has it: lists of an engine need it. */
  files = false,
) {
  return serviceSendsOwnerCommand(f.debts, () =>
    ownerGateway(f, handle, queryPolicyNarrowing, files),
  );
}

async function ownerGateway(
  f: BrowserStaffFixture,
  handle: string,
  queryPolicyNarrowing?: QueryPolicyNarrowingGateway,
  files = false,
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
  const {
    policy,
    operationGateway,
    operationMediation,
    queryGateway,
    recordMerges,
  } = composeServingGateways(
    pool,
    pool,
    service,
    serving,
    new ObservabilityMetrics(),
    {
      approvalPool: f.review.approvals,
      ...(queryPolicyNarrowing ? { queryPolicyNarrowing } : {}),
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    },
    ...(files ? [{}] : []),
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
  return {
    entry,
    operationMediation,
    operationGateway,
    queryGateway,
    recordMerges,
  };
}

/** MERGE-RECORDS-1: what the engine behind "Merge duplicate" reads before the
 * yes, as this signed-in person. A store that is signed in to cannot place that
 * button yet. */
export async function mergeRead(
  f: BrowserStaffFixture,
  handle: string,
  pair: MergePair,
) {
  const { entry, recordMerges } = await staffDocumentGateway(f, handle);
  return entry.run({}, (view) => recordMerges.preview(view, pair));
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
  returnLinks: { host: string; slip: string },
  planning?: {
    prepared(): Promise<void>;
    issued(): Promise<void>;
    returnReady(): Promise<void>;
  },
) {
  const { tenantId, environmentId } = f.realm;
  const { entry, operationMediation, operationGateway } =
    await staffDocumentGateway(f, handle);
  let issuedRows: string[][] | undefined;
  const invoke = async (
    operationId: string,
    input: ImmutableJsonValue,
    confirm?: string | true,
    idempotencyKey = randomUUID(),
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
    if (operationId === stock.issueOperationId && reviewed)
      issuedRows = reviewed.review.rows.map((row) => row.slice(0, 5));
    if (operationId === stock.returnOperationId) {
      assert.ok(reviewed);
      const rows = reviewed.review.rows.map((row) => row.slice(0, 5));
      assert.deepEqual(
        rows,
        issuedRows,
        'return review did not mirror the issued line',
      );
      assert.deepEqual(
        rows.map((row) => row.slice(2, 4)),
        [['17', 'EA']],
        'return review did not mirror the issued quantity',
      );
      // UI-GAPS-1: item, location and record are named, never shown by id.
      for (const cell of [rows[0]![0], rows[0]![1], rows[0]![4]])
        assert.ok(
          ![item, f.locationId, recordId].includes(cell!) &&
            !/^[0-9a-f]{8}-[0-9a-f]{4}-/u.test(cell!),
          `the review showed an id: ${String(cell)}`,
        );
    }
    if (
      operationId === stock.issueOperationId ||
      operationId === stock.returnOperationId
    ) {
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
          idempotencyKey,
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
    return result;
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
  await planning?.prepared();
  const slip = slips.rows[0]!.record_id;
  await invoke(stock.issueOperationId, { recordId: slip }, slip);
  assert.equal(
    await onHand(),
    '3',
    'confirmed issue did not take the 17 units selected in the signed-in document',
  );
  const movement = (column: string) =>
    physicalNameFor('column', ns + 'field.inventory_movement_' + column);
  const movements = async () =>
    (
      await f.pool.query<{ delta: string }>(
        `SELECT trim_scale(${movement('quantity_delta')})::text AS delta
     FROM ${table(ns + 'entity.inventory_movement')}
    WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
      AND ${movement('item_id')}=$4 AND ${movement('location_id')}=$5
    ORDER BY ${movement('quantity_delta')}`,
        [...scope, item, f.locationId],
      )
    ).rows.map((row) => row.delta);
  assert.deepEqual(
    await movements(),
    ['-17', '20'],
    'the two stock movements must reconcile to the stored balance',
  );

  await planning?.issued();

  // Use the selected issue alone. Quantities, the original host and the
  // company must all come from the approved operation and stored records.
  const putBack = (key = randomUUID()) =>
    invoke(stock.putBackOperationId, { recordId: slip }, undefined, key);
  const key = randomUUID();
  const prepared = await putBack(key);
  const back = prepared.readBack?.recordId;
  assert.ok(back, 'the prepared return did not open its own record');
  assert.ok(prepared.trust);
  const retried = await putBack(key);
  assert.equal(
    retried.readBack?.recordId,
    back,
    'retry opened a different return',
  );
  assert.equal(
    retried.trust?.invocationId,
    prepared.trust.invocationId,
    'retry recorded a second return draft',
  );
  await assert.rejects(
    putBack(),
    { code: 'LINE_STOCK_DRAFT_REFUSED' },
    'drafted another return while one was waiting',
  );
  const link = (id: string) =>
    physicalNameFor('column', id + '/target-record-id');
  const state = physicalNameFor(
    'column',
    stock.returnEntityId.replace(':entity.', ':derived_state_field.machine.'),
  );
  const checkReturn = async (status: 'ready' | 'returned') => {
    const rows = await f.pool.query(
      `SELECT record_id, ${state} AS state, ${link(returnLinks.host)} AS host, ${link(returnLinks.slip)} AS original
      FROM ${table(stock.returnEntityId)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3`,
      scope,
    );
    assert.deepEqual(
      rows.rows,
      [
        {
          record_id: back,
          state:
            stock.returnEntityId.replace(':entity.', ':state.') + '_' + status,
          host: recordId,
          original: slip,
        },
      ],
      'expected exactly one linked ' + status + ' return',
    );
  };
  await checkReturn('ready');
  assert.equal(
    await onHand(),
    '3',
    'return draft changed stock before confirmation',
  );
  assert.deepEqual(
    await movements(),
    ['-17', '20'],
    'return draft posted a movement',
  );
  await planning?.returnReady();
  await invoke(stock.returnOperationId, { recordId: back }, back);
  await assert.rejects(
    putBack(),
    { code: 'LINE_STOCK_DRAFT_REFUSED' },
    'drafted another return for a returned slip',
  );
  await checkReturn('returned');
  assert.equal(
    await onHand(),
    '20',
    'confirmed return did not restore the opening balance',
  );
  assert.deepEqual(
    await movements(),
    ['-17', '17', '20'],
    'issue and return must net to zero beside the opening movement',
  );
  const reversal = await f.pool.query(
    `SELECT i.quantity_delta=-17 AND r.quantity_delta=17 AND
            (i.item_id,i.location_id,i.base_unit_id,i.cost_object_entity_id,i.cost_object_record_id) =
            (r.item_id,r.location_id,r.base_unit_id,r.cost_object_entity_id,r.cost_object_record_id) AS mirrored
       FROM platform.inventory_movement_facts r JOIN platform.inventory_movement_facts i
         ON (i.tenant_id,i.environment_id,i.company_id,i.movement_id)=
            (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.company_id=$3
        AND r.effect='return' AND i.effect='issue' AND r.source_record_id=$4 AND i.source_record_id=$5`,
    [...scope, back, slip],
  );
  assert.deepEqual(
    reversal.rows,
    [{ mirrored: true }],
    'return did not reverse the original movement',
  );
}
