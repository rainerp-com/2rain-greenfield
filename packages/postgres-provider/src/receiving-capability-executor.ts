import { amendOrderedQuantity } from './purchasing-order-lifecycle.js';
import { legacyStockApproval } from './stock-accounting-approval.js';
import {
  orderStockLinesMatch,
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationAuthorization,
  type RegisteredCapabilityOperationAuthorizationRequest,
  type RegisteredCapabilityOperationExecutionRequest,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  RECEIVING_CAPABILITY_ID,
  RECEIVING_CAPABILITY_VERSION,
  SUPPLIER_RETURN_CAPABILITY_ID,
  receiptBinding,
  receiptColumn,
  receiptLineColumn,
  receiptLineNumber,
  receiptError,
  receiptOption,
  receiptRelation,
  receiptTable,
  quoteReceiptIdentifier as q,
  RECEIPT_KIND_OPTIONS,
  type GoodsReceiptCommand,
  type ReceiptBinding,
} from './goods-receipt.js';
import {
  INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
  PostgresInventoryPostingService,
} from './inventory-posting-service.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { executeReceivingOrderState } from './receiving-order-capability.js';

import {
  legacyOrderActions,
  orderActionCatalog,
} from '../../canonical-model/src/order-action.js';
import { bindOrderActionSets } from './order-action-routes.js';

// Compatibility IDs for releases predating per-operation bindings. Keep
// operation naming separate from the target entities resolved by storage.
const actionRoles = {
  post: 'receipt',
  amend: 'orderLine',
  quantity: 'orderLine',
  close: 'order',
  reopen: 'order',
  cancel: 'order',
} as const;
type TargetRole = (typeof actionRoles)[keyof typeof actionRoles];

type Targets = Readonly<Record<TargetRole, { readonly entityId: string }>>;
type ActionIds = Readonly<Record<keyof typeof actionRoles, string>>;
export function inboundActions<B extends Targets>(
  binding: B,
  catalog?: unknown,
) {
  const namespace = binding.order.entityId.split(':')[0];
  if (!namespace) return null;
  const released = catalog === undefined ? {} : orderActionCatalog(catalog);
  if (
    !released ||
    ('target' in binding && !orderStockLinesMatch(catalog, binding.target))
  )
    return null;
  const operations =
    released.inbound ??
    legacyOrderActions('inbound', namespace + ':operation.');
  return inboundActionSets([{ binding, operations }]);
}

export function inboundActionSets<B extends Targets>(
  sets: readonly { readonly binding: B; readonly operations: ActionIds }[],
) {
  const namespace = sets[0]?.binding.order.entityId.split(':')[0];
  if (
    !namespace ||
    (namespace !== 'northstar.app' &&
      namespace !== RECEIVING_CAPABILITY_ID.split(':')[0])
  )
    return null;
  return bindOrderActionSets(namespace, actionRoles, sets);
}

type OrderActions = NonNullable<
  ReturnType<typeof inboundActions<ReceiptBinding>>
>;
type OrderRoute = NonNullable<ReturnType<OrderActions>>;
type ActionLookup = (
  operationId: string,
  sourceEntityId: string,
) =>
  | OrderRoute
  | (Omit<OrderRoute, 'action' | 'role'> & {
      readonly action: 'return';
      readonly role: 'receipt';
    })
  | null;

/** SUPPLIER-RETURN-1: the one operation of its own capability. It is not a
 * member of the order action set, so binding that set keeps its meaning. */
function supplierReturnAction(binding: ReceiptBinding): ActionLookup {
  const entityId = binding.receipt.entityId;
  const operationId =
    entityId.split(':')[0] + ':operation.goods_receipt_return';
  return (operation, source) =>
    operation === operationId && source === entityId
      ? { action: 'return', role: 'receipt', binding, entityId, operationId }
      : null;
}

