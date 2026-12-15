import { canonicalize } from '@north-star/canonical-model';
import {
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';

import { itemFlowsOf } from '../../canonical-model/src/item-flow.js';
import { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import { InventoryPostingError } from './inventory-posting-error.js';

/**
 * BUILDER-RESERVE-BIND-1: the storage a reservation would read for an
 * order line the owner built. The reserve reader (`fulfillment-lifecycle.ts`
 * `reserve`) reads four facts from an order line -- its order, item, unit and
 * ordered quantity -- plus the stock location; for the supplied sales order
 * these are fixed `sales_order_line_*` names. For an owner-built order they
 * come only from the release: its `lineStock/v1` binding, the demand
 * settlement over it (`stockSettlementRead`) and the demand flow that counts
 * its open lines. Every physical name is then taken from compiled storage
 * and must be the one the compiler derives for that canonical ID.
 *
 * Inputs are canonical IDs only. A caller selects released lines by their
 * parent relation; it can never name a table or a column. Anything missing,
 * duplicated, unscoped or of the wrong type refuses. There is no fallback:
 * a bad declaration never reads as the supplied sales order.
 *
 * This is a resolver, not a reader: nothing calls it from the reserve path
 * yet. `fulfillmentBinding` still requires the reservation's order-line link
 * to target the supplied sales order line, and no released reservation family
 * references an owner-built line.
 */
type Entity = StorageTargetPayloadV1['entities'][number];
type Relation = StorageTargetPayloadV1['relations'][number];

export interface ReservationOrderLineStorage {
  /** The Take draft operation whose binding was resolved. */
  readonly sourceOperationId: string;
  readonly order: Entity;
  readonly orderLine: Entity;
  readonly item: Entity;
  readonly location: Entity;
  readonly columns: {
    /** Line -> order (parent, company scoped). */
    readonly order: string;
    /** Line -> item (record identity). */
    readonly item: string;
    readonly quantity: string;
    readonly unit?: string;
    /** The stock location, on the line or on the order. */
    readonly location: {
      readonly on: 'line' | 'header';
      readonly column: string;
    };
    /** The order's state; lines count only in `openStates`. */
    readonly state: string;
  };
  readonly openStates: readonly string[];
}

function invalid(detail: string): never {
  throw new InventoryPostingError(
    'INVENTORY_POSTING_STORAGE_INVALID',
    `Reservation order line: ${detail}`,
  );
}

const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/u;

/** Resolve the released owner-built order line for reservation reads. */
export function resolveReservationOrderLine(
  target: StorageTargetPayloadV1,
  definition: unknown,
  linesRelationId: string,
): ReservationOrderLineStorage {
  if (typeof linesRelationId !== 'string' || !ID.test(linesRelationId))
    invalid('lines must be named by their released parent relation');

  // ---- the release: one live binding, its settlement and its demand
  let bound: ReturnType<typeof lineStockBindings>;
  try {
    bound = lineStockBindings(definition);
  } catch {
    invalid('a released stock binding does not parse');
  }
  const matches = bound.filter((b) => b.binding.host.lines === linesRelationId);
  const only = matches[0];
  if (matches.length !== 1 || !only)
    invalid('expected exactly one released stock binding for these lines');
  const { operationId, binding } = only;
  const { host } = binding;
  const settled = stockSettlementRead(definition, operationId);
  if (
    !settled ||
    settled.direction !== 'demand' ||
    settled.hostEntityId !== host.entity ||
    settled.hostLineEntityId !== host.lineEntity ||
    settled.hostParentRelationId !== host.lines ||
    settled.hostItemRelationId !== host.item ||
    settled.hostQuantityFieldId !== host.quantity
  )
    invalid('the stock settlement disagrees with the binding');
  const flows = itemFlowsOf(definition).filter(
    (f) => f.direction === 'demand' && f.parentRelationId === host.lines,
  );
  const flow = flows[0];
  if (
    flows.length !== 1 ||
    !flow ||
    flow.itemRelationId !== host.item ||
    flow.quantityFieldId !== host.quantity ||
    flow.settledStockOperationId !== operationId ||
    !flow.states.length
  )
    invalid('the demand flow disagrees with the binding');

  // ---- compiled storage, company scoped
  const ns = host.entity.split(':')[0]!;
  // Each table is the compiler's own name for its entity and no other
  // entity's: a renamed or shared table would read another family's rows.
  const one = (entityId: string) => {
    const found = target.entities.filter((e) => e.entityId === entityId);
    const entity = found[0];
    if (found.length !== 1 || !entity)
      invalid(`missing storage for ${entityId}`);
    if (
      entity.physicalTableName !== physicalNameFor('table', entityId) ||
      target.entities.some(
        (other) =>
          other !== entity &&
          other.physicalTableName === entity.physicalTableName,
      ) ||
      entity.recordIdentity.column !== 'record_id' ||
      entity.recordIdentity.postgresqlType !== 'uuid'
    )
      invalid(`${entityId} is not stored in its own table`);
    return entity;
  };
  const scoped = (entityId: string) => {
    const entity = one(entityId);
    const company = entity.legalEntity;
    if (
      !entityId.startsWith(`${ns}:entity.`) ||
      !company ||
      company.familyClassification !== 'entityOwned' ||
      company.nullable !== false ||
      company.postgresqlType !== 'uuid'
    )
      invalid(`${entityId} is not company scoped`);
    return entity;
  };
  const order = scoped(host.entity);
  const orderLine = scoped(host.lineEntity);
  const item = one(`${ns}:entity.item`);
  const location = one(`${ns}:entity.location`);
  const tables = [order, orderLine, item, location].map(
    (e) => e.physicalTableName,
  );
  if (new Set(tables).size !== tables.length)
    invalid('two resolved families share a table');

  const edge = (relationId: string, source: Entity, to: Entity) => {
    const found = target.relations.filter((r) => r.relationId === relationId);
    const r = found[0];
    const column = physicalNameFor('column', relationId + '/target-record-id');
    if (
      found.length !== 1 ||
      !r ||
      r.sourceEntityId !== source.entityId ||
      r.targetEntityId !== to.entityId ||
      r.relationColumn.postgresqlType !== 'uuid' ||
      r.relationColumn.physicalName !== column ||
      r.foreignKey.targetColumns.at(-1) !== to.recordIdentity.column ||
      r.foreignKey.sourceColumns.at(-1) !== column ||
      r.foreignKey.physicalName !==
        physicalNameFor('constraint', relationId + '/foreign-key')
    )
      invalid(
        `${relationId} is not a link from ${source.entityId} to ${to.entityId}`,
      );
    return r;
  };
  const parent = edge(host.lines, orderLine, order);
  const company = orderLine.legalEntity!.column;
  if (
    parent.ownership !== 'parentScopedChild' ||
    parent.relationColumn.nullable !== false ||
    canonicalize(parent.foreignKey.sourceColumns) !==
      canonicalize([
        'tenant_id',
        'environment_id',
        company,
        parent.relationColumn.physicalName,
      ]) ||
    canonicalize(parent.foreignKey.targetColumns) !==
      canonicalize([
        'tenant_id',
        'environment_id',
        order.legalEntity!.column,
        order.recordIdentity.column,
      ])
  )
    invalid('the lines are not owned by the order in its company');
  const reference = (relationId: string, source: Entity, to: Entity) => {
    const r = edge(relationId, source, to);
    // Item and Location are shared by the tenant: the compiler keys the link
    // on exactly tenant, environment and the record (storage.ts
    // registerRelation). A key missing either scope column could match a
    // row of another tenant or environment.
    if (
      r.ownership !== 'reference' ||
      to.legalEntity !== undefined ||
      canonicalize(r.foreignKey.sourceColumns) !==
        canonicalize([
          'tenant_id',
          'environment_id',
          r.relationColumn.physicalName,
        ]) ||
      canonicalize(r.foreignKey.targetColumns) !==
        canonicalize(['tenant_id', 'environment_id', to.recordIdentity.column])
    )
      invalid(`${relationId} is not a tenant-scoped reference`);
    return r;
  };
  const itemLink = reference(host.item, orderLine, item);
  const locationSource = host.location.on === 'line' ? orderLine : order;
  const locationLink = reference(
    host.location.relation,
    locationSource,
    location,
  );

  const field = (entity: Entity, fieldId: string, kinds: readonly string[]) => {
    const found = entity.columns.filter((c) => c.canonicalFieldId === fieldId);
    const c = found[0];
    if (
      found.length !== 1 ||
      !c ||
      c.physicalName !== physicalNameFor('column', fieldId) ||
      c.fieldContract?.fieldId !== fieldId ||
      !kinds.includes(String(c.fieldContract.fieldKind))
    )
      invalid(
        `${fieldId} is not a ${kinds.join(' or ')} column of ${entity.entityId}`,
      );
    return c;
  };
  const quantity = field(orderLine, host.quantity, [
    'exactDecimalFieldType',
    'integerFieldType',
  ]);
  if (!/^numeric(?:\(\d+,\d+\))?$/u.test(quantity.postgresqlType))
    invalid(`${host.quantity} is not stored as an exact number`);
  const unit =
    host.unit === undefined
      ? undefined
      : field(orderLine, host.unit, ['textFieldType', 'enumFieldType']);
  const states = order.columns.filter(
    (c) => c.canonicalFieldId === flow.stateFieldId,
  );
  const state = states[0];
  if (
    states.length !== 1 ||
    !state ||
    state.postgresqlType !== 'text' ||
    state.physicalName !== physicalNameFor('column', flow.stateFieldId)
  )
    invalid(`${flow.stateFieldId} is not the order's state column`);

  // ---- no two roles share a physical column, on the line or on the order
  const owned = (entity: Entity) => (name: string) =>
    entity.columns.filter((c) => c.physicalName === name).length +
    target.relations.filter(
      (r: Relation) =>
        r.sourceEntityId === entity.entityId &&
        r.relationColumn.physicalName === name,
    ).length;
  const orderNames = [
    state.physicalName,
    ...(host.location.on === 'header'
      ? [locationLink.relationColumn.physicalName]
      : []),
  ];
  if (
    new Set(orderNames).size !== orderNames.length ||
    orderNames.some((name) => owned(order)(name) !== 1)
  )
    invalid('two order roles share a physical column');
  const lineNames = [
    parent.relationColumn.physicalName,
    itemLink.relationColumn.physicalName,
    quantity.physicalName,
    ...(unit ? [unit.physicalName] : []),
    ...(host.location.on === 'line'
      ? [locationLink.relationColumn.physicalName]
      : []),
  ];
  if (
    new Set(lineNames).size !== lineNames.length ||
    lineNames.some((name) => owned(orderLine)(name) !== 1)
  )
    invalid('two line roles share a physical column');

  return Object.freeze({
    sourceOperationId: operationId,
    order,
    orderLine,
    item,
    location,
    columns: Object.freeze({
      order: parent.relationColumn.physicalName,
      item: itemLink.relationColumn.physicalName,
      quantity: quantity.physicalName,
      ...(unit ? { unit: unit.physicalName } : {}),
      location: Object.freeze({
        on: host.location.on,
        column: locationLink.relationColumn.physicalName,
      }),
      state: state.physicalName,
    }),
    openStates: Object.freeze([...flow.states]),
  });
}
