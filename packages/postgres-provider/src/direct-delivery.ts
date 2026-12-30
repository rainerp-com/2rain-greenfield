/**
 * DROP-SHIP-1: the supplier delivers straight to the customer. The confirmed
 * receipt of an arrival whose lines are ordered for a customer's lines marked
 * "Supplier delivers it" is one half of an act: in the same transaction the
 * same goods leave again on a slip of the customer's record, at the cents they
 * came in at. The confirmed "Goods go back" of such an arrival is the undo: the
 * slip is put back first, then the goods go back to the supplier. The runtime's
 * gateway runs both halves through their own operations (`#invokePaired`);
 * this file says which they are, locks what they touch and refuses in words.
 *
 * Everything here reads under the module role of the caller's transaction.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import {
  decimalUnits,
  lineStockPosition,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { PairedPress } from '../../runtime/src/paired-press.js';
import { billedOnlyLetGo, LET_GO_WAY_OUT } from './docgen-invoiced-guard.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { orderedForBounds } from './ordered-for-facts.js';
import {
  cameOnOrderLineSql,
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
  slipLineBackSql,
} from './line-stock-guard.js';
import { readLinesOf, recordStandsAt, slipLinesOf } from './line-stock-hold.js';
import { itemTrackingMode } from './inventory-write-invariants.js';
import { planJournalEntries } from './entry-plan.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { acquireStockIdentityLocks } from './stock-serializer.js';
import { lockStepRecords, type StepLockRecord } from './step-locks.js';
import { holdBusinessWriteFence } from './write-fence.js';

export type DirectOn = NonNullable<
  NonNullable<LineStockBinding['host']['orderedOn']>['direct']
>;
interface Bound {
  readonly take: string;
  readonly binding: LineStockBinding;
  readonly on: NonNullable<LineStockBinding['host']['orderedOn']>;
  readonly direct: DirectOn;
  /** The arrival's own field that says when its goods came in. */
  readonly effectiveAt: string;
  /** The operation that sends goods of such an arrival back, and its link. */
  readonly sendBack: {
    readonly operationId: string;
    readonly arrival: string;
  } | null;
  readonly read: Extract<
    NonNullable<ReturnType<typeof stockSettlementRead>>,
    { readonly direction: 'supply' }
  >;
}

export const refuseDelivery = (sentence: string): never => {
  throw new InventoryPostingError('INVENTORY_DELIVERY_REFUSED', sentence);
};
interface Operation {
  readonly operationId: string;
  readonly lifecycle?: string;
  readonly permissionId?: string;
  readonly effect?: {
    readonly kind?: string;
    readonly toStateId?: string;
    readonly cancels?: boolean;
    readonly moves?: readonly { readonly entityId: string }[];
  };
  readonly documentPosting?: {
    readonly effect?: string;
    readonly receiveOperation?: string;
    readonly roles?: Readonly<Record<string, string>>;
  };
}
const operationsOf = (catalog: unknown): readonly Operation[] =>
  (
    (catalog as { readonly operations?: readonly Operation[] }).operations ?? []
  ).filter((o) => o.lifecycle !== 'retired');
const rolesOf = (catalog: unknown, operationId: string) =>
  operationsOf(catalog).find((o) => o.operationId === operationId)!
    .documentPosting!.roles!;
/** What stands for a record that this person may not be told about. */
const UNNAMED = 'the customer’s record';
const fieldOf = (entityId: string, suffix: string) =>
  `${entityId.replace(':entity.', ':field.')}_${suffix}`;

const boundsByCatalog = new WeakMap<object, readonly Bound[]>();
/**
 * Every "supplier delivers it" of the release, with its order and arrival. A
 * release's catalog never changes, and every write of a record asks this, so
 * the answer is kept with it, as the bindings themselves are.
 */
export function directBounds(catalog: unknown): readonly Bound[] {
  if (typeof catalog !== 'object' || catalog === null) return [];
  const known = boundsByCatalog.get(catalog);
  if (known) return known;
  const found = readDirectBounds(catalog);
  if (Object.isFrozen(catalog)) boundsByCatalog.set(catalog, found);
  return found;
}
function readDirectBounds(catalog: unknown): readonly Bound[] {
  return frozenLineStockBindings(catalog).flatMap(
    ({ operationId, binding }) => {
      const on = binding.host.orderedOn;
      if (!on?.direct) return [];
      const read = stockSettlementRead(catalog, on.direct.receive);
      const { receive } = on.direct;
      const back = operationsOf(catalog).find(
        ({ documentPosting: p }) =>
          p?.effect === 'sendBack' && p.receiveOperation === receive,
      );
      return read?.direction === 'supply'
        ? [
            {
              take: operationId,
              binding,
              on,
              direct: on.direct,
              effectiveAt: rolesOf(catalog, receive).effectiveAt!,
              read,
              sendBack: back
                ? {
                    operationId: back.operationId,
                    arrival: back.documentPosting!.roles!.originalReceipt!,
                  }
                : null,
            },
          ]
        : [];
    },
  );
}

/** One line of an arrival that a line of a customer's record was ordered for. */
export interface DeliveredLine {
  readonly arrivalLineId: string;
  readonly arrivalLineNumber: string;
  readonly item: string;
  readonly location: string;
  readonly unit: string;
  readonly quantity: string;
  readonly orderLineId: string;
  readonly orderId: string;
  readonly hostLineId: string;
}
interface Delivery {
  readonly bound: Bound;
  readonly arrivalState: string;
  readonly hostId: string;
  readonly hostName: string;
  readonly lines: readonly DeliveredLine[];
}

