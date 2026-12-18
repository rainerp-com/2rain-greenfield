/**
 * CUSTOM-RESERVATION-SOURCE-1: holding stock for an owner-built record's
 * lines. The record's "Lines take stock" binding names the moves that place
 * the hold (`host.hold.placeMoves`, chosen per business) and release it
 * (`host.hold.releaseMoves` and every reopen move); preparing a slip relieves
 * it by what the slip takes. Nothing else writes a hold.
 *
 * A hold IS the supplied reservation row, written in its company with the
 * item, location, base unit and quantity, `Active`, with its coverage row,
 * and naming the record and line it is for instead of an order line. So the
 * reserve engine's shortage check, the posting kernel's live-reservation
 * check and the reservation balance read count it with no second path. A
 * sales shipment can never consume it: the kernel requires the shipment's
 * reservation to name the shipped order line.
 *
 * Every check runs inside the move's (or the draft step's) own transaction,
 * under the record's row lock, after the canonical stock identity locks of
 * the lines' item and location (taken before the request key by
 * `lineStockHoldIdentities` on the common path, and again here, re-entrant,
 * for a line that changed in between).
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  lineStockBindings,
  lineStockPosition,
  type LineStockBinding,
  type LineStockSlipLine,
} from '../../canonical-model/src/line-stock.js';
import {
  fulfillmentBinding,
  fulfillmentColumn,
  fulfillmentDecimal,
  fulfillmentOption,
  fulfillmentQuantity,
  fulfillmentRelation,
  fulfillmentTable,
  quoteFulfillmentIdentifier as qf,
  type FulfillmentBinding,
} from './fulfillment.js';
import {
  reservedAtIdentity,
  writeReservationCoverage,
} from './fulfillment-lifecycle.js';
import {
  LineStockStorage,
  lineStockMachines,
  type LineStockMachines,
} from './line-stock-guard.js';
import { recordCreations } from './record-creation-occurrences.js';
import {
  acquireStockIdentityLocks,
  type ScopedStockIdentityV1,
} from './stock-serializer.js';

export const LINE_STOCK_HOLD_REFUSED = 'LINE_STOCK_HOLD_REFUSED';

type Row = Record<string, unknown>;
type Refuse = (code: string, message: string) => Error;
interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const quote = (identifier: string) => `"${identifier}"`;

/** The hold columns of the supplied reservation row. */
interface HoldColumns {
  readonly binding: FulfillmentBinding;
  readonly table: string;
  readonly company: string;
  readonly number: string;
  readonly state: string;
  readonly item: string;
  readonly location: string;
  readonly quantity: string;
  readonly unit: string;
  readonly reason: string;
  readonly record: string;
  readonly line: string;
  readonly orderLine: string;
  readonly active: string;
  readonly live: readonly string[];
  readonly released: string;
}

function holdColumns(target: StorageTargetPayloadV1): HoldColumns | null {
  const binding = fulfillmentBinding(target);
  if (!binding) return null;
  const r = binding.reservation;
  const col = (suffix: string) => qf(fulfillmentColumn(r, suffix));
  return {
    binding,
    table: fulfillmentTable(r),
    company: qf(r.legalEntity!.column),
    number: col('reservation_number'),
    state: col('reservation_state'),
    item: col('reservation_item_id'),
    location: col('reservation_location_id'),
    quantity: col('reservation_quantity'),
    unit: col('reservation_unit_id'),
    reason: col('reservation_reason'),
    record: col('reservation_held_for_record'),
    line: col('reservation_held_for_line'),
    orderLine: qf(fulfillmentRelation(binding, r, 'reservation_order_line')),
    active: fulfillmentOption(r, 'reservation_state', 'active'),
    live: ['active', 'partially_consumed'].map((s) =>
      fulfillmentOption(r, 'reservation_state', s),
    ),
    released: fulfillmentOption(r, 'reservation_state', 'released'),
  };
}

/** The bindings that hold, with the write's role for each. */
function holdingBindings(catalog: unknown) {
  return lineStockBindings(catalog).filter(
    (
      b,
    ): b is typeof b & {
      binding: LineStockBinding & {
        host: { hold: NonNullable<LineStockBinding['host']['hold']> };
      };
    } => b.binding.host.hold !== undefined,
  );
}

interface HoldWrite {
  readonly operationId: string;
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly relations: Readonly<Record<string, unknown>>;
  readonly company: () => Promise<string | null>;
}

