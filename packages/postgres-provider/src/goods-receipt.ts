import {
  bindStockLineFields,
  stockLineColumn,
  type StockLineRoles,
  type StockLineColumns,
} from './stock-line-fields.js';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';
import { stockDocumentMembers } from '../../canonical-model/src/inventory-document-posting.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import type { InventoryAdjustmentPostingCommandV1 } from './inventory-posting-service.js';

export const RECEIVING_CAPABILITY_ID =
  'northstar.purchasing:capability.receiving' as const;
export const RECEIVING_CAPABILITY_VERSION = 1 as const;
/**
 * SUPPLIER-RETURN-1. Sending received goods back is its own capability, so its
 * right can be explicit-only: no role with every permission receives it. The
 * posting itself runs in the receiving family.
 */
export const SUPPLIER_RETURN_CAPABILITY_ID =
  'northstar.returns:capability.supplier_return' as const;
export interface GoodsReceiptLine {
  readonly receiptLineId: string;
  readonly orderLineId: string;
  readonly sourceLine: string;
  readonly itemId: string;
  readonly unitId: string;
  readonly quantityDelta: string;
  readonly costStatus: 'known' | 'absent';
  readonly unitCost: string | null;
  readonly currency: string | null;
  readonly reversalOfMovementId: string | null;
  /** LOT-SERIAL-2: the lot or serial, as typed; present for a tracked item. */
  readonly trackingNumber?: string;
}
export interface GoodsReceiptCommand extends Omit<
  InventoryAdjustmentPostingCommandV1,
  'transactionId' | 'sourceType' | 'lines'
> {
  readonly sourceType: 'goodsReceipt';
  readonly kind: 'initial' | 'correction' | 'reversal' | 'supplierReturn';
  readonly receiptNumber: string;
  readonly orderId: string;
  readonly locationId: string;
  readonly supersedesReceiptId: string | null;
  readonly lines: readonly GoodsReceiptLine[];
}
export interface DerivedGoodsReceiptCommand extends Omit<
  GoodsReceiptCommand,
  'lines'
> {
  readonly transactionId: string;
  readonly lines: readonly (GoodsReceiptLine & {
    readonly transactionLineId: string;
  })[];
}

/** Each command kind and the released option that stores it. */
export const RECEIPT_KIND_OPTIONS = Object.freeze({
  initial: 'initial',
  correction: 'correction',
  reversal: 'reversal',
  supplierReturn: 'supplier_return',
} as const satisfies Record<GoodsReceiptCommand['kind'], string>);

type Entity = StorageTargetPayloadV1['entities'][number];
type Relation = StorageTargetPayloadV1['relations'][number];

// Historical targets publish these stable relation identities. Their endpoints,
// not the spelling of a table or entity, select this receiving instance.
const receiptLinks = {
  receiptOrder: 'goods_receipt_order',
  receiptSupersedes: 'goods_receipt_supersedes',
  lineReceipt: 'goods_receipt_line_receipt',
  lineOrderLine: 'goods_receipt_line_order_line',
  orderLineOrder: 'purchase_order_line_order',
  receivedOrderLine: 'purchase_order_received_order_line',
} as const;

/** Exact identities from one pinned release. Never supplied by a command. */
export type ReceiptRoleIds = StockLineRoles &
  Readonly<Record<keyof typeof receiptLinks, string> & { movement: string }>;

export interface ReceiptBinding extends StockLineColumns {
  readonly target: StorageTargetPayloadV1;
  readonly receipt: Entity;
  readonly line: Entity;
  readonly order: Entity;
  readonly orderLine: Entity;
  readonly received: Entity;
  readonly movement: Entity;
  readonly relations: ReadonlyMap<string, Relation>;
}

function invalidReceiptRoles(): never {
  throw receiptError(
    'INVENTORY_POSTING_STORAGE_INVALID',
    'Receiving roles must name one connected company-scoped set in the pinned release',
  );
}

