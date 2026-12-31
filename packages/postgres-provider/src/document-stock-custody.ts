import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';
import { escapeIdentifier, type PoolClient } from 'pg';
import type { StockTransferBinding } from '../../canonical-model/src/document-posting-schema.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { unavailable } from './document-stock.js';
import { itemFollowed, recordedBefore } from './item-followed.js';

/**
 * UNIT-STOCK-1 (ruling K1, slice 1): a bookable unit that is also stock. The
 * booking's confirmed Hand over (`out`) moves one base unit of the unit's item
 * from its location to its "out" location; the confirmed Return (`back`) is a
 * fresh opposite transfer. This file resolves the compiled declaration and
 * reads what moves; the posting kernel writes it and calls the booking engine
 * in the same transaction (`postUnitTransfer`).
 *
 * UNIT-EXCHANGE-1: an exchange is a `back` of the unit that was out and an
 * `out` of the other one, both with one booking event (`postUnitExchange`).
 */
type Entity = StorageTargetPayloadV1['entities'][number];
const q = escapeIdentifier;
const table = (e: Entity) => 'north_star_module.' + q(e.physicalTableName);

export type CustodyPhase = 'out' | 'back';

export interface CustodyBinding {
  readonly block: StockTransferBinding;
  readonly operationId: string;
  readonly reads: readonly {
    permissionId: string | null;
    resourceId: string | null;
  }[];
  readonly header: Entity;
  readonly item: { readonly entity: Entity; readonly column: string };
  readonly baseUnit: string;
  readonly location: { readonly entity: Entity; readonly column: string };
  readonly outLocation: { readonly entity: Entity; readonly column: string };
  readonly storage: StorageTargetPayloadV1;
  /** LOT-SERIAL-2: the unit's own number. */
  readonly number: string | null;
  readonly movementNumber: string | null;
  readonly movement: Entity;
}

export interface CustodyLine {
  /** The unit's own record: the one source line of its transfer. */
  readonly id: string;
  readonly itemId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly fromLocationId: string;
  readonly toLocationId: string;
  /** LOT-SERIAL-2: the unit's own number, when its item is followed by one. */
  readonly trackingNumber?: string;
}

export interface CustodyImage {
  readonly revision: number;
  readonly line: CustodyLine;
  readonly digest: string;
}

export interface CustodySubject {
  readonly company: string;
  /** The unit (the booked resource record). */
  readonly unitId: string;
  readonly bookingId: string;
  readonly phase: CustodyPhase;
  /** The person's stated instant, or null for the confirmation moment. */
  readonly effectiveAt: string | null;
  /** UNIT-EXCHANGE-1: which way out of its booking this is: the revision the
   * booking had once an exchange took the unit out; null for its hand-over. */
  readonly leg: number | null;
  /** The two derived stock transactions of this leg of the booking. */
  readonly transactions: Readonly<Record<CustodyPhase, string>>;
  /** HIRE-CORRECT-1: it corrects what stands: one of the two transfers of
   * another time, or the way out again of a return that is taken back. It
   * repeats the unit, item and places of `repeats`, the standing way out. */
  readonly corrects?: 'time' | 'return';
  readonly repeats?: string;
}

/** The booking command the kernel applies on its own connection. */
export interface CustodyBookingCommand {
  readonly operationId: string;
  /** UNIT-EXCHANGE-1, HIRE-CORRECT-1: the role whose unit this command moves
   * otherwise than by its own Hand over and Return. */
  readonly moves?: string;
  readonly command: Readonly<Record<string, ImmutableJsonValue>>;
  readonly actor: Readonly<Record<string, unknown>>;
}

export interface CustodyBookingResult extends Readonly<
  Record<string, unknown>
> {
  readonly bookingId: string;
  readonly revision: number;
  readonly state: string;
  readonly deadline: string;
  readonly changeDocumentId: string;
  readonly domainEventId: string;
  readonly invocationId: string;
  readonly outboxId: string;
}

/** The booking engine refused inside the posting: both halves roll back. */
export class CustodyBookingRefused extends Error {
  override readonly name = 'CustodyBookingRefused';
  constructor(readonly reason: string) {
    super(reason);
  }
}

/** The unit moved, or its booking did, between the read and the locks. */
export class CustodyImageChanged extends Error {
  override readonly name = 'CustodyImageChanged';
}