interface PreparedReceiving {
  readonly route: NonNullable<ReturnType<ActionLookup>>;
  readonly request: RegisteredCapabilityOperationAuthorizationRequest;
  readonly legalEntityId: string;
  readonly currentRevision: number;
  readonly recordId: string;
  readonly expectedRevision: number;
}

class ReceivingCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly #actions: ActionLookup;
  readonly #posting: PostgresInventoryPostingService;
  readonly #prepared = new WeakMap<object, PreparedReceiving>();
  constructor(
    readonly capabilityId:
      typeof RECEIVING_CAPABILITY_ID | typeof SUPPLIER_RETURN_CAPABILITY_ID,
    private readonly context: PostgresCapabilityOperationExecutorContext,
    storage: StorageTargetPayloadV1,
    storageContentHash: string,
  ) {
    const binding = receiptBinding(storage);
    if (!binding)
      throw receiptError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'Receiving storage is absent',
      );
    const actions =
      capabilityId === SUPPLIER_RETURN_CAPABILITY_ID
        ? supplierReturnAction(binding)
        : inboundActions(
            binding,
            context.projection(PROJECTION_FAMILY_IDS.operationCatalog).payload,
          );
    if (!actions)
      throw receiptError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'Expected one complete set of operation and target identities',
      );
    this.#actions = actions;
    this.#posting = new PostgresInventoryPostingService(
      context.pool,
      {
        capabilityId: RECEIVING_CAPABILITY_ID,
        capabilityVersion: RECEIVING_CAPABILITY_VERSION,
        dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
        releaseContentHash: context.releaseContentHash,
        releaseId: context.releaseId,
        releaseOperations: context.projection(
          PROJECTION_FAMILY_IDS.operationCatalog,
        ).payload,
        storageTarget: storage,
        storageTargetContentHash: storageContentHash,
        surfaceManifest: context.projection(
          PROJECTION_FAMILY_IDS.surfaceManifest,
        ).payload,
      },
      { currentInstant: context.currentInstant },
    );
  }
  async prepareAuthorization(
    request: RegisteredCapabilityOperationAuthorizationRequest,
  ): Promise<RegisteredCapabilityOperationAuthorization> {
    const route = this.#actions(
      request.definition.operationId,
      request.readBackDefinition.sourceEntityId,
    );
    const input = request.input;
    const scope = request.readBackDefinition.legalEntityScope;
    if (
      !route ||
      request.definition.effect.capability.targetId !== this.capabilityId ||
      !scope ||
      scope.cardinality !== 'exactlyOne' ||
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      !('recordId' in input) ||
      !('expectedRevision' in input) ||
      typeof input.recordId !== 'string' ||
      typeof input.expectedRevision !== 'number' ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      Object.keys(input).some(
        (key) =>
          !['recordId', 'expectedRevision'].includes(key) &&
          !(route.role === 'orderLine' && key === 'arguments'),
      )
    ) {
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receiving requires its registered target, exact scope and record revision',
      );
    }
    const binding = route.binding;
    const entity = binding[route.role];
    const { recordId, expectedRevision } = input;
    // Trusted SELECT-only preparation resolves scope from persisted facts, never
    // from a caller assertion. The mutation transaction still owns all locks,
    // revision/state checks, quantity guards and idempotency decisions.
    const target = await withTrustedRequestTransaction(
      this.context.pool,
      request.context,
      async (client) => {
        await client.query('SET TRANSACTION READ ONLY');
        return withModuleRuntimeRole(client, async () => {
          const result = await client.query<{
            legal_entity_id: string;
            revision: number;
          }>(
            `SELECT ${q(entity.legalEntity!.column)} AS legal_entity_id, revision FROM ${receiptTable(entity)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
            [request.context.tenantId, request.context.environmentId, recordId],
          );
          if (result.rows.length !== 1)
            throw receiptError(
              'INVENTORY_POSTING_INPUT_INVALID',
              'Receiving target is missing or archived',
            );
          return result.rows[0]!;
        });
      },
    );
    const currentRevision = Number(target.revision);
    if (
      currentRevision !== expectedRevision &&
      currentRevision !== expectedRevision + 1
    ) {
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receiving target revision is no longer current',
      );
    }
    const authorization = Object.freeze({
      decisionInput: Object.freeze({ legalEntityId: target.legal_entity_id }),
      legalEntityReadScopeIds: Object.freeze([target.legal_entity_id]),
      readBackArguments: Object.freeze({
        [scope.operand.parameterId]: target.legal_entity_id,
        recordId,
      }),
    });
    this.#prepared.set(
      authorization,
      Object.freeze({
        route,
        request,
        legalEntityId: target.legal_entity_id,
        currentRevision,
        recordId,
        expectedRevision,
      }),
    );
    return authorization;
  }

  async execute(
    request: RegisteredCapabilityOperationExecutionRequest,
  ): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.#prepared.get(request.authorization);
    this.#prepared.delete(request.authorization);
    if (
      !prepared ||
      prepared.route.operationId !== request.definition.operationId ||
      prepared.route.entityId !== request.readBackDefinition.sourceEntityId ||
      prepared.request.definition !== request.definition ||
      prepared.request.inputDigest !== request.inputDigest ||
      prepared.request.input !== request.input ||
      prepared.request.context !== request.context ||
      prepared.request.readBackDefinition !== request.readBackDefinition ||
      prepared.request.view !== request.view
    ) {
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receiving authorization is not bound to this execution',
      );
    }
    // A released order is cancelled here so its receipts can refuse the cancel.
    const action = prepared.route.action;
    if (action !== 'post' && action !== 'return')
      return executeReceivingOrderState(
        this.context,
        prepared.route.binding,
        request,
        action,
        prepared.legalEntityId,
      );
    if (
      request.readBackDefinition.sourceEntityId !==
      prepared.route.binding[actionRoles.post].entityId
    ) {
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Only receipt posting is admitted by this route',
      );
    }
    const input = request.input as Record<string, unknown>;
    if (
      typeof input.recordId !== 'string' ||
      typeof input.expectedRevision !== 'number' ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      Object.keys(input).some(
        (key) => !['recordId', 'expectedRevision'].includes(key),
      )
    ) {
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receipt posting requires recordId and expectedRevision',
      );
    }
    const recordId = input.recordId,
      revision = input.expectedRevision;
    const binding = prepared.route.binding;
    const command = await withTrustedRequestTransaction(
      this.context.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(
          client,
          async (): Promise<GoodsReceiptCommand> => {
            const headerResult = await client.query(
              `SELECT * FROM ${receiptTable(binding.receipt)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
              [
                request.context.tenantId,
                request.context.environmentId,
                recordId,
              ],
            );
            const header = headerResult.rows[0] as
              Record<string, unknown> | undefined;
            if (!header || headerResult.rows.length !== 1)
              throw receiptError(
                'INVENTORY_POSTING_INPUT_INVALID',
                'Receipt is missing or outside the current scope',
              );
            const field = (name: string) =>
              header[receiptColumn(binding.receipt, `goods_receipt_${name}`)];
            const stored = String(field('kind'));
            const kind = (
              Object.keys(
                RECEIPT_KIND_OPTIONS,
              ) as (keyof typeof RECEIPT_KIND_OPTIONS)[]
            ).find((candidate) =>
              stored.endsWith(
                ':option.goods_receipt_kind_' + RECEIPT_KIND_OPTIONS[candidate],
              ),
            );
            if (!kind)
              throw receiptError(
                'INVENTORY_POSTING_INPUT_INVALID',
                'Receipt kind is not supported',
              );
            // Each operation posts only its own document, so the right to
            // receive is never the right to send goods back.
            if ((kind === 'supplierReturn') !== (action === 'return'))
              throw receiptError(
                'SUPPLIER_RETURN_INVALID',
                kind === 'supplierReturn'
                  ? 'A supplier return is posted only by Return to supplier.'
                  : 'Return to supplier posts only a supplier return.',
              );
            const legalEntityId = String(
              header[binding.receipt.legalEntity!.column],
            );
            if (
              legalEntityId !== prepared.legalEntityId ||
              Number(header.revision) !== prepared.currentRevision
            ) {
              throw receiptError(
                'INVENTORY_POSTING_INPUT_INVALID',
                'Receipt scope or revision changed after authorization preparation',
              );
            }
            const rows = await client.query(
              `SELECT * FROM ${receiptTable(binding.line)} WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.line.legalEntity!.column)}=$3 AND ${q(receiptRelation(binding, binding.line, 'goods_receipt_line_receipt'))}=$4 AND archived_at IS NULL ORDER BY record_id`,
              [
                request.context.tenantId,
                request.context.environmentId,
                legalEntityId,
                recordId,
              ],
            );
            const effectiveAt = field('effective_at');
            return {
              authorization: {
                decision: 'ALLOW',
                evaluatorVersion: request.policyEvaluatorVersion,
                policyVersion: request.policyVersion,
              },
              channel: request.channel,
              idempotencyKey: request.idempotencyKey,
              effectiveAt: (effectiveAt instanceof Date
                ? effectiveAt
                : new Date(String(effectiveAt))
              ).toISOString(),
              legalEntityId,
              sourceId: recordId,
              sourceRevision: revision,
              sourceType: 'goodsReceipt',
              stockDimensionSetVersion: 'v1',
              kind,
              receiptNumber: String(field('number')),
              locationId: String(field('location_id')),
              orderId: String(
                header[
                  receiptRelation(
                    binding,
                    binding.receipt,
                    'goods_receipt_order',
                  )
                ],
              ),
              supersedesReceiptId: header[
                receiptRelation(
                  binding,
                  binding.receipt,
                  'goods_receipt_supersedes',
                )
              ] as string | null,
              reason: {
                code: String(field('reason_code')),
                narrative: field('reason_narrative') as string | null,
              },
              lines: rows.rows.map((row: Record<string, unknown>) => {
                const value = (name: string) =>
                  row[receiptLineColumn(binding, name)];
                const costStatus = (['known', 'absent'] as const).find(
                  (candidate) =>
                    value('cost_status') ===
                    receiptOption(
                      binding.line,
                      'goods_receipt_line_cost_status',
                      candidate,
                    ),
                );
                if (!costStatus)
                  throw receiptError(
                    'RECEIPT_COST_REQUIRED',
                    'Select actual cost or explicitly absent cost',
                  );
                return {
                  receiptLineId: String(row.record_id),
                  orderLineId: String(
                    row[
                      receiptRelation(
                        binding,
                        binding.line,
                        'goods_receipt_line_order_line',
                      )
                    ],
                  ),
                  sourceLine: String(value('line_number')),
                  itemId: String(value('item_id')),
                  unitId: String(value('unit_id')),
                  quantityDelta: String(value('quantity')),
                  costStatus,
                  unitCost: value('unit_cost') as string | null,
                  currency: value('currency') as string | null,
                  reversalOfMovementId: value('reversal_of_movement_id') as
                    string | null,
                  ...((number) =>
                    number === null ? {} : { trackingNumber: number })(
                    receiptLineNumber(binding, row),
                  ),
                };
              }),
            };
          },
        ),
    );
    const result = await this.#posting.postGoodsReceipt(
      request.context,
      await this.context.actorIssuer.issue(request.context),
      command,
      request.view.pointer,
      legacyStockApproval(this.context, request),
    );
    const scope = request.readBackDefinition.legalEntityScope;
    if (!scope || scope.cardinality !== 'exactlyOne')
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receipt read-back requires exact legal entity scope',
      );
    let record: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const readBack = await this.context.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      record =
        readBack.records.find((candidate) => candidate.recordId === recordId) ??
        null;
      if (readBack.outcome !== 'exact' || !record)
        throw receiptError(
          'INVENTORY_POSTING_INPUT_INVALID',
          'Posted receipt did not read back exactly',
        );
    } catch (error) {
      // Only a typed, current-policy read denial after the committed kernel
      // result withholds data. Other failures must not be disguised as success.
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack: record,
      trust: {
        changeDocumentId: result.trust.changeDocumentId,
        domainEventId: result.trust.domainEventId,
        invocationId: result.trust.invocationId,
        outboxId: result.trust.outboxId,
      },
      unsupportedReason: null,
    };
  }
}
export const RECEIVING_CAPABILITY_EXECUTOR_FACTORY = Object.freeze({
  capabilityId: RECEIVING_CAPABILITY_ID,
  verificationRefusal: {
    code: 'INVENTORY_POSTING_INPUT_INVALID',
    reason:
      'INVENTORY_POSTING_INPUT_INVALID: Only receipt posting is admitted by this route',
  },
  async applyStagedChange(change) {
    const binding = receiptBinding(change.storage);
    const field = binding?.orderLine.columns.find((column) =>
      column.canonicalFieldId.endsWith(
        ':field.purchase_order_line_ordered_quantity',
      ),
    );
    const quantity = field && change.patch[field.canonicalFieldId];
    if (
      !binding ||
      !change.company ||
      change.entityId !== binding.orderLine.entityId ||
      (change.definition.orderAction
        ? change.definition.orderAction.action !== 'quantity'
        : change.definition.operationId !==
          binding.orderLine.entityId.replace(
            ':entity.purchase_order_line',
            ':operation.purchase_order_line_apply_amendment',
          )) ||
      Object.keys(change.patch).length !== 1 ||
      typeof quantity !== 'string'
    )
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'The amendment must name the order line and its ordered quantity.',
      );
    try {
      await amendOrderedQuantity(
        change.client,
        binding,
        change.context,
        change.company,
        change.recordId,
        change.expectedRevision,
        quantity,
        { view: change.view, definition: change.definition },
        change,
      );
    } catch (error) {
      if (error instanceof InventoryPostingError)
        throw new ModuleRuntimeInterpreterError(
          error.code,
          error.message,
          change.definition.operationId,
          error.details,
        );
      throw error;
    }
  },
  create: (context) => receivingExecutor(RECEIVING_CAPABILITY_ID, context),
} satisfies PostgresCapabilityOperationExecutorFactory);