type Role = 'place' | 'release' | 'lines' | 'archive' | null;
function roleOf(binding: LineStockBinding, write: HoldWrite): Role {
  const hold = binding.host.hold;
  if (!hold) return null;
  if (write.entityId === binding.host.entity) {
    if (write.effectKind === 'transitionStateEffect') {
      if (hold.placeMoves.includes(write.operationId)) return 'place';
      // APPROVAL-COMPOSES-1 (review fix): with take steps, a move out of
      // them that does not hold releases too (Take cannot use the hold up
      // there), so a Reject or Cancel frees the stock in its own transaction.
      if (
        hold.releaseMoves.includes(write.operationId) ||
        binding.host.reopenMoves.includes(write.operationId) ||
        (binding.host.takeIn?.leaveMoves.includes(write.operationId) ?? false)
      )
        return 'release';
      return null;
    }
    return write.effectKind === 'archiveRecordEffect' ? 'archive' : null;
  }
  return write.entityId === binding.host.lineEntity &&
    [
      'createRecordEffect',
      'updateRecordEffect',
      'archiveRecordEffect',
      'restoreRecordEffect',
    ].includes(write.effectKind)
    ? 'lines'
    : null;
}

/** One current line of the record, as the hold reads it. */
interface HoldLine {
  readonly id: string;
  readonly number: string;
  readonly item: string | null;
  readonly stocked: boolean;
  readonly quantity: string | null;
  readonly location: string | null;
  readonly unit: string | null;
  readonly baseUnit: string | null;
  readonly sku: string | null;
}

function itemNames(binding: LineStockBinding) {
  const ns = binding.host.entity.split(':')[0]!;
  return {
    entityId: `${ns}:entity.item`,
    policy: `${ns}:field.item_inventory_policy`,
    baseUnit: `${ns}:field.item_base_unit`,
    label: `${ns}:field.item_sku`,
    stocked: `${ns}:option.item_inventory_policy_stocked`,
  };
}

async function readLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  storage: LineStockStorage,
  binding: LineStockBinding,
  hostId: string,
  company: string,
): Promise<{ label: string | null; lines: HoldLine[] }> {
  const host = storage.entity(binding.host.entity);
  const line = storage.entity(binding.host.lineEntity);
  const names = itemNames(binding);
  const item = target.entities.find((e) => e.entityId === names.entityId);
  if (!item) throw new Error('line-stock hold storage is missing the item');
  const itemColumn = (fieldId: string) => {
    const found = item.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!found)
      throw new Error(`line-stock hold storage is missing ${fieldId}`);
    return quote(found.physicalName);
  };
  const headerLocation =
    binding.host.location.on === 'header'
      ? `${storage.relation(host, binding.host.location.relation)}::text`
      : 'NULL::text';
  const header = await client.query<{
    label: string | null;
    location: string | null;
  }>(
    `SELECT ${storage.column(host, `${binding.host.entity.replace(':entity.', ':field.')}_name`)}::text AS label,
            ${headerLocation} AS location
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid`,
    [hostId, company],
  );
  const lineLocation =
    binding.host.location.on === 'line'
      ? `COALESCE(l.${storage.relation(line, binding.host.location.relation)}::text, $4::text)`
      : '$4::text';
  const unit = binding.host.unit
    ? `l.${storage.column(line, binding.host.unit)}::text`
    : 'NULL::text';
  const rows = await client.query<{
    id: string;
    number: string;
    item: string | null;
    stocked: boolean;
    quantity: string | null;
    location: string | null;
    unit: string | null;
    base_unit: string | null;
    sku: string | null;
  }>(
    `SELECT l.${storage.id(line)}::text AS id,
            l.${storage.column(line, `${binding.host.lineEntity.replace(':entity.', ':field.')}_line_number`)}::text AS number,
            l.${storage.relation(line, binding.host.item)}::text AS item,
            COALESCE(i.${itemColumn(names.policy)} = $3, false) AS stocked,
            trim_scale(l.${storage.column(line, binding.host.quantity)})::text AS quantity,
            ${lineLocation} AS location,
            ${unit} AS unit,
            i.${itemColumn(names.baseUnit)}::text AS base_unit,
            i.${itemColumn(names.label)}::text AS sku
       FROM ${storage.table(line)} l
       LEFT JOIN north_star_module.${quote(item.physicalTableName)} i
         ON i.${quote(item.recordIdentity.column)} = l.${storage.relation(line, binding.host.item)}
      WHERE l.${storage.relation(line, binding.host.lines)} = $1
        AND l.${storage.company(line)} = $2::uuid
        AND l.${storage.archived(line)} IS NULL
      ORDER BY 2`,
    [hostId, company, names.stocked, header.rows[0]?.location ?? null],
  );
  return {
    label: header.rows[0]?.label ?? null,
    lines: rows.rows.map((r) => ({
      id: r.id,
      number: r.number,
      item: r.item,
      stocked: r.stocked,
      quantity: r.quantity,
      location: r.location,
      unit: r.unit,
      baseUnit: r.base_unit,
      sku: r.sku,
    })),
  };
}