/**
 * What the arrival delivers to a customer, or null when it brings goods for
 * the shelf only. An arrival that does both, or for two records, is refused:
 * its order has one address.
 */
export async function readDelivery(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  receiveOperationId: string,
  arrivalId: string,
  company: string,
  /** Whether the person may know the customer's record and what it asks for. */
  named = true,
): Promise<Delivery | null> {
  const storage = new LineStockStorage(target);
  for (const bound of directBounds(catalog)) {
    const { binding, on, direct, read } = bound;
    if (direct.receive !== receiveOperationId) continue;
    const posting = rolesOf(catalog, receiveOperationId);
    const arrival = storage.entity(read.slipEntityId);
    const arrived = storage.entity(read.lineEntityId);
    const orderLine = storage.entity(read.hostLineEntityId);
    const line = storage.entity(binding.host.lineEntity);
    const host = storage.entity(binding.host.entity);
    const item = target.entities.find(
      (e) => e.entityId === `${binding.host.entity.split(':')[0]!}:entity.item`,
    )!;
    const tracking = itemTrackingMode(target);
    const { rows } = await client.query<{
      state: string;
      id: string;
      number: string;
      item: string;
      sku: string | null;
      tracking: string | null;
      location: string;
      unit: string;
      quantity: string;
      order_line: string;
      order_id: string;
      host_line: string | null;
      host_line_number: string | null;
      host_item: string | null;
      gone: boolean | null;
      direct: boolean | null;
      host: string | null;
      host_name: string | null;
    }>(
      `SELECT a.${storage.column(arrival, read.slipStateFieldId)}::text AS state,
              al.${storage.id(arrived)}::text AS id,
              al.${storage.column(arrived, fieldOf(read.lineEntityId, 'line_number'))}::text AS number,
              al.${storage.relation(arrived, read.lineItemRelationId)}::text AS item,
              (SELECT i.${quoted(item, fieldOf(item.entityId, 'sku'))}::text FROM north_star_module."${item.physicalTableName}" i
                WHERE i.tenant_id=al.tenant_id AND i.environment_id=al.environment_id AND i.record_id=al.${storage.relation(arrived, read.lineItemRelationId)}) AS sku,
              ${tracking ? `(SELECT i.${tracking.column}::text FROM north_star_module."${item.physicalTableName}" i WHERE i.tenant_id=al.tenant_id AND i.environment_id=al.environment_id AND i.record_id=al.${storage.relation(arrived, read.lineItemRelationId)})` : 'NULL::text'} AS tracking,
              al.${storage.relation(arrived, posting.location!)}::text AS location,
              al.${storage.column(arrived, posting.unit!)}::text AS unit,
              trim_scale(al.${storage.column(arrived, read.lineQuantityFieldId)})::text AS quantity,
              ol.${storage.id(orderLine)}::text AS order_line,
              ol.${storage.relation(orderLine, read.hostParentRelationId)}::text AS order_id,
              l.${storage.id(line)}::text AS host_line,
              l.${storage.column(line, fieldOf(binding.host.lineEntity, 'line_number'))}::text AS host_line_number,
              l.${storage.relation(line, binding.host.item)}::text AS host_item,
              (l.${storage.archived(line)} IS NOT NULL OR h.${storage.archived(host)} IS NOT NULL) AS gone,
              l.${storage.column(line, direct.field)} AS direct,
              h.${storage.id(host)}::text AS host,
              h.${storage.column(host, fieldOf(binding.host.entity, 'name'))}::text AS host_name
         FROM ${storage.table(arrival)} a
         JOIN ${storage.table(arrived)} al
           ON al.${storage.relation(arrived, read.lineParentRelationId)} = a.${storage.id(arrival)}
          AND al.${storage.company(arrived)} = a.${storage.company(arrival)}
          AND al.${storage.archived(arrived)} IS NULL
         LEFT JOIN ${storage.table(orderLine)} ol
           ON ol.${storage.id(orderLine)} = al.${storage.relation(arrived, read.lineOriginRelationId)}
          AND ol.${storage.company(orderLine)} = a.${storage.company(arrival)}
         LEFT JOIN ${storage.table(line)} l
           ON l.${storage.id(line)} = ol.${storage.relation(orderLine, on.relation)}
          AND l.${storage.company(line)} = a.${storage.company(arrival)}
         LEFT JOIN ${storage.table(host)} h
           ON h.${storage.id(host)} = l.${storage.relation(line, binding.host.lines)}
          AND h.${storage.company(host)} = a.${storage.company(arrival)}
        WHERE a.${storage.id(arrival)} = $1 AND a.${storage.company(arrival)} = $2::uuid
          AND a.${storage.archived(arrival)} IS NULL
        ORDER BY al.${storage.column(arrived, fieldOf(read.lineEntityId, 'line_number'))}, al.${storage.id(arrived)}`,
      [arrivalId, company],
    );
    const going = rows.filter((row) => row.direct === true);
    if (!going.length) return null;
    // Read again by whoever names a posted arrival: what it did stands.
    const posted = rows[0]!.state === read.takenState;
    const at = (row: (typeof rows)[number]) => `Line ${row.number}`;
    const [first] = going;
    const name = (named && first!.host_name) || UNNAMED;
    const skuOf = (row: (typeof rows)[number], other: string) =>
      (named && row.sku) || other;
    if (!posted) {
      const other = rows.find(
        (row) => row.direct !== true || row.host !== first!.host,
      );
      if (other)
        return refuseDelivery(
          `${at(first!)} goes straight to the customer for ${name}, and ${at(other).toLowerCase()} does not. An order that delivers to the customer has one address, so it brings goods for one record only. Receive the others on an order of their own. Nothing was received.`,
        );
      const gone = going.find((row) => row.gone);
      if (gone)
        return refuseDelivery(
          `${at(gone)} goes straight to the customer, and the line of ${name} it is for was removed. Put that line back, or take it off the order's line, then try again. Nothing was received.`,
        );
      const other2 = going.find((row) => row.host_item !== row.item);
      if (other2)
        return refuseDelivery(
          `${at(other2)} brings ${skuOf(other2, 'an item')}, and line ${other2.host_line_number ?? ''} of ${name} asks for another item. Nothing was received.`,
        );
      const numbered = going.find(
        (row) => tracking !== null && tracking.modeOf(row.tracking) !== 'none',
      );
      if (numbered)
        return refuseDelivery(
          `${at(numbered)}: ${skuOf(numbered, 'its item')} is followed by lot or serial number, and such goods cannot go straight to the customer yet. Take “Supplier delivers it” off line ${numbered.host_line_number ?? ''} of ${name} and receive them into stock. Nothing was received.`,
        );
    }
    return {
      bound,
      arrivalState: rows[0]!.state,
      hostId: first!.host!,
      hostName: name,
      lines: going.map((row) => ({
        arrivalLineId: row.id,
        arrivalLineNumber: row.number,
        item: row.item,
        location: row.location,
        unit: row.unit,
        quantity: row.quantity,
        orderLineId: row.order_line,
        orderId: row.order_id,
        hostLineId: row.host_line!,
      })),
    };
  }
  return null;
}
/** The moment this arrival's goods came in, when this very transaction posted
 * them; null otherwise. A slip that names an arrival exists only beside it. */