function suppliedReceiptRoles(
  target: StorageTargetPayloadV1,
): ReceiptRoleIds | null {
  const namespaces = [
    'northstar.app',
    RECEIVING_CAPABILITY_ID.split(':')[0]!,
  ].filter(
    (ns) =>
      target.relations.some(
        (r) => r.relationId === ns + ':relation.' + receiptLinks.receiptOrder,
      ) ||
      target.entities.some((e) => e.entityId === ns + ':entity.goods_receipt'),
  );
  if (namespaces.length === 0) return null;
  if (namespaces.length !== 1) invalidReceiptRoles();
  const ns = namespaces[0]!;
  const relation = (key: keyof typeof receiptLinks) =>
    ns + ':relation.' + receiptLinks[key];
  const line = target.relations.find(
    (r) => r.relationId === relation('lineReceipt'),
  )?.sourceEntityId;
  return {
    receiptOrder: relation('receiptOrder'),
    receiptSupersedes: relation('receiptSupersedes'),
    lineReceipt: relation('lineReceipt'),
    lineOrderLine:
      (line && target.orderReceiptOrigins?.[line]) ?? relation('lineOrderLine'),
    orderLineOrder: relation('orderLineOrder'),
    receivedOrderLine: relation('receivedOrderLine'),
    movement: stockDocumentMembers(ns).movementEntity,
  };
}

export function receiptBinding(
  target: StorageTargetPayloadV1,
  roles?: ReceiptRoleIds,
): ReceiptBinding | null {
  const ids = roles === undefined ? suppliedReceiptRoles(target) : roles;
  if (!ids) {
    if (roles !== undefined) invalidReceiptRoles();
    return null;
  }
  if (typeof ids.receiptOrder !== 'string') invalidReceiptRoles();
  const ns = ids.receiptOrder.split(':')[0]!;
  if (!ns || ids.movement !== stockDocumentMembers(ns).movementEntity)
    invalidReceiptRoles();
  const relations = new Map<string, Relation>();
  const link = (
    key: keyof typeof receiptLinks,
    ownership: Relation['ownership'],
    nullable = false,
  ) => {
    const id = ids[key];
    const matches = target.relations.filter((r) => r.relationId === id);
    const r = matches[0];
    if (
      !r ||
      matches.length !== 1 ||
      !id.startsWith(ns + ':relation.') ||
      r.ownership !== ownership ||
      r.relationColumn.nullable !== nullable
    )
      invalidReceiptRoles();
    relations.set(receiptLinks[key], r);
    return r;
  };
  const source = link('receiptOrder', 'reference');
  const supersedes = link('receiptSupersedes', 'reference', true);
  const lines = link('lineReceipt', 'parentScopedChild');
  const pinned = target.orderReceiptOrigins?.[lines.sourceEntityId];
  if (pinned !== undefined && ids.lineOrderLine !== pinned)
    invalidReceiptRoles();
  const ordered = link('lineOrderLine', 'reference');
  const parent = link('orderLineOrder', 'parentScopedChild');
  const progress = link('receivedOrderLine', 'reference');
  if (
    supersedes.relationColumn.physicalName ===
      source.relationColumn.physicalName ||
    lines.relationColumn.physicalName === ordered.relationColumn.physicalName ||
    supersedes.sourceEntityId !== source.sourceEntityId ||
    supersedes.targetEntityId !== source.sourceEntityId ||
    lines.targetEntityId !== source.sourceEntityId ||
    ordered.sourceEntityId !== lines.sourceEntityId ||
    ordered.targetEntityId !== parent.sourceEntityId ||
    parent.targetEntityId !== source.targetEntityId ||
    progress.targetEntityId !== parent.sourceEntityId
  )
    invalidReceiptRoles();
  const tables = new Set<string>();
  const entity = (id: string) => {
    const matches = target.entities.filter((e) => e.entityId === id);
    const found = matches[0];
    if (
      !found?.legalEntity ||
      matches.length !== 1 ||
      !id.startsWith(ns + ':entity.') ||
      tables.has(found.physicalTableName) ||
      target.entities.some(
        (other) =>
          other !== found &&
          other.physicalTableName === found.physicalTableName,
      )
    )
      invalidReceiptRoles();
    tables.add(found.physicalTableName);
    return found;
  };
  const selectedLine = entity(lines.sourceEntityId);
  return {
    ...bindStockLineFields(target, selectedLine, roles),
    target,
    receipt: entity(source.sourceEntityId),
    order: entity(source.targetEntityId),
    line: selectedLine,
    orderLine: entity(parent.sourceEntityId),
    received: entity(progress.sourceEntityId),
    movement: entity(ids.movement),
    relations,
  };
}
export const receiptTable = (entity: Entity): string =>
  `north_star_module.${quoteReceiptIdentifier(entity.physicalTableName)}`;