/** Slip lines of the record that are Ready or Taken (not returned). */
async function slipLinesOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  storage: LineStockStorage,
  catalog: unknown,
  take: string,
  binding: LineStockBinding,
  machines: LineStockMachines,
  hostId: string,
  company: string,
): Promise<LineStockSlipLine[]> {
  const issue = (
    (catalog as { operations?: readonly Row[] }).operations ?? []
  ).find((o) => o.operationId === binding.slip.issueOperation)
    ?.documentPosting as
    { lines: { relation: string }; roles: Record<string, string> } | undefined;
  const slipLineEntityId = target.relations.find(
    (r) => r.relationId === issue?.lines.relation,
  )?.sourceEntityId;
  if (!issue || !slipLineEntityId)
    throw new Error(`line-stock hold catalog is malformed for ${take}`);
  const slip = storage.entity(machines.slip.entityId);
  const slipLine = storage.entity(slipLineEntityId);
  const back = storage.entity(machines.back.entityId);
  const result = await client.query<{
    slip: string;
    name: string;
    state: string;
    returned: boolean;
    host_line: string;
    item: string;
    quantity: string;
  }>(
    `SELECT s.${storage.id(slip)}::text AS slip,
            s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            s.${storage.column(slip, machines.slip.stateFieldId)}::text AS state,
            EXISTS (
              SELECT 1 FROM ${storage.table(back)} r
               WHERE r.${storage.relation(back, machines.back.slipRelationId)} = s.${storage.id(slip)}
                 AND r.${storage.company(back)} = s.${storage.company(slip)}
                 AND r.${storage.column(back, machines.back.stateFieldId)} = $2
            ) AS returned,
            sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
            sl.${storage.relation(slipLine, issue.roles.item!)}::text AS item,
            trim_scale(sl.${storage.column(slipLine, issue.roles.quantity!)})::text AS quantity
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(slipLine)} = s.${storage.company(slip)}
      WHERE s.${storage.relation(slip, binding.slip.host)} = $1
        AND s.${storage.company(slip)} = $5::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = ANY(ARRAY[$3, $4]::text[])`,
    [
      hostId,
      machines.back.returned,
      machines.slip.taken,
      machines.slip.ready,
      company,
    ],
  );
  return result.rows.map((r) => ({
    slipId: r.slip,
    slipName: r.name,
    slipState: r.state === machines.slip.taken ? 'taken' : 'waiting',
    returned: r.returned,
    hostLineId: r.host_line,
    itemId: r.item,
    quantity: r.quantity,
  }));
}

interface LiveHold {
  readonly id: string;
  readonly line: string;
  readonly item: string;
  readonly location: string;
  readonly unit: string;
  readonly quantity: bigint;
}

async function liveHolds(
  client: PoolClient,
  cols: HoldColumns,
  scope: Scope,
  company: string,
  hostId: string,
): Promise<LiveHold[]> {
  const result = await client.query<{
    id: string;
    line: string;
    item: string;
    location: string;
    unit: string;
    quantity: string;
  }>(
    `SELECT record_id::text AS id, ${cols.line} AS line, ${cols.item} AS item,
            ${cols.location} AS location, ${cols.unit} AS unit,
            trim_scale(${cols.quantity})::text AS quantity
       FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.record} = $4 AND ${cols.orderLine} IS NULL
        AND ${cols.state} = ANY($5::text[]) AND archived_at IS NULL
      ORDER BY record_id FOR NO KEY UPDATE`,
    [scope.tenantId, scope.environmentId, company, hostId, cols.live],
  );
  return result.rows.map((r) => ({
    ...r,
    quantity: fulfillmentQuantity(r.quantity),
  }));
}