export async function receivedNow(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { read, effectiveAt }: Bound,
  arrivalId: string,
  company: string,
): Promise<string | null> {
  const storage = new LineStockStorage(target);
  const arrival = storage.entity(read.slipEntityId);
  const { rows } = await client.query<{ at: Date }>(
    `SELECT a.${storage.column(arrival, effectiveAt)} AS at
       FROM ${storage.table(arrival)} a
      WHERE a.${storage.id(arrival)} = $1 AND a.${storage.company(arrival)} = $2::uuid
        AND a.${storage.column(arrival, read.slipStateFieldId)} = $3
        AND a.xmin = pg_current_xact_id()::xid`,
    [arrivalId, company, read.takenState],
  );
  return rows[0]?.at.toISOString() ?? null;
}
/** The moment on the document that sends goods of a delivery back. */
export async function sentBackAt(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  take: string,
  documentId: string,
  company: string,
): Promise<string | null> {
  const bound = directBounds(catalog).find((b) => b.take === take);
  const own = bound?.read.sentBack;
  if (!bound?.sendBack || !own) return null;
  const storage = new LineStockStorage(target);
  const header = storage.entity(own.entityId);
  const { effectiveAt } = rolesOf(catalog, bound.sendBack.operationId);
  const { rows } = await client.query<{ at: Date | null }>(
    `SELECT ${storage.column(header, effectiveAt!)} AS at FROM ${storage.table(header)}
      WHERE ${storage.id(header)} = $1 AND ${storage.company(header)} = $2::uuid
        AND ${storage.archived(header)} IS NULL`,
    [documentId, company],
  );
  return rows[0]?.at?.toISOString() ?? null;
}
const quoted = (
  entity: StorageTargetPayloadV1['entities'][number],
  fieldId: string,
) =>
  `"${entity.columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName}"`;

/** What the customer's lines still need, and that their record can take it. */
async function requireNeeded(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  { bound, hostId, hostName, lines }: Delivery,
  company: string,
): Promise<void> {
  const { binding, take } = bound;
  // Said by the design alone: a stage that only a cancelling move leads to.
  // "Finished" or a last stage says nothing about goods, so it refuses none.
  const over = cancelledStates(catalog, binding);
  if (
    !(await recordStandsAt(
      client,
      target,
      catalog,
      binding,
      company,
      hostId,
      (state) => !over.has(state),
    ))
  )
    return refuseDelivery(
      `${hostName} is cancelled or archived, so nothing can be delivered for it. Bring it back first, or take its line off the order's line and receive the goods into stock. Nothing was received.`,
    );
  const storage = new LineStockStorage(target);
  const own = await readLinesOf(client, target, storage, binding, company, {
    hostIds: [hostId],
  });
  const slips = await slipLinesOf(
    client,
    target,
    storage,
    catalog,
    take,
    binding,
    lineStockMachines(catalog, take, binding),
    hostId,
    company,
  );
  const position = lineStockPosition(
    own.map((l) => ({
      lineId: l.id,
      lineNumber: Number(l.number),
      itemId: l.item,
      stocked: l.stocked,
      inParts: l.inParts,
      direct: l.direct,
      quantity: l.quantity,
    })),
    slips.filter((s) => s.slipState === 'taken'),
  );
  for (const lineId of new Set(lines.map((l) => l.hostLineId))) {
    const status = position.lines.find((p) => p.lineId === lineId)?.status;
    const line = own.find((l) => l.id === lineId);
    if (line?.inParts)
      return refuseDelivery(
        `Line ${line.number} of ${hostName} was taken apart into its parts, and those are what is delivered. Take “Supplier delivers it” off that line. Nothing was received.`,
      );
    if (line && !line.stocked)
      return refuseDelivery(
        `Line ${line.number} of ${hostName}: ${line.sku ?? 'its item'} is not kept in stock, so no delivery is recorded for it here. Take “Supplier delivers it” off that line. Nothing was received.`,
      );
    const needs =
      status?.kind === 'toDeliver' ? decimalUnits(status.quantity) : 0n;
    const comes = lines
      .filter((l) => l.hostLineId === lineId)
      .reduce((sum, l) => sum + decimalUnits(l.quantity), 0n);
    if (comes > needs)
      return refuseDelivery(
        `Line ${line?.number ?? ''} of ${hostName} still needs ${unitsDecimal(needs)}, not ${unitsDecimal(comes)}. Correct the quantity, or raise that line first. Nothing was received.`,
      );
  }
}

