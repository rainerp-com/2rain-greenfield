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
  fulfillmentColumn,
  fulfillmentDecimal,
  fulfillmentQuantity,
  fulfillmentTable,
  holdOrderLineColumn,
  optionalColumn,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { heldNumberKey, placesAround, standingHolds } from './held-stock.js';
import { holdColumns } from './line-stock-hold.js';
import { mayReadWholeList, typeReadQuery } from './record-labels.js';
import { mayReadMovements, moduleRead } from './stock-numbers-read.js';
import { goodsLie } from './stock-trace.js';

export interface GoodsAt {
  readonly itemId: string;
  readonly locationId: string;
  readonly number: string | null;
}
/** What is reserved for a record and on hold: on a list, and on its page. */
export interface KeptHeld {
  readonly short: string;
  readonly long: string;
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
  queries: Pick<
    SemanticQueryGateway,
    'invoke' | 'previewEligibility' | 'previewOwnRecordsOnly'
  >,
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
    /** Of records of any type that stock is reserved for: how much of it is on
     * hold. The record reads as covered, and it is not. Only for who may read
     * reservations. */
    async heldFor(
      view: RequestRuntimeView,
      company: string,
      entityId: string,
      recordIds: readonly string[],
    ): Promise<ReadonlyMap<string, KeptHeld>> {
      const none = new Map<string, KeptHeld>();
      const storage = await storageOf(pool, view);
      const cols = holdColumns(storage);
      if (!cols || !recordIds.length) return none;
      const { reservation, reservationBalance: balance } = cols.binding;
      const link = (
        source: string | undefined,
        keeps: (
          relation: StorageTargetPayloadV1['relations'][number],
        ) => boolean,
      ) =>
        storage.relations.find(
          (one) => one.sourceEntityId === source && keeps(one),
        );
      const ofBalance = link(balance.entityId, ({ relationId }) =>
        relationId.endsWith(':relation.reservation_balance_reservation'),
      );
      // A supplied order through the line its reservation names; any other
      // record is named by the reservation itself.
      const lineColumn = holdOrderLineColumn(cols.binding);
      const toLine = link(
        reservation.entityId,
        ({ relationColumn }) => relationColumn.physicalName === lineColumn,
      );
      const toHead = link(
        toLine?.targetEntityId,
        ({ targetEntityId }) => targetEntityId === entityId,
      );
      const line = storage.entities.find(
        (one) => one.entityId === toLine?.targetEntityId,
      );
      const number = optionalColumn(reservation, 'reservation_tracking_number');
      const remaining = `b.${q(fulfillmentColumn(balance, 'reservation_balance_remaining_quantity'))}`;
      const found = await moduleRead(pool, view, async (client) => {
        const holds = await standingHolds(client, company);
        if (!ofBalance || (!holds.numbers.size && !holds.places.size))
          return null;
        const { rows } = await client.query<{
          record: string;
          item: string;
          place: string;
          number: string | null;
          quantity: string;
        }>(
          `SELECT ${toHead && line ? `coalesce(r.${cols.record}::text,l.${q(toHead.relationColumn.physicalName)}::text)` : `r.${cols.record}::text`} AS record,
                  r.${cols.item}::text AS item,r.${cols.location}::text AS place,
                  ${number ? `r.${q(number)}::text` : 'NULL::text'} AS number,trim_scale(${remaining})::text AS quantity
             FROM ${cols.table} r JOIN ${fulfillmentTable(balance)} b
               ON b.tenant_id=r.tenant_id AND b.environment_id=r.environment_id
              AND b.${q(balance.legalEntity!.column)}=r.${cols.company}
              AND b.${q(ofBalance.relationColumn.physicalName)}=r.record_id AND b.archived_at IS NULL
             ${
               toHead && line
                 ? `LEFT JOIN ${fulfillmentTable(line)} l ON l.tenant_id=r.tenant_id AND l.environment_id=r.environment_id
              AND l.record_id=r.${q(lineColumn!)}`
                 : ''
             }
            WHERE r.tenant_id=north_star_internal.trusted_tenant_id()
              AND r.environment_id=north_star_internal.trusted_environment_id()
              AND r.${cols.company}=$1::uuid AND r.archived_at IS NULL
              AND r.${cols.state}=ANY($2::text[]) AND ${remaining}>0
              AND (r.${cols.record}::text=ANY($3::text[])${toHead && line ? ` OR l.${q(toHead.relationColumn.physicalName)}=ANY($3::text[]::uuid[])` : ''})
            ORDER BY r.record_id`,
          [company, cols.live, recordIds],
        );
        const around = holds.places.size
          ? await placesAround(
              client,
              storage,
              rows.map(({ place }) => place),
            )
          : new Map<string, readonly string[]>();
        return rows.map((row) => ({
          ...row,
          held:
            row.number !== null &&
            holds.numbers.has(heldNumberKey(row.item, row.number))
              ? row.number
              : (around.get(row.place) ?? []).some((one) =>
                    holds.places.has(one),
                  )
                ? (row.number ?? 'its whole place')
                : null,
        }));
      });
      if (
        !found?.some(({ held }) => held !== null) ||
        !(await mayReadWholeList(
          queries,
          view,
          typeReadQuery(view, reservation.entityId),
          company,
        ))
      )
        return none;
      const said = new Map<string, KeptHeld>();
      for (const [record, rows] of Map.groupBy(found, (row) => row.record)) {
        const items = [...Map.groupBy(rows, ({ item }) => item).values()]
          .filter((own) => own.some(({ held }) => held !== null))
          .map((own) => {
            const sum = (of: typeof own) =>
              fulfillmentDecimal(
                of.reduce(
                  (all, { quantity }) => all + fulfillmentQuantity(quantity),
                  0n,
                ),
              );
            const held = own.filter((row) => row.held !== null);
            return {
              held: sum(held),
              all: sum(own),
              which: [...new Set(held.map((row) => row.held!))].join(', '),
            };
          });
        const [only, ...more] = items;
        if (!only) continue;
        said.set(record, {
          short: more.length
            ? `Goods of ${String(items.length)} items kept for it are on hold`
            : `${only.held} of ${only.all} kept for it ${only.held === '1' ? 'is' : 'are'} on hold`,
          long: `${items
            .map(
              ({ held, all, which }) =>
                `${held} of ${all} kept for this ${held === '1' ? 'is' : 'are'} on hold (${which}).`,
            )
            .join(
              ' ',
            )} What is on hold cannot leave until somebody releases it, so this is not covered. Keep other stock for it, or ask whoever may release it.`,
        });
      }
      return said;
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
