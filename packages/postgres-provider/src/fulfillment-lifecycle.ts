import { absentColumns, requireAllowedChange } from './absent-row.js';
import { columnOf } from './record-table.js';
import { exactText } from './exact-quantity.js';
import { randomUUID } from 'node:crypto';
import { assertRecordStateMove } from './record-state-move.js';
import type { PoolClient } from 'pg';
import {
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  fulfillmentColumn,
  heldNumberOf,
  fulfillmentError,
  fulfillmentOption,
  fulfillmentProjectionIdentity,
  fulfillmentQuantity,
  fulfillmentRelation,
  fulfillmentRow,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
  holdOrderLineColumn,
  shippingOf,
  type FulfillmentBinding,
  type FulfillmentRow,
  type StockHoldBinding,
} from './fulfillment.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../compiler/src/index.js';
import { heldOffFree, refuseHeldStock } from './held-stock.js';
import { lineStockHoldLetGo } from './line-stock-hold.js';
import { recordTransitions } from './record-creation-occurrences.js';
import { passOn } from './waiting-stock.js';
import { acquireStockIdentityLocks } from './stock-serializer.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';

/** The tenancy scope the stock reads and the coverage writer need. */
interface ScopedRequest {
  readonly context: {
    readonly tenantId: string;
    readonly environmentId: string;
  };
}

export interface PreparedFulfillmentTarget {
  readonly legalEntityId: string;
  readonly currentRevision: number;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly itemId: string | null;
  readonly locationId: string | null;
}

interface TransitionResult {
  readonly recordId: string;
  readonly legalEntityId: string;
  readonly revision: number;
  readonly before: string;
  readonly after: string;
  readonly releasedReservationIds: readonly string[];
}