/** The operation that puts a slip of these lines back, and its own confirm. */
function putBackOf(catalog: unknown, bound: Bound) {
  const operations = operationsOf(catalog);
  const take = operations.find((o) => o.operationId === bound.take);
  const machines = lineStockMachines(catalog, bound.take, bound.binding);
  const draft = operations.find(
    (o) =>
      o.permissionId === take?.permissionId &&
      o.effect?.kind === 'registeredCapabilityEffect' &&
      o.effect.moves?.length === 1 &&
      o.effect.moves[0]!.entityId === machines.back.entityId,
  );
  return draft
    ? { draft: draft.operationId, answers: machines.back.sendAgain }
    : null;
}

/** The goods of an arrival that a delivery took with it, per slip. */
async function deliveredSlips(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  bound: Bound,
  arrivalId: string,
  company: string,
) {
  const { binding, direct, read } = bound;
  const storage = new LineStockStorage(target);
  const machines = lineStockMachines(catalog, bound.take, binding);
  const slip = storage.entity(machines.slip.entityId);
  const link = target.relations.find(
    (r) => r.relationId === direct.arrivalLine,
  );
  const slipLine = storage.entity(link!.sourceEntityId);
  const parent = target.relations.find(
    (r) =>
      r.sourceEntityId === slipLine.entityId &&
      r.targetEntityId === machines.slip.entityId &&
      r.ownership === 'parentScopedChild',
  )!;
  const arrived = storage.entity(read.lineEntityId);
  const host = storage.entity(binding.host.entity);
  const { rows } = await client.query<{
    slip: string;
    name: string;
    slip_line: string;
    host_line: string;
    arrival_line: string;
    quantity: string;
    returned: boolean;
    returned_quantity: string | null;
    host: string;
    host_name: string | null;
    item: string;
    location: string;
  }>(
    `SELECT s.${storage.id(slip)}::text AS slip,
            s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            sl.${storage.id(slipLine)}::text AS slip_line,
            sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
            al.${storage.id(arrived)}::text AS arrival_line,
            trim_scale(sl.${storage.column(slipLine, fieldOf(slipLine.entityId, 'quantity'))})::text AS quantity,
            ${slipLineBackSql(storage, machines, slip, slipLine, '$3')},
            h.${storage.id(host)}::text AS host,
            h.${storage.column(host, fieldOf(binding.host.entity, 'name'))}::text AS host_name,
            al.${storage.relation(arrived, read.lineItemRelationId)}::text AS item,
            al.${storage.relation(arrived, rolesOf(catalog, direct.receive).location!)}::text AS location
       FROM ${storage.table(arrived)} al
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, direct.arrivalLine)} = al.${storage.id(arrived)}
        AND sl.${storage.company(slipLine)} = al.${storage.company(arrived)}
       JOIN ${storage.table(slip)} s
         ON s.${storage.id(slip)} = sl.${storage.relation(slipLine, parent.relationId)}
        AND s.${storage.company(slip)} = sl.${storage.company(slipLine)}
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = $4
       JOIN ${storage.table(host)} h
         ON h.${storage.id(host)} = s.${storage.relation(slip, binding.slip.host)}
        AND h.${storage.company(host)} = s.${storage.company(slip)}
      WHERE al.${storage.relation(arrived, read.lineParentRelationId)} = $1
        AND al.${storage.company(arrived)} = $2::uuid
      ORDER BY s.${storage.id(slip)}, sl.${storage.id(slipLine)}`,
    [arrivalId, company, machines.back.returned, machines.slip.taken],
  );
  return rows;
}

/**
 * WAITING-STOCK-1: whether what this posting brings, or takes, only passes
 * through: a receipt that goes straight to the customer, and both halves of its
 * undo. Such goods never lie free, so they serve no line that waits, and no
 * hold gives way to them. What the customer brings back by an ordinary put-back
 * lies on the shelf and is free like any other.
 */