export function custodyBinding(
  storage: StorageTargetPayloadV1,
  operationId: string,
): CustodyBinding {
  const declared = storage.documentStock?.operations.find(
    (o) => o.operationId === operationId,
  );
  if (
    !declared ||
    declared.block.effect !== 'transfer' ||
    declared.reads.some((r) => !r.permissionId || !r.resourceId)
  )
    return unavailable();
  const block = declared.block;
  const entity = (id: string) =>
    storage.entities.find((e) => e.entityId === id) ?? unavailable();
  const header = entity(block.header.entity);
  const link = (id: string) => {
    const relation = storage.relations.find(
      (r) => r.relationId === id && r.sourceEntityId === header.entityId,
    );
    return relation
      ? {
          entity: entity(relation.targetEntityId),
          column: relation.relationColumn.physicalName,
        }
      : unavailable();
  };
  const item = link(block.roles.item);
  const movement = storage.entities.filter((e) => e.factStorage);
  if (!header.legalEntity || movement.length !== 1) return unavailable();
  return {
    block,
    operationId,
    reads: declared.reads,
    header,
    item,
    baseUnit:
      item.entity.columns.find((c) =>
        c.canonicalFieldId?.endsWith(':field.item_base_unit'),
      )?.physicalName ?? unavailable(),
    location: link(block.roles.location),
    outLocation: link(block.roles.outLocation),
    storage,
    number:
      block.roles.trackingNumber === undefined
        ? null
        : (header.columns.find(
            (c) => c.canonicalFieldId === block.roles.trackingNumber,
          )?.physicalName ?? unavailable()),
    movement: movement[0]!,
    movementNumber:
      movement[0]!.columns.find((c) =>
        c.canonicalFieldId?.endsWith(
          ':field.inventory_movement_tracking_number',
        ),
      )?.physicalName ?? null,
  };
}

interface StoredTransfer {
  /** When its movements were recorded; absent of one that is not posted yet. */
  readonly recorded?: string;
  readonly revision: number;
  readonly line: CustodyLine;
}

/** One posted transfer, from the append-only movements themselves. */
async function storedTransfer(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: CustodyBinding,
  subject: CustodySubject,
  transactionId: string,
): Promise<StoredTransfer | null> {
  const c = b.movement.factStorage!.fieldColumns;
  const col = (name: string | undefined) => q(name ?? unavailable());
  const { rows } = await client.query<{
    item: string;
    location: string;
    unit: string;
    quantity: string;
    incoming: boolean;
    revision: string;
    number: string | null;
    recorded: string;
  }>(
    `SELECT m.${col(c.itemId)}::text AS item, m.${col(c.locationId)}::text AS location, m.${col(c.unitId)} AS unit,
            trim_scale(abs(m.${col(c.quantityDelta)}))::text AS quantity, m.${col(c.quantityDelta)}>0 AS incoming,
            m.${col(c.sourceRevision)}::text AS revision,
            to_char(m.${col(c.recordedAt)} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded,
            ${b.movementNumber ? `m.${q(b.movementNumber)}` : 'NULL::text'} AS number
       FROM ${table(b.movement)} m
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
        AND m.${col(c.sourceType)}='documentStock' AND m.${col(c.sourceId)}::text=$4
      ORDER BY incoming`,
    [ctx.tenantId, ctx.environmentId, subject.company, transactionId],
  );
  if (!rows.length) return null;
  const [out, into] = rows;
  if (
    rows.length !== 2 ||
    !out ||
    !into ||
    out.incoming ||
    !into.incoming ||
    out.number !== into.number
  )
    return unavailable();
  return {
    recorded: out.recorded,
    revision: Number(out.revision),
    line: {
      id: subject.unitId,
      itemId: out.item,
      unitId: out.unit,
      quantity: out.quantity,
      fromLocationId: out.location,
      toLocationId: into.location,
      ...(out.number !== null && { trackingNumber: out.number }),
    },
  };
}

/**
 * UNIT-EXCHANGE-1: the last of these legs that took a unit out of stock, from
 * the movements themselves, and whether it came back; undefined when none did. The caller lists the legs
 * up to the revision a request names, so a retry finds the same one.
 */
export async function lastStockedLeg(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: CustodyBinding,
  company: string,
  legs: readonly {
    readonly leg: number | null;
    readonly out: string;
    readonly back: string;
  }[],
): Promise<
  { readonly leg: number | null; readonly back: boolean } | undefined
