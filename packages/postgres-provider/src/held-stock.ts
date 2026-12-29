import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  fulfillmentColumn,
  fulfillmentQuantity,
  fulfillmentTable,
  optionalColumn,
  quoteFulfillmentIdentifier as q,
  type StockHoldBinding,
} from './fulfillment.js';
import { InventoryPostingError } from './inventory-posting-error.js';

/**
 * LOT-TRACE-1 (migration 0403): stock that is held. The database keeps the
 * holds and decides who may hold and release; here every posting asks before it
 * writes, and everything that says what is free leaves held stock out.
 */
type Entity = StorageTargetPayloadV1['entities'][number];

/** Every place that is one of these, or that one of these lies in, by place. */
export async function placesAround(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  places: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const own = [...new Set(places)];
  const around = new Map(own.map((place) => [place, [place]]));
  const inside = target.relations.find(({ relationId }) =>
    relationId.endsWith(':relation.location_parent'),
  );
  const place = target.entities.find(
    ({ entityId }) => entityId === inside?.sourceEntityId,
  );
  if (!inside || !place || !own.length) return around;
  const { rows } = await client.query<{ place: string; inside: string }>(
    // UNION, not UNION ALL: places that lie in each other end it.
    `WITH RECURSIVE up(place,inside) AS (
       SELECT p::uuid,p::uuid FROM unnest($1::text[]) p
       UNION SELECT up.place,l.${q(inside.relationColumn.physicalName)}
         FROM up JOIN ${fulfillmentTable(place)} l
           ON l.tenant_id=north_star_internal.trusted_tenant_id()
          AND l.environment_id=north_star_internal.trusted_environment_id()
          AND l.record_id=up.inside
        WHERE l.${q(inside.relationColumn.physicalName)} IS NOT NULL)
     SELECT place::text AS place,inside::text AS inside FROM up WHERE inside<>place`,
    [own],
  );
  for (const row of rows) around.get(row.place)?.push(row.inside);
  return around;
}

/** Asked by every posting under its locks, before a movement is written: what
 * it takes away must not be held. It shares the company's holds until the end
 * of the transaction, so nobody holds or releases in between. */
export async function refuseHeldStock(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  company: string,
  movements: readonly {
    readonly itemId: string;
    readonly locationId: string;
    readonly quantityDelta: string;
    readonly trackingNumber: string | null;
  }[],
  /** The goods go back to who delivered them: a hold may let that be. */
  toSupplier: boolean,
): Promise<void> {
  const taken = movements.filter(({ quantityDelta }) =>
    quantityDelta.startsWith('-'),
  );
  if (!taken.length) return;
  const around = await placesAround(
    client,
    target,
    taken.map(({ locationId }) => locationId),
  );
  await client.query(
    'SELECT north_star_internal.stock_hold_check($1::uuid,$2::jsonb,$3)',
    [
      company,
      JSON.stringify(
        taken.map((one) => ({
          item: one.itemId,
          lot: one.trackingNumber,
          place: one.locationId,
          places: around.get(one.locationId),
          quantity: one.quantityDelta.slice(1),
        })),
      ),
      toSupplier,
    ],
  );
}

export function heldStockRefusal(error: unknown): InventoryPostingError | null {
  const { code, message, detail } = (error ?? {}) as Record<string, unknown>;
  if (code !== 'P0001' || message !== 'stockHold.held') return null;
  const details = JSON.parse(String(detail)) as Record<string, string | null>;
  const what = details.heldPlaceId
    ? 'Everything at this place'
    : `Number ${details.lot!}`;
  return new InventoryPostingError(
    'INVENTORY_STOCK_HELD',
    `${what} is held since ${details.day!}: “${details.reason!}”. Nothing was taken. Take other stock, or ask whoever may release it.`,
    Object.fromEntries(
      Object.entries(details).flatMap(([name, value]) =>
        value === null ? [] : [[name, value]],
      ),
    ),
  );
}

/** The holds of a company that stand now; for the module role. */
export interface StandingHolds {
  readonly numbers: ReadonlySet<string>;
  readonly places: ReadonlySet<string>;
}
export const heldNumberKey = (item: string, number: string): string =>
  `${item}/${number}`;
export async function standingHolds(
  client: PoolClient,
  company: string,
): Promise<StandingHolds> {
  const { rows } = await client.query<{
    item: string | null;
    lot: string | null;
    place: string | null;
  }>(
    `SELECT item_id::text AS item,lot,place_id::text AS place
       FROM north_star_internal.stock_holds_of($1::uuid,false)`,
    [company],
  );
  return {
    numbers: new Set(
      rows.flatMap(({ item, lot }) =>
        item && lot ? [heldNumberKey(item, lot)] : [],
      ),
    ),
    places: new Set(rows.flatMap(({ place }) => (place ? [place] : []))),
  };
}

const shelf = (item: string, location: string) => `${item}/${location}`;
/** What is held at some shelves: a function that takes it off what is free
 * there. `free` is on hand less every live reservation, so what a reservation
 * of the held number itself keeps is not taken off twice. */
