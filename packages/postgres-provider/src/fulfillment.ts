import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';
import { stockDocumentMembers } from '../../canonical-model/src/inventory-document-posting.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import type { InventoryAdjustmentPostingCommandV1 } from './inventory-posting-service.js';

export const FULFILLMENT_CAPABILITY_ID =
  'northstar.sales:capability.fulfillment' as const;
export const FULFILLMENT_CAPABILITY_VERSION = 1 as const;

export interface ShipmentLineCommand {
  readonly shipmentLineId: string;
  readonly orderLineId: string;
  readonly reservationId: string;
  readonly sourceLine: string;
  readonly itemId: string;
  readonly unitId: string;
  readonly quantityDelta: string;
  readonly reversalOfMovementId: string | null;
}

export interface ShipmentCommand extends Omit<
  InventoryAdjustmentPostingCommandV1,
  'transactionId' | 'sourceType' | 'lines'
> {
  readonly sourceType: 'shipment';
  readonly kind: 'initial' | 'correction' | 'reversal';
  readonly shipmentNumber: string;
  readonly orderId: string;
  readonly locationId: string;
  readonly supersedesShipmentId: string | null;
  readonly lines: readonly ShipmentLineCommand[];
}

export interface DerivedShipmentCommand extends Omit<ShipmentCommand, 'lines'> {
  readonly transactionId: string;
  readonly lines: readonly (ShipmentLineCommand & {
    readonly transactionLineId: string;
  })[];
}

type Entity = StorageTargetPayloadV1['entities'][number];
export interface FulfillmentBinding {
  readonly target: StorageTargetPayloadV1;
  readonly reservation: Entity;
  readonly reservationBalance: Entity;
  readonly shipment: Entity;
  readonly shipmentLine: Entity;
  readonly order: Entity;
  readonly orderLine: Entity;
  readonly shipped: Entity;
  readonly movement: Entity;
  readonly balance: Entity;
  readonly item: Entity;
  readonly location: Entity;
  readonly party: Entity;
  readonly partyRole: Entity;
}

const outbound = 'shipment';
const detailFamily = 'shipment_line';
const coverageFamily = 'reservation_balance';

function invalidBinding(detail: string): never {
  throw fulfillmentError('INVENTORY_POSTING_STORAGE_INVALID', detail);
}

function exactRelation(target: StorageTargetPayloadV1, relationId: string) {
  const matches = target.relations.filter((r) => r.relationId === relationId);
  if (matches.length !== 1)
    invalidBinding(`Expected one relation ${relationId}`);
  return matches[0]!;
}

/** The released reference edges identify the order and its lines. The
 * engine's own writers and masters retain their registered ids. A different
 * namespace cannot borrow a missing document, link or projection. */
export function fulfillmentBinding(
  target: StorageTargetPayloadV1,
): FulfillmentBinding | null {
  // Match the posting roster's presence test even for an unregistered
  // namespace. Only an absent family may skip reservation reconciliation.
  const shipments = target.entities.filter((entry) =>
    entry.entityId.endsWith(`:entity.${outbound}`),
  );
  const namespaces = [
    'northstar.app',
    FULFILLMENT_CAPABILITY_ID.split(':')[0]!,
  ].filter(
    (ns) =>
      shipments.some((e) => e.entityId === `${ns}:entity.${outbound}`) ||
      target.relations.some(
        (r) => r.relationId === `${ns}:relation.${outbound}_order`,
      ),
  );
  if (!shipments.length && !namespaces.length) return null;
  if (shipments.length !== 1 || namespaces.length !== 1)
    invalidBinding('Expected one registered shipment family');
  const namespace = namespaces[0]!;
  const tables = new Set<string>();
  const resolve = (id: string, company = true) => {
    const matches = target.entities.filter((entry) => entry.entityId === id);
    const entity = matches[0];
    if (
      !id.startsWith(`${namespace}:entity.`) ||
      !entity ||
      matches.length !== 1 ||
      Boolean(entity.legalEntity) !== company ||
      tables.has(entity.physicalTableName) ||
      target.entities.some(
        (other) =>
          other !== entity &&
          other.physicalTableName === entity.physicalTableName,
      )
    )
      invalidBinding(`Invalid storage for ${id}`);
    tables.add(entity.physicalTableName);
    return entity;
  };
  const entityId = (local: string) => `${namespace}:entity.${local}`;
  const requiredLink = (local: string, parent = false) => {
    const edge = exactRelation(target, `${namespace}:relation.${local}`);
    if (
      edge.ownership !== (parent ? 'parentScopedChild' : 'reference') ||
      edge.relationColumn.nullable
    )
      invalidBinding(`Invalid link contract for ${edge.relationId}`);
    return edge;
  };
  // Version 1 stock writers have registered source families and link keys.
  // Resolve each link by its complete ID before reading either endpoint.
  const reference = (family: string, key: string, parent = false) => {
    const edge = requiredLink(`${family}_${key}`, parent);
    if (edge.sourceEntityId !== entityId(family))
      invalidBinding(`Wrong source for ${edge.relationId}`);
    return edge;
  };
  const header = reference(outbound, 'order');
  const line = reference(detailFamily, 'order_line');
  const owns = requiredLink('sales_order_line_order', true);
  const reserved = reference('reservation', 'order_line');
  const counted = reference('sales_order_shipped', 'order_line');
  const coverage = reference(coverageFamily, 'reservation');
  if (
    owns.targetEntityId !== header.targetEntityId ||
    owns.sourceEntityId !== line.targetEntityId ||
    reserved.targetEntityId !== line.targetEntityId ||
    counted.targetEntityId !== line.targetEntityId ||
    coverage.targetEntityId !== reserved.sourceEntityId ||
    reference(detailFamily, outbound, true).targetEntityId !==
      header.sourceEntityId ||
    reference(detailFamily, 'reservation').targetEntityId !==
      reserved.sourceEntityId
  )
    invalidBinding('Order, line and stock references disagree');

  const projection = (id: string) => {
    const entity = resolve(id);
    if (entity.consumerWriterRoots.writerOperationIds.length !== 0)
      invalidBinding('A mutable record cannot be a stock projection');
    return entity;
  };
  return {
    target,
    reservation: resolve(reserved.sourceEntityId),
    reservationBalance: projection(coverage.sourceEntityId),
    shipment: resolve(header.sourceEntityId),
    shipmentLine: resolve(line.sourceEntityId),
    order: resolve(header.targetEntityId),
    orderLine: resolve(line.targetEntityId),
    shipped: projection(counted.sourceEntityId),
    movement: resolve(stockDocumentMembers(namespace).movementEntity),
    balance: resolve(entityId('posted_stock_balance')),
    item: resolve(entityId('item'), false),
    location: resolve(entityId('location'), false),
    party: resolve(entityId('party'), false),
    partyRole: resolve(entityId('party_role'), false),
  };
}

