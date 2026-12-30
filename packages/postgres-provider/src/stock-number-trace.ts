import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';

import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { documentStockCompanionId } from './inventory-posting-service.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { mayReadMovements, moduleRead } from './stock-numbers-read.js';

/**
 * LOT-SERIAL-2 part C: "Where did this number go". Every movement of one lot
 * or serial number, oldest first, with the document that moved it, what that
 * document is for, and the supplier or customer it names.
 *
 * The reader's own rights decide twice. A company whose stock movements they
 * may not read contributes nothing but its name. Every record named beside a
 * movement is read through that record's own get, so one they may not open is
 * "a record you cannot open", never an ID and never a name.
 */
type Entity = StorageTargetPayloadV1['entities'][number];

export interface TracedRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
  /** Whether the reader may open it, so the page may link to it. */
  readonly open: boolean;
}

export interface TracedMovement {
  /** The business day it counts on. */
  readonly day: string;
  readonly what: string;
  /** Signed: above zero it came in at the place, below it left. */
  readonly quantity: string;
  readonly place: string;
  readonly document: TracedRecord | null;
  /** The order, job or other record the document belongs to. */
  readonly about: TracedRecord | null;
  readonly party: TracedRecord | null;
}

export interface TracedNumber {
  readonly company: string;
  readonly item: TracedRecord;
  readonly number: string;
  readonly movements: readonly TracedMovement[];
  readonly onHand: readonly {
    readonly place: string;
    readonly quantity: string;
  }[];
}

export interface StockNumberTrace {
  readonly found: readonly TracedNumber[];
  /** Companies whose stock movements the reader may not see. */
  readonly withheld: readonly string[];
  /** More movements exist than one page reads; the oldest are shown. */
  readonly more: boolean;
}

/** One page reads this many movements of a number in one company. */
export const TRACE_LIMIT = 500;

/** The document that a person writes stock with by hand. */
const BY_HAND = 'inventory_transaction';
const DOCUMENTS: Readonly<Record<string, string>> = {
  goodsReceipt: 'goods_receipt',
  shipment: 'shipment',
  stockCount: 'stock_count',
};

/** What happened, in the words of the person who did it. */
export function whatHappened(
  role: string,
  delta: string,
  source: string,
): string {
  const out = delta.startsWith('-');
  const kind = role.split('_').slice(-1)[0]!;
  if (role.endsWith('supplier_return')) return 'Sent back to the supplier';
  if (kind === 'receipt')
    return out ? 'Receipt corrected' : 'Received from the supplier';
  if (kind === 'shipment') return out ? 'Shipped' : 'Shipment came back';
  if (kind === 'transfer') return out ? 'Moved out' : 'Moved in';
  if (kind === 'count') return 'Counted';
  if (kind === 'issue') return 'Taken from stock';
  if (kind === 'return') return 'Put back in stock';
  if (kind === 'receive') return 'Received into stock';
  if (kind === 'correction')
    return source === 'stockCount' ? 'Count corrected' : 'Corrected';
  if (source === 'documentStock')
    return out ? 'Moved to the product it was merged into' : 'Merged in';
  return out ? 'Taken out by an adjustment' : 'Added by an adjustment';
}

interface Row {
  readonly id: string;
  readonly item: string;
  readonly location: string;
  readonly quantity: string;
  readonly day: string;
  readonly recorded: Date;
  readonly role: string;
  readonly source_type: string;
  readonly source_id: string;
}

interface Found {
  readonly entityId: string;
  readonly recordId: string;
}

/** What one stored document points at: what it is for, and its party. */
interface Links {
  readonly about: Found | null;
  readonly party: Found | null;
}

