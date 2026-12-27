import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { itemFlowsOf } from '../../canonical-model/src/item-flow.js';
import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import {
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type ImmutableJsonValue,
  type RequestRuntimeView as IssuedRequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { askingStagesIn } from './first-stage.js';
import { resolveReservationOrderLine } from './reservation-order-line.js';

/**
 * BUILDER-RESERVE-READ-1: read one live line of an owner-built order as the
 * subject of a proposed stock reservation. It reads and decides nothing else:
 * no hold, no write, no availability.
 *
 * The release decides what is read. The pinned view's operation and surface
 * catalogs give the released `lineStock/v1` binding and demand flow; the
 * storage target of the same release must resolve them
 * (`resolveReservationOrderLine`). Records are then read only through the
 * pinned view's gateway, with the release's own `get` queries, so the current
 * policy checks this actor's read grant on the order, its lines, the item and
 * the location, and the order and line are read in the one company the
 * caller selects. The caller names records and released lines by canonical
 * ID; it never names a query, table or column.
 *
 * Every missing, denied, archived, mismatched or malformed fact refuses.
 * Order and line are read again at the end and must not have changed.
 *
 * Limit: `availability` is always `notEvaluated`. Whether the quantity is
 * free at the location needs the reservation and shipment accounting of the
 * fulfillment engine, which cannot reference an owner-built line yet.
 */
export interface ReservationLineReadInput {
  readonly gateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly view: IssuedRequestRuntimeView;
  /** The verified active release the executor holds: its ids and storage. */
  readonly release: {
    readonly releaseId: string;
    readonly contentHash: string;
    readonly storage: StorageTargetPayloadV1;
  };
  /** The released lines, by their parent relation. */
  readonly lines: string;
  readonly orderId: string;
  readonly lineId: string;
  /** The company the actor is acting in. */
  readonly legalEntityId: string;
}

export interface ReservationLineRead {
  readonly releaseId: string;
  readonly legalEntityId: string;
  readonly orderId: string;
  readonly orderRevision: number;
  readonly lineId: string;
  readonly lineRevision: number;
  readonly itemId: string;
  readonly locationId: string;
  /** The item's stored base unit; a unit on the line must equal it exactly. */
  readonly unit: string;
  /** Exact decimal string, greater than zero. */
  readonly quantity: string;
  readonly availability: 'notEvaluated';
}

export type ReservationLineReadReason =
  | 'input'
  | 'release'
  | 'binding'
  | 'access'
  | 'missing'
  | 'order'
  | 'state'
  | 'item'
  | 'location'
  | 'quantity'
  | 'unit'
  | 'changed';

export class ReservationLineReadError extends Error {
  override readonly name = 'ReservationLineReadError';
  readonly code = 'RESERVATION_LINE_READ_REFUSED' as const;
  constructor(
    readonly reason: ReservationLineReadReason,
    message: string,
  ) {
    super(message);
  }
}

const refuse = (reason: ReservationLineReadReason, message: string): never => {
  throw new ReservationLineReadError(reason, message);
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const CANONICAL =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/u;
const DECIMAL = /^(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,18})?$/u;

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** One active plain `get` of an entity in the pinned release, or refuse. */
function getQuery(
  view: IssuedRequestRuntimeView,
  entityId: string,
  scoped: boolean,
) {
  const payload = view.projections.query.payload;
  const candidates = (
    isRow(payload) && Array.isArray(payload.queries) ? payload.queries : []
  ).filter(
    (q): q is Row =>
      isRow(q) &&
      q.sourceEntityId === entityId &&
      q.queryType === 'get' &&
      q.lifecycle === 'active' &&
      q.readModel === undefined,
  );
  const only = candidates[0];
  const query =
    candidates.length === 1 && only
      ? registeredSemanticQueryFromPinnedView(view, String(only.queryId))
      : undefined;
  if (
    !query ||
    query.sourceEntityId !== entityId ||
    query.queryType !== 'get' ||
    query.readModel ||
    (scoped
      ? query.legalEntityScope?.cardinality !== 'exactlyOne'
      : query.legalEntityScope !== undefined)
  )
    refuse('binding', `The release has no single read for ${entityId}.`);
  // The pinned catalog's selections: the fields this get states in values.
  const selections = Array.isArray(only!.selections) ? only!.selections : [];
  return {
    query: query!,
    selected: new Set(
      selections.flatMap((selection) =>
        isRow(selection) && typeof selection.fieldId === 'string'
          ? [selection.fieldId]
          : [],
      ),
    ),
  };
}

interface Read {
  readonly record: SemanticRecordDto;
  /** Each requested link's stored target, as the get states it. */
  readonly links: Readonly<Record<string, string | null>>;
}

/**
 * Read one live record through current policy, or refuse. A get states the
 * fields its query selects in `values`, and each link named in
 * `relationTargets` as `relationLabels[relationId].recordId`; links are never
 * in `values`. So every needed field must be one the release's query
 * selects, and every needed link is requested and read from its label.
 */
async function readOne(
  input: ReservationLineReadInput,
  role: string,
  entityId: string,
  recordId: string,
  company: string | null,
  fields: readonly string[],
  links: readonly string[],
): Promise<Read> {
  const { query, selected } = getQuery(input.view, entityId, company !== null);
  if (
    fields.some((field) => !selected.has(field)) ||
    links.length > 4 ||
    new Set(links).size !== links.length ||
    links.some(
      (link) =>
        input.release.storage.relations.filter(
          (r) => r.relationId === link && r.sourceEntityId === entityId,
        ).length !== 1,
    )
  )
    refuse(
      'binding',
      `The release's read of the ${role} lacks a needed value.`,
    );
  let result;
  try {
    result = await input.gateway.invoke(input.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        includeArchived: false,
        ...(links.length ? { relationTargets: [...links] } : {}),
        ...(company !== null
          ? { [query.legalEntityScope!.operand.parameterId]: company }
          : {}),
      },
    });
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError)
      refuse('access', `You cannot read this ${role}.`);
    throw error;
  }
  const [record, ...rest] = result.records;
  if (
    result.outcome !== 'exact' ||
    !record ||
    rest.length ||
    record.recordId.toLowerCase() !== recordId ||
    record.entityId !== entityId ||
    record.archived
  )
    refuse('missing', `The ${role} is not available in this company.`);
  const stated: Record<string, string | null> = {};
  for (const link of links) {
    const label = record!.relationLabels?.[link];
    if (
      !label ||
      (label.recordId !== null && typeof label.recordId !== 'string')
    )
      refuse('binding', `The read of the ${role} did not state a link.`);
    stated[link] = label!.recordId;
  }
  if (fields.some((field) => !Object.hasOwn(record!.values, field)))
    refuse('binding', `The read of the ${role} did not state a value.`);
  return { record: record!, links: Object.freeze(stated) };
}

