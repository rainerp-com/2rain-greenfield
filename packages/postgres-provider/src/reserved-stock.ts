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

/** What shipments took, and in which units. */
export interface Shipped {
  readonly quantity: bigint;
  readonly units: ReadonlySet<string>;
  readonly count: number;
}

/**
 * What was shipped of each of these reservations or order lines, whichever
 * `link` of a shipment line names, from the movements themselves. In two steps,
 * by the shipment lines and then by their movements: movements have no index by
 * their source, so a read for each went through all of them each time.
 */
export async function shippedBy(
  client: PoolClient,
  binding: StockHoldBinding & {
    readonly shipmentLine: NonNullable<StockHoldBinding['shipmentLine']>;
  },
  scope: Scope,
  company: string,
  link: 'shipment_line_reservation' | 'shipment_line_order_line',
  ids: readonly string[],
): Promise<(id: string) => Shipped> {
  const { movement, shipmentLine } = binding;
  const at = [scope.tenantId, scope.environmentId, company] as const;
  const linked = q(fulfillmentRelation(binding, shipmentLine, link));
  const lines = await client.query<{ id: string; of: string }>(
    `SELECT record_id::text AS id, ${linked}::text AS of
       FROM ${fulfillmentTable(shipmentLine)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(shipmentLine.legalEntity!.column)}=$3 AND ${linked}=ANY($4::uuid[])`,
    [...at, ids],
  );
  const sourceLine = q(
    fulfillmentColumn(movement, 'inventory_movement_source_line'),
  );
  const moved = lines.rows.length
    ? await client.query<{
        id: string;
        unit: string | null;
        quantity: string;
        count: string;
      }>(
        `SELECT ${sourceLine} AS id,
                ${q(fulfillmentColumn(movement, 'inventory_movement_unit_id'))} AS unit,
                sum(-${q(fulfillmentColumn(movement, 'inventory_movement_quantity_delta'))})::text AS quantity,
                count(*)::text AS count
           FROM ${fulfillmentTable(movement)}
          WHERE tenant_id=$1 AND environment_id=$2
            AND ${q(movement.legalEntity!.column)}=$3
            AND ${q(fulfillmentColumn(movement, 'inventory_movement_source_type'))}='shipment'
            AND ${sourceLine}=ANY($4::text[])
            AND archived_at IS NULL
          GROUP BY 1, 2`,
        [...at, lines.rows.map(({ id }) => id)],
      )
    : { rows: [] };
  const of = new Map(lines.rows.map((line) => [line.id, line.of]));
  const totals = new Map<
    string,
    { quantity: bigint; units: Set<string>; count: number }
  >();
  const none = () => ({ quantity: 0n, units: new Set<string>(), count: 0 });
  for (const row of moved.rows) {
    const id = of.get(row.id)!;
    const total = totals.get(id) ?? none();
    totals.set(id, total);
    total.quantity += fulfillmentQuantity(row.quantity);
    total.count += Number(row.count);
    if (row.unit !== null) total.units.add(row.unit);
  }
  return (id) => totals.get(id) ?? none();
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
  const { reservation, shipmentLine } = binding;
  const column = (local: string) => fulfillmentColumn(reservation, local);
  const item = column('reservation_item_id');
  const location = column('reservation_location_id');
  const at = [scope.tenantId, scope.environmentId, company] as const;
  const { rows } = await client.query<Record<string, unknown>>(
    `SELECT * FROM ${fulfillmentTable(reservation)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${q(reservation.legalEntity!.column)}=$3
        AND ${ofStocks(q(item), q(location), 4)}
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
  const shippedOf =
    shipmentLine && rows.length
      ? await shippedBy(
          client,
          { ...binding, shipmentLine },
          scope,
          company,
          'shipment_line_reservation',
          rows.map((row) => String(row.record_id)),
        )
      : null;
  const byStock = Map.groupBy(rows, (row) =>
    stockKey({
      itemId: String(row[item]),
      locationId: String(row[location]),
    }),
  );
  return (stock) =>
    (byStock.get(stockKey(stock)) ?? []).map((row) => ({
      remaining:
        fulfillmentQuantity(String(row[column('reservation_quantity')])) -
        (shippedOf?.(String(row.record_id)).quantity ?? 0n),
      number: heldNumberOf(binding, row),
    }));
}