export function quoteReceiptIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new Error('Invalid storage identifier');
  return `"${value}"`;
}
export function receiptLineColumn(
  binding: ReceiptBinding,
  name: string,
): string {
  return (
    stockLineColumn(binding, name) ??
    receiptColumn(binding.line, 'goods_receipt_line_' + name)
  );
}

/** LOT-SERIAL-2: null where the release or the chosen line has no such field. */
export function receiptLineNumberColumn(
  binding: ReceiptBinding,
): string | null {
  return binding.stockLineColumns
    ? null
    : (binding.line.columns.find((entry) =>
        entry.canonicalFieldId.endsWith(
          ':field.goods_receipt_line_tracking_number',
        ),
      )?.physicalName ?? null);
}

/** A stored number as typed; empty, blank and absent all read as none. */
export function receiptLineNumber(
  binding: ReceiptBinding,
  row: ReceiptRow,
): string | null {
  const column = receiptLineNumberColumn(binding);
  const value = column === null ? null : row[column];
  return value === null || value === undefined || String(value).trim() === ''
    ? null
    : String(value);
}

export function receiptColumn(entity: Entity, suffix: string): string {
  const found = entity.columns.filter(
    (entry) =>
      entry.canonicalFieldId.endsWith(`:field.${suffix}`) ||
      entry.canonicalFieldId.endsWith(`:${suffix}`),
  );
  if (found.length !== 1)
    throw receiptError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `Missing field ${suffix}`,
    );
  return found[0]!.physicalName;
}
export function receiptRelation(
  binding: ReceiptBinding,
  entity: Entity,
  suffix: string,
): string {
  // Payables also asks for its bill-to-order link. It is outside this
  // graph, but must still resolve exactly to the same order.
  let relation = binding.relations.get(suffix);
  if (!relation) {
    const id = binding.order.entityId.split(':')[0] + ':relation.' + suffix;
    const matches = binding.target.relations.filter((r) => r.relationId === id);
    if (
      matches.length !== 1 ||
      matches[0]!.targetEntityId !== binding.order.entityId
    )
      invalidReceiptRoles();
    relation = matches[0];
  }
  if (!relation)
    throw receiptError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `Missing relation ${suffix}`,
    );
  if (relation.sourceEntityId !== entity.entityId)
    throw receiptError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'Relation source differs',
    );
  return relation.relationColumn.physicalName;
}
export function receiptOption(
  entity: Entity,
  suffix: string,
  option: string,
): string {
  const column = entity.columns.find((entry) =>
    entry.canonicalFieldId.endsWith(`:field.${suffix}`),
  );
  const found = column?.fieldContract.enumOptionIds.find((entry) =>
    entry.endsWith(`_${option}`),
  );
  if (!found)
    throw receiptError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `Missing option ${suffix}/${option}`,
    );
  return found;
}
export function receiptError(
  code: ConstructorParameters<typeof InventoryPostingError>[0],
  message: string,
  details: Record<string, string> = {},
): InventoryPostingError {
  return new InventoryPostingError(code, message, details);
}
const scale = 10n ** 18n;
export function receiptQuantity(value: string): bigint {
  if (!/^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/u.test(value))
    throw receiptError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Quantity must be exact decimal',
    );
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const result =
    (BigInt(whole!) * scale + BigInt(fraction.padEnd(18, '0'))) *
    (value.startsWith('-') ? -1n : 1n);
  if (result <= -(10n ** 38n) || result >= 10n ** 38n)
    throw receiptError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Quantity exceeds precision',
    );
  return result;
}
export function receiptDecimal(value: bigint): string {
  const magnitude = value < 0n ? -value : value;
  const fraction = (magnitude % scale)
    .toString()
    .padStart(18, '0')
    .replace(/0+$/, '');
  return `${value < 0n ? '-' : ''}${magnitude / scale}${fraction ? `.${fraction}` : ''}`;
}
export function receivedIdentity(
  context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
  legalEntityId: string,
  orderLineId: string,
): string {
  const hex = createHash('sha256')
    .update(
      JSON.stringify([
        'northstar.received-quantity/v1',
        context.tenantId,
        context.environmentId,
        legalEntityId,
        orderLineId,
      ]),
    )
    .digest('hex')
    .slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}
