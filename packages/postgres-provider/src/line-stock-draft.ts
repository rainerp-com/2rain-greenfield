/**
 * PARTS-FROM-STOCK slice 1: the draft step (`line_stock_draft`, design §5.1).
 * "Take {noun} from stock" prepares a slip from a record's lines: it never
 * moves stock. A person then confirms the slip through the kernel's own
 * review (documentStock/v3), which checks everything again under its locks.
 *
 * One transaction, under the trust service's receipt:
 *  1. the record is resolved in its STORED company and locked FOR UPDATE
 *     (a move, a line write, another draft and a reopen serialize on it);
 *  2. stale slips and returns (prepared before the tenant's business day,
 *     A5) are discarded, each locked and moved only from Ready (N8): a slip
 *     a confirmation took first is left alone and counted;
 *  3. a slip or return still waiting refuses ("one slip waiting at a time");
 *  4. outstanding is computed per line (`lineStockPosition`, §4.3);
 *  5. the slip and its lines are written in Draft and moved to Ready by the
 *     declared capability move, at the server's instant (never a sent time).
 *
 * The input is `{recordId}`, and for Take an optional `quantities` list
 * (TAKE-QUANTITY-1); any other key, a time included, refuses (A2). Named
 * quantities are taken exactly as typed or refused, never shortened; a line
 * not named is left out; without the list the slip takes what is still owed.
 * Put back names a single Taken slip instead of its host. Where the design's
 * return has lines of its own (RETURN-PART-2) it also takes a quantity per slip
 * line, whether the goods are sent again, and a place for goods that are not to
 * be offered; otherwise the whole slip comes back and no other key is admitted.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import { absentColumns, cellsSql } from './absent-row.js';
import type { PoolClient } from 'pg';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import { BATCH_NOT_KNOWN } from '../../canonical-model/src/stock-numbers.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  LINE_STOCK_DELIVERED_WITH,
  LINE_STOCK_DRAFT_CAPABILITY,
  LINE_STOCK_PUT_BACK_KEYS,
  LINE_STOCK_QUANTITIES,
  LINE_STOCK_RETURN_PLACE,
  LINE_STOCK_SEND_AGAIN,
  SEND_AGAIN_UNANSWERED,
  chosenSlipQuantity,
  decimalUnits,
  unitsDecimal,
  stillOutOf,
  lineStockPosition,
  limitedSlipQuantity,
  type LineStockBinding,
  type LineStockHostLine,
  type LineStockSlipLine,
} from '../../canonical-model/src/line-stock.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  type RegisteredCapabilityOperationExecutor,
  type RegisteredCapabilityOperationDefinition,
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  storedPressNotes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  LineStockStorage,
  lineStockMachines,
  lineDeliveredSql,
  linePartsSql,
  slipLineBackSql,
  requireLineStockIsolation,
  waitingSlipNames,
  type LineStockMachines,
} from './line-stock-guard.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  recordCreations,
  recordTransitions,
} from './record-creation-occurrences.js';
import { writeOwnMove } from './record-holds.js';
import { assertRecordStateMove } from './record-state-move.js';
import { itemFollowed, linesMoved, recordedBefore } from './item-followed.js';
import {
  freeOnShelves,
  heldForLines,
  holdColumns,
  lineStockHoldIdentityKey,
  lineStockHoldsLive,
  lineStockRecordHolds,
} from './line-stock-hold.js';
import { setWithoutParts } from './set-parts.js';
import { requireHeldBackPlace } from './document-stock.js';
import {
  InventoryPostingError,
  postingWords,
} from './inventory-posting-error.js';
import { stageFieldOf } from '../../runtime/src/bill-stages.js';
import { cancelledStagesIn } from './first-stage.js';
import { lineStockStepRefusal } from '../../runtime/src/line-stock-step-words.js';
import {
  actionLineNumber,
  recordWriterAttempt,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  readDelivery,
  receivedNow,
  sentBackAt,
  type DeliveredLine,
} from './direct-delivery.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { holdBusinessWriteFence } from './write-fence.js';

type Entity = StorageTargetPayloadV1['entities'][number];

export const LINE_STOCK_DRAFT_REFUSED = 'LINE_STOCK_DRAFT_REFUSED';

/** A plain refusal the page shows as it is (design §7.1). */
export class LineStockDraftRefusal extends Error {
  readonly code = LINE_STOCK_DRAFT_REFUSED;
  constructor(message: string) {
    super(message);
    this.name = 'LineStockDraftRefusal';
  }
}
const ONLY_WITH_ITS_ARRIVAL =
  'Goods leave straight for the customer only with the arrival that brings them. Receive that arrival instead.';
const refuse = (message: string): never => {
  throw new LineStockDraftRefusal(message);
};
const malformed = (): never =>
  refuse('This action is not set up for these lines.');

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const quote = (identifier: string) => `"${identifier}"`;

/** The record's label field, line number field and the item's two fields. */
interface Names {
  readonly hostLabel: string;
  readonly lineNumber: string;
  readonly itemPolicy: string;
  readonly itemBaseUnit: string;
  readonly itemLabel: string;
  readonly stocked: string;
}
function namesOf(binding: LineStockBinding): Names {
  const ns = binding.host.entity.split(':')[0]!;
  const field = (entityId: string, suffix: string) =>
    `${entityId.replace(':entity.', ':field.')}_${suffix}`;
  return {
    hostLabel: field(binding.host.entity, 'name'),
    lineNumber: field(binding.host.lineEntity, 'line_number'),
    itemPolicy: `${ns}:field.item_inventory_policy`,
    itemBaseUnit: `${ns}:field.item_base_unit`,
    itemLabel: `${ns}:field.item_sku`,
    stocked: `${ns}:option.item_inventory_policy_stocked`,
  };
}

/** The tenant's business day of an instant, as the kernel compares days. */
async function businessDay(
  client: PoolClient,
  tenantId: string,
  instant: string,
): Promise<string> {
  const result = await client.query<{ day: string }>(
    'SELECT north_star_internal.inventory_business_period($1, $2)::text AS day',
    [tenantId, instant],
  );
  const day = result.rows[0]?.day;
  if (!day) return malformed();
  return day;
}

interface StateMove {
  readonly entity: Entity;
  readonly stateFieldId: string;
  readonly from: string;
  readonly to: string;
}

/**
 * The one state writer here: a declared capability move, applied only from
 * its from-state at the locked revision (the same guarded change a person's
 * move makes). It reports whether it moved; it never moves anything else.
 */
async function moveState(
  client: PoolClient,
  view: RequestRuntimeView,
  writer: RegisteredOperationDefinition,
  storage: LineStockStorage,
  company: string,
  recordId: string,
  move: StateMove,
): Promise<boolean> {
  await assertRecordStateMove(client, view, writer, {
    entityId: move.entity.entityId,
    stateFieldId: move.stateFieldId,
    fromStateId: move.from,
    toStateId: move.to,
    recordId,
    legalEntityId: company,
  });
  const state = storage.column(move.entity, move.stateFieldId);
  const { rowCount } = await client.query(
    `UPDATE ${storage.table(move.entity)}
        SET ${state} = $3, ${storage.revision(move.entity)} = ${storage.revision(move.entity)} + 1
      WHERE ${storage.id(move.entity)} = $1 AND ${storage.company(move.entity)} = $2
        AND ${state} = $4 AND ${storage.archived(move.entity)} IS NULL`,
    [recordId, company, move.to, move.from],
  );
  if (rowCount !== 1) return false;
  await recordTransitions(
    client,
    move.entity,
    state.slice(1, -1),
    company,
    recordId,
    move.from,
    move.to,
  );
  // BOOKING-EDGES-1: a slip whose own moves take a linked record still has it.
  await writeOwnMove(
    client,
    view,
    parsePinnedOperationCatalog(view.projections.operation.payload),
    { entityId: move.entity.entityId, recordId },
    writer.operationId,
    false,
  );
  return true;
}

/** What is on a shelf is told to who reads the items and what is there of them. */
const STOCK_READS = [STOCK_PART.thing, STOCK_PART.lies];

interface Drafted {
  readonly slipId: string;
  readonly slipName: string;
  readonly discarded: readonly string[];
  /**
   * CUSTOM-RESERVATION-SOURCE-1: said when a stale slip was discarded while
   * the record holds stock: the hold stays in place. APPROVAL-COMPOSES-1
   * (ruling b): on a Put back of a record that still holds, that what comes
   * back is held for it again.
   */
  readonly holdNotice?: string;
  /** SETS-1: what the page says beside the slip, of the sets on the record. Kept
   * with what it takes to read each: history shows them to others as well. */
  readonly notes?: readonly PressSentence[];
}