export const fulfillmentTable = (entity: Entity): string =>
  `north_star_module.${quoteFulfillmentIdentifier(entity.physicalTableName)}`;

export function quoteFulfillmentIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new Error('Invalid storage identifier');
  return `"${value}"`;
}

export function fulfillmentColumn(entity: Entity, suffix: string): string {
  const namespace = entity.entityId.split(':')[0];
  const found = entity.columns.filter(
    (entry) =>
      entry.canonicalFieldId === `${namespace}:field.${suffix}` ||
      entry.canonicalFieldId === `${namespace}:${suffix}`,
  );
  if (found.length !== 1) invalidBinding(`Missing field ${suffix}`);
  return found[0]!.physicalName;
}

export function fulfillmentRelation(
  binding: FulfillmentBinding,
  entity: Entity,
  suffix: string,
): string {
  const namespace = binding.order.entityId.split(':')[0];
  const relation = exactRelation(
    binding.target,
    `${namespace}:relation.${suffix}`,
  );
  if (relation.sourceEntityId !== entity.entityId)
    invalidBinding(`Missing relation ${suffix}`);
  return relation.relationColumn.physicalName;
}

export function fulfillmentOption(
  entity: Entity,
  suffix: string,
  option: string,
): string {
  const namespace = entity.entityId.split(':')[0];
  const column = entity.columns.find(
    (entry) => entry.canonicalFieldId === `${namespace}:field.${suffix}`,
  );
  const found = column?.fieldContract.enumOptionIds.find(
    (entry) => entry.endsWith(`_${option}`) || entry.endsWith(`.${option}`),
  );
  if (!found) invalidBinding(`Missing option ${suffix}/${option}`);
  return found;
}

export function fulfillmentError(
  code: ConstructorParameters<typeof InventoryPostingError>[0],
  message: string,
  details: Record<string, string> = {},
): InventoryPostingError {
  return new InventoryPostingError(code, message, details);
}

const scale = 10n ** 18n;
export function fulfillmentQuantity(value: string): bigint {
  if (!/^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/u.test(value))
    throw fulfillmentError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Quantity must be an exact decimal with at most 18 fractional digits',
    );
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const result =
    (BigInt(whole!) * scale + BigInt(fraction.padEnd(18, '0'))) *
    (value.startsWith('-') ? -1n : 1n);
  if (result <= -(10n ** 38n) || result >= 10n ** 38n)
    throw fulfillmentError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Quantity exceeds precision',
    );
  return result;
}

export function fulfillmentDecimal(value: bigint): string {
  const magnitude = value < 0n ? -value : value;
  const fraction = (magnitude % scale)
    .toString()
    .padStart(18, '0')
    .replace(/0+$/, '');
  return `${value < 0n ? '-' : ''}${magnitude / scale}${fraction ? `.${fraction}` : ''}`;
}

export function fulfillmentProjectionIdentity(
  context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
  legalEntityId: string,
  family: 'shipped' | 'reservation',
  sourceId: string,
): string {
  const hex = createHash('sha256')
    .update(
      JSON.stringify([
        'northstar.fulfillment-projection/v1',
        context.tenantId,
        context.environmentId,
        legalEntityId,
        family,
        sourceId,
      ]),
    )
    .digest('hex')
    .slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

export type FulfillmentRow = Record<string, unknown>;
export async function fulfillmentRow(
  client: PoolClient,
  entity: Entity,
  context: TrustedRequestContext,
  legalEntityId: string,
  id: string,
  lock = false,
): Promise<FulfillmentRow> {
  const result = await client.query(
    `SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation"
       FROM ${fulfillmentTable(entity)} row
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(entity.legalEntity!.column)}=$3
        AND record_id=$4
      ${lock ? 'FOR NO KEY UPDATE OF row' : ''}`,
    [context.tenantId, context.environmentId, legalEntityId, id],
  );
  if (result.rows.length !== 1)
    throw fulfillmentError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Record is absent from the requested entity and scope',
      { recordId: id },
    );
  return result.rows[0] as FulfillmentRow;
}