export async function heldOffFree(
  client: PoolClient,
  binding: Pick<StockHoldBinding, 'target'>,
  company: string,
  shelves: readonly { readonly item: string; readonly location: string }[],
): Promise<(item: string, location: string, free: bigint) => bigint> {
  const holds = await standingHolds(client, company);
  if (!shelves.length || (!holds.numbers.size && !holds.places.size))
    return (_item, _location, free) => free;
  const around = await placesAround(
    client,
    binding.target,
    shelves.map(({ location }) => location),
  );
  const whole = (location: string) =>
    (around.get(location) ?? [location]).some((one) => holds.places.has(one));
  const kept = holds.numbers.size
    ? await heldOfNumbers(client, binding, company, shelves)
    : new Map<string, bigint>();
  return (item, location, free) =>
    whole(location)
      ? free < 0n
        ? free
        : 0n
      : free - (kept.get(shelf(item, location)) ?? 0n);
}

/** On each shelf, how much of held numbers lies there that no reservation of
 * that number keeps. */
async function heldOfNumbers(
  client: PoolClient,
  binding: Pick<StockHoldBinding, 'target'>,
  company: string,
  shelves: readonly { readonly item: string; readonly location: string }[],
): Promise<ReadonlyMap<string, bigint>> {
  const there = heldThereSql(binding.target, {
    company: '$1::uuid',
    item: 'w.item::uuid',
    location: 'w.location::uuid',
    number: (number) =>
      `${number}=ANY(ARRAY(SELECT h.lot FROM north_star_internal.stock_holds_of($1::uuid,false) h WHERE h.item_id=w.item::uuid))`,
  });
  if (!there) return new Map();
  const { rows } = await client.query<{
    item: string;
    location: string;
    quantity: string;
  }>(
    `SELECT w.item,w.location,trim_scale(${there})::text AS quantity
       FROM (SELECT DISTINCT item,location FROM unnest($2::text[],$3::text[]) AS w(item,location)
              WHERE item::uuid IN (SELECT h.item_id FROM north_star_internal.stock_holds_of($1::uuid,false) h)) w`,
    [
      company,
      shelves.map(({ item }) => item),
      shelves.map(({ location }) => location),
    ],
  );
  return new Map(
    rows.map(({ item, location, quantity }) => [
      shelf(item, location),
      fulfillmentQuantity(quantity),
    ]),
  );
}

/** A scalar: of the numbers `at.number` keeps, what lies on one shelf and no
 * reservation of that very number keeps. Null: no movement has a number. */
function heldThereSql(
  target: StorageTargetPayloadV1,
  at: {
    readonly company: string;
    readonly item: string;
    readonly location: string;
    readonly number: (number: string) => string;
  },
): string | null {
  const named = (local: string) =>
    target.entities.find(({ entityId }) =>
      entityId.endsWith(`:entity.${local}`),
    );
  const movement = named('inventory_movement');
  const tracking =
    movement && optionalColumn(movement, 'inventory_movement_tracking_number');
  if (!movement?.legalEntity || !tracking) return null;
  // A column that holds the ID as text and one that holds it as an ID are
  // compared alike; the cast of the second costs no index.
  const m = (name: string) =>
    `held_m.${q(fulfillmentColumn(movement, `inventory_movement_${name}`))}`;
  return `(SELECT coalesce(sum(greatest(lies.quantity-${reservedOfNumbers(target, named('reservation'), named('reservation_balance'), at)},0)),0)
     FROM (SELECT held_m.${q(tracking)} AS lot,sum(${m('quantity_delta')}) AS quantity
             FROM ${fulfillmentTable(movement)} held_m
            WHERE held_m.tenant_id=north_star_internal.trusted_tenant_id()
              AND held_m.environment_id=north_star_internal.trusted_environment_id()
              AND held_m.${q(movement.legalEntity.column)}=${at.company}
              AND ${m('item_id')}::uuid=${at.item} AND ${m('location_id')}::uuid=${at.location}
              AND ${at.number(`held_m.${q(tracking)}`)} AND held_m.archived_at IS NULL
            GROUP BY 1) lies)`;
}

/** What live reservations that name the number still keep of it there. */
function reservedOfNumbers(
  target: StorageTargetPayloadV1,
  reservation: Entity | undefined,
  balance: Entity | undefined,
  at: {
    readonly company: string;
    readonly item: string;
    readonly location: string;
  },
): string {
  const number =
    reservation && optionalColumn(reservation, 'reservation_tracking_number');
  const of = target.relations.find(
    ({ relationId, sourceEntityId }) =>
      sourceEntityId === balance?.entityId &&
      relationId.endsWith(':relation.reservation_balance_reservation'),
  );
  if (!reservation?.legalEntity || !balance?.legalEntity || !number || !of)
    return '0';
  const r = (name: string) =>
    `held_r.${q(fulfillmentColumn(reservation, `reservation_${name}`))}`;
  return `coalesce((SELECT sum(held_b.${q(fulfillmentColumn(balance, 'reservation_balance_remaining_quantity'))})
      FROM ${fulfillmentTable(reservation)} held_r JOIN ${fulfillmentTable(balance)} held_b
        ON held_b.tenant_id=held_r.tenant_id AND held_b.environment_id=held_r.environment_id
       AND held_b.${q(balance.legalEntity.column)}=held_r.${q(reservation.legalEntity.column)}
       AND held_b.${q(of.relationColumn.physicalName)}=held_r.record_id AND held_b.archived_at IS NULL
     WHERE held_r.tenant_id=north_star_internal.trusted_tenant_id()
       AND held_r.environment_id=north_star_internal.trusted_environment_id()
       AND held_r.${q(reservation.legalEntity.column)}=${at.company} AND held_r.archived_at IS NULL
       AND ${r('item_id')}::uuid=${at.item} AND ${r('location_id')}::uuid=${at.location}
       AND held_r.${q(number)}=lies.lot),0)`;
}