export type ReceiptRow = Record<string, unknown>;
export async function receiptRow(
  client: PoolClient,
  entity: Entity,
  context: TrustedRequestContext,
  legalEntityId: string,
  id: string,
  lock = false,
): Promise<ReceiptRow> {
  const result = await client.query(
    `SELECT row.*, (SELECT relname FROM pg_class WHERE oid = row.tableoid) AS "__relation"
    FROM ${receiptTable(entity)} row WHERE tenant_id=$1 AND environment_id=$2 AND ${quoteReceiptIdentifier(entity.legalEntity!.column)}=$3 AND record_id=$4
    ${lock ? 'FOR NO KEY UPDATE OF row' : ''}`,
    [context.tenantId, context.environmentId, legalEntityId, id],
  );
  if (result.rows.length !== 1)
    throw receiptError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Record is absent from the requested entity',
      { recordId: id },
    );
  return result.rows[0] as ReceiptRow;
}
export interface LockedReceipt {
  readonly header: ReceiptRow;
  readonly lines: readonly ReceiptRow[];
  readonly orderLines: ReadonlyMap<string, ReceiptRow>;
  readonly priorProgress: ReadonlyMap<string, ReceiptRow | null>;
}
export async function lockReceipt(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  command: DerivedGoodsReceiptCommand,
): Promise<LockedReceipt> {
  // Stock and request-key locks precede this phase. Lock existing PO lines
  // in canonical order before their header (ADR-0065, ADR-0094).
  const orderLines = new Map<string, ReceiptRow>();
  const priorProgress = new Map<string, ReceiptRow | null>();
  for (const id of [
    ...new Set(command.lines.map((line) => line.orderLineId)),
  ].sort()) {
    const row = await receiptRow(
      client,
      binding.orderLine,
      context,
      command.legalEntityId,
      id,
      true,
    );
    if (
      row.archived_at !== null ||
      row[
        receiptRelation(binding, binding.orderLine, receiptLinks.orderLineOrder)
      ] !== command.orderId
    )
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receipt line does not belong to the order',
      );
    orderLines.set(id, row);
    const prior = await client.query(
      `SELECT * FROM ${receiptTable(binding.received)} WHERE tenant_id=$1 AND environment_id=$2 AND ${quoteReceiptIdentifier(binding.received.legalEntity!.column)}=$3 AND record_id=$4`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        receivedIdentity(context, command.legalEntityId, id),
      ],
    );
    priorProgress.set(id, (prior.rows[0] as ReceiptRow | undefined) ?? null);
  }
  const order = await receiptRow(
    client,
    binding.order,
    context,
    command.legalEntityId,
    command.orderId,
    true,
  );
  const state = receiptColumn(
    binding.order,
    'derived_state_field.machine.purchase_order_lifecycle',
  );
  if (
    order.archived_at !== null ||
    !String(order[state]).endsWith(':state.purchase_order_released')
  )
    throw receiptError(
      'RECEIPT_ORDER_NOT_RELEASED',
      'Reopen a closed order before receiving or correcting it',
    );
  const header = await receiptRow(
    client,
    binding.receipt,
    context,
    command.legalEntityId,
    command.sourceId,
    true,
  );
  const linesResult = await client.query(
    `SELECT line.* FROM ${receiptTable(binding.line)} line
    WHERE tenant_id=$1 AND environment_id=$2 AND ${quoteReceiptIdentifier(binding.line.legalEntity!.column)}=$3
      AND ${quoteReceiptIdentifier(receiptRelation(binding, binding.line, receiptLinks.lineReceipt))}=$4 AND archived_at IS NULL ORDER BY record_id FOR NO KEY UPDATE`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.sourceId,
    ],
  );
  const lines = linesResult.rows as ReceiptRow[];
  const postedReplay =
    header[receiptColumn(binding.receipt, 'goods_receipt_state')] ===
      receiptOption(binding.receipt, 'goods_receipt_state', 'posted') &&
    Number(header.revision) === command.sourceRevision + 1;
  if (
    header.archived_at !== null ||
    (!postedReplay && Number(header.revision) !== command.sourceRevision) ||
    lines.length !== command.lines.length
  )
    throw receiptError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Receipt revision or line set changed',
    );
  const headerExpected = [
    ['number', command.receiptNumber],
    [
      'kind',
      receiptOption(
        binding.receipt,
        'goods_receipt_kind',
        RECEIPT_KIND_OPTIONS[command.kind],
      ),
    ],
    ['location_id', command.locationId],
    ['reason_code', command.reason.code],
    ['reason_narrative', command.reason.narrative],
  ] as const;
  for (const [name, value] of headerExpected)
    if (
      header[receiptColumn(binding.receipt, `goods_receipt_${name}`)] !== value
    )
      throw receiptError(
        'INVENTORY_TRANSACTION_STATE_CONFLICT',
        `Receipt ${name} changed`,
      );
  const instant =
    header[receiptColumn(binding.receipt, 'goods_receipt_effective_at')];
  if (
    (instant instanceof Date
      ? instant
      : new Date(String(instant))
    ).toISOString() !== command.effectiveAt ||
    header[
      receiptRelation(binding, binding.receipt, receiptLinks.receiptOrder)
    ] !== command.orderId ||
    header[
      receiptRelation(binding, binding.receipt, receiptLinks.receiptSupersedes)
    ] !== command.supersedesReceiptId
  )
    throw receiptError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Receipt attribution or date changed',
    );
  for (const line of command.lines) {
    const stored = lines.find((row) => row.record_id === line.receiptLineId);
    const orderLine = orderLines.get(line.orderLineId)!;
    if (
      !stored ||
      stored[
        receiptRelation(binding, binding.line, receiptLinks.lineOrderLine)
      ] !== line.orderLineId ||
      orderLine[
        receiptColumn(binding.orderLine, 'purchase_order_line_item_id')
      ] !== line.itemId
    )
      throw receiptError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Receipt item or order-line attribution differs',
      );
    for (const [name, value] of [
      ['item_id', line.itemId],
      ['unit_id', line.unitId],
      ['currency', line.currency],
      ['reversal_of_movement_id', line.reversalOfMovementId],
      [
        'cost_status',
        receiptOption(
          binding.line,
          'goods_receipt_line_cost_status',
          line.costStatus,
        ),
      ],
    ] as const) {
      if (stored[receiptLineColumn(binding, name)] !== value)
        throw receiptError(
          'INVENTORY_TRANSACTION_STATE_CONFLICT',
          `Receipt line ${name} changed`,
        );
    }
    if (
      String(
        stored[receiptColumn(binding.line, 'goods_receipt_line_line_number')],
      ) !== line.sourceLine ||
      receiptQuantity(
        String(stored[receiptLineColumn(binding, 'quantity')]),
      ) !== receiptQuantity(line.quantityDelta)
    )
      throw receiptError(
        'INVENTORY_TRANSACTION_STATE_CONFLICT',
        'Receipt quantity changed',
      );
    if (receiptLineNumber(binding, stored) !== (line.trackingNumber ?? null))
      throw receiptError(
        'INVENTORY_TRANSACTION_STATE_CONFLICT',
        'Receipt line lot or serial number changed',
      );
    const cost = stored[receiptLineColumn(binding, 'unit_cost')];
    if (
      line.costStatus === 'absent'
        ? cost !== null || line.unitCost !== null || line.currency !== null
        : line.unitCost === null ||
          cost === null ||
          receiptQuantity(String(cost)) !== receiptQuantity(line.unitCost) ||
          receiptQuantity(line.unitCost) < 0n ||
          !/^[A-Z]{3}$/u.test(line.currency ?? '')
    )
      throw receiptError(
        'RECEIPT_COST_REQUIRED',
        'Enter actual received unit cost and currency, or explicitly mark cost absent',
      );
  }
  return { header, lines, orderLines, priorProgress };
}

