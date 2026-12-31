import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { type StockHoldBinding } from './fulfillment.js';
import { exactQuantity } from './exact-quantity.js';
import {
  columnOf,
  ownColumn,
  quotedIdentifier as q,
  recordTable,
} from './record-table.js';
import { holdColumns } from './line-stock-hold.js';
import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import type { ReadSnapshotHandle } from './request-context.js';

/**
 * LOT-TRACE-1 (migration `stock_holds`): stock that is held. The database keeps the
 * holds and decides who may hold and release; here every posting asks before it
 * writes, and everything that says what is free leaves held stock out.
 */
type Entity = StorageTargetPayloadV1['entities'][number];

/** The places of a release, and which link says what one lies in: from a place
 * to a place. A company's own link on a place goes to a type it built, whatever
 * its name is. */
const placesIn = (target: StorageTargetPayloadV1) => {
  const place = target.entities.find(({ entityId }) =>
    STOCK_PART.place.is(entityId),
  );
  const inside = target.relations.find(
    ({ relationId, sourceEntityId, targetEntityId }) =>
      sourceEntityId === place?.entityId &&
      targetEntityId === place?.entityId &&
      relationId.endsWith('_parent'),
  );
  return { place, inside };
};
/** The answer of a place's status that keeps its stock on offer. */
export const usableStatus = (placeType: string): string =>
  `${placeType.replace(':entity.', ':option.')}_status_usable`;