interface DraftInput {
  readonly view: RequestRuntimeView;
  readonly writer: RegisteredOperationDefinition;
  readonly storage: LineStockStorage;
  readonly target: StorageTargetPayloadV1;
  readonly binding: LineStockBinding;
  readonly machines: LineStockMachines;
  readonly company: string;
  readonly hostId: string;
  readonly now: string;
  readonly today: string;
  readonly tenantId: string;
  readonly environmentId: string;
  /** TAKE-QUANTITY-1: what to take per line; absent, all that is owed. */
  readonly quantities?: ReadonlyMap<string, readonly TakenPart[]>;
  /** DROP-SHIP-1: the arrival, received in this very transaction, whose goods
   * leave for the customer on this slip: exactly its lines, nothing else. */
  readonly delivered?: readonly DeliveredLine[];
  /** RETURN-PART-2: answers of a Put back whose return has its own lines. */
  readonly back?: {
    readonly sendAgain: boolean | undefined;
    readonly place?: string;
  };
}

/** PARTS-1: what the rows of this type are held to. */
const absentOn = (
  { target, view }: DraftInput,
  { entityId }: { readonly entityId: string },
) => absentColumns(target, view.projections.operation.payload, entityId);

/**
 * GOODS-ODD-1: what is noted as used and not on the list is no longer to be
 * taken: an ordinary Take leaves it out. Only the act that settles a note takes
 * it, and says here of which line and how much.
 */
const settling = new AsyncLocalStorage<ReadonlyMap<string, bigint>>();
export const whileSettling = <T>(
  lines: ReadonlyMap<string, bigint>,
  take: () => Promise<T>,
): Promise<T> => settling.run(lines, take);
/** How much of each of these lines is noted and not settled. */
export async function notedOfLines(
  client: PoolClient,
  company: string,
  lineIds: readonly string[],
): Promise<ReadonlyMap<string, bigint>> {
  const { rows } = await client.query<{ line: string; quantity: string }>(
    `SELECT line_id::text AS line,trim_scale(quantity)::text AS quantity
       FROM north_star_internal.goods_beyond_of_lines($1::uuid,$2::uuid[])`,
    [company, lineIds],
  );
  return new Map(rows.map((row) => [row.line, decimalUnits(row.quantity)]));
}

/** LOT-SERIAL-2: one lot or serial of a line, or the whole line with none. */
interface TakenPart {
  readonly quantity: string;
  readonly trackingNumber: string | null;
}

/** Why a named part cannot be taken, or null. The posting checks it again. */
function numberProblem(
  row: { readonly sku: string | null },
  mode: 'none' | 'batch' | 'unit',
  part: TakenPart,
  quantity: string,
): string | null {
  const what = row.sku ?? 'its item';
  if (mode === 'none')
    return part.trackingNumber === null
      ? null
      : `${what} is not followed by lot or serial number, so it is taken without one.`;
  if (part.trackingNumber === null)
    return `${what} is followed by ${mode === 'unit' ? 'serial' : 'lot'} number. Choose which numbers to take.`;
  return mode === 'unit' && quantity !== '1'
    ? `serial ${part.trackingNumber} is one piece. Enter 1 to take it, or leave it empty.`
    : null;
}

/** What the ledger holds of one number at one place, however many there are. */
async function onHandOfNumber(
  client: PoolClient,
  input: DraftInput,
  item: string,
  location: string,
  number: string,
): Promise<bigint> {
  const movement = input.target.entities.find((e) => e.factStorage);
  const columns = movement?.factStorage?.fieldColumns;
  const tracking = movement?.columns.find((c) =>
    c.canonicalFieldId?.endsWith(':field.inventory_movement_tracking_number'),
  )?.physicalName;
  if (!movement || !columns || !tracking) return malformed();
  const { rows } = await client.query<{ quantity: string }>(
    `SELECT trim_scale(coalesce(sum(m.${quote(columns.quantityDelta!)}), 0))::text AS quantity
       FROM north_star_module.${quote(movement.physicalTableName)} m
      WHERE m.tenant_id = $1 AND m.environment_id = $2
        AND m.${quote(movement.legalEntity!.column)} = $3::uuid
        AND m.${quote(columns.itemId!)}::text = $4 AND m.${quote(columns.locationId!)}::text = $5
        AND m.${quote(tracking)} = $6 AND m.archived_at IS NULL`,
    [
      input.tenantId,
      input.environmentId,
      input.company,
      item,
      location,
      canonicalStockTrackingNumber(number),
    ],
  );
  const quantity = rows[0]!.quantity;
  return quantity.startsWith('-') ? 0n : decimalUnits(quantity);
}

/** What `readTakePosition` reads by: the record, its Take and the release. */
export type TakePositionInput = Pick<
  DraftInput,
  'storage' | 'binding' | 'machines' | 'company' | 'hostId' | 'view' | 'target'
>;

/**
 * The record's lines and what Taken slips hold for them (§4.3): the one read
 * the Take draft and a move that waits for the parts (GREEN-TAG-1) decide by.
 */
export async function readTakePosition(
  client: PoolClient,
  input: TakePositionInput,
) {
  const { storage, binding, machines, company, hostId } = input;
  const names = namesOf(binding);
  const line = storage.entity(binding.host.lineEntity);
  const slip = storage.entity(machines.slip.entityId);
  const issue = (
    (
      input.view.projections.operation.payload as {
        operations?: readonly Record<string, unknown>[];
      }
    ).operations ?? []
  ).find((o) => o.operationId === binding.slip.issueOperation)
    ?.documentPosting as
    | {
        lines: { relation: string };
        roles: Record<string, string>;
      }
    | undefined;
  if (!issue) return malformed();
  const slipLineEntityId = input.target.relations.find(
    (r) => r.relationId === issue.lines.relation,
  )?.sourceEntityId;
  if (!slipLineEntityId) return malformed();
  const slipLine = storage.entity(slipLineEntityId);
  const item = input.target.entities.find(
    (e) => e.entityId === `${binding.host.entity.split(':')[0]}:entity.item`,
  );
  if (!item) return malformed();
  const itemColumn = (fieldId: string) => {
    const found = item.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!found) return malformed();
    return quote(found.physicalName);
  };
  const lineLocation =
    binding.host.location.on === 'line'
      ? `l.${storage.relation(line, binding.host.location.relation)}::text`
      : 'NULL::text';
  const unit = binding.host.unit
    ? `l.${storage.column(line, binding.host.unit)}::text`
    : 'NULL::text';
  const limit = binding.host.limitPerSlip
    ? `trim_scale(l.${storage.column(line, binding.host.limitPerSlip)})::text`
    : 'NULL::text';
  const lines = await client.query<{
    id: string;
    number: string;
    item: string | null;
    stocked: boolean;
    in_parts: boolean;
    direct: boolean;
    quantity: string | null;
    limit_per_slip: string | null;
    location: string | null;
    unit: string | null;
    base_unit: string | null;
    sku: string | null;
  }>(
    `SELECT l.${storage.id(line)}::text AS id,
            l.${storage.column(line, names.lineNumber)}::text AS number,
            l.${storage.relation(line, binding.host.item)}::text AS item,
            COALESCE(i.${itemColumn(names.itemPolicy)} = $2, false)
              AND NOT ${linePartsSql(storage, binding.host.lineEntity, 'l')} AS stocked,
            ${linePartsSql(storage, binding.host.lineEntity, 'l')} AS in_parts,
            ${lineDeliveredSql(storage, binding, 'l')} AS direct,
            trim_scale(l.${storage.column(line, binding.host.quantity)})::text AS quantity,
            ${limit} AS limit_per_slip,
            ${lineLocation} AS location,
            ${unit} AS unit,
            i.${itemColumn(names.itemBaseUnit)}::text AS base_unit,
            i.${itemColumn(names.itemLabel)}::text AS sku
       FROM ${storage.table(line)} l
       LEFT JOIN north_star_module.${quote(item.physicalTableName)} i
         ON i.${quote(item.recordIdentity.column)} = l.${storage.relation(line, binding.host.item)}
        AND i.tenant_id = l.tenant_id AND i.environment_id = l.environment_id
        ${item.legalEntity ? `AND i.${quote(item.legalEntity.column)} = l.${storage.company(line)}` : ''}
      WHERE l.${storage.relation(line, binding.host.lines)} = $1
        AND l.${storage.company(line)} = $3::uuid
        AND l.${storage.archived(line)} IS NULL
      ORDER BY l.${storage.column(line, names.lineNumber)}`,
    [hostId, names.stocked, company],
  );
  const taken = await client.query<{
    slip: string;
    name: string;
    state: string;
    returned: boolean;
    returned_quantity: string | null;
    not_again: string | null;
    host_line: string;
    item: string;
    quantity: string;
  }>(
    `SELECT s.${storage.id(slip)}::text AS slip,
            s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            s.${storage.column(slip, machines.slip.stateFieldId)}::text AS state,
            ${slipLineBackSql(storage, machines, slip, slipLine, '$2')},
            sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
            sl.${storage.relation(slipLine, issue.roles.item!)}::text AS item,
            trim_scale(sl.${storage.column(slipLine, issue.roles.quantity!)})::text AS quantity
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(slipLine)} = s.${storage.company(slip)}
      WHERE s.${storage.relation(slip, binding.slip.host)} = $1
        AND s.${storage.company(slip)} = $4::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = $3`,
    [hostId, machines.back.returned, machines.slip.taken, company],
  );
  const hostLines: LineStockHostLine[] = lines.rows.map((row) => ({
    lineId: row.id,
    lineNumber: Number(row.number),
    itemId: row.item,
    stocked: row.stocked,
    ...(row.in_parts && { inParts: true as const }),
    direct: row.direct,
    quantity: row.quantity,
  }));
  const slipLines: LineStockSlipLine[] = taken.rows.map((row) => ({
    slipId: row.slip,
    slipName: row.name,
    slipState: 'taken',
    returned: row.returned,
    ...(row.returned_quantity !== null && {
      returnedQuantity: row.returned_quantity,
    }),
    ...(row.not_again !== null && { notAgain: row.not_again }),
    hostLineId: row.host_line,
    itemId: row.item,
    quantity: row.quantity,
  }));
  const position = lineStockPosition(hostLines, slipLines);
  return { lines, position };
}