async function releaseHold(
  client: PoolClient,
  cols: HoldColumns,
  scope: Scope,
  company: string,
  hold: LiveHold,
  reason: string,
): Promise<void> {
  const updated = await client.query(
    `UPDATE ${cols.table}
        SET ${cols.state} = $5, ${cols.reason} = $6, revision = revision + 1
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND record_id = $4 AND ${cols.state} = ANY($7::text[])`,
    [
      scope.tenantId,
      scope.environmentId,
      company,
      hold.id,
      cols.released,
      reason,
      cols.live,
    ],
  );
  if (updated.rowCount !== 1)
    throw new Error('line-stock hold changed while it was being released');
  await writeReservationCoverage(
    client,
    cols.binding,
    scope,
    company,
    hold.id,
    '0',
    hold.unit,
  );
}

async function insertHold(
  client: PoolClient,
  cols: HoldColumns,
  scope: Scope,
  company: string,
  hostId: string,
  hold: Omit<LiveHold, 'id'> & {
    readonly label: string | null;
    readonly lineNumber: string;
  },
): Promise<void> {
  // Reservation numbers are unique: the record's label, then the hold's
  // sequence on this line (every hold of the line counts, released too).
  // The record's row lock serializes every writer of its holds.
  const sequence = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.line} = $4`,
    [scope.tenantId, scope.environmentId, company, hold.line],
  );
  // The line ID's head keeps two records with one label apart.
  const number = `${(hold.label ?? 'Hold').slice(0, 30)}/${hold.lineNumber}-${String(Number(sequence.rows[0]!.n) + 1)} ${hold.line.slice(0, 8)}`;
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO ${cols.table}
       (tenant_id, environment_id, ${cols.company}, record_id, revision, archived_at,
        ${cols.number}, ${cols.state}, ${cols.item}, ${cols.location},
        ${cols.quantity}, ${cols.unit}, ${cols.record}, ${cols.line})
     VALUES ($1, $2, $3, gen_random_uuid(), 1, NULL, $4, $5, $6, $7, $8::numeric, $9, $10, $11)
     RETURNING record_id::text AS id`,
    [
      scope.tenantId,
      scope.environmentId,
      company,
      number,
      cols.active,
      hold.item,
      hold.location,
      fulfillmentDecimal(hold.quantity),
      hold.unit,
      hostId,
      hold.line,
    ],
  );
  const id = inserted.rows[0]!.id;
  await recordCreations(client, cols.binding.reservation, company, [id]);
  await writeReservationCoverage(
    client,
    cols.binding,
    scope,
    company,
    id,
    fulfillmentDecimal(hold.quantity),
    hold.unit,
  );
}

/** What is free at one place in one company: on hand less every live reservation. */
async function freeAt(
  client: PoolClient,
  cols: HoldColumns,
  scope: Scope,
  company: string,
  item: string,
  location: string,
): Promise<bigint> {
  const balance = cols.binding.balance;
  const onHand = await client.query<{ quantity: string }>(
    `SELECT coalesce(sum(${qf(fulfillmentColumn(balance, 'posted_stock_balance_posted_quantity'))}),0)::text AS quantity
       FROM ${fulfillmentTable(balance)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${qf(balance.legalEntity!.column)} = $3
        AND ${qf(fulfillmentColumn(balance, 'posted_stock_balance_item_id'))} = $4
        AND ${qf(fulfillmentColumn(balance, 'posted_stock_balance_location_id'))} = $5
        AND archived_at IS NULL`,
    [scope.tenantId, scope.environmentId, company, item, location],
  );
  const reserved = await reservedAtIdentity(
    client,
    cols.binding,
    scope,
    company,
    item,
    location,
  );
  return fulfillmentQuantity(onHand.rows[0]!.quantity) - reserved;
}

async function lockIdentities(
  client: PoolClient,
  scope: Scope,
  company: string,
  lines: readonly HoldLine[],
): Promise<void> {
  const identities: ScopedStockIdentityV1[] = lines.flatMap((l) =>
    l.item && l.location
      ? [
          {
            tenantId: scope.tenantId,
            environmentId: scope.environmentId,
            legalEntityId: company,
            itemId: l.item,
            locationId: l.location,
          },
        ]
      : [],
  );
  if (identities.length) await acquireStockIdentityLocks(client, identities);
}