export async function receivedLedger(
  client: PoolClient,
  binding: ReceiptBinding,
  context: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
  legalEntityId: string,
  orderLineId: string,
): Promise<{ quantity: string; unit: string | null; count: number }> {
  const m = binding.movement,
    l = binding.line;
  const result = await client.query<{
    quantity: string;
    unit: string | null;
    count: string;
    units: string;
  }>(
    `SELECT coalesce(sum(m.${quoteReceiptIdentifier(receiptColumn(m, 'inventory_movement_quantity_delta'))}),0)::text AS quantity,
      min(m.${quoteReceiptIdentifier(receiptColumn(m, 'inventory_movement_unit_id'))}) AS unit, count(*)::text AS count,
      count(DISTINCT m.${quoteReceiptIdentifier(receiptColumn(m, 'inventory_movement_unit_id'))})::text AS units
    FROM ${receiptTable(m)} m JOIN ${receiptTable(l)} l ON l.tenant_id=m.tenant_id AND l.environment_id=m.environment_id
      AND l.${quoteReceiptIdentifier(l.legalEntity!.column)}=m.${quoteReceiptIdentifier(m.legalEntity!.column)}
      AND l.record_id::text=m.${quoteReceiptIdentifier(receiptColumn(m, 'inventory_movement_source_line'))}
      AND l.${quoteReceiptIdentifier(receiptRelation(binding, l, receiptLinks.lineReceipt))}::text=m.${quoteReceiptIdentifier(receiptColumn(m, 'inventory_movement_source_id'))}
    WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.${quoteReceiptIdentifier(m.legalEntity!.column)}=$3
      AND l.${quoteReceiptIdentifier(receiptRelation(binding, l, receiptLinks.lineOrderLine))}=$4
      AND m.${quoteReceiptIdentifier(receiptColumn(m, 'inventory_movement_source_type'))}='goodsReceipt' AND m.archived_at IS NULL`,
    [context.tenantId, context.environmentId, legalEntityId, orderLineId],
  );
  const row = result.rows[0]!;
  if (Number(row.units) > 1)
    throw receiptError(
      'RECEIPT_PROJECTION_DIVERGED',
      'Order-line ledger contains multiple base units',
    );
  return {
    quantity: receiptDecimal(receiptQuantity(row.quantity)),
    unit: row.unit,
    count: Number(row.count),
  };
}