> {
  const c = b.movement.factStorage!.fieldColumns;
  const col = (name: string | undefined) => q(name ?? unavailable());
  const { rows } = await client.query<{ out: string }>(
    `SELECT DISTINCT m.${col(c.sourceId)}::text AS out FROM ${table(b.movement)} m
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
        AND m.${col(c.sourceType)}='documentStock' AND m.${col(c.sourceId)}::text=ANY($4::text[])`,
    [
      ctx.tenantId,
      ctx.environmentId,
      company,
      legs.flatMap((l) => [l.out, l.back]),
    ],
  );
  const stocked = new Set(rows.map((r) => r.out));
  const last = legs.findLast((l) => stocked.has(l.out));
  return last && { leg: last.leg, back: stocked.has(last.back) };
}

/** The unit's own current declaration (its row is not locked here). */
async function currentUnit(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: CustodyBinding,
  subject: CustodySubject,
): Promise<StoredTransfer> {
  // A missing, archived or other company's target leaves a null: refused below.
  // An empty link is told apart from those, because the person can fill it in.
  const target = (
    alias: string,
    link: { readonly entity: Entity; readonly column: string },
  ) => `LEFT JOIN ${table(link.entity)} ${alias} ON (${alias}.tenant_id,${alias}.environment_id,${alias}.record_id)=
         (u.tenant_id,u.environment_id,u.${q(link.column)}) AND ${alias}.archived_at IS NULL
         ${link.entity.legalEntity ? `AND ${alias}.legal_entity_id=u.legal_entity_id` : ''}`;
  const { rows } = await client.query<{
    revision: string;
    item: string | null;
    unit: string | null;
    location: string | null;
    out: string | null;
    item_empty: boolean;
    location_empty: boolean;
    out_empty: boolean;
    number: string | null;
  }>(
    `SELECT u.revision::text, i.record_id::text AS item, i.${q(b.baseUnit)} AS unit,
            p.record_id::text AS location, o.record_id::text AS out,
            u.${q(b.item.column)} IS NULL AS item_empty, u.${q(b.location.column)} IS NULL AS location_empty,
            u.${q(b.outLocation.column)} IS NULL AS out_empty,
            ${b.number ? `u.${q(b.number)}` : 'NULL::text'} AS number
       FROM ${table(b.header)} u
       ${target('i', b.item)}
       ${target('p', b.location)}
       ${target('o', b.outLocation)}
      WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4) AND u.archived_at IS NULL`,
    [ctx.tenantId, ctx.environmentId, subject.company, subject.unitId],
  );
  const row = rows[0];
  // UNIT-LINK-LATER-1: never handed over without its stock, silently or not.
  if (row?.item_empty)
    throw new CustodyBookingRefused('booking.stockItemEmpty');
  if (row?.location_empty)
    throw new CustodyBookingRefused('booking.stockLocationEmpty');
  if (row?.out_empty)
    throw new CustodyBookingRefused('booking.stockOutLocationEmpty');
  if (!row?.item || !row.unit || !row.location || !row.out)
    return unavailable();
  if (row.location === row.out)
    throw new CustodyBookingRefused('booking.stockSameLocation');
  // MOVE-IN-BOOKS-1: moved by a transfer, and its place not put right yet. It
  // would leave from the old place, and take the piece of another unit there.
  const { rows: told } = await client.query<{ moved: boolean }>(
    'SELECT north_star_internal.unit_place_moved($1,$2,$3) AS moved',
    [b.block.roles.location, subject.company, subject.unitId],
  );
  if (told[0]!.moved)
    throw new CustodyBookingRefused('booking.stockMovedElsewhere');
  // LOT-SERIAL-2: the item is followed by number, so its unit leaves under its
  // own number. Never "not tracked" without a word, never typed a second time.
  const followed =
    (await itemFollowed(client, b.storage, subject.company, [row.item]))(
      row.item,
    ).mode !== 'none';
  if (followed && !b.number)
    throw new CustodyBookingRefused('booking.stockNumberNotLinked');
  if (followed && !row.number?.trim())
    throw new CustodyBookingRefused('booking.stockNumberEmpty');
  return {
    revision: Number(row.revision),
    line: {
      id: subject.unitId,
      itemId: row.item,
      unitId: row.unit,
      quantity: '1',
      fromLocationId: row.location,
      toLocationId: row.out,
      ...(followed && { trackingNumber: row.number! }),
    },
  };
}

/**
 * PARTS-2: a unit that left before the company began or ended to follow its
 * item, on its way back (or out once more). Its piece was given its number
 * where it is, so it moves under the number the unit's own record has now;
 * where the item is only counted now, under none.
 */