/** What is there for these lines, free or held for them, is less than they
 * take: each item once, by name; null when nothing is short. */
async function shortParts(
  client: PoolClient,
  input: DraftInput,
  rows: readonly {
    readonly lineId: string;
    readonly item: string;
    readonly sku: string;
    readonly location: string;
    readonly quantity: string;
  }[],
): Promise<string | null> {
  if (!holdColumns(input.target)) return null;
  const { target, company, tenantId, environmentId } = input;
  const scope = { tenantId, environmentId };
  const free = await freeOnShelves(client, target, scope, company, rows);
  const held = await heldForLines(
    client,
    target,
    scope,
    company,
    rows.map(({ lineId }) => lineId),
  );
  const short = [
    ...Map.groupBy(rows, ({ item, location }) =>
      lineStockHoldIdentityKey(item, location),
    ),
  ].flatMap(([key, lines]) => {
    const sum = (texts: readonly string[]) =>
      texts.reduce((all, one) => all + decimalUnits(one), 0n);
    const wanted = sum(lines.map(({ quantity }) => quantity));
    const shelf = free.get(key) ?? '0';
    const there =
      (shelf.startsWith('-') ? 0n : decimalUnits(shelf)) +
      sum(
        [...new Set(lines.map(({ lineId }) => lineId))].flatMap((id) =>
          (held.get(id) ?? []).map(({ quantity }) => quantity),
        ),
      );
    return there < wanted
      ? [`${lines[0]!.sku} (${unitsDecimal(there)} of ${unitsDecimal(wanted)})`]
      : [];
  });
  return short.length
    ? `Short here: ${short.join(', ')}. Nothing of it leaves until all of it is there, or less is taken.`
    : null;
}

