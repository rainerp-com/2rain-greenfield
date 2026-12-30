/**
 * COUNT-SPEED-1: what live reservations hold of many stocks at once, locked for
 * the posting that asks. One read of the reservations however many stocks are
 * asked for: they have no index by item and place, so a read for each stock went
 * through all of them each time.
 */
import type { PoolClient } from 'pg';
import {
  fulfillmentColumn,
  fulfillmentOption,
  fulfillmentQuantity,
  fulfillmentRelation,
  fulfillmentTable,
  heldNumberOf,
  quoteFulfillmentIdentifier as q,
  type StockHoldBinding,
} from './fulfillment.js';
import {
  ofStocks,
  stockKey,
  stockParameters,
  type Stock,
} from './posting-rows.js';

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}
/** One live reservation of a stock. Less than nothing left is for the caller to
 * refuse, in its own words. */
export interface HeldStock {
  readonly remaining: bigint;
  /** LOT-SERIAL-2: the one lot or serial it holds. */
  readonly number: string | null;
}

/**
 * Locked by record, ascending, whichever stock they are of. The caller holds the
 * stock keys, so no other posting or hold of these stocks is under way.
 */
export async function lockReservedStocks(
  client: PoolClient,
  binding: StockHoldBinding,
  scope: Scope,
  company: string,
  stocks: readonly Stock[],
): Promise<(stock: Stock) => readonly HeldStock[]> {
  const { movement, reservation, shipmentLine } = binding;
  const column = (local: string) => fulfillmentColumn(reservation, local);
  const at = [scope.tenantId, scope.environmentId, company] as const;
  const { rows } = await client.query<Record<string, unknown>>(
    `SELECT * FROM ${fulfillmentTable(reservation)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(reservation.legalEntity!.column)}=$3
        AND ${ofStocks(q(column('reservation_item_id')), q(column('reservation_location_id')), 4)}
        AND ${q(column('reservation_state'))}=ANY($6::text[])
        AND archived_at IS NULL ORDER BY record_id FOR NO KEY UPDATE`,
    [
      ...at,
      ...stockParameters(stocks),
      ['active', 'partially_consumed', 'consumed'].map((state) =>
        fulfillmentOption(reservation, 'reservation_state', state),
      ),
    ],
  );
  // Only a shipment uses a hold up in part.
  const consumed = new Map<string, bigint>();
  if (shipmentLine && rows.length) {
    const lines = await client.query<{ id: string; reservation: string }>(
      `SELECT record_id::text AS id,
              ${q(fulfillmentRelation(binding, shipmentLine, 'shipment_line_reservation'))}::text AS reservation
         FROM ${fulfillmentTable(shipmentLine)}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${q(shipmentLine.legalEntity!.column)}=$3
          AND ${q(fulfillmentRelation(binding, shipmentLine, 'shipment_line_reservation'))}=ANY($4::uuid[])`,
      [...at, rows.map((row) => String(row.record_id))],
    );
    const sourceLine = q(
      fulfillmentColumn(movement, 'inventory_movement_source_line'),
    );
    const shipped = lines.rows.length
      ? await client.query<{ id: string; quantity: string }>(
          `SELECT ${sourceLine} AS id,
                  sum(-${q(fulfillmentColumn(movement, 'inventory_movement_quantity_delta'))})::text AS quantity
             FROM ${fulfillmentTable(movement)}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${q(movement.legalEntity!.column)}=$3
              AND ${q(fulfillmentColumn(movement, 'inventory_movement_source_type'))}='shipment'
              AND ${sourceLine}=ANY($4::text[])
              AND archived_at IS NULL
            GROUP BY 1`,
          [...at, lines.rows.map(({ id }) => id)],
        )
      : { rows: [] };
    const reservationOf = new Map(
      lines.rows.map((line) => [line.id, line.reservation]),
    );
    for (const { id, quantity } of shipped.rows) {
      const held = reservationOf.get(id)!;
      consumed.set(
        held,
        (consumed.get(held) ?? 0n) + fulfillmentQuantity(quantity),
      );
    }
  }
  const byStock = Map.groupBy(rows, (row) =>
    stockKey({
      itemId: String(row[column('reservation_item_id')]),
      locationId: String(row[column('reservation_location_id')]),
    }),
  );
  return (stock) =>
    (byStock.get(stockKey(stock)) ?? []).map((row) => ({
      remaining:
        fulfillmentQuantity(String(row[column('reservation_quantity')])) -
        (consumed.get(String(row.record_id)) ?? 0n),
      number: heldNumberOf(binding, row),
    }));
}