async function underItsNumberNow(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: CustodyBinding,
  subject: CustodySubject,
  stored: StoredTransfer,
): Promise<StoredTransfer> {
  const { line } = stored;
  const now = (
    await itemFollowed(client, b.storage, subject.company, [line.itemId])
  )(line.itemId);
  if (!recordedBefore(stored.recorded!, now.since)) return stored;
  const rest: { -readonly [K in keyof CustodyLine]: CustodyLine[K] } = {
    ...line,
  };
  delete rest.trackingNumber;
  if (now.mode === 'none') return { ...stored, line: rest };
  if (!b.number)
    throw new CustodyBookingRefused('booking.stockNumberNotLinked');
  const { rows } = await client.query<{ number: string | null }>(
    `SELECT u.${q(b.number)} AS number FROM ${table(b.header)} u
      WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4)`,
    [ctx.tenantId, ctx.environmentId, subject.company, subject.unitId],
  );
  const number = rows[0]?.number;
  if (!number?.trim())
    throw new CustodyBookingRefused('booking.stockNumberEmpty');
  return { ...stored, line: { ...rest, trackingNumber: number } };
}

async function requireStillKept(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: CustodyBinding,
  subject: CustodySubject,
  line: CustodyLine,
): Promise<void> {
  const { rows } = await client.query<{ kept: boolean }>(
    `SELECT u.${q(b.location.column)} IS NULL OR u.${q(b.location.column)}=$5 AS kept FROM ${table(b.header)} u
      WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4)`,
    [
      ctx.tenantId,
      ctx.environmentId,
      subject.company,
      subject.unitId,
      line.fromLocationId,
    ],
  );
  if (rows[0]?.kept === false)
    throw new CustodyBookingRefused('booking.stockKeptElsewhere');
}

/**
 * What this press moves, read under the module role. A phase that is already
 * posted reads back its own movements, so a retry signs the same bytes even
 * after the unit was edited. A Return reads the stored hand-over, never the
 * unit's current locations. Null: a Return of a unit whose hand-over moved no
 * stock (it left before its role was linked), so there is none to bring back;
 * and the way out of a unit that is own equipment.
 */
export async function readCustodyImage(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: CustodyBinding,
  subject: CustodySubject,
): Promise<CustodyImage | null> {
  // MADE-COST-1: own equipment is in no stock, so nothing leaves it.
  if (subject.phase === 'out' && subject.repeats === undefined) {
    const { rows } = await client.query<{ stands: boolean }>(
      'SELECT north_star_internal.own_equipment_stands($1,$2) AS stands',
      [b.header.entityId, subject.unitId],
    );
    if (rows[0]!.stands) return null;
  }
  let image = await storedTransfer(
    client,
    ctx,
    b,
    subject,
    subject.transactions[subject.phase],
  );
  if (!image && subject.phase === 'out') {
    image =
      subject.repeats === undefined
        ? await currentUnit(client, ctx, b, subject)
        : await storedTransfer(client, ctx, b, subject, subject.repeats);
    if (image && subject.repeats !== undefined)
      image = await underItsNumberNow(client, ctx, b, subject, image);
    // MOVE-IN-BOOKS-1: a return that is taken back sends the unit out from
    // where it left. Kept elsewhere since, its piece is not there any more.
    if (image && subject.corrects === 'return')
      await requireStillKept(client, ctx, b, subject, image.line);
  }
  if (!image) {
    const sent = await storedTransfer(
      client,
      ctx,
      b,
      subject,
      subject.repeats ?? subject.transactions.out,
    );
    if (!sent) return null;
    const { line } = await underItsNumberNow(client, ctx, b, subject, sent);
    image = {
      revision: sent.revision,
      line: {
        ...line,
        fromLocationId: line.toLocationId,
        toLocationId: line.fromLocationId,
      },
    };
  }
  return {
    revision: image.revision,
    line: image.line,
    digest: createHash('sha256')
      .update(
        canonicalize({
          bookingId: subject.bookingId,
          company: subject.company,
          effect: 'transfer',
          effectiveAt: subject.effectiveAt,
          line: { ...image.line },
          ...(subject.corrects && { corrects: subject.corrects }),
          ...(subject.leg !== null && { leg: subject.leg }),
          phase: subject.phase,
          revision: image.revision,
          unitEntity: b.header.entityId,
        }),
      )
      .digest('hex'),
  };
}