/** Whether a live reservation keeps any of these items in the company. */
export async function anyReserved(
  client: PoolClient,
  { reservation, reservationBalance, target }: StockHoldBinding,
  company: string,
  items: readonly string[],
): Promise<boolean> {
  const of = target.relations.find(
    ({ relationId, sourceEntityId }) =>
      sourceEntityId === reservationBalance.entityId &&
      relationId.endsWith(':relation.reservation_balance_reservation'),
  );
  if (!of) return false;
  const { rowCount } = await client.query(
    `SELECT FROM ${fulfillmentTable(reservation)} r JOIN ${fulfillmentTable(reservationBalance)} b
        ON b.tenant_id=r.tenant_id AND b.environment_id=r.environment_id
       AND b.${q(reservationBalance.legalEntity!.column)}=r.${q(reservation.legalEntity!.column)}
       AND b.${q(of.relationColumn.physicalName)}=r.record_id AND b.archived_at IS NULL
      WHERE r.tenant_id=north_star_internal.trusted_tenant_id()
        AND r.environment_id=north_star_internal.trusted_environment_id()
        AND r.${q(reservation.legalEntity!.column)}=$1::uuid AND r.archived_at IS NULL
        AND r.${q(fulfillmentColumn(reservation, 'reservation_item_id'))}::text=ANY($2::text[])
        AND b.${q(fulfillmentColumn(reservationBalance, 'reservation_balance_remaining_quantity'))}>0 LIMIT 1`,
    [company, items],
  );
  return (rowCount ?? 0) > 0;
}

/** Whether these rows are the stock that lies at each place. */
export const isStockBalance = ({ entityId }: { readonly entityId: string }) =>
  entityId.endsWith(':entity.posted_stock_balance');
/**
 * For a figure that adds up the stock at usable places: the quantity of one row
 * of it without what is held there. The holds are read once for the statement,
 * so a list of many items costs what it did.
 */
export function unheldBalanceSql(
  target: StorageTargetPayloadV1,
  balance: Entity,
  alias: string,
  quantity: string,
  /** A bound list of the companies the statement reads. */
  companies: string,
): string {
  const place = target.entities.find(({ entityId }) =>
    entityId.endsWith(':entity.location'),
  );
  const inside = target.relations.find(({ relationId }) =>
    relationId.endsWith(':relation.location_parent'),
  );
  const b = (name: string) =>
    `${q(alias)}.${q(fulfillmentColumn(balance, `posted_stock_balance_${name}`))}`;
  const company = `${q(alias)}.${q(balance.legalEntity!.column)}`;
  const holds = `unnest(${companies}::uuid[]) held_c(company) CROSS JOIN LATERAL north_star_internal.stock_holds_of(held_c.company,false) held_h`;
  const places =
    inside && place
      ? `WITH RECURSIVE held_p(company,place) AS (
           SELECT held_c.company,held_h.place_id FROM ${holds} WHERE held_h.place_id IS NOT NULL
           UNION SELECT held_p.company,held_l.record_id FROM held_p JOIN ${fulfillmentTable(place)} held_l
             ON held_l.tenant_id=north_star_internal.trusted_tenant_id()
            AND held_l.environment_id=north_star_internal.trusted_environment_id()
            AND held_l.${q(inside.relationColumn.physicalName)}=held_p.place)
         SELECT company||'/'||place FROM held_p`
      : `SELECT held_c.company||'/'||held_h.place_id FROM ${holds} WHERE held_h.place_id IS NOT NULL`;
  const there = heldThereSql(target, {
    company,
    item: `${b('item_id')}::uuid`,
    location: `${b('location_id')}::uuid`,
    number: (number) =>
      `(${company}||'/'||${b('item_id')}||'/'||${number})=ANY(ARRAY(SELECT held_c.company||'/'||held_h.item_id||'/'||held_h.lot FROM ${holds} WHERE held_h.lot IS NOT NULL))`,
  });
  return `(CASE WHEN (${company}||'/'||${b('location_id')})=ANY(ARRAY(${places})) THEN 0
    ${
      there
        ? `WHEN (${company}||'/'||${b('item_id')})=ANY(ARRAY(SELECT held_c.company||'/'||held_h.item_id FROM ${holds} WHERE held_h.item_id IS NOT NULL)) THEN ${quantity}-${there}`
        : ''
    } ELSE ${quantity} END)`;
}