export function stockNumberTraceRead(
  pool: Pool,
  queries: SemanticQueryGateway,
) {
  return async (
    view: RequestRuntimeView,
    asked: {
      readonly number: string;
      readonly itemId: string | null;
      readonly companies: readonly string[];
    },
  ): Promise<StockNumberTrace> => {
    const number = canonicalStockTrackingNumber(asked.number);
    const storage = await storageOf(pool, view);
    const movement = storage.entities.find((e) => e.factStorage);
    const column = movement?.columns.find((c) =>
      c.canonicalFieldId?.endsWith(':field.inventory_movement_tracking_number'),
    )?.physicalName;
    const found: TracedNumber[] = [];
    const withheld: string[] = [];
    let more = false;
    if (!movement || !column || !number) return { found, withheld, more };
    for (const company of asked.companies) {
      if (!(await mayReadMovements(queries, view, storage, company))) {
        withheld.push(company);
        continue;
      }
      const read = await moduleRead(pool, view, async (client) => {
        const rows = await movementsOf(client, movement, column, {
          company,
          number,
          itemId: asked.itemId,
        });
        const documents = await documentsOf(
          client,
          trustedContextForRequestRuntimeView(view),
          storage,
          rows,
        );
        const links = new Map<string, Links>();
        for (const document of new Map(
          [...documents.values()].map((d) => [key(d), d]),
        ).values())
          links.set(
            key(document),
            await linksOf(client, storage, document, company),
          );
        return { rows, documents, links };
      });
      if (read.rows.length > TRACE_LIMIT) more = true;
      const rows = read.rows.slice(0, TRACE_LIMIT);
      const name = labeller(queries, view, company);
      const ns = movement.entityId.split(':')[0]!;
      for (const itemId of new Set(rows.map((r) => r.item))) {
        const mine = rows.filter((r) => r.item === itemId);
        const movements: TracedMovement[] = [];
        const held = new Map<string, { place: string; quantity: bigint }>();
        for (const row of mine) {
          const document = read.documents.get(row.id) ?? null;
          const link = document && read.links.get(key(document));
          const place = (
            await name({
              entityId: `${ns}:entity.location`,
              recordId: row.location,
            })
          ).label;
          // By the place itself: two places a reader may not open share words.
          held.set(row.location, {
            place,
            quantity:
              (held.get(row.location)?.quantity ?? 0n) + scaled(row.quantity),
          });
          movements.push({
            day: row.day,
            what: whatHappened(row.role, row.quantity, row.source_type),
            quantity: row.quantity,
            place,
            document: document && (await name(document)),
            about: link?.about ? await name(link.about) : null,
            party: link?.party ? await name(link.party) : null,
          });
        }
        found.push({
          company,
          item: await name({
            entityId: `${ns}:entity.item`,
            recordId: itemId,
          }),
          number,
          movements,
          onHand: [...held.values()]
            .filter(({ quantity }) => quantity !== 0n)
            .map(({ place, quantity }) => ({
              place,
              quantity: text(quantity),
            })),
        });
      }
    }
    return { found, withheld, more };
  };
}

const key = (record: Found) => `${record.entityId}|${record.recordId}`;

function labeller(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  company: string,
) {
  const read = new Map<string, Promise<TracedRecord>>();
  return (record: Found): Promise<TracedRecord> => {
    const known = read.get(key(record));
    if (known) return known;
    const label = readRecordLabels(
      queries,
      view,
      record.entityId,
      [record.recordId],
      company,
      true,
    ).then((labels) => {
      const text = labels.get(record.recordId) ?? UNOPENABLE_RECORD;
      return { ...record, label: text, open: text !== UNOPENABLE_RECORD };
    });
    read.set(key(record), label);
    return label;
  };
}

async function movementsOf(
  client: PoolClient,
  movement: Entity,
  column: string,
  where: {
    readonly company: string;
    readonly number: string;
    readonly itemId: string | null;
  },
): Promise<readonly Row[]> {
  const m = (name: string) =>
    q(fulfillmentColumn(movement, `inventory_movement_${name}`));
  const { rows } = await client.query<Row>(
    `SELECT record_id::text AS id, ${m('item_id')}::text AS item, ${m('location_id')}::text AS location,
            trim_scale(${m('quantity_delta')})::text AS quantity,
            north_star_internal.inventory_business_period(tenant_id, ${m('effective_at')})::text AS day,
            ${m('recorded_at')} AS recorded, ${m('posting_role')}::text AS role,
            ${m('source_type')}::text AS source_type, ${m('source_id')}::text AS source_id
       FROM ${fulfillmentTable(movement)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(movement.legalEntity!.column)} = $1::uuid
        AND ${q(column)} = $2
        AND ($3::text IS NULL OR ${m('item_id')}::text = $3)
        AND archived_at IS NULL
      ORDER BY ${m('effective_at')}, ${m('recorded_at')}, ${m('quantity_delta')}, record_id
      LIMIT ${String(TRACE_LIMIT + 1)}`,
    [where.company, where.number, where.itemId],
  );
  return rows;
}