/**
 * Before the request key (F2): the stock identities a place move would
 * hold, read without locks. The move re-reads them under the record's lock.
 */
export async function lineStockHoldIdentities(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: Pick<
    HoldWrite,
    'operationId' | 'effectKind' | 'entityId' | 'recordId'
  >,
  scope: Scope,
): Promise<void> {
  if (write.effectKind !== 'transitionStateEffect') return;
  const placing = holdingBindings(catalog).filter(
    ({ binding }) =>
      binding.host.entity === write.entityId &&
      binding.host.hold.placeMoves.includes(write.operationId),
  );
  if (!placing.length || !holdColumns(target)) return;
  const storage = new LineStockStorage(target);
  for (const { binding } of placing) {
    const host = storage.entity(binding.host.entity);
    const companies = await client.query<{ company: string }>(
      `SELECT ${storage.company(host)}::text AS company FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1`,
      [write.recordId],
    );
    for (const { company } of companies.rows) {
      const { lines } = await readLines(
        client,
        target,
        storage,
        binding,
        write.recordId,
        company,
      );
      await lockIdentities(client, scope, company, lines);
    }
  }
}

/**
 * Inside the write's transaction, before anything is written: place,
 * release, or refuse a line or archive write while the record holds stock.
 */
export async function applyLineStockHold(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: HoldWrite,
  scope: Scope,
  refuse: Refuse,
): Promise<void> {
  const bindings = holdingBindings(catalog);
  if (!bindings.length) return;
  const storage = new LineStockStorage(target);
  for (const { operationId: take, binding } of bindings) {
    const role = roleOf(binding, write);
    if (role === null) continue;
    const cols = holdColumns(target);
    if (!cols)
      throw refuse(
        LINE_STOCK_HOLD_REFUSED,
        'Holding stock needs stock reservations in this release.',
      );
    const company = await write.company();
    if (company === null)
      throw new Error('line-stock hold could not resolve the write company');
    const host = storage.entity(binding.host.entity);
    let hostId: string | null = role === 'lines' ? null : write.recordId;
    if (role === 'lines') {
      const line = storage.entity(binding.host.lineEntity);
      if (write.effectKind === 'createRecordEffect') {
        const parent = write.relations[binding.host.lines];
        hostId = typeof parent === 'string' ? parent : null;
      } else {
        const found = await client.query<{ parent: string }>(
          `SELECT ${storage.relation(line, binding.host.lines)}::text AS parent
             FROM ${storage.table(line)}
            WHERE ${storage.id(line)} = $1 AND ${storage.company(line)} = $2::uuid`,
          [write.recordId, company],
        );
        hostId = found.rows[0]?.parent ?? null;
      }
    }
    if (hostId === null) continue;
    const noun = sentence(binding.noun);
    if (role === 'lines' || role === 'archive') {
      const locked = await client.query(
        `SELECT 1 FROM ${storage.table(host)}
          WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
          ${role === 'archive' ? 'FOR UPDATE' : 'FOR SHARE'}`,
        [hostId, company],
      );
      if (locked.rowCount === 0) continue;
      if ((await liveHolds(client, cols, scope, company, hostId)).length)
        throw refuse(
          LINE_STOCK_HOLD_REFUSED,
          role === 'lines'
            ? `${noun} are held for this record. Release the hold before changing the lines.`
            : `${noun} are held for this record. Release the hold before archiving it.`,
        );
      continue;
    }
    if (role === 'release') {
      await client.query(
        `SELECT 1 FROM ${storage.table(host)}
          WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
          FOR UPDATE`,
        [hostId, company],
      );
      // One statement: only this record's live holds move to Released, so a
      // second release finds nothing and frees nothing more.
      const released = await client.query<{ id: string; unit: string }>(
        `UPDATE ${cols.table}
            SET ${cols.state} = $5, ${cols.reason} = $6, revision = revision + 1
          WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
            AND ${cols.record} = $4 AND ${cols.orderLine} IS NULL
            AND ${cols.state} = ANY($7::text[]) AND archived_at IS NULL
          RETURNING record_id::text AS id, ${cols.unit} AS unit`,
        [
          scope.tenantId,
          scope.environmentId,
          company,
          hostId,
          cols.released,
          'Released when the record moved',
          cols.live,
        ],
      );
      for (const row of released.rows)
        await writeReservationCoverage(
          client,
          cols.binding,
          scope,
          company,
          row.id,
          '0',
          row.unit,
        );
      continue;
    }
    // Place: the stock identity locks first, then the record's row lock.
    const discovered = await readLines(
      client,
      target,
      storage,
      binding,
      hostId,
      company,
    );
    await lockIdentities(client, scope, company, discovered.lines);
    const locked = await client.query(
      `SELECT 1 FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
          AND ${storage.archived(host)} IS NULL
        FOR UPDATE`,
      [hostId, company],
    );
    if (locked.rowCount === 0) continue;
    const { label, lines } = await readLines(
      client,
      target,
      storage,
      binding,
      hostId,
      company,
    );
    await lockIdentities(client, scope, company, lines);
    const machines = lineStockMachines(catalog, take, binding);
    const slipLines = await slipLinesOf(
      client,
      target,
      storage,
      catalog,
      take,
      binding,
      machines,
      hostId,
      company,
    );
    const position = lineStockPosition(
      lines.map((l) => ({
        lineId: l.id,
        lineNumber: Number(l.number),
        itemId: l.item,
        stocked: l.stocked,
        quantity: l.quantity,
      })),
      slipLines.filter((s) => s.slipState === 'taken'),
    );
    const holds = await liveHolds(client, cols, scope, company, hostId);
    for (const p of position.lines) {
      if (p.status.kind !== 'toTake') continue;
      const line = lines.find((l) => l.id === p.lineId)!;
      const waiting = slipLines
        .filter((s) => s.slipState === 'waiting' && s.hostLineId === line.id)
        .reduce((sum, s) => sum + fulfillmentQuantity(s.quantity), 0n);
      const held = holds
        .filter((h) => h.line === line.id)
        .reduce((sum, h) => sum + h.quantity, 0n);
      const need = fulfillmentQuantity(p.status.quantity) - waiting - held;
      if (need <= 0n) continue;
      const what = line.sku ?? 'its item';
      if (!line.location)
        throw refuse(
          LINE_STOCK_HOLD_REFUSED,
          `Line ${line.number} needs a location to hold ${what} at.`,
        );
      if (!line.baseUnit)
        throw new Error('line-stock hold item has no base unit');
      if (
        binding.host.unit &&
        line.unit !== null &&
        line.unit !== line.baseUnit
      )
        throw refuse(
          LINE_STOCK_HOLD_REFUSED,
          `Line ${line.number} is in ${line.unit}, but ${what} is counted in ${line.baseUnit}. Change the line to ${line.baseUnit}.`,
        );
      const free = await freeAt(
        client,
        cols,
        scope,
        company,
        line.item!,
        line.location,
      );
      if (free < need)
        throw refuse(
          LINE_STOCK_HOLD_REFUSED,
          `Only ${fulfillmentDecimal(free > 0n ? free : 0n)} of ${what} is free at this location; line ${line.number} needs ${fulfillmentDecimal(need)}. Nothing was held.`,
        );
      await insertHold(client, cols, scope, company, hostId, {
        label,
        lineNumber: line.number,
        line: line.id,
        item: line.item!,
        location: line.location,
        unit: line.baseUnit,
        quantity: need,
      });
    }
  }
}