export async function passesThrough(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  posted: {
    readonly effect: string;
    readonly operationId: string;
    /** The arrival; of goods that come back, the slip they left on. */
    readonly original: string;
    readonly company: string;
    /** It is one step of several in one transaction. */
    readonly together: boolean;
  },
): Promise<boolean> {
  const { effect, operationId, original, company, together } = posted;
  if (effect === 'receive')
    return (
      (await readDelivery(
        client,
        target,
        catalog,
        operationId,
        original,
        company,
      )) !== null
    );
  if (!together) return false;
  for (const bound of directBounds(catalog)) {
    if (effect === 'sendBack' && bound.sendBack?.operationId === operationId)
      return (
        (
          await deliveredSlips(
            client,
            target,
            catalog,
            bound,
            original,
            company,
          )
        ).length > 0
      );
    if (
      effect !== 'return' ||
      bound.binding.return.returnOperation !== operationId
    )
      continue;
    const storage = new LineStockStorage(target);
    const { slip } = lineStockMachines(catalog, bound.take, bound.binding);
    const { sourceEntityId } = target.relations.find(
      (r) => r.relationId === bound.direct.arrivalLine,
    )!;
    const line = storage.entity(sourceEntityId);
    const { relationId } = target.relations.find(
      (r) =>
        r.sourceEntityId === sourceEntityId &&
        r.targetEntityId === slip.entityId &&
        r.ownership === 'parentScopedChild',
    )!;
    const { rowCount } = await client.query(
      `SELECT 1 FROM ${storage.table(line)}
        WHERE ${storage.relation(line, relationId)} = $1
          AND ${storage.company(line)} = $2::uuid
          AND ${storage.relation(line, bound.direct.arrivalLine)} IS NOT NULL
        LIMIT 1`,
      [original, company],
    );
    return rowCount === 1;
  }
  return false;
}

export interface PairedPlan {
  readonly press: PairedPress;
  /** What the two halves lock first: item and place. */
  readonly stock: readonly { readonly item: string; readonly place: string }[];
  /** The rows both write, for the one row-lock order (`lockStepRecords`). */
  readonly records: readonly StepLockRecord[];
}

/** That it is such a press, for somebody who may do one half only: the refusal
 * for the missing right comes before any figure or name of the record. */
const withheld = (kind: PairedPress['kind'], company: string): PairedPlan => ({
  press: { kind, company, record: UNNAMED, steps: [], told: '' },
  stock: [],
  records: [],
});

/** The two halves of this press, or null when it is an ordinary one. */
export async function readPairedPress(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  asked: {
    readonly operationId: string;
    readonly recordId: string;
    readonly company: string;
    readonly named: boolean;
  },
): Promise<PairedPlan | null> {
  const catalog = view.projections.operation.payload;
  const { operationId, recordId, company, named } = asked;
  const delivery = await readDelivery(
    client,
    target,
    catalog,
    operationId,
    recordId,
    company,
    named,
  );
  if (delivery) {
    if (!named) return withheld('deliver', company);
    const { bound, hostId, lines } = delivery;
    if (delivery.arrivalState !== bound.read.takenState)
      await requireNeeded(client, target, catalog, delivery, company);
    return {
      press: {
        kind: 'deliver',
        company,
        record: delivery.hostName,
        steps: [
          { do: 'pressed' },
          {
            do: 'make',
            operationId: bound.take,
            input: { recordId: hostId, deliveredWith: recordId },
          },
          { do: 'post', operationId: bound.binding.slip.issueOperation },
        ],
        told: JSON.stringify([hostId, lines]),
      },
      stock: lines.map((l) => ({ item: l.item, place: l.location })),
      records: [
        { entityId: bound.read.slipEntityId, recordId },
        { entityId: bound.binding.host.entity, recordId: hostId },
        ...lines.flatMap((l) => [
          { entityId: bound.read.hostLineEntityId, recordId: l.orderLineId },
          {
            entityId: bound.binding.host.lineEntity,
            recordId: l.hostLineId,
          },
        ]),
      ],
    };
  }
  return readTakenBack(client, target, view, asked);
}