/**
 * SUPPLIER-RETURN-1. What the order line's live bills already claim. Every
 * bill writer locks the order row before it reads what was received, and the
 * return holds that row here, so neither can act on the other's stale figure.
 */
async function billedOnOrderLine(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  orderLineId: string,
): Promise<bigint> {
  const ns = binding.order.entityId.split(':')[0]!;
  const entity = (local: string) =>
    binding.target.entities.find((e) => e.entityId === `${ns}:entity.${local}`);
  const bill = entity('vendor_bill');
  const line = entity('vendor_bill_line');
  // A release without supplier bills has nothing billed.
  if (!bill && !line) return 0n;
  const link = (local: string, target: Entity) => {
    const found = binding.target.relations.filter(
      (r) => r.relationId === `${ns}:relation.${local}`,
    );
    if (
      found.length !== 1 ||
      found[0]!.sourceEntityId !== line?.entityId ||
      found[0]!.targetEntityId !== target.entityId
    )
      throw receiptError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'Supplier bills must name the order line they bill',
      );
    return quoteReceiptIdentifier(found[0]!.relationColumn.physicalName);
  };
  if (!bill?.legalEntity || !line?.legalEntity)
    throw receiptError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'Supplier bills and their lines must be released together',
    );
  // Every state but draft and void counts, so a new live state is never
  // mistaken for an unbilled one.
  const result = await client.query<{ quantity: string }>(
    `SELECT coalesce(sum(l.${quoteReceiptIdentifier(receiptColumn(line, 'vendor_bill_line_quantity'))}),0)::text AS quantity
      FROM ${receiptTable(line)} l JOIN ${receiptTable(bill)} b ON b.tenant_id=l.tenant_id AND b.environment_id=l.environment_id
        AND b.${quoteReceiptIdentifier(bill.legalEntity.column)}=l.${quoteReceiptIdentifier(line.legalEntity.column)} AND b.record_id=l.${link('vendor_bill_line_bill', bill)}
      WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.${quoteReceiptIdentifier(line.legalEntity.column)}=$3
        AND l.${link('vendor_bill_line_order_line', binding.orderLine)}=$4 AND l.archived_at IS NULL AND b.archived_at IS NULL
        AND b.${quoteReceiptIdentifier(receiptColumn(bill, 'vendor_bill_state'))} NOT IN ($5,$6)`,
    [
      context.tenantId,
      context.environmentId,
      legalEntityId,
      orderLineId,
      receiptOption(bill, 'vendor_bill_state', 'draft'),
      receiptOption(bill, 'vendor_bill_state', 'void'),
    ],
  );
  return receiptQuantity(result.rows[0]!.quantity);
}