/** Every place that is one of these, or that one of these lies in, by place. */
export async function placesAround(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  places: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const own = [...new Set(places)];
  const around = new Map(own.map((place) => [place, [place]]));
  const { place, inside } = placesIn(target);
  if (!inside || !place || !own.length) return around;
  const { rows } = await client.query<{ place: string; inside: string }>(
    // UNION, not UNION ALL: places that lie in each other end it.
    `WITH RECURSIVE up(place,inside) AS (
       SELECT p::uuid,p::uuid FROM unnest($1::text[]) p
       UNION SELECT up.place,l.${q(inside.relationColumn.physicalName)}
         FROM up JOIN ${recordTable(place)} l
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

/** Which of these places are marked as not usable, for example as quarantine.
 * That refuses nothing (ADR-0069, decision 4), so whoever takes from one is
 * told. */
export async function placesMarked(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  places: readonly string[],
): Promise<readonly string[]> {
  const { place } = placesIn(target);
  const status = place && ownColumn(place, 'status');
  if (!place || !status || !places.length) return [];
  const { rows } = await client.query<{ id: string }>(
    `SELECT record_id::text AS id FROM ${recordTable(place)}
      WHERE tenant_id=north_star_internal.trusted_tenant_id()
        AND environment_id=north_star_internal.trusted_environment_id()
        AND record_id=ANY($1::uuid[]) AND ${q(status)}::text<>$2::text`,
    [[...new Set(places)], usableStatus(place.entityId)],
  );
  return rows.map(({ id }) => id);
}
export const MARKED_PLACE_NOTE =
  'This status alone does not stop anything from leaving: it only keeps the stock here from being offered. To stop it, hold the place.';
export const markedPlaceSentence = (place: string): string =>
  `${place} is not marked as usable. That alone does not stop anything from leaving; only holding the place does.`;

/** What stands in a company, asked of one shelf and number of it. */
export interface HeldHere {
  readonly held: (
    item: string,
    location: string,
    number: string | null,
  ) => boolean;
}
interface Leaving {
  readonly itemId: string;
  readonly locationId: string;
  readonly quantityDelta: string;
  readonly trackingNumber: string | null;
  readonly sourceLine: string;
}
/**
 * Asked by every posting under its locks, before a movement is written: what it
 * takes away must not be held. It shares the company's holds until the end of
 * the transaction, so nobody holds or releases in between. It answers with what
 * stands at the places of this posting, or null where nothing does.
 */
export async function refuseHeldStock(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  company: string,
  movements: readonly Leaving[],
  {
    toSupplier = false,
    stays = null,
  }: {
    /** The goods go back to who delivered them: a hold may let that be. */
    readonly toSupplier?: boolean;
    /** The goods stay in the company: `moved` to another place by a person,
     * or in the `same` place under another item (a merged part). */
    readonly stays?: 'moved' | 'same' | null;
  } = {},
): Promise<HeldHere | null> {
  const taken = movements.filter(({ quantityDelta }) =>
    quantityDelta.startsWith('-'),
  );
  if (!taken.length) return null;
  const stem = ({ sourceLine }: Leaving) =>
    sourceLine.replace(/:(?:in|out)$/u, '');
  /** Where the very goods of a line arrive in this posting. */
  const arrivesAt = (line: Leaving) =>
    stays === null
      ? undefined
      : movements.find(
          (other) =>
            !other.quantityDelta.startsWith('-') &&
            (stays === 'same'
              ? other.locationId === line.locationId
              : stem(other) === stem(line) &&
                other.itemId === line.itemId &&
                other.trackingNumber === line.trackingNumber),
        )?.locationId;
  const ask = async (around: ReadonlyMap<string, readonly string[]>) =>
    (
      await client
        .query<{ stands: 'none' | 'numbers' | 'places' }>(
          'SELECT north_star_internal.stock_hold_check($1::uuid,$2::jsonb,$3) AS stands',
          [
            company,
            JSON.stringify(
              taken.map((line) => {
                const to = arrivesAt(line);
                const placesOf = (place: string) =>
                  around.get(place) ?? [place];
                return {
                  item: line.itemId,
                  lot: line.trackingNumber,
                  place: line.locationId,
                  places: placesOf(line.locationId),
                  quantity: line.quantityDelta.slice(1),
                  ...(to && { stays, arrives: placesOf(to) }),
                };
              }),
            ),
            toSupplier,
          ],
        )
        .catch((error: unknown) => {
          throw heldStockRefusal(error) ?? error;
        })
    ).rows[0]!.stands;
  // Which places lie in which is asked only in a company that holds a place;
  // goods that move are judged with it, or a held one would seem free.
  const none = new Map<string, readonly string[]>();
  const looked = stays === null ? await ask(none) : null;
  if (looked === 'none') return null;
  const around =
    looked === 'numbers'
      ? none
      : await placesAround(
          client,
          target,
          movements.map(({ locationId }) => locationId),
        );
  if (looked !== 'numbers' && (await ask(around)) === 'none') return null;
  const holds = await standingHolds(client, company);
  return {
    held: (item, location, number) =>
      (number !== null && holds.numbers.has(heldNumberKey(item, number))) ||
      (around.get(location) ?? [location]).some((one) => holds.places.has(one)),
  };
}

function heldStockRefusal(error: unknown): InventoryPostingError | null {
  const { code, message, detail } = (error ?? {}) as Record<string, unknown>;
  if (code !== 'P0001' || message !== 'stockHold.held') return null;
  const details = JSON.parse(String(detail)) as Record<string, string | null>;
  const what = details.heldPlaceId
    ? 'Everything at this place'
    : `Number ${details.lot!}`;
  const wayOut =
    details.moved === 'free'
      ? 'It may be moved only to a place that is held as well, so that it stays held.'
      : details.moved === 'right'
        ? 'Only somebody who may hold stock moves it, to where it stays held.'
        : 'Take other stock, or ask whoever may release it.';
  return new InventoryPostingError(
    'INVENTORY_STOCK_HELD',
    `${what} is held since ${details.day!}: “${details.reason!}”. Nothing was taken. ${wayOut}`,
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

/** The same, once for one page: its lines and its words ask it each. */
export const standingHoldsOnPage = (
  client: PoolClient,
  snapshot: Pick<ReadSnapshotHandle, 'memo'> | null,
  company: string,
): Promise<StandingHolds> => {
  const ask = () => standingHolds(client, company);
  return snapshot ? snapshot.memo(`standing-holds:${company}`, ask) : ask();
};

const shelf = (item: string, location: string) => `${item}/${location}`;
/** What is held at some shelves: a function that takes it off what is free
 * there. `free` is on hand less every live reservation, so what a reservation
 * of the held number itself keeps is not taken off twice. */
export async function heldOffFree(
  client: PoolClient,
  binding: Pick<StockHoldBinding, 'target'>,
  company: string,
  shelves: readonly { readonly item: string; readonly location: string }[],
  /** What stands, where the caller read it in this very snapshot. */
  standing?: StandingHolds,
): Promise<(item: string, location: string, free: bigint) => bigint> {
  const holds = standing ?? (await standingHolds(client, company));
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
      // Asked of the whole list at once, which the database keeps by key.
      `(w.item||'/'||${number}) IN (SELECT h.item_id||'/'||h.lot FROM north_star_internal.stock_holds_of($1::uuid,false) h WHERE h.lot IS NOT NULL)`,
    // Every reservation is off it already.
    unreserved: true,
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
      exactQuantity(quantity),
    ]),
  );
}

/** A scalar: of the numbers `at.number` keeps, what lies on one shelf; with
 * `unreserved` only what no reservation of that very number keeps. Null: no
 * movement has a number. */
function heldThereSql(
  target: StorageTargetPayloadV1,
  at: {
    readonly company: string;
    readonly item: string;
    readonly location: string;
    readonly number: (number: string) => string;
    readonly unreserved: boolean;
  },
): string | null {
  const movement = target.entities.find((one) => one.factStorage);
  const tracking = movement && ownColumn(movement, 'tracking_number');
  if (!movement?.legalEntity || !tracking) return null;
  // A column that holds the ID as text and one that holds it as an ID are
  // compared alike; the cast of the second costs no index.
  const m = (name: string) => `held_m.${q(columnOf(movement, name))}`;
  return `(SELECT coalesce(sum(greatest(lies.quantity${at.unreserved ? `-${reservedOfNumbers(target, at)}` : ''},0)),0)
     FROM (SELECT held_m.${q(tracking)} AS lot,sum(${m('quantity_delta')}) AS quantity
             FROM ${recordTable(movement)} held_m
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
  at: {
    readonly company: string;
    readonly item: string;
    readonly location: string;
  },
): string {
  const r = holdColumns(target);
  if (!r?.tracking) return '0';
  return `coalesce((SELECT sum(held_b.${r.left.quantity})
      FROM ${r.table} held_r JOIN ${r.left.table} held_b
        ON held_b.tenant_id=held_r.tenant_id AND held_b.environment_id=held_r.environment_id
       AND held_b.${r.left.company}=held_r.${r.company}
       AND held_b.${r.left.of}=held_r.record_id AND held_b.archived_at IS NULL
     WHERE held_r.tenant_id=north_star_internal.trusted_tenant_id()
       AND held_r.environment_id=north_star_internal.trusted_environment_id()
       AND held_r.${r.company}=${at.company} AND held_r.archived_at IS NULL
       AND held_r.${r.item}::uuid=${at.item} AND held_r.${r.location}::uuid=${at.location}
       AND held_r.${r.tracking}=lies.lot),0)`;
}

/** Whether anything is held in one of these companies. A list that then works
 * out what of its stock is held is a long statement for few rows: compiling it
 * would take longer than reading it, so it is not compiled. A page of one
 * company asks what its lines and its words ask too, and asks it once. */
export async function stockIsHeld(
  client: PoolClient,
  companies: readonly string[],
  snapshot: Pick<ReadSnapshotHandle, 'memo'> | null,
): Promise<boolean> {
  const [company, another] = companies;
  if (snapshot && company && !another) {
    const holds = await standingHoldsOnPage(client, snapshot, company);
    if (!holds.numbers.size && !holds.places.size) return false;
  } else {
    const { rows } = await client.query<{ held: boolean }>(
      `SELECT EXISTS (SELECT FROM unnest($1::uuid[]) c(id)
       CROSS JOIN LATERAL north_star_internal.stock_holds_of(c.id,false)) AS held`,
      [companies],
    );
    if (!rows[0]?.held) return false;
  }
  await client.query("SELECT set_config('jit','off',true)");
  return true;
}

/** Whether these rows are the stock that lies at each place, or what is
 * reserved of it there. */
export const isStockBalance = ({ entityId }: { readonly entityId: string }) =>
  STOCK_PART.lies.is(entityId);
export const isReservation = ({ entityId }: { readonly entityId: string }) =>
  STOCK_PART.kept.is(entityId);

/** Whether a place of a company is held, with every place inside a held one. */
function heldPlaceSql(
  target: StorageTargetPayloadV1,
  company: string,
  location: string,
  /** A bound list of the companies the statement reads. */
  companies: string,
): string {
  const { place, inside } = placesIn(target);
  const holds = standingSql(companies);
  const places =
    inside && place
      ? `WITH RECURSIVE held_p(company,place) AS (
           SELECT held_c.company,held_h.place_id FROM ${holds} WHERE held_h.place_id IS NOT NULL
           UNION SELECT held_p.company,held_l.record_id FROM held_p JOIN ${recordTable(place)} held_l
             ON held_l.tenant_id=north_star_internal.trusted_tenant_id()
            AND held_l.environment_id=north_star_internal.trusted_environment_id()
            AND held_l.${q(inside.relationColumn.physicalName)}=held_p.place)
         SELECT company||'/'||place FROM held_p`
      : `SELECT held_c.company||'/'||held_h.place_id FROM ${holds} WHERE held_h.place_id IS NOT NULL`;
  return `(${company}||'/'||${location}) IN (${places})`;
}
const standingSql = (companies: string) =>
  `unnest(${companies}::uuid[]) held_c(company) CROSS JOIN LATERAL north_star_internal.stock_holds_of(held_c.company,false) held_h`;

/** For a figure that adds up what is reserved at usable places: nothing of a
 * held one, or of a held number, whose stock is left out too, or the figure
 * went below zero. */
export function reservedElsewhereSql(
  target: StorageTargetPayloadV1,
  reservation: Entity,
  alias: string,
  quantity: string,
  companies: string,
): string {
  const company = `${q(alias)}.${q(reservation.legalEntity!.column)}`;
  const number = ownColumn(reservation, 'tracking_number');
  return `(CASE WHEN ${heldPlaceSql(
    target,
    company,
    `${q(alias)}.${q(columnOf(reservation, 'location_id'))}`,
    companies,
  )} THEN 0 ${
    number
      ? `WHEN (${company}||'/'||${q(alias)}.${q(columnOf(reservation, 'item_id'))}||'/'||${q(alias)}.${q(number)}) IN (SELECT held_c.company||'/'||held_h.item_id||'/'||held_h.lot FROM ${standingSql(companies)} WHERE held_h.lot IS NOT NULL) THEN 0`
      : ''
  } ELSE ${quantity} END)`;
}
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
  const b = (name: string) => `${q(alias)}.${q(columnOf(balance, name))}`;
  const company = `${q(alias)}.${q(balance.legalEntity!.column)}`;
  const holds = standingSql(companies);
  const there = heldThereSql(target, {
    company,
    item: `${b('item_id')}::uuid`,
    location: `${b('location_id')}::uuid`,
    number: (number) =>
      `(${company}||'/'||${b('item_id')}||'/'||${number}) IN (SELECT held_c.company||'/'||held_h.item_id||'/'||held_h.lot FROM ${holds} WHERE held_h.lot IS NOT NULL)`,
    // Whole: what is reserved of it stands in no figure (`reservedElsewhereSql`).
    unreserved: false,
  });
  return `(CASE WHEN ${heldPlaceSql(target, company, b('location_id'), companies)} THEN 0
    ${
      there
        ? `WHEN (${company}||'/'||${b('item_id')}) IN (SELECT held_c.company||'/'||held_h.item_id FROM ${holds} WHERE held_h.item_id IS NOT NULL) THEN ${quantity}-${there}`
        : ''
    } ELSE ${quantity} END)`;
}
