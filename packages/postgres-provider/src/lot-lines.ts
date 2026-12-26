import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { RequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';

import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { moduleRead } from './stock-numbers-read.js';

/**
 * LOT-EXPIRY-1: the lines of a stock document that name a lot, supplied or an
 * owner's own: which item each is of, which lot, and under which document it
 * stands. The page that confirms an arrival asks for the day of these lots,
 * and a paper prints the day beside them.
 */
type Entity = StorageTargetPayloadV1['entities'][number];
export interface LotLines {
  readonly line: Entity;
  readonly numberFieldId: string;
  readonly number: string;
  readonly item: string;
  /** The line's link to its document. */
  readonly parent: string;
  readonly headerEntityId: string;
  /** SQL over the line `l`: whether it brings goods in. */
  readonly arrives: string;
}

const suffixed = (entity: Entity, suffix: string) =>
  entity.columns.find(({ canonicalFieldId }) =>
    canonicalFieldId?.endsWith(`:field.${suffix}`),
  );

/** The supplied documents, by the name of their lines. */
const SUPPLIED = {
  inventory_transaction_line: 'inventory_transaction',
  stock_count_line: 'stock_count',
  goods_receipt_line: 'goods_receipt',
  shipment_line: 'shipment',
} as const;

function suppliedLines(
  storage: StorageTargetPayloadV1,
  local: keyof typeof SUPPLIED,
): LotLines | null {
  const line = storage.entities.find(({ entityId }) =>
    entityId.endsWith(`:entity.${local}`),
  );
  const number = line && suffixed(line, `${local}_tracking_number`);
  const item = line && suffixed(line, `${local}_item_id`);
  const parent =
    line &&
    storage.relations.find(
      (one) =>
        one.sourceEntityId === line.entityId &&
        one.targetEntityId.endsWith(`:entity.${SUPPLIED[local]}`) &&
        one.relationColumn.origin !== 'field',
    );
  if (!line?.legalEntity || !number || !item || !parent) return null;
  const column = (name: string) => {
    const found = suffixed(line, `${local}_${name}`);
    return found ? `l.${q(found.physicalName)}` : 'NULL';
  };
  return {
    line,
    numberFieldId: number.canonicalFieldId!,
    number: number.physicalName,
    item: item.physicalName,
    parent: parent.relationColumn.physicalName,
    headerEntityId: parent.targetEntityId,
    arrives:
      local === 'inventory_transaction_line'
        ? `${column('to_location_id')} IS NOT NULL AND ${column('from_location_id')} IS NULL`
        : local === 'stock_count_line'
          ? `${column('variance_quantity')} > 0`
          : 'true',
  };
}

/** An owner's own stock document whose lines have a place for a number. */
function ownLines(
  storage: StorageTargetPayloadV1,
  operation: RegisteredOperationDefinition,
): LotLines | null {
  const block =
    'documentPosting' in operation ? operation.documentPosting : undefined;
  if (
    !block ||
    !('effect' in block) ||
    (block.effect !== 'receive' && block.effect !== 'issue') ||
    !('lines' in block)
  )
    return null;
  const roles = block.roles as Readonly<Record<string, string | undefined>>;
  const relation = (id: string | undefined) =>
    storage.relations.find(({ relationId }) => relationId === id);
  const parent = relation((block.lines as { relation: string }).relation);
  const item = relation(roles.item);
  const line = storage.entities.find(
    ({ entityId }) => entityId === parent?.sourceEntityId,
  );
  const number = line?.columns.find(
    ({ canonicalFieldId }) =>
      canonicalFieldId !== undefined &&
      canonicalFieldId === roles.trackingNumber,
  );
  return line?.legalEntity && parent && item && number
    ? {
        line,
        numberFieldId: number.canonicalFieldId!,
        number: number.physicalName,
        item: item.relationColumn.physicalName,
        parent: parent.relationColumn.physicalName,
        headerEntityId: parent.targetEntityId,
        arrives: block.effect === 'receive' ? 'true' : 'false',
      }
    : null;
}

/** Every kind of line of the release that names a lot. */
export function lotLines(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
): readonly LotLines[] {
  return [
    ...(Object.keys(SUPPLIED) as (keyof typeof SUPPLIED)[]).map((local) =>
      suppliedLines(storage, local),
    ),
    ...parsePinnedOperationCatalog(view.projections.operation.payload)
      .filter(({ lifecycle }) => lifecycle === 'active')
      .map((operation) => ownLines(storage, operation)),
  ].filter((one) => one !== null);
}

/** The document type an operation posts. */
export const postedEntity = (
  view: RequestRuntimeView,
  operationId: string,
): string | undefined => {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((one) => one.operationId === operationId);
  return (
    operation &&
    registeredSemanticQueryFromPinnedView(view, operation.readBackQueryId)
      ?.sourceEntityId
  );
};

export interface NamedLot {
  readonly itemId: string;
  readonly lot: string;
}

/** The lots a stored document brings in, each once, in the canonical form. */
export async function arrivingLots(
  client: PoolClient,
  lines: LotLines,
  company: string,
  recordId: string,
  itemIds: readonly string[],
): Promise<readonly NamedLot[]> {
  const { rows } = await client.query<{ item: string; lot: string }>(
    `SELECT DISTINCT l.${q(lines.item)}::text AS item, l.${q(lines.number)} AS lot
       FROM ${fulfillmentTable(lines.line)} l
      WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
        AND l.environment_id=north_star_internal.trusted_environment_id()
        AND l.${q(lines.line.legalEntity!.column)}=$1::uuid
        AND l.${q(lines.parent)}=$2::uuid AND l.archived_at IS NULL
        AND btrim(l.${q(lines.number)})<>'' AND l.${q(lines.item)}::text=ANY($3::text[])
        AND ${lines.arrives}`,
    [company, recordId, itemIds],
  );
  return rows.map(({ item, lot }) => ({
    itemId: item,
    lot: canonicalStockTrackingNumber(lot),
  }));
}

/**
 * The day of the lot each of these lines names, by line. Nothing where no
 * printed field is a lot's number, and nothing the company did not turn on.
 */
export async function lotDaysOfLines(
  pool: Pool,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string | null,
  entityId: string,
  fieldIds: readonly string[],
  lineIds: readonly string[],
): Promise<{
  readonly fieldId: string;
  readonly days: ReadonlyMap<string, string>;
} | null> {
  if (!company || !lineIds.length) return null;
  const lines = lotLines(view, storage).find(
    ({ line, numberFieldId }) =>
      line.entityId === entityId && fieldIds.includes(numberFieldId),
  );
  if (!lines) return null;
  const days = await moduleRead(pool, view, async (client) => {
    const { rows } = await client.query<{
      id: string;
      item: string;
      lot: string;
    }>(
      `SELECT l.${q(lines.line.recordIdentity.column)}::text AS id, l.${q(lines.item)}::text AS item, l.${q(lines.number)} AS lot
         FROM ${fulfillmentTable(lines.line)} l
        WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
          AND l.environment_id=north_star_internal.trusted_environment_id()
          AND l.${q(lines.line.legalEntity!.column)}=$1::uuid
          AND l.${q(lines.line.recordIdentity.column)}=ANY($2::uuid[])
          AND btrim(l.${q(lines.number)})<>'' AND l.${q(lines.item)} IS NOT NULL`,
      [company, lineIds],
    );
    if (!rows.length) return new Map<string, string>();
    const dated = await client.query<{
      item: string;
      lot: string;
      expires: string;
    }>(
      `SELECT item_id::text AS item,lot,expires_on::text AS expires
         FROM north_star_internal.stock_lot_dates_of($1::uuid,$2::uuid[],NULL)`,
      [company, [...new Set(rows.map(({ item }) => item))]],
    );
    const byLot = new Map(
      dated.rows.map((one) => [`${one.item}/${one.lot}`, one.expires]),
    );
    return new Map(
      rows.flatMap(({ id, item, lot }) => {
        const day = byLot.get(`${item}/${canonicalStockTrackingNumber(lot)}`);
        return day ? [[id, day] as const] : [];
      }),
    );
  });
  return days.size ? { fieldId: lines.numberFieldId, days } : null;
}