/** The record a person knows each movement by. */
export async function documentsOf(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  storage: StorageTargetPayloadV1,
  rows: readonly Pick<Row, 'id' | 'recorded' | 'source_type' | 'source_id'>[],
): Promise<ReadonlyMap<string, Found>> {
  const documents = new Map<string, Found>();
  const ns = storage.entities[0]!.entityId.split(':')[0]!;
  const built = rows.filter((row) => row.source_type === 'documentStock');
  for (const row of rows)
    if (row.source_type !== 'documentStock')
      documents.set(row.id, {
        entityId: `${ns}:entity.${DOCUMENTS[row.source_type] ?? BY_HAND}`,
        recordId: row.source_id,
      });
  const engines = new Map(
    (storage.documentStock?.operations ?? []).map(({ block }) => [
      block.header.entity,
      block.engine,
    ]),
  );
  const headers = [...engines.keys()];
  // COUNT-ORDER-2: a posting that states no transaction has the one that the
  // engine derives from its record.
  const transactionOf = (entity: string, record: string) =>
    documentStockCompanionId(
      { block: { engine: engines.get(entity)! }, header: { entityId: entity } },
      `${ns}:entity.${BY_HAND}`,
      record,
    );
  if (!built.length || !headers.length) return documents;
  // An owner's document is named by the change its posting recorded, in the
  // same transaction and at the same instant as the movement.
  const { rows: posted } = await client.query<{
    transaction: string | null;
    entity: string;
    record: string;
  }>(
    `SELECT i.metadata#>>'{transactionId,value}' AS transaction, d.record_type AS entity, d.record_id::text AS record
       FROM platform.trust_business_change_documents d
       JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
      WHERE d.tenant_id = $3
        AND d.environment_id = $4
        AND d.record_type = ANY($1::text[]) AND d.recorded_at = ANY($2::timestamptz[])
`,
    [
      headers,
      [...new Set(built.map((row) => row.recorded.toISOString()))],
      scope.tenantId,
      scope.environmentId,
    ],
  );
  for (const row of built) {
    const source = posted.find(
      (p) =>
        (p.transaction ?? transactionOf(p.entity, p.record)) === row.source_id,
    );
    if (source)
      documents.set(row.id, {
        entityId: source.entity,
        recordId: source.record,
      });
  }
  return documents;
}

/** A document's own party, or that of the record it belongs to. */
async function linksOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  document: Found,
  company: string,
): Promise<Links> {
  const own = await targetsOf(client, storage, document, company);
  const about = own.about[0] ?? null;
  if (own.party || !about) return { about, party: own.party };
  return {
    about,
    party: (await targetsOf(client, storage, about, company)).party,
  };
}

/** The records one stored record names: a party, and what it belongs to. */
interface Targets {
  readonly party: Found | null;
  readonly about: readonly Found[];
}
const NOTHING: Targets = { party: null, about: [] };
const targetsOf = async (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  record: Found,
  company: string,
): Promise<Targets> =>
  (await targetsOfRecords(client, storage, [record], company)).get(
    `${record.entityId} ${record.recordId}`,
  ) ?? NOTHING;

/** The same for many, with one question for each type, by `type id`. */
export async function targetsOfRecords(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  records: readonly Found[],
  company: string,
): Promise<ReadonlyMap<string, Targets>> {
  const found = new Map<string, Targets>();
  for (const [entityId, of] of Map.groupBy(records, (one) => one.entityId)) {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity) continue;
    const ns = entity.entityId.split(':')[0]!;
    const party = `${ns}:entity.party`;
    // Item, place, company and a record of the same kind say nothing about whom
    // or what the document is for.
    const plain = new Set([
      ...['item', 'location', 'legal_entity', BY_HAND].map(
        (local) => `${ns}:entity.${local}`,
      ),
      entity.entityId,
    ]);
    const named = [
      ...storage.relations
        .filter(
          (r) =>
            r.sourceEntityId === entity.entityId &&
            !plain.has(r.targetEntityId),
        )
        .map((r) => ({
          column: r.relationColumn.physicalName,
          entityId: r.targetEntityId,
        })),
      // The supplied orders name their supplier or customer in a field.
      ...entity.columns
        .filter((c) =>
          /_(?:supplier|customer)_party_id$/u.test(c.canonicalFieldId ?? ''),
        )
        .map((c) => ({ column: c.physicalName, entityId: party })),
    ];
    if (!named.length) continue;
    const { rows } = await client.query<Record<string, string | null>>(
      `SELECT ${q(entity.recordIdentity.column)}::text AS id, ${named.map((n, index) => `${q(n.column)}::text AS "c${String(index)}"`).join(', ')}
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${q(entity.recordIdentity.column)} = ANY($1::uuid[])
          ${entity.legalEntity ? `AND ${q(entity.legalEntity.column)} = $2::uuid` : 'AND $2::text IS NOT NULL'}`,
      [of.map(({ recordId }) => recordId), company],
    );
    for (const row of rows) {
      const targets = named.flatMap((one, index) => {
        const recordId = row[`c${String(index)}`];
        return recordId ? [{ entityId: one.entityId, recordId }] : [];
      });
      found.set(`${entityId} ${row.id!}`, {
        party: targets.find((t) => t.entityId === party) ?? null,
        about: targets.filter((t) => t.entityId !== party),
      });
    }
  }
  return found;
}

function scaled(value: string): bigint {
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = value.replace('-', '').split('.');
  const units = BigInt(whole! + fraction.padEnd(18, '0'));
  return negative ? -units : units;
}
function text(value: bigint): string {
  const digits = (value < 0n ? -value : value).toString().padStart(19, '0');
  const fraction = digits.slice(-18).replace(/0+$/u, '');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -18)}${fraction ? `.${fraction}` : ''}`;
}