/** "Goods go back" of an arrival whose goods are still with the customer. */
async function readTakenBack(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  asked: {
    readonly operationId: string;
    readonly recordId: string;
    readonly company: string;
    readonly named: boolean;
  },
): Promise<PairedPlan | null> {
  const catalog = view.projections.operation.payload;
  const { operationId, recordId, company, named } = asked;
  const storage = new LineStockStorage(target);
  for (const bound of directBounds(catalog)) {
    const { read, binding, sendBack } = bound;
    const own = read.sentBack;
    if (!own || sendBack?.operationId !== operationId) continue;
    const header = storage.entity(own.entityId);
    const line = storage.entity(own.lineEntityId);
    const { rows } = await client.query<{
      arrival: string;
      state: string;
      arrival_line: string | null;
      quantity: string | null;
    }>(
      `SELECT h.${storage.relation(header, sendBack.arrival)}::text AS arrival,
              h.${storage.column(header, own.stateFieldId)}::text AS state,
              l.${storage.relation(line, own.originalLineRelationId)}::text AS arrival_line,
              trim_scale(l.${storage.column(line, own.quantityFieldId)})::text AS quantity
         FROM ${storage.table(header)} h
         LEFT JOIN ${storage.table(line)} l
           ON l.${storage.relation(line, own.parentRelationId)} = h.${storage.id(header)}
          AND l.${storage.company(line)} = h.${storage.company(header)}
          AND l.${storage.archived(line)} IS NULL
        WHERE h.${storage.id(header)} = $1 AND h.${storage.company(header)} = $2::uuid
          AND h.${storage.archived(header)} IS NULL`,
      [recordId, company],
    );
    // Sent back already: a retry is answered with what it did.
    if (!rows.length || rows[0]!.state === own.postedState) return null;
    const { arrival } = rows[0]!;
    const slips = await deliveredSlips(
      client,
      target,
      catalog,
      bound,
      arrival,
      company,
    );
    if (!slips.length) return null;
    const out = (s: (typeof slips)[number]) =>
      s.returned
        ? 0n
        : decimalUnits(s.quantity) - decimalUnits(s.returned_quantity ?? '0');
    // The customer brought all of it back: it lies on our shelf and goes back
    // to the supplier as any received goods do.
    if (slips.every((s) => out(s) <= 0n)) return null;
    if (!named) return withheld('takeBack', company);
    const name = slips[0]!.host_name ?? UNNAMED;
    if (slips.some((s) => out(s) !== decimalUnits(s.quantity)))
      return refuseDelivery(
        `Part of what this delivery brought to ${name} came back already, so the delivery cannot be taken back as a whole. Put the rest back on its slip first; then these goods go back to the supplier from your stock. Nothing was changed.`,
      );
    const back = new Map(
      rows.map((r) => [r.arrival_line, decimalUnits(r.quantity ?? '0')]),
    );
    if (
      slips.some(
        (s) => back.get(s.arrival_line) !== decimalUnits(s.quantity),
      ) ||
      back.size !== slips.length
    )
      return refuseDelivery(
        `These goods went straight to the customer for ${name}. Taking the delivery back takes all of it back: state every line with its whole quantity. For a part, put it back on the slip of ${name} first; then it goes back to the supplier from your stock. Nothing was changed.`,
      );
    const undo = putBackOf(catalog, bound);
    if (!undo)
      return refuseDelivery(
        `The slip of ${name} cannot be put back here. Nothing was changed.`,
      );
    const slipIds = [...new Set(slips.map((s) => s.slip))];
    return {
      press: {
        kind: 'takeBack',
        company,
        record: name,
        steps: [
          ...slipIds.flatMap((slipId) => [
            {
              do: 'make' as const,
              operationId: undo.draft,
              input: {
                recordId: slipId,
                deliveredWith: recordId,
                ...(undo.answers && { sendAgain: true }),
              },
            },
            {
              do: 'post' as const,
              operationId: binding.return.returnOperation,
            },
          ]),
          { do: 'pressed' },
        ],
        told: JSON.stringify([slipIds, rows]),
        slipLines: slips.map((s) => s.slip_line),
        customerLines: [...new Set(slips.map((s) => s.host_line))],
        slips: [...new Set(slips.map((s) => s.name))],
        arrivalLines: slips.map((s) => s.arrival_line),
      },
      stock: slips.map((s) => ({ item: s.item, place: s.location })),
      records: [
        { entityId: own.entityId, recordId },
        { entityId: read.slipEntityId, recordId: arrival },
        ...[...new Set(slips.map((s) => s.host))].map((id) => ({
          entityId: binding.host.entity,
          recordId: id,
        })),
        ...slipIds.map((id) => ({
          entityId: lineStockMachines(catalog, bound.take, binding).slip
            .entityId,
          recordId: id,
        })),
      ],
    };
  }
  return null;
}

/**
 * Both halves lock here what either would, before either posts: the stock they
 * move, the serving release, the rows in the one row-lock
 * order, then the locks of both journal entries. `done`: this press was
 * carried out before, and its stored receipt answers.
 */
