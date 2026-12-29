/**
 * LOT-TRACE-1: what a page says of stock that is held, before anybody tries to
 * take it: in the review of a posting by hand, and where a unit is chosen for a
 * booking. Only for who may read the company's stock movements; the database
 * refuses a posting whatever was said.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { heldNumberKey, placesAround } from './held-stock.js';
import { mayReadMovements, moduleRead } from './stock-numbers-read.js';
import { goodsLie } from './stock-trace.js';

export interface GoodsAt {
  readonly itemId: string;
  readonly locationId: string;
  readonly number: string | null;
}
type Say = (at: GoodsAt) => string | null;

/** "on hold since 2026-12-29: “Cracked seals”", of goods at these places. */
async function wordsAt(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  places: readonly string[],
): Promise<Say> {
  const { rows } = await client.query<{
    item: string | null;
    lot: string | null;
    place: string | null;
    reason: string;
    day: string;
  }>(
    `SELECT item_id::text AS item,lot,place_id::text AS place,reason,
            north_star_internal.inventory_business_period(north_star_internal.trusted_tenant_id(),held_at)::text AS day
       FROM north_star_internal.stock_holds_of($1::uuid,false) ORDER BY held_at,hold_id`,
    [company],
  );
  if (!rows.length) return () => null;
  const first = new Map<string, string>();
  for (const { item, lot, place, reason, day } of rows) {
    const key = place ?? heldNumberKey(item!, lot!);
    if (!first.has(key)) first.set(key, `on hold since ${day}: “${reason}”`);
  }
  const around = rows.some(({ place }) => place)
    ? await placesAround(client, storage, places)
    : new Map<string, readonly string[]>();
  return ({ itemId, locationId, number }) => {
    const own =
      number === null ? null : first.get(heldNumberKey(itemId, number));
    if (own) return own;
    for (const place of around.get(locationId) ?? [locationId]) {
      const all = first.get(place);
      if (all) return `in a place that is ${all}`;
    }
    return null;
  };
}

export function heldWordsRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  return {
    /** Of each of these goods, why it cannot leave; null where it can. */
    async heldGoods(
      view: RequestRuntimeView,
      company: string,
      goods: readonly GoodsAt[],
    ): Promise<readonly (string | null)[]> {
      const storage = await storageOf(pool, view);
      if (
        !goods.length ||
        !(await mayReadMovements(queries, view, storage, company))
      )
        return goods.map(() => null);
      return moduleRead(pool, view, async (client) => {
        const say = await wordsAt(
          client,
          storage,
          company,
          goods.map(({ locationId }) => locationId),
        );
        return goods.map((one) =>
          say({
            ...one,
            number:
              one.number === null
                ? null
                : canonicalStockTrackingNumber(one.number),
          }),
        );
      });
    },
    /** The units of one type whose own goods are held, with the words. A unit
     * that is not kept as stock has none. */
    async heldUnits(
      view: RequestRuntimeView,
      company: string,
      entityId: string,
      unitIds: readonly string[],
    ): Promise<ReadonlyMap<string, string>> {
      const none = new Map<string, string>();
      const storage = await storageOf(pool, view);
      const block = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).flatMap((operation) =>
        operation.lifecycle === 'active' &&
        'documentPosting' in operation &&
        operation.documentPosting &&
        'effect' in operation.documentPosting &&
        operation.documentPosting.effect === 'transfer' &&
        operation.documentPosting.header.entity === entityId
          ? [operation.documentPosting]
          : [],
      )[0];
      const unit = storage.entities.find((e) => e.entityId === entityId);
      const item = storage.relations.find(
        ({ relationId }) => relationId === block?.roles.item,
      )?.relationColumn.physicalName;
      const number = unit?.columns.find(
        ({ canonicalFieldId }) =>
          canonicalFieldId === block?.roles.trackingNumber,
      )?.physicalName;
      const home = storage.relations.find(
        ({ relationId }) => relationId === block?.roles.location,
      )?.relationColumn.physicalName;
      if (
        !unit ||
        !item ||
        !home ||
        !unitIds.length ||
        !(await mayReadMovements(queries, view, storage, company))
      )
        return none;
      return moduleRead(pool, view, async (client) => {
        const { rows } = await client.query<{
          id: string;
          item: string | null;
          number: string | null;
          home: string | null;
        }>(
          `SELECT record_id::text AS id,${q(item)}::text AS item,${number ? `${q(number)}::text` : 'NULL::text'} AS number,${q(home)}::text AS home
             FROM ${fulfillmentTable(unit)}
            WHERE tenant_id=north_star_internal.trusted_tenant_id()
              AND environment_id=north_star_internal.trusted_environment_id()
              AND record_id=ANY($1::uuid[])`,
          [unitIds],
        );
        const units = rows.flatMap((row) =>
          row.item
            ? [
                {
                  id: row.id,
                  itemId: row.item,
                  home: row.home,
                  number: row.number
                    ? canonicalStockTrackingNumber(row.number)
                    : null,
                },
              ]
            : [],
        );
        const lies = await goodsLie(
          client,
          storage,
          company,
          units.flatMap(({ itemId, number }) =>
            number === null ? [] : [{ itemId, number }],
          ),
        );
        const at = new Map(
          lies.map((one) => [heldNumberKey(one.item, one.number), one.place]),
        );
        const placed = units.map((one) => ({
          ...one,
          locationId:
            (one.number !== null &&
              at.get(heldNumberKey(one.itemId, one.number))) ||
            one.home ||
            '',
        }));
        const say = await wordsAt(
          client,
          storage,
          company,
          placed.flatMap(({ locationId }) => locationId || []),
        );
        return new Map(
          placed.flatMap((one) => {
            const words = say(one);
            return words ? [[one.id, words] as const] : [];
          }),
        );
      });
    },
  };
}