const text = (value: ImmutableJsonValue | undefined) =>
  typeof value === 'string' ? value : undefined;

export async function readReservationOrderLine(
  input: ReservationLineReadInput,
): Promise<ReservationLineRead> {
  const { view, release } = input;
  for (const id of [input.orderId, input.lineId, input.legalEntityId])
    if (typeof id !== 'string' || !UUID.test(id))
      refuse('input', 'Name the order, line and company by their IDs.');
  if (typeof input.lines !== 'string' || !CANONICAL.test(input.lines))
    refuse('input', 'Name the released lines by their parent relation.');
  // The view must be pinned to the release whose storage is supplied.
  if (
    view.release.releaseId !== release.releaseId ||
    view.release.contentHash !== release.contentHash
  )
    refuse('release', 'The release changed. Open the order again.');

  // ---- the release: binding, demand flow and storage must all agree
  const { operation, surface } = view.projections;
  if (
    operation.familyId !== REQUEST_RUNTIME_PROJECTION_FAMILIES.operation ||
    surface.familyId !== REQUEST_RUNTIME_PROJECTION_FAMILIES.surface ||
    !isRow(operation.payload) ||
    !isRow(surface.payload)
  )
    refuse('binding', 'The release catalogs are not readable.');
  const catalog = {
    operations: (operation.payload as Row).operations,
    surfaces: (surface.payload as Row).surfaces,
  };
  let storage;
  try {
    storage = resolveReservationOrderLine(
      release.storage,
      catalog,
      input.lines,
    );
  } catch {
    refuse('binding', 'These lines cannot be reserved in this release.');
  }
  const bound = lineStockBindings(catalog).find(
    (b) => b.operationId === storage!.sourceOperationId,
  );
  const flow = itemFlowsOf(catalog).find(
    (f) => f.direction === 'demand' && f.parentRelationId === input.lines,
  );
  if (!bound || !flow) refuse('binding', 'The released binding is missing.');
  const { host } = bound!.binding;
  const ns = host.entity.split(':')[0]!;
  const ITEM_UNIT = `${ns}:field.item_base_unit`;
  const ITEM_POLICY = `${ns}:field.item_inventory_policy`;
  const LOCATION_STATUS = `${ns}:field.location_status`;

  // What each read must state: fields it selects, links it is asked for.
  const onLine = host.location.on === 'line';
  const orderFields = [flow!.stateFieldId];
  const orderLinks = onLine ? [] : [host.location.relation];
  const lineFields = [
    host.quantity,
    ...(host.unit === undefined ? [] : [host.unit]),
  ];
  const lineLinks = [
    host.lines,
    host.item,
    ...(onLine ? [host.location.relation] : []),
  ];

  // ---- the order and the line, in the selected company
  const company = input.legalEntityId;
  const readOrder = () =>
    readOne(
      input,
      'order',
      host.entity,
      input.orderId,
      company,
      orderFields,
      orderLinks,
    );
  const readLine = () =>
    readOne(
      input,
      'line',
      host.lineEntity,
      input.lineId,
      company,
      lineFields,
      lineLinks,
    );
  const order = await readOrder();
  const line = await readLine();
  if (line.links[host.lines]?.toLowerCase() !== input.orderId)
    refuse('order', 'This line belongs to another order.');
  if (
    !askingStagesIn(
      view,
      release.storage,
      host.entity,
      storage!.openStates,
    ).includes(String(order.record.values[flow!.stateFieldId]))
  )
    refuse('state', 'The order is not open for stock.');

  // ---- the item: stocked, with a base unit
  const itemId = line.links[host.item]?.toLowerCase();
  if (!itemId || !UUID.test(itemId))
    refuse('item', 'The line names no product.');
  const item = await readOne(
    input,
    'product',
    `${ns}:entity.item`,
    itemId!,
    null,
    [ITEM_UNIT, ITEM_POLICY],
    [],
  );
  // The stored unit, exactly as fulfillment compares it; trim only to
  // refuse a blank one.
  const baseUnit = text(item.record.values[ITEM_UNIT]);
  if (
    item.record.values[ITEM_POLICY] !==
      `${ns}:option.item_inventory_policy_stocked` ||
    !baseUnit?.trim()
  )
    refuse('item', 'The product is not kept in stock.');

  // ---- the location: on the line or on the order, and usable
  const locationId = (onLine ? line : order).links[
    host.location.relation
  ]?.toLowerCase();
  if (!locationId || !UUID.test(locationId))
    refuse('location', 'The order names no place to take stock from.');
  const location = await readOne(
    input,
    'place',
    `${ns}:entity.location`,
    locationId!,
    null,
    [LOCATION_STATUS],
    [],
  );
  if (
    location.record.values[LOCATION_STATUS] !==
    `${ns}:option.location_status_usable`
  )
    refuse('location', 'Stock cannot be taken from this place.');

  // ---- quantity and unit
  const raw = line.record.values[host.quantity];
  const quantity =
    typeof raw === 'number' && Number.isSafeInteger(raw)
      ? String(raw)
      : text(raw);
  if (!quantity || !DECIMAL.test(quantity) || !/[1-9]/u.test(quantity))
    refuse('quantity', 'The line needs a quantity greater than zero.');
  if (host.unit !== undefined) {
    const unit = text(line.record.values[host.unit]);
    if (!unit?.trim() || unit !== baseUnit)
      refuse(
        'unit',
        `The line's unit must be the product's unit, ${baseUnit}.`,
      );
  }

  // ---- nothing changed while it was read
  const orderAgain = await readOrder();
  const lineAgain = await readLine();
  if (
    orderAgain.record.revision !== order.record.revision ||
    lineAgain.record.revision !== line.record.revision
  )
    refuse('changed', 'The order changed while it was read. Try again.');

  return Object.freeze({
    releaseId: release.releaseId,
    legalEntityId: company,
    orderId: input.orderId,
    orderRevision: order.record.revision,
    lineId: input.lineId,
    lineRevision: line.record.revision,
    itemId: itemId!,
    locationId: locationId!,
    unit: baseUnit!,
    quantity: quantity!,
    availability: 'notEvaluated',
  });
}