export async function openPairedPress(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  asked: {
    readonly context: TrustedRequestContext;
    readonly operationId: string;
    readonly company: string;
    readonly open?: { readonly idempotencyKey: string };
  },
  read: () => Promise<PairedPlan | null>,
): Promise<PairedPress | 'done' | null> {
  const { context, operationId, company } = asked;
  const { idempotencyKey } = asked.open!;
  const answered = async () =>
    (
      await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id,environment_id,action_id,idempotency_key)=($1,$2,$3,$4)`,
        [context.tenantId, context.environmentId, operationId, idempotencyKey],
      )
    ).rowCount !== 0;
  if (await answered()) return 'done';
  const found = await read();
  if (!found) return (await answered()) ? 'done' : null;
  const identities = (plan: PairedPlan) =>
    plan.stock.map(({ item, place }) => ({
      tenantId: context.tenantId.toLowerCase(),
      environmentId: context.environmentId.toLowerCase(),
      legalEntityId: company.toLowerCase(),
      itemId: item.toLowerCase(),
      locationId: place.toLowerCase(),
    }));
  await acquireStockIdentityLocks(client, identities(found));
  // The same press at the same moment waited here for the other one.
  if (await answered()) return 'done';
  if (
    !(await holdBusinessWriteFence(client, {
      ...view.pointer,
      releaseId: view.release.releaseId,
    }))
  )
    return refuseDelivery(
      'The app changed while you read this. Open it again and confirm again. Nothing was changed.',
    );
  await withModuleRuntimeRole(client, () =>
    lockStepRecords(client, target, context, found.records),
  );
  // Read again under the locks: who came first may have changed it.
  const now = await read();
  if (!now || now.press.told !== found.press.told)
    return refuseDelivery(
      'These records changed while you confirmed. Read them again and confirm again. Nothing was changed.',
    );
  if (now.press.kind === 'takeBack') {
    const { rows } = await client.query<{ billed: string | null }>(
      'SELECT platform.delivery_undo_hold($1,$2,$3,$4) AS billed',
      [
        company,
        now.press.slipLines,
        now.press.customerLines,
        now.press.arrivalLines,
      ],
    );
    const billed = rows[0]?.billed;
    // MONEY-ASKS-1: a void invoice is not voided again.
    const sold = directBounds(view.projections.operation.payload).find(
      ({ sendBack }) => sendBack?.operationId === operationId,
    );
    if (
      billed === 'customer' &&
      sold &&
      (await withModuleRuntimeRole(client, () =>
        billedOnlyLetGo(
          client,
          now.press.customerLines!.map((recordId) => ({
            entityId: sold.binding.host.lineEntity,
            recordId,
          })),
        ),
      ))
    )
      return refuseDelivery(
        `A voided invoice left these goods of the customer of ${now.press.record} marked as not to be billed again, so the delivery cannot be taken back in one step. ${LET_GO_WAY_OUT} Nothing was changed.`,
      );
    if (billed)
      return refuseDelivery(
        billed === 'customer'
          ? `An issued invoice bills these goods to the customer of ${now.press.record}, so the delivery cannot be taken back in one step. Void that invoice first. Or, when the customer really gave the goods back: put them back on ${now.press.slips!.join(' and ')} and credit the customer. Nothing was changed.`
          : `The supplier’s bill for these goods is issued, so the delivery cannot be taken back in one step. Void that bill first. Or, when the goods really go back: put them back on ${now.press.slips!.join(' and ')}, then send them back from your stock and enter the supplier’s credit. Nothing was changed.`,
      );
  }
  await planJournalEntries(client, view.release.releaseId, {
    companyId: company,
    slips: now.press.steps.filter((step) => step.do !== 'make').length,
    series: [],
    items: now.stock.map(({ item }) => item),
  });
  return now.press;
}

export const DIRECT_ORDER_REFUSED = 'MODULE_DIRECT_ORDER_REFUSED';
export const DIRECT_ORDER_SENTENCES = {
  /** One address: said on every way an order's line, or a mark, is saved. */
  mixed:
    'An order that the supplier delivers to the customer has one address, so all its lines are for one customer’s record and marked “Supplier delivers it” there. Put the other lines on an order of their own. This line was not saved.',
  mark: 'This line is on an order that has not come yet, and that order says where the supplier delivers. Take the line off that order first, then change “Supplier delivers it”. This line was not saved.',
} as const;

interface DirectWrite {
  readonly view: RequestRuntimeView;
  readonly entityId: string;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
}

/**
 * Before a customer's line is written: whether its mark "Supplier delivers it"
 * changes while an order still brings something for it. The order lines name
 * the line, and the save of one of them locks it too (`lockOrderedForLine`).
 */
export async function markKept(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { view, entityId, recordId, patch }: DirectWrite,
): Promise<string | null> {
  for (const bound of directBounds(view.projections.operation.payload)) {
    const { binding, direct, read, on } = bound;
    if (
      binding.host.lineEntity !== entityId ||
      !Object.hasOwn(patch, direct.field)
    )
      continue;
    const storage = new LineStockStorage(target);
    const line = storage.entity(entityId);
    const orderLine = storage.entity(read.hostLineEntityId);
    const { rows } = await client.query<{ company: string }>(
      `SELECT ${storage.company(line)}::text AS company FROM ${storage.table(line)}
        WHERE ${storage.id(line)} = $1
          AND COALESCE(${storage.column(line, direct.field)}, false) IS DISTINCT FROM $2::boolean
          FOR NO KEY UPDATE`,
      [recordId, patch[direct.field] === true],
    );
    const company = rows[0]?.company;
    if (company === undefined) continue;
    const values: unknown[] = [recordId, company];
    const waits = await client.query(
      `SELECT 1 FROM ${storage.table(orderLine)} ol
        WHERE ol.${storage.relation(orderLine, on.relation)} = $1
          AND ol.${storage.company(orderLine)} = $2::uuid
          AND ol.${storage.archived(orderLine)} IS NULL
          AND ${liveOrderSql(storage, view, target, bound, 'ol')}
          AND ol.${storage.column(orderLine, read.hostQuantityFieldId)} > ${cameOnOrderLineSql(
            storage,
            read,
            `ol.${storage.id(orderLine)}`,
            '$2::uuid',
            (value) => `$${String(values.push(value))}`,
          )}
        LIMIT 1`,
      values,
    );
    if (waits.rowCount) return DIRECT_ORDER_SENTENCES.mark;
  }
  return null;
}

/** The stages of the customer's record that only moves marked as cancelling lead to. */
export function cancelledStates(
  catalog: unknown,
  { host }: LineStockBinding,
): ReadonlySet<string> {
  const moves = operationsOf(catalog).flatMap(({ operationId, effect: e }) =>
    e?.kind === 'transitionStateEffect' && e.toStateId
      ? [
          {
            to: e.toStateId,
            // Back to the first stage starts the record again.
            cancels:
              e.cancels === true && !host.reopenMoves.includes(operationId),
          },
        ]
      : [],
  );
  const others = new Set(moves.filter((m) => !m.cancels).map((m) => m.to));
  return new Set(moves.map((m) => m.to).filter((to) => !others.has(to)));
}

/**
 * The order of `line` can still bring something, as its design says it: it is
 * still being written, or stands at a stage whose lines count as on order. At
 * any other stage nothing is refused here; the press reads all of it again.
 */
function liveOrderSql(
  storage: LineStockStorage,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  { read, on }: Bound,
  line: string,
): string {
  const orderLine = storage.entity(read.hostLineEntityId);
  const header = storage.entity(read.hostEntityId);
  const shape = orderedForBounds(view, target).find(
    (b) => b.on.relation === on.relation,
  )?.order;
  const live = [...(shape?.openStates ?? []), ...(shape?.draftStates ?? [])]
    .map((state) => `'${state.replaceAll("'", "''")}'`)
    .join(',');
  return `EXISTS (SELECT 1 FROM ${storage.table(header)} o
            WHERE o.${storage.id(header)} = ${line}.${storage.relation(orderLine, read.hostParentRelationId)}
              AND o.${storage.company(header)} = ${line}.${storage.company(orderLine)}
              AND o.${storage.archived(header)} IS NULL
              ${shape && live ? `AND o.${storage.column(header, shape.stateField)} IN (${live})` : 'AND false'})`;
}