/**
 * The draft step: the slip now takes what the hold kept, line by line. Each
 * live hold of a slipped line is released and what the slip does not take
 * is held again, so the record never holds more than before.
 */
export async function relieveLineStockHolds(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  binding: LineStockBinding,
  scope: Scope,
  company: string,
  hostId: string,
  label: string | null,
  slipped: readonly {
    readonly lineId: string;
    readonly number: string;
    readonly quantity: string;
  }[],
): Promise<void> {
  if (!binding.host.hold) return;
  const cols = holdColumns(target);
  if (!cols) return;
  const holds = await liveHolds(client, cols, scope, company, hostId);
  for (const { lineId, number, quantity } of slipped) {
    const mine = holds.filter((h) => h.line === lineId);
    if (!mine.length) continue;
    let left = mine.reduce((sum, h) => sum + h.quantity, 0n);
    left -= fulfillmentQuantity(quantity);
    for (const hold of mine)
      await releaseHold(client, cols, scope, company, hold, 'Taken on a slip');
    if (left > 0n)
      await insertHold(client, cols, scope, company, hostId, {
        label,
        lineNumber: number,
        line: lineId,
        item: mine[0]!.item,
        location: mine[0]!.location,
        unit: mine[0]!.unit,
        quantity: left,
      });
  }
}