/** Steps 1-5 inside the receipt's transaction. */
async function draftTake(
  client: PoolClient,
  input: DraftInput,
): Promise<Drafted> {
  const { storage, binding, machines, company, hostId } = input;
  const names = namesOf(binding);
  const noun = binding.noun;
  const host = storage.entity(binding.host.entity);
  const slip = storage.entity(machines.slip.entityId);
  const back = storage.entity(machines.back.entityId);
  const issue = (
    (
      input.view.projections.operation.payload as {
        operations?: readonly Record<string, unknown>[];
      }
    ).operations ?? []
  ).find((o) => o.operationId === binding.slip.issueOperation)
    ?.documentPosting as
    | {
        lines: { relation: string };
        roles: Record<string, string>;
      }
    | undefined;
  if (!issue) return malformed();
  const slipLineEntityId = input.target.relations.find(
    (r) => r.relationId === issue.lines.relation,
  )?.sourceEntityId;
  if (!slipLineEntityId) return malformed();
  const slipLine = storage.entity(slipLineEntityId);
  const slipLineField = (suffix: string) =>
    `${slipLineEntityId.replace(':entity.', ':field.')}_${suffix}`;

  // 1. The record, in its stored company, locked.
  const hostLocation =
    binding.host.location.on === 'header'
      ? `, ${storage.relation(host, binding.host.location.relation)}::text AS location`
      : ', NULL::text AS location';
  // APPROVAL-COMPOSES-1: the record's state, read under the same lock.
  const takeIn = binding.host.takeIn;
  const stateField = takeIn?.field ?? stageFieldOf(input.view, host.entityId);
  const hostState = stateField
    ? `, ${storage.column(host, stateField)}::text AS state`
    : ', NULL::text AS state';
  const held = await client.query<{
    company: string;
    label: string | null;
    location: string | null;
    state: string | null;
  }>(
    `SELECT ${storage.company(host)}::text AS company,
            ${storage.column(host, names.hostLabel)}::text AS label${hostLocation}${hostState}
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
        AND ${storage.archived(host)} IS NULL
      FOR UPDATE`,
    [hostId, company],
  );
  // Company and ID are the key: at most one row.
  const record = held.rows[0];
  if (!record) return refuse('Unavailable');
  // APPROVAL-COMPOSES-1: only in a declared take state. A move into one that
  // needs an approval ran only with a decision, so an unapproved record
  // never gets here; while the slip waits, no move takes the record out.
  if (takeIn && !takeIn.states.includes(String(record.state)))
    return refuse(lineStockStepRefusal(input.view, binding, 'taken'));
  // CANCELLED-ASKS-1: a cancelled record wants no goods, also where the
  // owner named no stages for Take.
  if (
    cancelledStagesIn(input.view, input.target, host.entityId).includes(
      String(record.state),
    )
  )
    return refuse(
      `${record.label || 'This record'} is cancelled, so nothing more is taken for it. Nothing was taken.`,
    );

  // 2. Stale slips and returns: discarded only from Ready (N8).
  const discarded: string[] = [];
  for (const [entity, m, at, hostLink, ready, draft, toDiscarded] of [
    [
      slip,
      machines.slip.stateFieldId,
      machines.slip.takenAtFieldId,
      binding.slip.host,
      machines.slip.ready,
      machines.slip.draft,
      machines.slip.discarded,
    ],
    [
      back,
      machines.back.stateFieldId,
      `${machines.back.entityId.replace(':entity.', ':field.')}_returned_at`,
      binding.return.host,
      machines.back.ready,
      machines.back.draft,
      machines.back.discarded,
    ],
  ] as const) {
    const waiting = await client.query<{
      id: string;
      name: string;
      at: string;
      state: string;
    }>(
      `SELECT ${storage.id(entity)}::text AS id,
              ${storage.column(entity, `${entity.entityId.replace(':entity.', ':field.')}_name`)}::text AS name,
              to_char(${storage.column(entity, at)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
              ${storage.column(entity, m)}::text AS state
         FROM ${storage.table(entity)}
        WHERE ${storage.relation(entity, hostLink)} = $1
          AND ${storage.company(entity)} = $3::uuid
          AND ${storage.column(entity, m)} = ANY($2::text[])
          AND ${storage.archived(entity)} IS NULL
        ORDER BY 2`,
      [hostId, [draft, ready], company],
    );
    // The discard is the guarded change itself (N8): it takes the slip's
    // row lock and writes only from Ready. A confirmation that took the
    // slip first leaves no Ready row, so nothing is discarded.
    for (const row of waiting.rows) {
      if (row.state !== ready) continue;
      const day = await businessDay(client, input.tenantId, row.at);
      if (day >= input.today) continue;
      const moved = await moveState(
        client,
        input.view,
        input.writer,
        storage,
        company,
        row.id,
        { entity, stateFieldId: m, from: ready, to: toDiscarded },
      );
      if (moved) discarded.push(row.name);
    }
  }

  // 3. One slip waiting at a time.
  const stillWaiting = await client.query<{ name: string }>(
    `SELECT ${storage.column(slip, machines.slip.nameFieldId)}::text AS name
       FROM ${storage.table(slip)}
      WHERE ${storage.relation(slip, binding.slip.host)} = $1
        AND ${storage.company(slip)} = $4::uuid
        AND ${storage.column(slip, machines.slip.stateFieldId)} = ANY($2::text[])
        AND ${storage.archived(slip)} IS NULL
      UNION ALL
     SELECT ${storage.column(back, `${machines.back.entityId.replace(':entity.', ':field.')}_name`)}::text
       FROM ${storage.table(back)}
      WHERE ${storage.relation(back, binding.return.host)} = $1
        AND ${storage.company(back)} = $4::uuid
        AND ${storage.column(back, machines.back.stateFieldId)} = ANY($3::text[])
        AND ${storage.archived(back)} IS NULL
      ORDER BY 1`,
    // Only Ready waits (a hand-made Draft slip is inert).
    [hostId, [machines.slip.ready], [machines.back.ready], company],
  );
  if (stillWaiting.rows[0])
    refuse(
      `${sentence(noun)} slip ${stillWaiting.rows[0].name} is waiting. Take or discard it first.`,
    );

  // SETS-1: a line that stands for a set leaves with all its parts or is named.
  // What a supplier delivers names its own lines, one by one.
  const ofLines = [binding.host.lineEntity];
  const notes: PressSentence[] = [];
  if (!input.delivered) {
    const asked = await setWithoutParts(
      client,
      input.target,
      input.view.projections.operation.payload,
      binding,
      hostId,
      company,
    );
    if (asked.refused) refuse(asked.refused);
    notes.push(
      ...asked.notes.map((text) => ({
        text,
        plain: 'A line of this record that stands for a set was left out.',
        about: ofLines,
      })),
    );
  }

  // 4. The lines and what Taken slips hold (§4.3).
  const { lines, position } = await readTakePosition(client, input);
  const followed = await itemFollowed(
    client,
    input.target,
    company,
    lines.rows.map((row) => row.item),
  );
  // SETS-1: goods of a line whose parts stand for it are out twice over.
  for (const { lineId, out } of position.lines) {
    const row = lines.rows.find(({ id }) => id === lineId)!;
    if (row.in_parts && decimalUnits(out) > 0n)
      notes.push({
        text: `Line ${row.number}: ${out} of it left the stock from the line itself, and its parts stand for it too. Put them back; no more of them is taken.`,
        plain:
          'Goods left the stock from a line whose parts stand for it too. No more of them is taken.',
        about: ofLines,
      });
  }
  const chosen = input.quantities;
  const scale = slipLine.columns.find(
    (c) => c.canonicalFieldId === issue.roles.quantity,
  )?.fieldContract.bounds.scale;
  if (chosen) {
    for (const lineId of chosen.keys())
      if (!lines.rows.some((row) => row.id === lineId))
        return refuse(
          'A quantity names a line that is not on this record. Open it again.',
        );
    if (typeof scale !== 'number') return malformed();
  }
  const { delivered } = input;
  const noted = await notedOfLines(
    client,
    company,
    position.lines.map(({ lineId }) => lineId),
  );
  /** What this Take may still take of a line. */
  const owedOf = ({ lineId, status }: (typeof position.lines)[number]) => {
    if (status.kind !== 'toTake') return '0';
    const free =
      decimalUnits(status.quantity) -
      (noted.get(lineId) ?? 0n) +
      (settling.getStore()?.get(lineId) ?? 0n);
    return free > 0n ? unitsDecimal(free) : '0';
  };
  const usedAlready = (row: {
    readonly id: string;
    readonly number: string;
  }): PressSentence => ({
    plain:
      'Something of this record was used already and was not on the list of stock, so no slip takes it.',
    about: ofLines,
    text: `Line ${row.number}: ${unitsDecimal(noted.get(row.id)!)} of it were used already and were not on the list of stock. Settle them where goods used on a record are listed; no slip takes them before that.`,
  });
  type TakenRow = (typeof lines.rows)[number] & {
    readonly outstanding: string;
    readonly trackingNumber: string | null;
    readonly arrivalLine?: string;
  };
  const toTake = position.lines.flatMap((p): readonly TakenRow[] => {
    // DROP-SHIP-1: one slip line for each line that arrived, at its place.
    if (delivered)
      return delivered
        .filter((d) => d.hostLineId === p.lineId)
        .map((d): TakenRow => ({
          ...lines.rows.find((r) => r.id === p.lineId)!,
          outstanding: d.quantity,
          trackingNumber: null,
          location: d.location,
          arrivalLine: d.arrivalLineId,
        }));
    const parts = chosen?.get(p.lineId);
    if (chosen) {
      if (parts === undefined) return [];
      const row = lines.rows.find((r) => r.id === p.lineId)!;
      if (row.direct)
        return refuse(
          `Line ${row.number}: the supplier delivers this line to the customer, so nothing of it is taken from the shelf. Take “Supplier delivers it” off the line first if it comes from the shelf after all.`,
        );
      const { mode } = followed(row.item);
      const bounds = {
        owed: owedOf(p),
        limit: binding.host.limitPerSlip ? row.limit_per_slip : null,
        scale: scale!,
      };
      const named = parts.map((part) => {
        const quantity = chosenSlipQuantity(part.quantity, bounds);
        if ('problem' in quantity)
          return refuse(
            noted.has(row.id)
              ? usedAlready(row).text
              : `Line ${row.number}: ${quantity.problem}`,
          );
        const wrong = numberProblem(row, mode, part, quantity.quantity);
        if (wrong) return refuse(`Line ${row.number}: ${wrong}`);
        return {
          ...row,
          outstanding: quantity.quantity,
          trackingNumber: part.trackingNumber,
        };
      });
      // Several lots of one line add up to no more than the line is owed.
      const total = chosenSlipQuantity(
        unitsDecimal(
          named.reduce((sum, part) => sum + decimalUnits(part.outstanding), 0n),
        ),
        bounds,
      );
      if ('problem' in total)
        return refuse(`Line ${row.number}: ${total.problem}`);
      return named;
    }
    if (p.status.kind !== 'toTake') return [];
    const row = lines.rows.find((r) => r.id === p.lineId)!;
    const owed = owedOf(p);
    if (owed === '0') {
      notes.push(usedAlready(row));
      return [];
    }
    const numbered = followed(row.item).mode !== 'none';
    // LOST-UNIT-2: a line an action added is about one that has its number.
    const own = numbered ? actionLineNumber(row.id) : undefined;
    if (numbered && own === undefined)
      return refuse(
        `Line ${row.number}: ${row.sku ?? 'its item'} is followed by lot or serial number. Choose which numbers to take.`,
      );
    const quantity = binding.host.limitPerSlip
      ? limitedSlipQuantity(owed, row.limit_per_slip)
      : owed;
    if (quantity === null)
      return refuse(`Line ${row.number} needs a positive quantity per slip.`);
    return [{ ...row, outstanding: quantity, trackingNumber: own ?? null }];
  });
  const numberField = issue.roles.trackingNumber;
  if (
    numberField === undefined &&
    toTake.some((row) => row.trackingNumber !== null)
  )
    refuse(
      `${sentence(noun)} slips here were set up before lot and serial numbers and have no place for one, so an item followed by number cannot be taken with them. Ask whoever changes the app to set up a new lines table that takes stock.`,
    );
  if (toTake.length === 0)
    refuse(
      [
        `Nothing on this record is left to take from stock.`,
        ...(position.lines.some((p) => p.status.kind === 'toDeliver')
          ? [
              'What is still open is delivered by the supplier: receive it on its order.',
            ]
          : []),
        ...notes.map(({ text }) => text),
      ].join(' '),
    );
  // SHOP-STOCK-1: what the lines before took of each number at a place.
  const taken = new Map<string, bigint>();
  for (const row of toTake) {
    const location = row.location ?? record.location;
    if (!location)
      refuse(
        `Line ${row.number} needs a location to take ${row.sku ?? 'its item'} from.`,
      );
    if (!row.base_unit) return malformed();
    if (binding.host.unit && row.unit !== null && row.unit !== row.base_unit)
      refuse(
        `Line ${row.number} is in ${row.unit}, but ${row.sku ?? 'its item'} is counted in ${row.base_unit}. Change the line to ${row.base_unit}.`,
      );
    // LOT-SERIAL-2: the number is looked up by name where the line takes from,
    // so a person or the assistant is told now, and not at the confirmation.
    if (row.trackingNumber !== null) {
      const here = await onHandOfNumber(
        client,
        input,
        row.item!,
        location!,
        row.trackingNumber,
      );
      if (here <= 0n)
        refuse(
          `Line ${row.number}: number ${row.trackingNumber} is not on hand where this line takes from.`,
        );
      const key = `${row.item!}/${location!}/${canonicalStockTrackingNumber(row.trackingNumber)}`;
      const together = (taken.get(key) ?? 0n) + decimalUnits(row.outstanding);
      taken.set(key, together);
      if (here < decimalUnits(row.outstanding))
        refuse(
          `Line ${row.number}: only ${unitsDecimal(here)} of ${row.trackingNumber} is on hand where this line takes from.`,
        );
      if (here < together)
        refuse(
          `Line ${row.number}: only ${unitsDecimal(here)} of ${row.trackingNumber} is on hand where this line takes from, and with the lines before it ${unitsDecimal(together)} would be taken.`,
        );
    }
  }

  // SETS-1: a set leaves whole or not at all, so what is short of it is said
  // by name now; the confirmation refuses the whole slip.
  if (binding.host.sets && !input.delivered) {
    const short = await shortParts(
      client,
      input,
      toTake.map((row) => ({
        lineId: row.id,
        item: row.item!,
        sku: row.sku ?? 'an item',
        location: (row.location ?? record.location)!,
        quantity: row.outstanding,
      })),
    );
    if (short)
      notes.push({
        text: short,
        plain:
          'Something is short here. Nothing of it leaves until all of it is there, or less is taken.',
        about: STOCK_READS.map((part) =>
          part.in(binding.host.entity.split(':')[0]!),
        ),
      });
  }

  // 5. The slip, in Draft, then Ready.
  const count = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM ${storage.table(slip)}
      WHERE ${storage.relation(slip, binding.slip.host)} = $1
        AND ${storage.company(slip)} = $2::uuid`,
    [hostId, company],
  );
  const slipId = randomUUID();
  const slipName = `${record.label ?? 'Slip'}/${String(Number(count.rows[0]?.n ?? 0) + 1)}`;
  const scope = [input.tenantId, input.environmentId];
  // PARTS-1: each row of a slip or a return, held to what the company has.
  const slipCells = absentOn(input, slip).cells([
    [storage.column(slip, machines.slip.nameFieldId), slipName],
    [storage.column(slip, machines.slip.takenAtFieldId), input.now],
    [storage.relation(slip, binding.slip.host), hostId],
    [storage.column(slip, machines.slip.stateFieldId), machines.slip.draft],
  ]);
  const slipSql = cellsSql(slipCells, 4);
  await client.query(
    `INSERT INTO ${storage.table(slip)}
       (tenant_id, environment_id, ${storage.company(slip)}, ${storage.id(slip)},
        ${storage.revision(slip)}, ${storage.archived(slip)}${slipSql.columns})
     VALUES ($1, $2, $3, $4, 1, NULL${slipSql.values})`,
    [...scope, company, slipId, ...slipCells.map(([, value]) => value)],
  );
  await recordCreations(client, slip, company, [slipId]);
  const slipLineIds: string[] = [];
  const lineAbsent = absentOn(input, slipLine);
  for (const [index, row] of toTake.entries()) {
    const lineId = randomUUID();
    slipLineIds.push(lineId);
    const more: readonly (readonly [string, string | null])[] = [
      ...(numberField === undefined
        ? []
        : [
            [
              storage.column(slipLine, numberField),
              row.trackingNumber,
            ] as const,
          ]),
      ...(row.arrivalLine !== undefined
        ? [
            [
              storage.relation(
                slipLine,
                binding.host.orderedOn!.direct!.arrivalLine,
              ),
              row.arrivalLine,
            ] as const,
          ]
        : []),
    ];
    const cells = lineAbsent.cells<string | null>([
      [storage.relation(slipLine, issue.lines.relation), slipId],
      [
        storage.column(slipLine, slipLineField('line_number')),
        String(index + 1),
      ],
      [storage.column(slipLine, issue.roles.quantity!), row.outstanding],
      [storage.column(slipLine, issue.roles.unit!), row.base_unit],
      [storage.relation(slipLine, issue.roles.item!), row.item],
      [
        storage.relation(slipLine, issue.roles.location!),
        row.location ?? record.location,
      ],
      [storage.relation(slipLine, binding.slip.hostLine), row.id],
      ...more,
    ]);
    const sql = cellsSql(cells, 4);
    await client.query(
      `INSERT INTO ${storage.table(slipLine)}
         (tenant_id, environment_id, ${storage.company(slipLine)}, ${storage.id(slipLine)},
          ${storage.revision(slipLine)}, ${storage.archived(slipLine)}${sql.columns})
       VALUES ($1, $2, $3, $4, 1, NULL${sql.values})`,
      [...scope, company, lineId, ...cells.map(([, value]) => value)],
    );
  }
  await recordCreations(client, slipLine, company, slipLineIds);
  // CUSTOM-RESERVATION-SOURCE-1: preparing relieves no hold. The stock
  // stays held for this record until the slip is posted, where the posting
  // kernel relieves it by what the slip takes (`planLineStockHoldRelief`).
  const readied = await moveState(
    client,
    input.view,
    input.writer,
    storage,
    company,
    slipId,
    {
      entity: slip,
      stateFieldId: machines.slip.stateFieldId,
      from: machines.slip.draft,
      to: machines.slip.ready,
    },
  );
  if (!readied) return malformed();
  // CUSTOM-RESERVATION-SOURCE-1: a discarded slip never touches a hold.
  const holdNotice =
    discarded.length &&
    (await lineStockHoldsLive(
      client,
      input.target,
      binding,
      { tenantId: input.tenantId, environmentId: input.environmentId },
      company,
      hostId,
    ))
      ? `${discarded.join(', ')} ${discarded.length === 1 ? 'was' : 'were'} discarded; the ${binding.noun} stay held for this record.`
      : undefined;
  return {
    slipId,
    slipName,
    discarded,
    ...(holdNotice !== undefined && { holdNotice }),
    ...(notes.length && { notes }),
  };
}

// A Put back operation has no caller-chosen binding. Resolve its one Ready
// move and its read-back against a unique active Take in the pinned catalog.
// The pair must share a draft grant. The posting grant remains separate.
function resolveDraft(
  catalog: unknown,
  writer: RegisteredCapabilityOperationDefinition,
  destination: string,
) {
  if (writer.lineStock) {
    return {
      binding: writer.lineStock,
      take: writer.operationId,
      originalGet: null,
    };
  }
  const moves = writer.effect.moves;
  const move = moves?.[0];
  if (!move || moves?.length !== 1 || move.entityId !== destination)
    return malformed();
  const operations = parsePinnedOperationCatalog(catalog);
  const candidates = operations.flatMap((take) => {
    if (
      !('lineStock' in take) ||
      !take.lineStock ||
      take.lifecycle !== 'active' ||
      take.permissionId !== writer.permissionId
    )
      return [];
    const binding = take.lineStock;
    const post = operations.find(
      (o) => o.operationId === binding.return.returnOperation,
    );
    if (!post || post.lifecycle !== 'active' || !('documentPosting' in post))
      return [];
    const back = post.documentPosting;
    if (
      (back?.bindingVersion !== 'documentStock/v3' &&
        back?.bindingVersion !== 'documentStock/v7') ||
      back.effect !== 'return' ||
      back.header.entity !== destination ||
      back.issueOperation !== binding.slip.issueOperation ||
      back.state.field !== move.stateFieldId ||
      back.state.from !== move.toStateId
    )
      return [];
    const machines = lineStockMachines(catalog, take.operationId, binding);
    if (machines.back.draft !== move.fromStateId) return [];
    return [
      { binding, take: take.operationId, originalGet: take.readBackQueryId },
    ];
  });
  if (candidates.length !== 1) return malformed();
  return candidates[0]!;
}

interface ReturnedLine {
  /** PARTS-2: the number it comes in under, where it left under another answer. */
  readonly comesAs?: {
    readonly number: string;
    readonly since: string;
    readonly lineEntityId: string;
  };
  readonly id: string;
  readonly number: string;
  readonly unit: string;
  readonly quantity: string;
}

/**
 * RETURN-PART-2: the lines of the slip that come back, each with its quantity:
 * exactly what was typed, or refused; a line left out or at zero stays out.
 * Nothing typed at all is everything still out.
 */
async function returnedLines(
  client: PoolClient,
  input: DraftInput,
  original: string,
): Promise<readonly ReturnedLine[]> {
  const { storage, binding, machines, company } = input;
  const issue = (
    input.view.projections.operation.payload as {
      operations: readonly {
        operationId: string;
        documentPosting?: {
          lines: { relation: string };
          roles: Record<string, string>;
        };
      }[];
    }
  ).operations.find(
    (o) => o.operationId === binding.slip.issueOperation,
  )?.documentPosting;
  const slipLineEntityId = input.target.relations.find(
    (r) => r.relationId === issue?.lines.relation,
  )?.sourceEntityId;
  if (!issue || !slipLineEntityId) return malformed();
  const slip = storage.entity(machines.slip.entityId);
  const line = storage.entity(slipLineEntityId);
  const own = storage.entity(machines.back.lines!.entityId);
  const { rows } = await client.query<{
    id: string;
    number: string;
    unit: string;
    quantity: string;
    returned: boolean;
    returned_quantity: string | null;
    tracking_number: string | null;
    item: string;
  }>(
    `SELECT sl.${storage.id(line)}::text AS id,
            ${issue.roles.trackingNumber ? `sl.${storage.column(line, issue.roles.trackingNumber)}::text` : 'NULL::text'} AS tracking_number,
            sl.${storage.relation(line, issue.roles.item!)}::text AS item,
            sl.${storage.column(line, `${slipLineEntityId.replace(':entity.', ':field.')}_line_number`)}::text AS number,
            sl.${storage.column(line, issue.roles.unit!)}::text AS unit,
            trim_scale(sl.${storage.column(line, issue.roles.quantity!)})::text AS quantity,
            ${slipLineBackSql(storage, machines, slip, line, '$3')}
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(line)} sl
         ON sl.${storage.relation(line, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(line)} = s.${storage.company(slip)}
      WHERE s.${storage.id(slip)} = $1 AND s.${storage.company(slip)} = $2::uuid
      ORDER BY sl.${storage.column(line, `${slipLineEntityId.replace(':entity.', ':field.')}_line_number`)}`,
    [original, company, machines.back.returned],
  );
  const chosen = input.quantities;
  const scale = own.columns.find(
    (c) => c.canonicalFieldId === machines.back.lines!.quantityFieldId,
  )?.fieldContract.bounds.scale;
  if (typeof scale !== 'number' || !rows.length) return malformed();
  for (const lineId of chosen?.keys() ?? [])
    if (!rows.some((row) => row.id === lineId))
      return refuse(
        'A quantity names a line that is not on this slip. Open it again.',
      );
  const lines = rows.map((row) => ({
    ...row,
    out: stillOutOf({
      quantity: row.quantity,
      returned: row.returned,
      ...(row.returned_quantity !== null && {
        returnedQuantity: row.returned_quantity,
      }),
    }),
  }));
  if (lines.every((l) => l.out === '0'))
    return refuse('This slip has already been put back.');
  const followed = await itemFollowed(
    client,
    input.target,
    company,
    lines.map((row) => row.item),
  );
  const changed = lines.filter((row) => followed(row.item).since !== null);
  const moved = changed.length
    ? await linesMoved(
        client,
        company,
        { entityId: slip.entityId, recordId: original },
        changed.map((row) => row.id),
      )
    : new Map<string, never>();
  /** The company began or ended to follow it since it left. */
  const across = (row: (typeof lines)[number]) =>
    moved.has(row.id) &&
    recordedBefore(moved.get(row.id)!.at, followed(row.item).since);
  const comesAs = (row: (typeof lines)[number], given: string | null) => {
    const { mode, since } = followed(row.item);
    if (mode === 'none')
      return given === null
        ? {}
        : refuse(
            `Line ${row.number}: its item is not followed by number any more, so it comes back without one. Leave the number empty.`,
          );
    if (
      mode === 'unit' &&
      given !== null &&
      canonicalStockTrackingNumber(given) ===
        canonicalStockTrackingNumber(BATCH_NOT_KNOWN)
    )
      return refuse(
        `Line ${row.number}: “${BATCH_NOT_KNOWN}” is for batches. Give the number of the piece that comes back.`,
      );
    if (given !== null && since !== null)
      return {
        comesAs: { number: given, since, lineEntityId: slipLineEntityId },
      };
    return refuse(
      mode === 'unit'
        ? `Line ${row.number} went out before its item was followed by serial number. Give the number of the piece that comes back.`
        : `Line ${row.number} went out before its item was followed by batch. Give the batch it comes in as, or “${BATCH_NOT_KNOWN}”.`,
    );
  };
  const back = lines.flatMap((row) => {
    const { id, number, unit, out } = row;
    if (!chosen)
      return out === '0'
        ? []
        : [
            {
              id,
              number,
              unit,
              quantity: out,
              ...(across(row) && comesAs(row, null)),
            },
          ];
    // LOT-SERIAL-2: a slip's line has one number, so one part of it comes back.
    const [part, second] = chosen.get(id) ?? [];
    if (second)
      return refuse(`Line ${number} is named twice. Give it one quantity.`);
    if (part === undefined || /^0+(?:\.0+)?$/u.test(part.quantity)) return [];
    const typed = part.quantity;
    const other = across(row);
    if (
      !other &&
      part.trackingNumber !== null &&
      (row.tracking_number === null ||
        canonicalStockTrackingNumber(part.trackingNumber) !==
          canonicalStockTrackingNumber(row.tracking_number))
    )
      return refuse(
        `Line ${number} took ${row.tracking_number ?? 'no numbered stock'}, not ${part.trackingNumber}.`,
      );
    const checked = chosenSlipQuantity(typed, {
      owed: out,
      limit: null,
      scale,
      back: true,
    });
    if ('problem' in checked)
      return refuse(`Line ${number}: ${checked.problem}`);
    const named = other ? comesAs(row, part.trackingNumber) : {};
    const serial = other ? part.trackingNumber : row.tracking_number;
    if (
      serial !== null &&
      followed(row.item).mode === 'unit' &&
      checked.quantity !== '1'
    )
      return refuse(
        `Line ${number}: serial ${serial} is one piece. Enter 1 to put it back, or leave it empty.`,
      );
    return [{ id, number, unit, quantity: checked.quantity, ...named }];
  });
  return back.length
    ? back
    : refuse('Enter a quantity for at least one line that comes back.');
}

// A full return has no editable lines. Its only source is a confirmed
// issue. Recheck the source and its host under the same host lock as Take.
// Confirmation later mirrors the original movements and their frozen cost.
async function draftPutBack(
  client: PoolClient,
  input: DraftInput,
  original: string,
): Promise<Drafted> {
  const { storage, binding, machines, company, hostId } = input;
  const host = storage.entity(binding.host.entity);
  const slip = storage.entity(machines.slip.entityId);
  const back = storage.entity(machines.back.entityId);
  // APPROVAL-COMPOSES-1 (review fix): Put back returns stock, so it waits
  // for the same steps as Take; the state is read under the same lock.
  const takeIn = binding.host.takeIn;
  const held = await client.query<{ state: string | null }>(
    `SELECT ${takeIn ? `${storage.column(host, takeIn.field)}::text` : 'NULL::text'} AS state
       FROM ${storage.table(host)}
     WHERE ${storage.id(host)}=$1 AND ${storage.company(host)}=$2::uuid
       AND ${storage.archived(host)} IS NULL FOR UPDATE`,
    [hostId, company],
  );
  if (held.rowCount !== 1) return refuse('Unavailable');
  if (takeIn && !takeIn.states.includes(String(held.rows[0]!.state)))
    return refuse(lineStockStepRefusal(input.view, binding, 'put back'));
  const source = await client.query<{ name: string }>(
    `SELECT ${storage.column(slip, machines.slip.nameFieldId)}::text AS name
       FROM ${storage.table(slip)}
      WHERE ${storage.id(slip)}=$1 AND ${storage.company(slip)}=$2::uuid
        AND ${storage.relation(slip, binding.slip.host)}=$3
        AND ${storage.column(slip, machines.slip.stateFieldId)}=$4
        AND ${storage.archived(slip)} IS NULL FOR UPDATE`,
    [original, company, hostId, machines.slip.taken],
  );
  if (source.rowCount !== 1) return refuse('Unavailable');
  // Put back only declares Draft -> Ready. A waiting document, even one
  // from another day, must first be confirmed or explicitly discarded.
  const waiting = await waitingSlipNames(
    client,
    storage,
    machines,
    binding,
    hostId,
    company,
  );
  if (waiting.length > 0)
    return refuse('A stock slip is waiting. Confirm or discard it first.');
  const posted = await client.query(
    `SELECT 1 FROM ${storage.table(back)}
      WHERE ${storage.relation(back, machines.back.slipRelationId)}=$1
        AND ${storage.company(back)}=$2::uuid
        AND ${storage.column(back, machines.back.stateFieldId)}=$3`,
    [original, company, machines.back.returned],
  );
  const own = machines.back.lines;
  if (!own) {
    if (posted.rowCount !== 0)
      return refuse('This slip has already been put back.');
  }
  const parts = own ? await returnedLines(client, input, original) : [];
  if (own && machines.back.sendAgain && input.back?.sendAgain === undefined)
    return refuse(SEND_AGAIN_UNANSWERED);
  const { sendAgain, placeRelationId } = machines.back;
  const place = input.back?.place;
  if (place !== undefined) {
    const target = input.target.relations.find(
      (r) => r.relationId === placeRelationId,
    )?.targetEntityId;
    const entity = input.target.entities.find((e) => e.entityId === target);
    if (!entity) return refuse('These goods go back where they came from.');
    try {
      await requireHeldBackPlace(client, input, company, entity, place);
    } catch (error) {
      if (!(error instanceof InventoryPostingError)) throw error;
      // The refusal stands behind its code: a person reads the words alone.
      return refuse(postingWords(error));
    }
  }
  // Columns only a design with part returns has, with the person's answers.
  const answers: readonly (readonly [string, string])[] = [
    ...(sendAgain && input.back
      ? [
          [
            storage.column(back, sendAgain.field),
            input.back.sendAgain ? sendAgain.yes : sendAgain.no,
          ] as const,
        ]
      : []),
  ];
  const slipId = randomUUID();
  const slipName = source.rows[0]!.name;
  // RETURN-PART-2: a slip may have several returns; each says which it is.
  const returnName = own
    ? `${slipName} return ${
        (
          await client.query<{ n: string }>(
            `SELECT (count(*) + 1)::text AS n FROM ${storage.table(back)}
              WHERE ${storage.relation(back, machines.back.slipRelationId)}=$1
                AND ${storage.company(back)}=$2::uuid`,
            [original, company],
          )
        ).rows[0]!.n
      }`
    : slipName;
  const prefix = back.entityId.replace(':entity.', ':field.');
  const backCells = absentOn(input, back).cells([
    [storage.column(back, prefix + '_name'), returnName],
    [storage.column(back, prefix + '_returned_at'), input.now],
    [storage.relation(back, binding.return.host), hostId],
    [storage.relation(back, machines.back.slipRelationId), original],
    [storage.column(back, machines.back.stateFieldId), machines.back.draft],
    ...answers,
  ]);
  const backSql = cellsSql(backCells, 4);
  await client.query(
    `INSERT INTO ${storage.table(back)}
      (tenant_id, environment_id, ${storage.company(back)}, ${storage.id(back)},
       ${storage.revision(back)}, ${storage.archived(back)}${backSql.columns})
      VALUES ($1, $2, $3, $4, 1, NULL${backSql.values})`,
    [
      input.tenantId,
      input.environmentId,
      company,
      slipId,
      ...backCells.map(([, value]) => value),
    ],
  );
  await recordCreations(client, back, company, [slipId]);
  if (own) {
    const line = storage.entity(own.entityId);
    const field = (suffix: string) =>
      storage.column(
        line,
        `${own.entityId.replace(':entity.', ':field.')}_${suffix}`,
      );
    const made: string[] = [];
    const ownAbsent = absentOn(input, line);
    // One row per slip line; anything a row must also state goes in here.
    for (const [index, part] of parts.entries()) {
      const lineId = randomUUID();
      made.push(lineId);
      const cells = ownAbsent.cells<string | null>([
        [storage.relation(line, own.relationId), slipId],
        [field('line_number'), String(index + 1)],
        [storage.column(line, own.quantityFieldId), part.quantity],
        [field('unit'), part.unit],
        [storage.relation(line, own.originalLineId), part.id],
        ...(place !== undefined
          ? [[storage.relation(line, placeRelationId!), place] as const]
          : []),
      ]);
      const sql = cellsSql(cells, 4);
      await client.query(
        `INSERT INTO ${storage.table(line)}
           (tenant_id, environment_id, ${storage.company(line)}, ${storage.id(line)},
            ${storage.revision(line)}, ${storage.archived(line)}${sql.columns})
         VALUES ($1, $2, $3, $4, 1, NULL${sql.values})`,
        [
          input.tenantId,
          input.environmentId,
          company,
          lineId,
          ...cells.map(([, value]) => value),
        ],
      );
      if (part.comesAs !== undefined)
        await client.query(
          'SELECT north_star_internal.stock_back_number_set($1,$2,$3,$4,$5,$6,$7)',
          [
            company,
            back.entityId,
            slipId,
            part.comesAs.lineEntityId,
            part.id,
            part.comesAs.number,
            part.comesAs.since,
          ],
        );
    }
    await recordCreations(client, line, company, made);
  }
  const ready = await moveState(
    client,
    input.view,
    input.writer,
    storage,
    company,
    slipId,
    {
      entity: back,
      stateFieldId: machines.back.stateFieldId,
      from: machines.back.draft,
      to: machines.back.ready,
    },
  );
  if (!ready) return malformed();
  // APPROVAL-COMPOSES-1 (ruling b): the person is told, before confirming,
  // that what comes back is held for this record again.
  const holdNotice =
    (input.back === undefined ||
      (input.back.sendAgain && place === undefined)) &&
    (await lineStockRecordHolds(
      client,
      input.target,
      input.view.projections.operation.payload,
      binding,
      company,
      hostId,
    ))
      ? `When ${slipName} is put back, the ${binding.noun} that come back are held for this record again while it still needs them.`
      : undefined;
  return {
    slipId,
    slipName: returnName,
    discarded: [],
    ...(holdNotice !== undefined && { holdNotice }),
  };
}

function draftExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const target = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const storage = new LineStockStorage(target);
  const sourceIdOf = (
    input: unknown,
    take: boolean,
    parts: boolean,
  ): string => {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).some(
        (key) =>
          key !== 'recordId' &&
          key !== LINE_STOCK_DELIVERED_WITH &&
          !(take
            ? key === LINE_STOCK_QUANTITIES
            : parts && LINE_STOCK_PUT_BACK_KEYS.includes(key)),
      ) ||
      typeof (input as { recordId?: unknown }).recordId !== 'string'
    )
      return refuse('Take from stock needs the record and nothing else.');
    return (input as { recordId: string }).recordId;
  };
  // TAKE-QUANTITY-1: an empty list never means "everything".
  const quantitiesOf = (
    input: unknown,
  ): ReadonlyMap<string, readonly TakenPart[]> | undefined => {
    if (!Object.hasOwn(input as object, LINE_STOCK_QUANTITIES))
      return undefined;
    const list = (input as Record<string, unknown>)[LINE_STOCK_QUANTITIES];
    if (!Array.isArray(list) || list.length === 0)
      return refuse('Enter a quantity for at least one line.');
    const quantities = new Map<string, TakenPart[]>();
    for (const entry of list as readonly unknown[]) {
      const { lineId, quantity, trackingNumber } = (entry ?? {}) as Record<
        string,
        unknown
      >;
      if (
        typeof lineId !== 'string' ||
        typeof quantity !== 'string' ||
        // LOT-SERIAL-2: and, for an item followed by number, its number.
        (trackingNumber !== undefined &&
          (typeof trackingNumber !== 'string' || !trackingNumber.trim())) ||
        Object.keys(entry as object).length !==
          (trackingNumber === undefined ? 2 : 3)
      )
        return refuse(
          'Each quantity needs its line and nothing else, except the lot or serial number of an item that has one.',
        );
      const earlier = quantities.get(lineId) ?? [];
      const number = trackingNumber ?? null;
      if (
        earlier.length &&
        (number === null || earlier[0]!.trackingNumber === null)
      )
        return refuse('A line can be named only once on a slip.');
      if (
        number !== null &&
        earlier.some(
          (part) =>
            canonicalStockTrackingNumber(part.trackingNumber!) ===
            canonicalStockTrackingNumber(number),
        )
      )
        return refuse(`Number ${number} is named twice for one line.`);
      quantities.set(lineId, [
        ...earlier,
        { quantity, trackingNumber: number },
      ]);
    }
    return quantities;
  };
  // RETURN-PART-2: "send them again?" is answered, never guessed.
  const answersOf = (input: unknown): NonNullable<DraftInput['back']> => {
    const given = input as Record<string, unknown>;
    const again = given[LINE_STOCK_SEND_AGAIN];
    const place = given[LINE_STOCK_RETURN_PLACE];
    if (again !== undefined && typeof again !== 'boolean')
      return refuse(SEND_AGAIN_UNANSWERED);
    if (place === undefined || place === null) return { sendAgain: again };
    return typeof place === 'string' && /^[0-9a-f-]{36}$/iu.test(place)
      ? { sendAgain: again, place: place.toLowerCase() }
      : refuse('Choose a listed place, or leave it empty.');
  };
  const partsOf = (catalog: unknown, take: string, binding: LineStockBinding) =>
    lineStockMachines(catalog, take, binding).back.lines !== undefined;
  return {
    capabilityId: LINE_STOCK_DRAFT_CAPABILITY,
    async prepareAuthorization(r) {
      const catalog = r.view.projections.operation.payload;
      const query = r.readBackDefinition;
      const { binding, take, originalGet } = resolveDraft(
        catalog,
        r.definition,
        query.sourceEntityId,
      );
      const hostId = sourceIdOf(
        r.input,
        !originalGet,
        partsOf(catalog, take, binding),
      );
      if (
        query.queryType !== 'get' ||
        query.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        return malformed();
      const host = storage.entity(
        originalGet
          ? lineStockMachines(catalog, take, binding).slip.entityId
          : binding.host.entity,
      );
      // A record ID may be reused in another company: never take the first
      // row. A served address pins the company; otherwise exactly one live
      // row may be one this person can prepare in.
      const pick = async (owners: string[]): Promise<string | undefined> => {
        if (r.recordCompanyId !== undefined)
          return owners.includes(r.recordCompanyId)
            ? r.recordCompanyId
            : undefined;
        const allowed: string[] = [];
        for (const owner of owners)
          if (await r.mayPrepareInCompany(owner)) allowed.push(owner);
        return allowed.length === 1 ? allowed[0] : undefined;
      };
      // The company is the record's STORED company, never an input; a
      // replay reads the company its receipt recorded. The transaction only
      // reads and ends before any permission probe: the probe opens a
      // transaction of its own, and a Take never holds two pool connections.
      const found = await withRecordWrite(
        ctx.pool,
        r.context,
        async (client): Promise<{ replayed?: string; owners: string[] }> => {
          const receipt = await client.query<{ company: string }>(
            `SELECT i.metadata->'companyId'->>'value' AS company
               FROM platform.semantic_operation_receipts r
               JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
              WHERE (r.tenant_id, r.environment_id, r.action_id, r.idempotency_key, r.principal_id, r.input_digest)
                  = ($1, $2, $3, $4, $5, $6)`,
            [
              r.context.tenantId,
              r.context.environmentId,
              r.definition.operationId,
              r.idempotencyKey,
              r.context.principalId,
              r.inputDigest,
            ],
          );
          if (receipt.rows[0])
            return { replayed: receipt.rows[0].company, owners: [] };
          const stored = await withModuleRuntimeRole(client, () =>
            client.query<{ company: string }>(
              `SELECT ${storage.company(host)}::text AS company
                 FROM ${storage.table(host)}
                WHERE ${storage.id(host)} = $1 AND ${storage.archived(host)} IS NULL`,
              [hostId],
            ),
          );
          return { owners: stored.rows.map((row) => row.company) };
        },
      );
      const company = found.replayed ?? (await pick(found.owners));
      if (!company) return refuse('Unavailable');
      return {
        decisionInput: { legalEntityId: company },
        legalEntityReadScopeIds: [company],
        readBackArguments: {
          recordId: hostId,
          [query.legalEntityScope.operand.parameterId]: company,
        },
      };
    },
    async execute(r) {
      const catalog = r.view.projections.operation.payload;
      const { binding, take, originalGet } = resolveDraft(
        catalog,
        r.definition,
        r.readBackDefinition.sourceEntityId,
      );
      const machines = lineStockMachines(catalog, take, binding);
      const sourceId = sourceIdOf(
        r.input,
        !originalGet,
        machines.back.lines !== undefined,
      );
      const quantities = quantitiesOf(r.input);
      const deliveredWith = (r.input as Record<string, unknown>)[
        LINE_STOCK_DELIVERED_WITH
      ];
      if (
        deliveredWith !== undefined &&
        (quantities ||
          typeof deliveredWith !== 'string' ||
          !binding.host.orderedOn?.direct ||
          !recordWriterAttempt(ctx.pool, r.context)?.whole)
      )
        return refuse(ONLY_WITH_ITS_ARRIVAL);
      const answers =
        originalGet && machines.back.lines ? answersOf(r.input) : undefined;
      const company = r.authorization.legalEntityReadScopeIds[0];
      if (!company) return malformed();
      const requireRead = async (
        queryId: string,
        recordId: string,
        relation?: string,
      ) => {
        const scope = registeredSemanticQueryFromPinnedView(
          r.view,
          queryId,
        )?.legalEntityScope;
        try {
          const read = await ctx.queryGateway.invoke(r.view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              ...(relation && { relationTargets: [relation] }),
              recordId,
              // A place may belong to every company: its read names none.
              ...(scope && {
                [scope.operand.parameterId]:
                  scope.cardinality === 'exactlyOne' ? company : [company],
              }),
            },
          });
          const row = read.records.find(
            (row) => row.recordId === recordId && !row.archived,
          );
          if (!row) return refuse('Unavailable');
          return row;
        } catch (error) {
          if (error instanceof SemanticQueryPolicyDeniedError)
            return refuse('Unavailable');
          throw error;
        }
      };
      let hostId = sourceId;
      if (originalGet) {
        const original = await requireRead(
          originalGet,
          sourceId,
          binding.slip.host,
        );
        const owner = original.relationLabels?.[binding.slip.host]?.recordId;
        if (!owner || original.entityId !== machines.slip.entityId)
          return refuse('Unavailable');
        hostId = owner;
      }
      await requireRead(
        binding.host.entity.replace(':entity.', ':query.') + '_get',
        hostId,
      );
      if (answers?.place) {
        // The person picks only a place they may read.
        const target = storage.relationTarget(machines.back.placeRelationId);
        if (!target) return refuse('These goods go back where they came from.');
        await requireRead(
          target.replace(':entity.', ':query.') + '_get',
          answers.place,
        );
      }
      const now = ctx.currentInstant();
      let drafted: Drafted | undefined;
      const trust = await new PostgresTrustService(
        ctx.pool,
      ).executeIdempotentAcceptedMutation(
        r.context,
        await ctx.actorIssuer.issue(r.context),
        {
          actionId: r.definition.operationId,
          idempotencyKey: r.idempotencyKey,
          inputDigest: r.inputDigest,
          releaseContentHash: r.view.release.contentHash,
          releaseId: r.view.release.releaseId,
          pointerId: r.view.pointer.pointerId,
          fence: r.view.pointer.fence,
        },
        async (client) => {
          if (
            !(await holdBusinessWriteFence(client, {
              ...r.view.pointer,
              releaseId: r.view.release.releaseId,
            }))
          )
            return malformed();
          // Locking the host serializes drafts, but only a fresh statement
          // snapshot sees the waiting slip inserted by the previous holder.
          await requireLineStockIsolation(client);
          const today = await businessDay(client, r.context.tenantId, now);
          const input: DraftInput = {
            view: r.view,
            writer: r.definition,
            storage,
            target,
            binding,
            machines,
            company,
            hostId,
            now,
            today,
            tenantId: r.context.tenantId,
            environmentId: r.context.environmentId,
            ...(quantities && { quantities }),
            ...(answers && { back: answers }),
          };
          drafted = await withModuleRuntimeRole(client, async () => {
            if (originalGet) {
              // The goods come off the slip at the moment they go back.
              const sent =
                typeof deliveredWith === 'string'
                  ? await sentBackAt(
                      client,
                      target,
                      catalog,
                      take,
                      deliveredWith,
                      company,
                    )
                  : now;
              return sent
                ? draftPutBack(client, { ...input, now: sent }, sourceId)
                : refuse(ONLY_WITH_ITS_ARRIVAL);
            }
            if (typeof deliveredWith !== 'string')
              return draftTake(client, input);
            const delivery = await readDelivery(
              client,
              target,
              catalog,
              binding.host.orderedOn!.direct!.receive,
              deliveredWith,
              company,
            );
            const at =
              delivery?.hostId === hostId
                ? await receivedNow(
                    client,
                    target,
                    delivery.bound,
                    deliveredWith,
                    company,
                  )
                : null;
            if (!delivery || !at) return refuse(ONLY_WITH_ITS_ARRIVAL);
            return draftTake(client, {
              ...input,
              // The goods leave at the moment they came.
              now: at,
              delivered: delivery.lines,
            });
          });
          const metadata = {
            companyId: { classification: 'INTERNAL' as const, value: company },
            slipId: {
              classification: 'INTERNAL' as const,
              value: drafted.slipId,
            },
          };
          return {
            mutationResult: {
              recordId: hostId,
              slipId: drafted.slipId,
              slipName: drafted.slipName,
              discarded: drafted.discarded,
              ...(drafted.holdNotice !== undefined && {
                holdNotice: drafted.holdNotice,
              }),
              ...(drafted.notes && storedPressNotes(drafted.notes)),
            },
            command: {
              actionId: r.definition.operationId,
              causationId: null,
              channel: r.channel,
              correlationId: randomUUID(),
              invocationId: randomUUID(),
              metadata,
              releaseContentHash: r.view.release.contentHash,
              releaseId: r.view.release.releaseId,
              policy: {
                decision: 'ALLOW' as const,
                evaluatorVersion: r.policyEvaluatorVersion,
                policyVersion: r.policyVersion,
                relevantInputs: metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
              },
              change: {
                changeDocumentId: randomUUID(),
                recordId: drafted.slipId,
                recordType: originalGet
                  ? machines.back.entityId
                  : machines.slip.entityId,
                revision: 2,
                changes: [
                  {
                    classification: 'INTERNAL' as const,
                    fieldId: auditFieldId(
                      originalGet ? 'line_stock_return' : 'line_stock_slip',
                    ),
                    oldState: { state: 'ABSENT' as const },
                    newState: {
                      state: 'VALUE' as const,
                      value: drafted.slipName,
                    },
                  },
                ],
              },
              event: {
                eventId: randomUUID(),
                eventSchemaVersion: 'northstar.line-stock-slip-event/v1',
                eventType: `${LINE_STOCK_DRAFT_CAPABILITY.split(':')[0]!}:event.${originalGet ? 'line_stock_return_drafted' : 'line_stock_slip_drafted'}`,
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey:
                  r.definition.operationId +
                  ':' +
                  r.context.principalId +
                  ':' +
                  r.idempotencyKey,
              },
            },
          };
        },
      );
      // A replay returns the slip its receipt recorded.
      const slipId =
        drafted?.slipId ??
        (trust.mutationResult as { slipId?: string } | undefined)?.slipId;
      let readBack = null;
      if (slipId) {
        const slipGet = r.readBackDefinition;
        try {
          const current = await ctx.queryGateway.invoke(r.view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: slipGet.queryId,
            arguments: {
              recordId: slipId,
              [slipGet.legalEntityScope!.operand.parameterId]: company,
            },
          });
          readBack =
            current.records.find((row) => row.recordId === slipId) ?? null;
        } catch (error) {
          if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
        }
      }
      return {
        kind: 'semanticOperationResult',
        schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
        operationId: r.definition.operationId,
        outcome: 'succeeded',
        readBack,
        // CUSTOM-RESERVATION-SOURCE-1: a stale slip was discarded while the
        // record holds stock; the person is told the hold stays (a replay
        // says it again from its receipt).
        ...(() => {
          // The person who pressed reads the sentences themselves.
          const said = drafted
            ? {
                holdNotice: drafted.holdNotice,
                notes: drafted.notes?.map(({ text }) => text),
              }
            : (trust.mutationResult as
                | {
                    readonly holdNotice?: string;
                    readonly notes?: readonly string[];
                  }
                | undefined);
          const { holdNotice, notes } = said ?? {};
          return holdNotice === undefined && !notes?.length
            ? {}
            : {
                capabilityResult: {
                  ...(holdNotice !== undefined && { holdNotice }),
                  ...(notes?.length && { notes }),
                },
              };
        })(),
        trust: {
          changeDocumentId: trust.changeDocumentId,
          domainEventId: trust.domainEventId,
          invocationId: trust.invocationId,
          outboxId: trust.outboxId,
        },
        unsupportedReason: null,
      };
    },
  };
}

/** Registered at product assembly (apps/api), never by import. */
export const LINE_STOCK_DRAFT_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: LINE_STOCK_DRAFT_CAPABILITY,
    verificationRefusal: {
      code: LINE_STOCK_DRAFT_REFUSED,
      reason: 'This action is not set up for these lines.',
    },
    create: draftExecutor,
  });