function receivingExecutor(
  capabilityId: ConstructorParameters<typeof ReceivingCapabilityExecutor>[0],
  context: PostgresCapabilityOperationExecutorContext,
) {
  const projection = context.projection(PROJECTION_FAMILY_IDS.storageTarget);
  const storage = projection.payload as StorageTargetPayloadV1;
  if (storage.kind !== 'storageTargetPayload')
    throw receiptError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'Expected active storage target',
    );
  return new ReceivingCapabilityExecutor(
    capabilityId,
    context,
    storage,
    projection.contentHash,
  );
}

/**
 * SUPPLIER-RETURN-1. Explicit-only: nobody holds it until the owner names it
 * on a role. The engine grant is the operation's own permission, so holding
 * the operation gives nothing further.
 */
export const SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY = Object.freeze({
  capabilityId: SUPPLIER_RETURN_CAPABILITY_ID,
  verificationRefusal:
    RECEIVING_CAPABILITY_EXECUTOR_FACTORY.verificationRefusal,
  explicitRoleOnly: true,
  engineGrants: Object.freeze([
    Object.freeze({
      action: 'transition',
      permissionId: 'northstar.app:permission.goods_receipt_return',
      resourceId: 'northstar.app:entity.goods_receipt',
    }),
  ]),
  create: (context) =>
    receivingExecutor(SUPPLIER_RETURN_CAPABILITY_ID, context),
} satisfies PostgresCapabilityOperationExecutorFactory);