export async function assertReceiptBounds(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  command: DerivedGoodsReceiptCommand,
  locked: LockedReceipt,
): Promise<void> {
  if (
    locked.header[receiptColumn(binding.receipt, 'goods_receipt_state')] !==
    receiptOption(binding.receipt, 'goods_receipt_state', 'draft')
  )
    throw receiptError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Receipt is already posted',
    );
  for (const [id, row] of locked.orderLines) {
    const ledger = await receivedLedger(
      client,
      binding,
      context,
      command.legalEntityId,
      id,
    );
    const attempted = command.lines
      .filter((line) => line.orderLineId === id)
      .reduce((sum, line) => sum + receiptQuantity(line.quantityDelta), 0n);
    const ordered = receiptQuantity(
      String(
        row[
          receiptColumn(
            binding.orderLine,
            'purchase_order_line_ordered_quantity',
          )
        ],
      ),
    );
    const result = receiptQuantity(ledger.quantity) + attempted;
    if (result < 0n || result > ordered)
      throw receiptError(
        'RECEIPT_QUANTITY_OUT_OF_BOUNDS',
        'Receipt quantity must keep received between zero and ordered',
        {
          orderLineId: id,
          orderedQuantity: receiptDecimal(ordered),
          receivedBefore: ledger.quantity,
          attemptedQuantity: receiptDecimal(attempted),
        },
      );
    if (command.kind === 'supplierReturn') {
      const billed = await billedOnOrderLine(
        client,
        binding,
        context,
        command.legalEntityId,
        id,
      );
      if (result < billed)
        throw receiptError(
          'SUPPLIER_RETURN_ALREADY_BILLED',
          'The supplier has already billed these goods. Only goods that are received and not yet billed can be sent back.',
          {
            orderLineId: id,
            receivedBefore: ledger.quantity,
            billedQuantity: receiptDecimal(billed),
            attemptedQuantity: receiptDecimal(-attempted),
          },
        );
    }
  }
}

export async function writeReceivedProjection(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  command: DerivedGoodsReceiptCommand,
): Promise<void> {
  const entity = binding.received;
  for (const id of [
    ...new Set(command.lines.map((line) => line.orderLineId)),
  ].sort()) {
    const ledger = await receivedLedger(
      client,
      binding,
      context,
      command.legalEntityId,
      id,
    );
    await client.query(
      `INSERT INTO ${receiptTable(entity)} AS progress (tenant_id,environment_id,${quoteReceiptIdentifier(entity.legalEntity!.column)},record_id,revision,archived_at,
      ${quoteReceiptIdentifier(receiptRelation(binding, entity, receiptLinks.receivedOrderLine))},${quoteReceiptIdentifier(receiptColumn(entity, 'purchase_order_received_received_quantity'))},${quoteReceiptIdentifier(receiptColumn(entity, 'purchase_order_received_unit_id'))})
      VALUES ($1,$2,$3,$4,1,NULL,$5,$6,$7) ON CONFLICT (tenant_id,environment_id,${quoteReceiptIdentifier(entity.legalEntity!.column)},record_id)
      DO UPDATE SET revision=progress.revision+1,archived_at=NULL,${quoteReceiptIdentifier(receiptColumn(entity, 'purchase_order_received_received_quantity'))}=EXCLUDED.${quoteReceiptIdentifier(receiptColumn(entity, 'purchase_order_received_received_quantity'))},${quoteReceiptIdentifier(receiptColumn(entity, 'purchase_order_received_unit_id'))}=EXCLUDED.${quoteReceiptIdentifier(receiptColumn(entity, 'purchase_order_received_unit_id'))}`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        receivedIdentity(context, command.legalEntityId, id),
        id,
        ledger.quantity,
        ledger.unit,
      ],
    );
  }
}