/**
 * Before a line of such an order is written: the line that is there, then the
 * order's row, the lock order of ADR-0094 point 9. Two people who add a line
 * each wait here; asked for after the write, with the share of the row that
 * the write itself takes, each would wait for the other.
 */
export async function lockDirectOrder(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  {
    view,
    entityId,
    recordId,
    relations,
  }: Omit<DirectWrite, 'patch'> & {
    readonly relations: Readonly<Record<string, unknown>>;
  },
): Promise<void> {
  const storage = new LineStockStorage(target);
  for (const { read } of directBounds(view.projections.operation.payload)) {
    if (read.hostLineEntityId !== entityId) continue;
    const line = storage.entity(entityId);
    const header = storage.entity(read.hostEntityId);
    const parent = storage.relation(line, read.hostParentRelationId);
    const { rows } = await client.query<{ id: string | null }>(
      `SELECT ${parent}::text AS id FROM ${storage.table(line)}
        WHERE ${storage.id(line)} = $1 FOR NO KEY UPDATE`,
      [recordId],
    );
    const order = rows[0]?.id ?? relations[read.hostParentRelationId];
    if (typeof order === 'string')
      await client.query(
        `SELECT 1 FROM ${storage.table(header)}
          WHERE ${storage.id(header)} = $1 FOR NO KEY UPDATE`,
        [order],
      );
    return;
  }
}

/**
 * After an order's line or a customer's line was written, in its transaction:
 * every live order this touches carries lines for one customer's record only
 * once one of them is delivered by the supplier. For an order's line its row is
 * locked since before the write (`lockDirectOrder`). A changed mark locks no
 * order: whoever orders that very line locks the line too, and the press reads
 * all of it again.
 */
export async function directOrderMixed(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { view, entityId, recordId, patch }: DirectWrite,
): Promise<string | null> {
  for (const bound of directBounds(view.projections.operation.payload)) {
    const { binding, direct, read, on } = bound;
    const ordering = read.hostLineEntityId === entityId;
    if (
      !ordering &&
      (binding.host.lineEntity !== entityId ||
        !Object.hasOwn(patch, direct.field))
    )
      continue;
    const storage = new LineStockStorage(target);
    const orderLine = storage.entity(read.hostLineEntityId);
    const header = storage.entity(read.hostEntityId);
    const line = storage.entity(binding.host.lineEntity);
    const touched = await client.query<{ id: string }>(
      `SELECT o.${storage.id(header)}::text AS id FROM ${storage.table(header)} o
        WHERE o.${storage.id(header)} IN (SELECT ol.${storage.relation(orderLine, read.hostParentRelationId)}
          FROM ${storage.table(orderLine)} ol
          WHERE ol.${ordering ? storage.id(orderLine) : storage.relation(orderLine, on.relation)} = $1
            AND ol.${storage.archived(orderLine)} IS NULL
            AND ${liveOrderSql(storage, view, target, bound, 'ol')})
        ORDER BY 1`,
      [recordId],
    );
    if (!touched.rows.length) continue;
    const { rows } = await client.query(
      `SELECT 1 FROM ${storage.table(orderLine)} ol
         LEFT JOIN ${storage.table(line)} l
           ON l.${storage.id(line)} = ol.${storage.relation(orderLine, on.relation)}
          AND l.${storage.company(line)} = ol.${storage.company(orderLine)}
        WHERE ol.${storage.relation(orderLine, read.hostParentRelationId)} = ANY($1::uuid[])
          AND ol.${storage.archived(orderLine)} IS NULL
        GROUP BY ol.${storage.relation(orderLine, read.hostParentRelationId)}
       HAVING bool_or(COALESCE(l.${storage.column(line, direct.field)}, false))
          AND (NOT bool_and(COALESCE(l.${storage.column(line, direct.field)}, false))
            OR count(DISTINCT l.${storage.relation(line, binding.host.lines)}) > 1)`,
      [touched.rows.map(({ id }) => id)],
    );
    if (rows.length) return DIRECT_ORDER_SENTENCES.mixed;
  }
  return null;
}