export async function executeFulfillmentLifecycle(
  context: PostgresCapabilityOperationExecutorContext,
  binding: StockHoldBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  prepared: PreparedFulfillmentTarget,
  action: 'reserve' | 'release' | 'close' | 'cancel',
): Promise<SemanticOperationResultEnvelope> {
  const shipping = shippingOf(binding);
  const entity =
    action === 'reserve' || action === 'release'
      ? binding.reservation
      : shipping?.order;
  const input = request.input as Record<string, unknown>;
  if (
    !entity ||
    request.readBackDefinition.sourceEntityId !== entity.entityId ||
    typeof input.recordId !== 'string' ||
    typeof input.expectedRevision !== 'number'
  )
    throw fulfillmentError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Fulfillment transition requires its record and exact revision',
    );

  const trust = await new PostgresTrustService(
    context.pool,
  ).executeIdempotentAcceptedMutation<{
    recordId: string;
    legalEntityId: string;
    revision: number;
  }>(
    request.context,
    await context.actorIssuer.issue(request.context),
    {
      actionId: request.definition.operationId,
      idempotencyKey: request.idempotencyKey,
      inputDigest: request.inputDigest,
      releaseContentHash: request.view.release.contentHash,
      releaseId: request.view.release.releaseId,
      pointerId: request.view.pointer.pointerId,
      fence: request.view.pointer.fence,
    },
    (client) =>
      withModuleRuntimeRole(client, async () => {
        // HOLDS-HOME-1: only a release lets go without orders; what reserves
        // for an order line has none to reserve for.
        if (action !== 'release' && !shipping) throw notForAnOrderLine();
        const changed =
          action === 'release'
            ? await release(client, binding, request, prepared, context)
            : action === 'reserve'
              ? await reserve(client, shipping!, request, prepared)
              : await changeOrder(client, shipping!, request, prepared, action);
        const metadata = {
          legalEntityId: {
            classification: 'INTERNAL' as const,
            value: changed.legalEntityId,
          },
          operationId: {
            classification: 'INTERNAL' as const,
            value: request.definition.operationId,
          },
          ...(changed.releasedReservationIds.length
            ? {
                releasedReservationIds: {
                  classification: 'INTERNAL' as const,
                  value: [...changed.releasedReservationIds],
                },
              }
            : {}),
        };
        return {
          mutationResult: {
            recordId: changed.recordId,
            legalEntityId: changed.legalEntityId,
            revision: changed.revision,
          },
          command: {
            actionId: request.definition.operationId,
            causationId: null,
            channel: request.channel,
            correlationId: randomUUID(),
            invocationId: randomUUID(),
            metadata,
            releaseContentHash: request.view.release.contentHash,
            releaseId: request.view.release.releaseId,
            policy: {
              decision: 'ALLOW' as const,
              evaluatorVersion: request.policyEvaluatorVersion,
              policyVersion: request.policyVersion,
              relevantInputs: metadata,
              schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            change: {
              changeDocumentId: randomUUID(),
              recordId: changed.recordId,
              recordType: entity.entityId,
              revision: changed.revision,
              changes: [
                {
                  classification: 'INTERNAL' as const,
                  fieldId: auditFieldId(
                    action === 'reserve' || action === 'release'
                      ? `${entity.entityId}.state`
                      : `${entity.entityId}.lifecycle`,
                  ),
                  oldState: {
                    state: 'VALUE' as const,
                    value: changed.before,
                  },
                  newState: {
                    state: 'VALUE' as const,
                    value: changed.after,
                  },
                },
                ...(changed.releasedReservationIds.length
                  ? [
                      {
                        classification: 'INTERNAL' as const,
                        fieldId: auditFieldId('releasedReservationIds'),
                        oldState: {
                          state: 'VALUE' as const,
                          value: [] as string[],
                        },
                        newState: {
                          state: 'VALUE' as const,
                          value: [...changed.releasedReservationIds],
                        },
                      },
                    ]
                  : []),
              ],
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: 'northstar.fulfillment-event/v1',
              eventType: request.definition.operationId.replace(
                ':operation.',
                ':event.',
              ),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${request.definition.operationId}:${request.context.principalId}:${request.idempotencyKey}`,
            },
          },
        };
      }),
    undefined,
    undefined,
    undefined,
    // F2: the stock serializer precedes the request key and the fence.
    prepared.itemId && prepared.locationId
      ? async (client) => {
          await acquireStockIdentityLocks(client, [
            {
              tenantId: request.context.tenantId,
              environmentId: request.context.environmentId,
              legalEntityId: prepared.legalEntityId,
              itemId: prepared.itemId!,
              locationId: prepared.locationId!,
            },
          ]);
        }
      : undefined,
  );
  return fulfillmentReadBack(context, request, trust);
}

const notForAnOrderLine = () =>
  fulfillmentError(
    'FULFILLMENT_RESERVATION_STATE_CONFLICT',
    'Only a reservation for an order line can be reserved here',
  );

async function reserve(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  prepared: PreparedFulfillmentTarget,
): Promise<TransitionResult> {
  // Relation identities are read without locks only to discover the lock set.
  // After the canonical stock identity lock held by the trust service, every
  // fulfillment path takes business locks in parent-to-child order. The rows
  // are then re-read under lock and the discovery snapshot is rejected if it
  // changed, so this avoids an order-cancellation/reservation deadlock without
  // trusting the unlocked values.
  const candidateReservation = await fulfillmentRow(
    client,
    binding.reservation,
    request.context,
    prepared.legalEntityId,
    prepared.recordId,
  );
  const candidateLineId =
    candidateReservation[
      fulfillmentRelation(
        binding,
        binding.reservation,
        'reservation_order_line',
      )
    ];
  // CUSTOM-RESERVATION-SOURCE-1: a reservation with no order line is a hold
  // its owner-built record places and releases; this route never reserves it.
  if (typeof candidateLineId !== 'string') throw notForAnOrderLine();
  const lineId = candidateLineId;
  const candidateLine = await fulfillmentRow(
    client,
    binding.orderLine,
    request.context,
    prepared.legalEntityId,
    lineId,
  );
  const orderId = String(
    candidateLine[
      fulfillmentRelation(binding, binding.orderLine, 'sales_order_line_order')
    ],
  );
  const order = await fulfillmentRow(
    client,
    binding.order,
    request.context,
    prepared.legalEntityId,
    orderId,
    true,
  );
  const line = await fulfillmentRow(
    client,
    binding.orderLine,
    request.context,
    prepared.legalEntityId,
    lineId,
    true,
  );
  const reservation = await fulfillmentRow(
    client,
    binding.reservation,
    request.context,
    prepared.legalEntityId,
    prepared.recordId,
    true,
  );
  if (
    candidateReservation.revision !== reservation.revision ||
    candidateLine.revision !== line.revision ||
    reservation[
      fulfillmentRelation(
        binding,
        binding.reservation,
        'reservation_order_line',
      )
    ] !== lineId ||
    line[
      fulfillmentRelation(binding, binding.orderLine, 'sales_order_line_order')
    ] !== orderId
  )
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'Reservation attribution changed while canonical locks were acquired',
    );
  assertCurrent(reservation, prepared);
  assertReleasedOrder(binding, order);
  await assertActiveCustomer(client, binding, request, order);

  const before = String(
    reservation[fulfillmentColumn(binding.reservation, 'reservation_state')],
  );
  const draft = fulfillmentOption(
    binding.reservation,
    'reservation_state',
    'draft',
  );
  if (before !== draft || reservation.archived_at !== null)
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'Only a current draft reservation can be reserved',
    );
  const itemId = String(
    reservation[fulfillmentColumn(binding.reservation, 'reservation_item_id')],
  );
  const locationId = String(
    reservation[
      fulfillmentColumn(binding.reservation, 'reservation_location_id')
    ],
  );
  const unitId = String(
    reservation[fulfillmentColumn(binding.reservation, 'reservation_unit_id')],
  );
  const quantity = fulfillmentQuantity(
    String(
      reservation[
        fulfillmentColumn(binding.reservation, 'reservation_quantity')
      ],
    ),
  );
  if (
    quantity <= 0n ||
    itemId !==
      line[fulfillmentColumn(binding.orderLine, 'sales_order_line_item_id')] ||
    unitId !==
      line[fulfillmentColumn(binding.orderLine, 'sales_order_line_unit_id')] ||
    itemId !== prepared.itemId ||
    locationId !== prepared.locationId
  )
    throw fulfillmentError(
      'FULFILLMENT_QUANTITY_OUT_OF_BOUNDS',
      'Reservation item, base unit, quantity, or locked stock identity differs from its order line',
    );
  const held = await assertItemLocation(
    client,
    binding,
    request,
    itemId,
    locationId,
    unitId,
    reservation,
    quantity,
  );
  const onHand = await onHandQuantity(
    client,
    binding,
    request,
    prepared.legalEntityId,
    itemId,
    locationId,
  );
  const identityReserved = await reservedQuantity(
    client,
    binding,
    request,
    prepared.legalEntityId,
    { itemId, locationId },
  );
  const lineReserved = await reservedQuantity(
    client,
    binding,
    request,
    prepared.legalEntityId,
    { orderLineId: lineId },
  );
  const shipped = await shippedQuantity(
    client,
    binding,
    request,
    prepared.legalEntityId,
    lineId,
  );
  const ordered = fulfillmentQuantity(
    String(
      line[
        fulfillmentColumn(
          binding.orderLine,
          'sales_order_line_ordered_quantity',
        )
      ],
    ),
  );
  // LOT-TRACE-1: what is held is not there to be reserved.
  await refuseHeldStock(client, binding.target, prepared.legalEntityId, [
    {
      itemId,
      locationId,
      quantityDelta: `-${exactText(quantity)}`,
      trackingNumber: held,
      sourceLine: '1',
    },
  ]);
  const unheld = await heldOffFree(client, binding, prepared.legalEntityId, [
    { item: itemId, location: locationId },
  ]);
  const freeHere = unheld(itemId, locationId, onHand - identityReserved);
  if (freeHere < quantity)
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_SHORTAGE',
      'The requested quantity is not fully available at this location',
      {
        available: exactText(freeHere),
        requested: exactText(quantity),
      },
    );
  if (held !== null) {
    // LOT-SERIAL-2: a hold that names a number holds that number's stock.
    const free =
      (await onHandOfNumber(
        client,
        binding,
        request,
        prepared.legalEntityId,
        itemId,
        locationId,
        held,
      )) -
      (await reservedQuantity(
        client,
        binding,
        request,
        prepared.legalEntityId,
        { itemId, locationId, number: held },
      ));
    if (free < quantity)
      throw fulfillmentError(
        'FULFILLMENT_RESERVATION_SHORTAGE',
        `Number ${held} does not have that much free at this location`,
        {
          trackingNumber: held,
          available: exactText(free),
          requested: exactText(quantity),
        },
      );
  }
  if (ordered - shipped - lineReserved < quantity)
    throw fulfillmentError(
      'FULFILLMENT_QUANTITY_OUT_OF_BOUNDS',
      'The requested quantity exceeds the order line open-to-ship quantity across locations',
      {
        openToReserve: exactText(ordered - shipped - lineReserved),
        requested: exactText(quantity),
      },
    );
  const after = fulfillmentOption(
    binding.reservation,
    'reservation_state',
    'active',
  );
  requireAllowedChange(
    absentColumns(
      binding.target,
      request.view.projections.operation.payload,
      binding.reservation.entityId,
    ),
    [[q(fulfillmentColumn(binding.reservation, 'reservation_state')), after]],
  );
  const updated = await client.query<{ revision: number }>(
    `UPDATE ${fulfillmentTable(binding.reservation)}
        SET ${q(fulfillmentColumn(binding.reservation, 'reservation_state'))}=$5,
            revision=revision+1
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.reservation.legalEntity!.column)}=$3
        AND record_id=$4 AND revision=$6
      RETURNING revision`,
    [
      request.context.tenantId,
      request.context.environmentId,
      prepared.legalEntityId,
      prepared.recordId,
      after,
      prepared.expectedRevision,
    ],
  );
  if (updated.rows.length !== 1)
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'Reservation changed while it was being reserved',
    );
  await writeReservationBalance(
    client,
    binding,
    request,
    prepared.legalEntityId,
    prepared.recordId,
    exactText(quantity),
    unitId,
  );
  return transition(prepared, Number(updated.rows[0]!.revision), before, after);
}

async function release(
  client: PoolClient,
  binding: StockHoldBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  prepared: PreparedFulfillmentTarget,
  context: PostgresCapabilityOperationExecutorContext,
): Promise<TransitionResult> {
  const reservation = await fulfillmentRow(
    client,
    binding.reservation,
    request.context,
    prepared.legalEntityId,
    prepared.recordId,
    true,
  );
  assertCurrent(reservation, prepared);
  // CUSTOM-RESERVATION-SOURCE-1: a hold (no order line) is released only by
  // its own record's moves, so the record never holds less than it shows.
  // PART-FOR-JOB-1: where no move of the record holds, what arrived for its
  // line has no such move, and a person lets it go here.
  const orderLine = holdOrderLineColumn(binding);
  const hold = orderLine === null || typeof reservation[orderLine] !== 'string';
  const letGo = hold
    ? await lineStockHoldLetGo(
        client,
        context.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as StorageTargetPayloadV1,
        request.view.projections.operation.payload,
        prepared.legalEntityId,
        String(
          reservation[
            fulfillmentColumn(
              binding.reservation,
              'reservation_held_for_record',
            )
          ],
        ),
        {
          reason: reservation[
            fulfillmentColumn(binding.reservation, 'reservation_reason')
          ] as string | null,
          number: String(
            reservation[
              fulfillmentColumn(binding.reservation, 'reservation_number')
            ],
          ),
        },
      )
    : null;
  if (letGo && !letGo.allowed)
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'A hold is released by its own record, not here',
    );
  const before = String(
    reservation[fulfillmentColumn(binding.reservation, 'reservation_state')],
  );
  const releasable = ['active', 'partially_consumed'].map((state) =>
    fulfillmentOption(binding.reservation, 'reservation_state', state),
  );
  const reason =
    reservation[fulfillmentColumn(binding.reservation, 'reservation_reason')];
  if (
    !releasable.includes(before) ||
    typeof reason !== 'string' ||
    reason.trim().length === 0
  )
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'Release requires a live reservation and an explicit release reason',
    );
  const remaining = await reservationRemaining(
    client,
    binding,
    request,
    prepared.legalEntityId,
    reservation,
  );
  if (remaining <= 0n)
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'A fully consumed reservation has nothing to release',
    );
  const after = fulfillmentOption(
    binding.reservation,
    'reservation_state',
    'released',
  );
  requireAllowedChange(
    absentColumns(
      binding.target,
      request.view.projections.operation.payload,
      binding.reservation.entityId,
    ),
    [
      [q(fulfillmentColumn(binding.reservation, 'reservation_state')), after],
      [
        q(fulfillmentColumn(binding.reservation, 'reservation_reason')),
        letGo?.allowed ? letGo.reason : reason,
      ],
    ],
  );
  const updated = await client.query<{ revision: number }>(
    `UPDATE ${fulfillmentTable(binding.reservation)}
        SET ${q(fulfillmentColumn(binding.reservation, 'reservation_state'))}=$5,
            ${q(fulfillmentColumn(binding.reservation, 'reservation_reason'))}=$7,
            revision=revision+1
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.reservation.legalEntity!.column)}=$3
        AND record_id=$4 AND revision=$6
      RETURNING revision`,
    [
      request.context.tenantId,
      request.context.environmentId,
      prepared.legalEntityId,
      prepared.recordId,
      after,
      prepared.expectedRevision,
      letGo?.allowed ? letGo.reason : reason,
    ],
  );
  if (updated.rows.length !== 1)
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'Reservation changed while it was being released',
    );
  // As every other release of a hold: a "reservation released" workflow
  // never misses one.
  if (letGo)
    await recordTransitions(
      client,
      binding.reservation,
      fulfillmentColumn(binding.reservation, 'reservation_state'),
      prepared.legalEntityId,
      prepared.recordId,
      before,
      after,
    );
  await writeReservationBalance(
    client,
    binding,
    request,
    prepared.legalEntityId,
    prepared.recordId,
    '0',
    String(
      reservation[
        fulfillmentColumn(binding.reservation, 'reservation_unit_id')
      ],
    ),
  );
  // WAITING-STOCK-1: it is held for the line that waits longest, under the
  // stock key taken first of all; the line that lets go does not get it back.
  const heldFor =
    reservation[
      fulfillmentColumn(binding.reservation, 'reservation_held_for_line')
    ];
  if (prepared.itemId && prepared.locationId)
    await passOn(
      {
        client,
        target: context.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as StorageTargetPayloadV1,
        view: request.view,
        scope: request.context,
      },
      {
        company: prepared.legalEntityId,
        freed: [
          {
            item: prepared.itemId,
            location: prepared.locationId,
            quantity: remaining,
          },
        ],
        by: hold && typeof heldFor === 'string' ? { lineId: heldFor } : {},
      },
      // Its own page says who has it now.
      prepared.recordId,
    );
  return transition(prepared, Number(updated.rows[0]!.revision), before, after);
}

async function changeOrder(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  prepared: PreparedFulfillmentTarget,
  action: 'close' | 'cancel',
): Promise<TransitionResult> {
  const order = await fulfillmentRow(
    client,
    binding.order,
    request.context,
    prepared.legalEntityId,
    prepared.recordId,
    true,
  );
  assertCurrent(order, prepared);
  assertReleasedOrder(binding, order);
  const stateColumn = fulfillmentColumn(
    binding.order,
    'derived_state_field.machine.sales_order_lifecycle',
  );
  const before = String(order[stateColumn]);
  const lines = await client.query<FulfillmentRow>(
    `SELECT * FROM ${fulfillmentTable(binding.orderLine)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.orderLine.legalEntity!.column)}=$3
        AND ${q(fulfillmentRelation(binding, binding.orderLine, 'sales_order_line_order'))}=$4
        AND archived_at IS NULL ORDER BY record_id FOR NO KEY UPDATE`,
    [
      request.context.tenantId,
      request.context.environmentId,
      prepared.legalEntityId,
      prepared.recordId,
    ],
  );
  if (lines.rows.length === 0)
    throw fulfillmentError(
      'FULFILLMENT_QUANTITY_OUT_OF_BOUNDS',
      'A released order without lines cannot be closed or cancelled',
    );
  for (const line of lines.rows) {
    const ordered = fulfillmentQuantity(
      String(
        line[
          fulfillmentColumn(
            binding.orderLine,
            'sales_order_line_ordered_quantity',
          )
        ],
      ),
    );
    const shipped = await shippedQuantity(
      client,
      binding,
      request,
      prepared.legalEntityId,
      String(line.record_id),
    );
    if (action === 'close' ? shipped !== ordered : shipped !== 0n)
      throw fulfillmentError(
        'FULFILLMENT_QUANTITY_OUT_OF_BOUNDS',
        action === 'close'
          ? 'Close requires every order line to be shipped exactly in full'
          : 'Cancellation is refused after any net shipment; post a linked correction first',
        { orderLineId: String(line.record_id) },
      );
  }
  const reservationRows = await client.query<FulfillmentRow>(
    `SELECT r.* FROM ${fulfillmentTable(binding.reservation)} r
      JOIN ${fulfillmentTable(binding.orderLine)} l
        ON l.tenant_id=r.tenant_id AND l.environment_id=r.environment_id
       AND l.${q(binding.orderLine.legalEntity!.column)}=r.${q(binding.reservation.legalEntity!.column)}
       AND l.record_id=r.${q(fulfillmentRelation(binding, binding.reservation, 'reservation_order_line'))}
      WHERE r.tenant_id=$1 AND r.environment_id=$2
        AND r.${q(binding.reservation.legalEntity!.column)}=$3
        AND l.${q(fulfillmentRelation(binding, binding.orderLine, 'sales_order_line_order'))}=$4
        AND r.archived_at IS NULL ORDER BY r.record_id FOR NO KEY UPDATE OF r`,
    [
      request.context.tenantId,
      request.context.environmentId,
      prepared.legalEntityId,
      prepared.recordId,
    ],
  );
  const releasedReservationIds: string[] = [];
  if (action === 'cancel') {
    const released = fulfillmentOption(
      binding.reservation,
      'reservation_state',
      'released',
    );
    const live = new Set(
      ['active', 'partially_consumed'].map((state) =>
        fulfillmentOption(binding.reservation, 'reservation_state', state),
      ),
    );
    for (const reservation of reservationRows.rows) {
      const state = String(
        reservation[
          fulfillmentColumn(binding.reservation, 'reservation_state')
        ],
      );
      if (!live.has(state)) continue;
      requireAllowedChange(
        absentColumns(
          binding.target,
          request.view.projections.operation.payload,
          binding.reservation.entityId,
        ),
        [
          [
            q(fulfillmentColumn(binding.reservation, 'reservation_state')),
            released,
          ],
        ],
      );
      const changed = await client.query(
        `UPDATE ${fulfillmentTable(binding.reservation)}
            SET ${q(fulfillmentColumn(binding.reservation, 'reservation_state'))}=$5,
                revision=revision+1
          WHERE tenant_id=$1 AND environment_id=$2
            AND ${q(binding.reservation.legalEntity!.column)}=$3
            AND record_id=$4 AND revision=$6`,
        [
          request.context.tenantId,
          request.context.environmentId,
          prepared.legalEntityId,
          reservation.record_id,
          released,
          reservation.revision,
        ],
      );
      if (changed.rowCount !== 1)
        throw fulfillmentError(
          'FULFILLMENT_RESERVATION_STATE_CONFLICT',
          'A reservation changed while the order was being cancelled',
        );
      await writeReservationBalance(
        client,
        binding,
        request,
        prepared.legalEntityId,
        String(reservation.record_id),
        '0',
        String(
          reservation[
            fulfillmentColumn(binding.reservation, 'reservation_unit_id')
          ],
        ),
      );
      releasedReservationIds.push(String(reservation.record_id));
    }
  } else {
    for (const reservation of reservationRows.rows) {
      const remaining = await reservationRemaining(
        client,
        binding,
        request,
        prepared.legalEntityId,
        reservation,
      );
      const state = String(
        reservation[
          fulfillmentColumn(binding.reservation, 'reservation_state')
        ],
      );
      if (
        remaining > 0n &&
        state !==
          fulfillmentOption(
            binding.reservation,
            'reservation_state',
            'released',
          )
      )
        throw fulfillmentError(
          'FULFILLMENT_RESERVATION_STATE_CONFLICT',
          'Close requires every live reservation to be fully consumed or explicitly released',
        );
    }
  }
  const after = `${binding.order.entityId.split(':entity.')[0]}:state.sales_order_${action === 'close' ? 'closed' : 'cancelled'}`;
  // X30 (X15): the single state writer's check, under the order's lock.
  await assertRecordStateMove(client, request.view, request.definition, {
    entityId: binding.order.entityId,
    stateFieldId: binding.order.columns.find(
      (column) => column.physicalName === stateColumn,
    )!.canonicalFieldId,
    fromStateId: before,
    toStateId: after,
    recordId: prepared.recordId,
    legalEntityId: prepared.legalEntityId,
  });
  requireAllowedChange(
    absentColumns(
      binding.target,
      request.view.projections.operation.payload,
      binding.order.entityId,
    ),
    [[q(stateColumn), after]],
  );
  const updated = await client.query<{ revision: number }>(
    `UPDATE ${fulfillmentTable(binding.order)} SET ${q(stateColumn)}=$5,revision=revision+1
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.order.legalEntity!.column)}=$3
        AND record_id=$4 AND revision=$6 RETURNING revision`,
    [
      request.context.tenantId,
      request.context.environmentId,
      prepared.legalEntityId,
      prepared.recordId,
      after,
      prepared.expectedRevision,
    ],
  );
  if (updated.rows.length !== 1)
    throw fulfillmentError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Order changed during fulfillment transition',
    );
  return {
    ...transition(prepared, Number(updated.rows[0]!.revision), before, after),
    releasedReservationIds,
  };
}

function assertCurrent(
  row: FulfillmentRow,
  prepared: PreparedFulfillmentTarget,
): void {
  const revision = Number(row.revision);
  if (
    row.archived_at !== null ||
    revision !== prepared.currentRevision ||
    revision !== prepared.expectedRevision
  )
    throw fulfillmentError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Fulfillment target scope or revision changed after authorization',
    );
}

function assertReleasedOrder(
  binding: FulfillmentBinding,
  order: FulfillmentRow,
): void {
  const state =
    order[
      fulfillmentColumn(
        binding.order,
        'derived_state_field.machine.sales_order_lifecycle',
      )
    ];
  if (!String(state).endsWith(':state.sales_order_released'))
    throw fulfillmentError(
      'FULFILLMENT_ORDER_NOT_RELEASED',
      'Fulfillment requires a released sales order',
    );
}

async function assertActiveCustomer(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  order: FulfillmentRow,
): Promise<void> {
  const partyId = String(
    order[fulfillmentColumn(binding.order, 'sales_order_customer_party_id')],
  );
  const result = await client.query(
    `SELECT 1 FROM ${fulfillmentTable(binding.party)} p
      JOIN ${fulfillmentTable(binding.partyRole)} r
        ON r.tenant_id=p.tenant_id AND r.environment_id=p.environment_id
       AND r.${q(fulfillmentRelation(binding, binding.partyRole, 'party_role_party'))}=p.record_id
      WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.record_id=$3
        AND p.archived_at IS NULL AND r.archived_at IS NULL
        AND r.${q(fulfillmentColumn(binding.partyRole, 'party_role_kind'))}=$4
        AND r.${q(fulfillmentColumn(binding.partyRole, 'party_role_status'))}=$5
      LIMIT 1 FOR NO KEY UPDATE OF p, r`,
    [
      request.context.tenantId,
      request.context.environmentId,
      partyId,
      fulfillmentOption(binding.partyRole, 'party_role_kind', 'customer'),
      fulfillmentOption(binding.partyRole, 'party_role_status', 'active'),
    ],
  );
  if (result.rows.length !== 1)
    throw fulfillmentError(
      'FULFILLMENT_CUSTOMER_INELIGIBLE',
      'Sales order customer must be an active, unarchived customer party',
      { partyId },
    );
}

async function assertItemLocation(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  itemId: string,
  locationId: string,
  unitId: string,
  reservation: FulfillmentRow,
  quantity: bigint,
): Promise<string | null> {
  // LOT-SERIAL-1: the item's tracking mode, when the release declares one.
  const tracking = binding.item.columns.find((entry) =>
    entry.canonicalFieldId.endsWith(':field.item_tracking'),
  );
  const item = await client.query<{ unit: string; tracking: string | null }>(
    `SELECT ${q(fulfillmentColumn(binding.item, 'item_base_unit'))}::text AS unit,
            ${tracking ? q(tracking.physicalName) + '::text' : 'NULL::text'} AS tracking
       FROM ${fulfillmentTable(binding.item)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
        AND archived_at IS NULL FOR NO KEY UPDATE`,
    [request.context.tenantId, request.context.environmentId, itemId],
  );
  if (item.rows.length !== 1)
    throw fulfillmentError(
      'INVENTORY_ITEM_INACTIVE',
      'Item is missing or archived',
    );
  // LOT-SERIAL-2: an order's hold on a followed item names the lot or serial
  // it keeps, and its shipment ships that one. One that names none is refused
  // here, where it can still be chosen, and not at the dock.
  const mode = item.rows[0]!.tracking;
  const unit = mode?.endsWith(':option.item_tracking_unit') === true;
  const followed =
    unit || mode?.endsWith(':option.item_tracking_batch') === true;
  const held = heldNumberOf(binding, reservation);
  if (followed && held === null)
    throw fulfillmentError(
      'INVENTORY_TRACKING_NUMBER_REQUIRED',
      'This item is followed by lot or serial number, so the hold names the number it keeps',
      { itemId },
    );
  if (!followed && held !== null)
    throw fulfillmentError(
      'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
      'This item is not followed by lot or serial number, so a hold cannot name one',
      { itemId },
    );
  if (unit && quantity !== fulfillmentQuantity('1'))
    throw fulfillmentError(
      'INVENTORY_TRACKING_UNIT_QUANTITY',
      'A hold on a serial number holds exactly one',
      { itemId, trackingNumber: held! },
    );
  if (item.rows[0]!.unit !== unitId)
    throw fulfillmentError(
      'INVENTORY_ITEM_UNIT_MISMATCH',
      'Reservation must use the item base unit',
      { expectedUnit: item.rows[0]!.unit, requestedUnit: unitId },
    );
  const location = await client.query(
    `SELECT 1 FROM ${fulfillmentTable(binding.location)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
        AND archived_at IS NULL FOR NO KEY UPDATE`,
    [request.context.tenantId, request.context.environmentId, locationId],
  );
  if (location.rows.length !== 1)
    throw fulfillmentError(
      'INVENTORY_LOCATION_INACTIVE',
      'Location is missing or archived',
    );
  return held;
}

/** LOT-SERIAL-2: what the ledger holds of one number at one place. */
async function onHandOfNumber(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  legalEntityId: string,
  itemId: string,
  locationId: string,
  number: string,
): Promise<bigint> {
  const m = binding.movement;
  const result = await client.query<{ quantity: string }>(
    `SELECT coalesce(sum(${q(fulfillmentColumn(m, 'inventory_movement_quantity_delta'))}),0)::text AS quantity
       FROM ${fulfillmentTable(m)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(m.legalEntity!.column)}=$3
        AND ${q(fulfillmentColumn(m, 'inventory_movement_item_id'))}=$4
        AND ${q(fulfillmentColumn(m, 'inventory_movement_location_id'))}=$5
        AND ${q(fulfillmentColumn(m, 'inventory_movement_tracking_number'))}=$6
        AND archived_at IS NULL`,
    [
      request.context.tenantId,
      request.context.environmentId,
      legalEntityId,
      itemId,
      locationId,
      number,
    ],
  );
  return fulfillmentQuantity(result.rows[0]!.quantity);
}

async function onHandQuantity(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  legalEntityId: string,
  itemId: string,
  locationId: string,
): Promise<bigint> {
  const result = await client.query<{ quantity: string }>(
    `SELECT coalesce(sum(${q(fulfillmentColumn(binding.balance, 'posted_stock_balance_posted_quantity'))}),0)::text AS quantity
       FROM ${fulfillmentTable(binding.balance)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.balance.legalEntity!.column)}=$3
        AND ${q(fulfillmentColumn(binding.balance, 'posted_stock_balance_item_id'))}=$4
        AND ${q(fulfillmentColumn(binding.balance, 'posted_stock_balance_location_id'))}=$5
        AND archived_at IS NULL`,
    [
      request.context.tenantId,
      request.context.environmentId,
      legalEntityId,
      itemId,
      locationId,
    ],
  );
  return fulfillmentQuantity(result.rows[0]!.quantity);
}

async function writeReservationBalance(
  client: PoolClient,
  binding: StockHoldBinding,
  request: ScopedRequest,
  legalEntityId: string,
  reservationId: string,
  remainingQuantity: string,
  unitId: string,
): Promise<void> {
  const entity = binding.reservationBalance;
  const recordId = fulfillmentProjectionIdentity(
    request.context,
    legalEntityId,
    'reservation',
    reservationId,
  );
  await client.query('SET LOCAL ROLE north_star_fulfillment_projection_writer');
  await client.query(
    `INSERT INTO ${fulfillmentTable(entity)} AS balance
      (tenant_id,environment_id,${q(entity.legalEntity!.column)},record_id,revision,archived_at,
       ${q(fulfillmentRelation(binding, entity, 'reservation_balance_reservation'))},
       ${q(columnOf(entity, 'remaining_quantity'))},
       ${q(columnOf(entity, 'unit_id'))})
     VALUES ($1,$2,$3,$4,1,NULL,$5,$6,$7)
     ON CONFLICT (tenant_id,environment_id,${q(entity.legalEntity!.column)},record_id)
     DO UPDATE SET revision=balance.revision+1,archived_at=NULL,
       ${q(columnOf(entity, 'remaining_quantity'))}=EXCLUDED.${q(columnOf(entity, 'remaining_quantity'))},
       ${q(columnOf(entity, 'unit_id'))}=EXCLUDED.${q(columnOf(entity, 'unit_id'))}`,
    [
      request.context.tenantId,
      request.context.environmentId,
      legalEntityId,
      recordId,
      reservationId,
      remainingQuantity,
      unitId,
    ],
  );
  const observed = await client.query<{ quantity: string; unit: string }>(
    `SELECT ${q(columnOf(entity, 'remaining_quantity'))}::text AS quantity,
            ${q(columnOf(entity, 'unit_id'))}::text AS unit
       FROM ${fulfillmentTable(entity)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(entity.legalEntity!.column)}=$3 AND record_id=$4`,
    [
      request.context.tenantId,
      request.context.environmentId,
      legalEntityId,
      recordId,
    ],
  );
  await client.query('SET LOCAL ROLE north_star_module_runtime');
  if (
    observed.rows.length !== 1 ||
    fulfillmentQuantity(observed.rows[0]!.quantity) !==
      fulfillmentQuantity(remainingQuantity) ||
    observed.rows[0]!.unit !== unitId
  )
    throw fulfillmentError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'Reservation coverage projection did not match the committed consequence',
    );
}

export async function reservationRemaining(
  client: PoolClient,
  binding: StockHoldBinding,
  request: ScopedRequest,
  legalEntityId: string,
  reservation: FulfillmentRow,
): Promise<bigint> {
  const original = fulfillmentQuantity(
    String(
      reservation[
        fulfillmentColumn(binding.reservation, 'reservation_quantity')
      ],
    ),
  );
  // HOLDS-HOME-1: only a shipment uses a hold up in part.
  const { shipmentLine } = binding;
  if (!shipmentLine) return original;
  const result = await client.query<{ consumed: string }>(
    `SELECT coalesce(sum(-m.${q(fulfillmentColumn(binding.movement, 'inventory_movement_quantity_delta'))}),0)::text AS consumed
       FROM ${fulfillmentTable(binding.movement)} m
       JOIN ${fulfillmentTable(shipmentLine)} sl
         ON sl.tenant_id=m.tenant_id AND sl.environment_id=m.environment_id
        AND sl.${q(shipmentLine.legalEntity!.column)}=m.${q(binding.movement.legalEntity!.column)}
        AND sl.record_id::text=m.${q(fulfillmentColumn(binding.movement, 'inventory_movement_source_line'))}
      WHERE m.tenant_id=$1 AND m.environment_id=$2
        AND m.${q(binding.movement.legalEntity!.column)}=$3
        AND sl.${q(fulfillmentRelation(binding, shipmentLine, 'shipment_line_reservation'))}=$4
        AND m.${q(fulfillmentColumn(binding.movement, 'inventory_movement_source_type'))}='shipment'
        AND m.archived_at IS NULL`,
    [
      request.context.tenantId,
      request.context.environmentId,
      legalEntityId,
      reservation.record_id,
    ],
  );
  return original - fulfillmentQuantity(result.rows[0]!.consumed);
}

/**
 * PART-FOR-JOB-1: what stands at each of these items and places and is held by
 * no live reservation, for a page: one read however many there are, without
 * locks. The states and the remaining quantity are the ones `reservedQuantity`
 * and `reservationRemaining` count for a write; a test compares the two.
 */
export async function freeAtIdentities(
  client: PoolClient,
  binding: StockHoldBinding,
  scope: ScopedRequest['context'],
  legalEntityId: string,
  identities: readonly { readonly item: string; readonly location: string }[],
): Promise<
  readonly {
    readonly item: string;
    readonly location: string;
    readonly free: string;
    /** LOT-TRACE-1: what no reservation keeps and is not free: it is held. */
    readonly onHold: string;
  }[]
> {
  if (!identities.length) return [];
  const { balance, movement, reservation, shipmentLine } = binding;
  const { rows } = await client.query<{
    item: string;
    location: string;
    free: string;
    broken: boolean;
  }>(
    // HOLDS-HOME-1: only a shipment uses a hold up in part.
    `WITH wanted AS (
       SELECT DISTINCT item, location
         FROM unnest($4::text[], $5::text[]) AS w(item, location)
     ), live AS (
       SELECT r.record_id, w.item, w.location,
              r.${q(fulfillmentColumn(reservation, 'reservation_quantity'))} AS quantity
         FROM wanted w JOIN ${fulfillmentTable(reservation)} r
           ON r.${q(fulfillmentColumn(reservation, 'reservation_item_id'))}=w.item
          AND r.${q(fulfillmentColumn(reservation, 'reservation_location_id'))}=w.location
        WHERE r.tenant_id=$1 AND r.environment_id=$2
          AND r.${q(reservation.legalEntity!.column)}=$3
          AND r.${q(fulfillmentColumn(reservation, 'reservation_state'))}=ANY($6::text[])
          AND r.archived_at IS NULL
     ), consumed AS (
       ${
         shipmentLine
           ? `SELECT l.record_id,
              sum(-m.${q(fulfillmentColumn(movement, 'inventory_movement_quantity_delta'))}) AS quantity
         FROM live l
         JOIN ${fulfillmentTable(shipmentLine)} sl
           ON sl.${q(fulfillmentRelation(binding, shipmentLine, 'shipment_line_reservation'))}=l.record_id
          AND sl.tenant_id=$1 AND sl.environment_id=$2
          AND sl.${q(shipmentLine.legalEntity!.column)}=$3
         JOIN ${fulfillmentTable(movement)} m
           ON m.${q(fulfillmentColumn(movement, 'inventory_movement_source_line'))}=sl.record_id::text
          AND m.tenant_id=$1 AND m.environment_id=$2
          AND m.${q(movement.legalEntity!.column)}=$3
        WHERE m.${q(fulfillmentColumn(movement, 'inventory_movement_source_type'))}='shipment'
          AND m.archived_at IS NULL
        GROUP BY 1`
           : 'SELECT record_id, 0::numeric AS quantity FROM live WHERE false'
       }
     ), held AS (
       SELECT l.item, l.location,
              sum(l.quantity-coalesce(c.quantity,0)) AS quantity,
              bool_or(l.quantity<coalesce(c.quantity,0)) AS broken
         FROM live l LEFT JOIN consumed c USING (record_id) GROUP BY 1,2
     ), stands AS (
       SELECT w.item, w.location,
              sum(b.${q(fulfillmentColumn(balance, 'posted_stock_balance_posted_quantity'))}) AS quantity
         FROM wanted w JOIN ${fulfillmentTable(balance)} b
           ON b.${q(fulfillmentColumn(balance, 'posted_stock_balance_item_id'))}=w.item
          AND b.${q(fulfillmentColumn(balance, 'posted_stock_balance_location_id'))}=w.location
        WHERE b.tenant_id=$1 AND b.environment_id=$2
          AND b.${q(balance.legalEntity!.column)}=$3 AND b.archived_at IS NULL
        GROUP BY 1,2
     )
     SELECT w.item, w.location, coalesce(h.broken,false) AS broken,
            trim_scale(coalesce(s.quantity,0)-coalesce(h.quantity,0))::text AS free
       FROM wanted w LEFT JOIN stands s USING (item,location)
       LEFT JOIN held h USING (item,location)`,
    [
      scope.tenantId,
      scope.environmentId,
      legalEntityId,
      identities.map(({ item }) => item),
      identities.map(({ location }) => location),
      ['active', 'partially_consumed', 'consumed'].map((state) =>
        fulfillmentOption(reservation, 'reservation_state', state),
      ),
    ],
  );
  if (rows.some(({ broken }) => broken))
    throw fulfillmentError(
      'FULFILLMENT_RESERVATION_STATE_CONFLICT',
      'Reservation history reconstructs a negative remaining quantity',
    );
  // LOT-TRACE-1: held stock is there, and not free.
  const unheld = await heldOffFree(client, binding, legalEntityId, identities);
  return rows.map(({ item, location, free }) => {
    const unreserved = fulfillmentQuantity(free);
    const left = unheld(item, location, unreserved);
    return {
      item,
      location,
      free: exactText(left),
      onHold: exactText(unreserved - left),
    };
  });
}

/** CUSTOM-RESERVATION-SOURCE-1: the one coverage writer, for a hold too. */
export function writeReservationCoverage(
  client: PoolClient,
  binding: StockHoldBinding,
  scope: ScopedRequest['context'],
  legalEntityId: string,
  reservationId: string,
  remainingQuantity: string,
  unitId: string,
): Promise<void> {
  return writeReservationBalance(
    client,
    binding,
    { context: scope },
    legalEntityId,
    reservationId,
    remainingQuantity,
    unitId,
  );
}

async function reservedQuantity(
  client: PoolClient,
  binding: StockHoldBinding,
  request: ScopedRequest,
  legalEntityId: string,
  filter:
    | { itemId: string; locationId: string; number?: string }
    | { orderLineId: string },
): Promise<bigint> {
  const states = ['active', 'partially_consumed', 'consumed'].map((state) =>
    fulfillmentOption(binding.reservation, 'reservation_state', state),
  );
  const values: unknown[] = [
    request.context.tenantId,
    request.context.environmentId,
    legalEntityId,
    states,
  ];
  const predicate =
    'orderLineId' in filter
      ? (() => {
          values.push(filter.orderLineId);
          return `AND ${q(fulfillmentRelation(binding, binding.reservation, 'reservation_order_line'))}=$5`;
        })()
      : (() => {
          values.push(filter.itemId, filter.locationId);
          return `AND ${q(fulfillmentColumn(binding.reservation, 'reservation_item_id'))}=$5 AND ${q(fulfillmentColumn(binding.reservation, 'reservation_location_id'))}=$6`;
        })();
  const rows = await client.query<FulfillmentRow>(
    `SELECT * FROM ${fulfillmentTable(binding.reservation)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.reservation.legalEntity!.column)}=$3
        AND ${q(fulfillmentColumn(binding.reservation, 'reservation_state'))}=ANY($4::text[])
        AND archived_at IS NULL ${predicate}
      ORDER BY record_id FOR NO KEY UPDATE`,
    values,
  );
  let total = 0n;
  for (const row of rows.rows) {
    if ('number' in filter && heldNumberOf(binding, row) !== filter.number)
      continue;
    const remaining = await reservationRemaining(
      client,
      binding,
      request,
      legalEntityId,
      row,
    );
    if (remaining < 0n)
      throw fulfillmentError(
        'FULFILLMENT_RESERVATION_STATE_CONFLICT',
        'Reservation history reconstructs a negative remaining quantity',
      );
    total += remaining;
  }
  return total;
}

export async function shippedQuantity(
  client: PoolClient,
  binding: FulfillmentBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  legalEntityId: string,
  orderLineId: string,
): Promise<bigint> {
  const result = await client.query<{ quantity: string }>(
    `SELECT coalesce(sum(${q(fulfillmentColumn(binding.shipped, 'sales_order_shipped_shipped_quantity'))}),0)::text AS quantity
       FROM ${fulfillmentTable(binding.shipped)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(binding.shipped.legalEntity!.column)}=$3
        AND ${q(fulfillmentRelation(binding, binding.shipped, 'sales_order_shipped_order_line'))}=$4
        AND archived_at IS NULL`,
    [
      request.context.tenantId,
      request.context.environmentId,
      legalEntityId,
      orderLineId,
    ],
  );
  return fulfillmentQuantity(result.rows[0]!.quantity);
}

function transition(
  prepared: PreparedFulfillmentTarget,
  revision: number,
  before: string,
  after: string,
): TransitionResult {
  return {
    recordId: prepared.recordId,
    legalEntityId: prepared.legalEntityId,
    revision,
    before,
    after,
    releasedReservationIds: [],
  };
}

async function fulfillmentReadBack(
  context: PostgresCapabilityOperationExecutorContext,
  request: RegisteredCapabilityOperationExecutionRequest,
  trust: {
    readonly changeDocumentId: string;
    readonly domainEventId: string;
    readonly invocationId: string;
    readonly outboxId: string;
    readonly mutationResult: { readonly recordId: string };
  },
): Promise<SemanticOperationResultEnvelope> {
  let record: SemanticOperationResultEnvelope['readBack'] = null;
  try {
    const result = await context.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: request.readBackDefinition.queryId,
      arguments: request.authorization.readBackArguments,
    });
    record =
      result.records.find(
        (row) => row.recordId === trust.mutationResult.recordId,
      ) ?? null;
    if (result.outcome !== 'exact' || !record)
      throw fulfillmentError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        'Fulfillment transition did not read back exactly',
      );
  } catch (error) {
    if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
  }
  return {
    kind: 'semanticOperationResult',
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    operationId: request.definition.operationId,
    outcome: 'succeeded',
    readBack: record,
    trust: {
      changeDocumentId: trust.changeDocumentId,
      domainEventId: trust.domainEventId,
      invocationId: trust.invocationId,
      outboxId: trust.outboxId,
    },
    unsupportedReason: null,
  };
}
