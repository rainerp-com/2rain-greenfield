/**
 * TAKEN-LINE-1 (d): what is still to come on orders for a record when a move
 * ends its need (Close, Cancel). One reading for the sentence before the yes on
 * every door (`previewMoveWarnings`) and for the choice on the confirmation:
 * keep it as free stock, or take it off the order. It decides nothing and
 * writes nothing; the order line's own Update or Remove does, with the
 * person's own rights.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  endsOrderedFor,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  comingOn,
  STILL_TO_COME_HIDDEN,
  stillToComeSentence,
  type ComingFact,
} from '../../canonical-model/src/ordered-for.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  orderedForBounds,
  supplyFacts,
  type OrderedForBound,
  type OrderShape,
} from './ordered-for-facts.js';
import { cancelledStates } from './direct-delivery.js';
import { lineStockMachines } from './line-stock-guard.js';

const getOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_get`;
const listOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;

/** The lists a record's name and lines are read from. */
export const hostReads = ({ binding }: OrderedForBound) => [
  getOf(binding.host.entity),
  getOf(binding.host.lineEntity),
  listOf(binding.host.lineEntity),
  getOf(`${binding.host.entity.split(':')[0]!}:entity.item`),
];
export const orderReads = (order: OrderShape) => [
  getOf(order.entityId),
  listOf(order.lineEntityId),
];
/** The lists behind what is still to take and what came on an order. */
export const coverReads = (
  view: RequestRuntimeView,
  { operationId, binding, order }: OrderedForBound,
) => {
  const { slip, back } = lineStockMachines(
    view.projections.operation.payload,
    operationId,
    binding,
  );
  return [
    listOf(slip.entityId),
    listOf(`${slip.entityId}_lines`),
    listOf(back.entityId),
    ...(back.lines ? [listOf(back.lines.entityId)] : []),
    ...(order.receipt
      ? [getOf(order.receipt.slipEntityId), listOf(order.receipt.lineEntityId)]
      : []),
  ];
};
/** What went back to the supplier is not here any more. */
export const returnReads = ({ order }: OrderedForBound) =>
  [order.receipt?.sentBack, order.receipt?.takenBack].flatMap((own) =>
    own ? [own.queryId, own.lineQueryId] : [],
  );

/** The link whose need this move of this record type ends, or null. */
export const endedBound = (
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  operationId: string,
): OrderedForBound | null =>
  endsOrderedFor(view.projections.operation.payload, operationId)
    ? (orderedForBounds(view, target).find(({ on }) =>
        on.releaseMoves.includes(operationId),
      ) ?? null)
    : null;

/** Everything a person must be able to read before a figure is told. */
export const comingReads = (
  view: RequestRuntimeView,
  bound: OrderedForBound,
) => [
  ...hostReads(bound),
  ...orderReads(bound.order),
  ...coverReads(view, bound),
  ...returnReads(bound),
];

export async function comingFor(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  bound: OrderedForBound,
  company: string,
  recordId: string,
  /** The move that ends the need. */
  operationId: string,
): Promise<readonly ComingFact[]> {
  const lines = await supplyFacts(
    client,
    target,
    view.projections.operation.payload,
    bound,
    orderedForBounds(view, target),
    { tenantId: view.tenantId, environmentId: view.environmentId },
    company,
    { hostIds: [recordId] },
    false,
  );
  const catalog = view.projections.operation.payload;
  // DROP-SHIP-1: only a cancelled record refuses what goes to the customer.
  const to = (
    catalog as {
      readonly operations?: readonly {
        readonly operationId: string;
        readonly effect?: { readonly toStateId?: string };
      }[];
    }
  ).operations?.find((o) => o.operationId === operationId)?.effect?.toStateId;
  const direct =
    to !== undefined && cancelledStates(catalog, bound.binding).has(to)
      ? ('never' as const)
      : ('still' as const);
  return lines.flatMap((line) =>
    line.orders.flatMap((order): ComingFact[] => {
      const coming = comingOn(order);
      return coming > 0n
        ? [
            {
              lineNumber: Number(line.number),
              item: line.name ?? line.sku,
              unit: line.unit ?? line.baseUnit,
              order: order.order,
              orderId: order.orderId,
              orderLineId: order.orderLineId,
              ordered: order.ordered,
              received: order.received,
              coming: unitsDecimal(coming),
              ...(line.direct && { direct }),
            },
          ]
        : [];
    }),
  );
}

/** What a person reads before the yes; none when nothing is still to come. */
export async function stillToComeWarning(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  move: {
    readonly operationId: string;
    readonly recordId: string;
    readonly company: string | null;
  },
  /** The reads of these this person holds in the company. */
  readable: (
    queries: ReadonlyMap<string, string>,
  ) => Promise<ReadonlySet<string>>,
  asModule: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<string | null> {
  if (move.company === null) return null;
  const bound = endedBound(view, target, move.operationId);
  if (!bound) return null;
  const reads = [...new Set(comingReads(view, bound))];
  const granted = await readable(new Map(reads.map((id) => [id, id])));
  if (!reads.every((id) => granted.has(id))) return STILL_TO_COME_HIDDEN;
  const { company } = move;
  const coming = await asModule(() =>
    comingFor(
      client,
      target,
      view,
      bound,
      company,
      move.recordId,
      move.operationId,
    ),
  );
  return coming.length ? stillToComeSentence(coming) : null;
}
