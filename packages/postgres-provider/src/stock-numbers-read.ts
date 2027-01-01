import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';

import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { numbersInStock } from './incoming-numbers.js';
import { LISTED_STOCK_NUMBERS } from '../../canonical-model/src/stock-numbers.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  bookedNumbersRead,
  type BookedNumber,
  type BookedNumbers,
} from './booked-stock-read.js';
import { storageOf } from './charge-so-far.js';
import {
  canonicalNumber,
  fulfillmentColumn,
  fulfillmentDecimal,
  fulfillmentQuantity,
  fulfillmentRelation,
  fulfillmentTable,
  optionalColumn,
  quoteFulfillmentIdentifier as q,
  stockHoldBinding,
} from './fulfillment.js';
import {
  heldNumberKey,
  heldOffFree,
  placesAround,
  standingHolds,
  standingHoldsOnPage,
} from './held-stock.js';
import {
  itemFollowed,
  linesMoved,
  numbersKnown,
  recordedBefore,
  type FollowedMode,
} from './item-followed.js';
import {
  frozenLineStockBindings,
  LineStockStorage,
} from './line-stock-guard.js';
import { firstToExpireFirst, lotDatesOf } from './stock-lot-expiry.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  withTrustedRequestRead,
  type ReadSnapshotHandle,
} from './request-context.js';

/**
 * LOT-SERIAL-2: what the forms ask about lot and serial numbers -- how an item
 * is followed, and which numbers are free at one place. The second is asked
 * only for a person who may read that company's stock movements, checked
 * through the declared movement list under current policy.
 */
export interface StockNumberOnHand {
  readonly number: string;
  /** Zero for a number asked for by name that is here but kept for something. */
  readonly free: string;
  /** What booking keeps it, of an asked number: "is booked for ... from ...". */
  readonly booked?: string;
  /** LOT-TRACE-1: it is held, so nothing of it can leave. */
  readonly held?: true;
  /** SHOP-STOCK-1: the day a lot is good to, and whether that day is over. */
  readonly expires?: string;
  readonly expired?: boolean;
}

/** The first numbers free at a place, every asked one, and how many are free. */
export interface StockNumbersAtPlace {
  readonly rows: readonly StockNumberOnHand[];
  readonly total: number;
  /** Numbers here that are not free because a booking keeps them, if any. */
  readonly booked?: number;
  /** LOT-TRACE-1: numbers here that are held, so none of them can leave. */
  readonly held?: number;
  /** Bookings of this item could not be read: a booked number may be listed. */
  readonly bookingsUnknown?: true;
  /** SHOP-STOCK-1: how much of what is free is past its date, if any. */
  readonly expired?: string;
  /** The item and place they are of, for lines that share them. */
  readonly shelf?: string;
}
const NOTHING_HERE: StockNumbersAtPlace = { rows: [], total: 0 };

/** One module-role read, inside a page's snapshot or in its own transaction. */
export function moduleRead<T>(
  pool: Pool,
  view: RequestRuntimeView,
  read: (client: PoolClient, snapshot: ReadSnapshotHandle | null) => Promise<T>,
): Promise<T> {
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client, snapshot) =>
      snapshot
        ? read(client, snapshot)
        : withModuleRuntimeRole(client, () => read(client, null)),
    MODULE_RUNTIME_READ_ROLE,
  );
}

/** Whether the reader may read the company's stock movements. */
export async function mayReadMovements(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
): Promise<boolean> {
  const movement = storage.entities.find((entity) =>
    STOCK_PART.move.is(entity.entityId),
  );
  if (!movement) return false;
  const query = registeredSemanticQueryFromPinnedView(
    view,
    movement.entityId.replace(':entity.', ':query.') + '_list',
  );
  if (!query?.legalEntityScope) return false;
  try {
    await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        [query.legalEntityScope.operand.parameterId]: company,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          matchMode: 'substring',
          pageSize: 1,
          relationLabels: [],
          search: '',
          sort: [],
        },
      },
    });
    return true;
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return false;
    throw error;
  }
}

/** LOT-TRACE-1: what is held at one place, taken off what is free there, for a
 * reader outside the engine of stock. It names nothing of what is held. */
export const unheldAtPlace =
  (pool: Pool) =>
  async (
    view: RequestRuntimeView,
    company: string,
    item: string,
    location: string,
  ): Promise<(free: bigint) => bigint> => {
    const binding = stockHoldBinding(await storageOf(pool, view));
    if (!binding) return (free) => free;
    const unheld = await moduleRead(pool, view, async (client, snapshot) =>
      heldOffFree(
        client,
        binding,
        company,
        [{ item, location }],
        await standingHoldsOnPage(client, snapshot, company),
      ),
    );
    return (free) => unheld(item, location, free);
  };

export function stockNumbersRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  // Asked one by one, each answer reads anew; a page or a press takes one
  // reader (`forPage`), which reads the bookings of a company once.
  return {
    modes: (...asked: Parameters<PageNumbers['modes']>) =>
      onePageNumbers(pool, queries).modes(...asked),
    onHand: (...asked: Parameters<PageNumbers['onHand']>) =>
      onePageNumbers(pool, queries).onHand(...asked),
    onLines: (...asked: Parameters<PageNumbers['onLines']>) =>
      onePageNumbers(pool, queries).onLines(...asked),
    backAs: (...asked: Parameters<PageNumbers['backAs']>) =>
      onePageNumbers(pool, queries).backAs(...asked),
    inStock: (...asked: Parameters<PageNumbers['inStock']>) =>
      onePageNumbers(pool, queries).inStock(...asked),
    forPage: () => onePageNumbers(pool, queries),
  };
}
type PageNumbers = ReturnType<typeof onePageNumbers>;

/**
 * What bookings keep of the items on one page. Only the types that have a unit
 * of one of those items are asked, each once.
 */
function onePageBookings(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  const bookings = bookedNumbersRead(queries);
  const items = new Set<string>();
  /** The types with a unit of an item, for every item looked up so far. */
  const typesOf = new Map<string, Set<string>>();
  const answers = new Map<string, BookedNumbers>();
  const words = new Map<BookedNumber, string>();
  const lookUp = async (view: RequestRuntimeView) => {
    const missing = [...items].filter((item) => !typesOf.has(item));
    for (const item of missing) typesOf.set(item, new Set());
    const types = bookings.types(view);
    if (!missing.length || !types.size) return;
    const storage = await storageOf(pool, view);
    for (const [entityId, relationId] of types) {
      const table = storage.entities.find((e) => e.entityId === entityId)!;
      const link = storage.relations.find((r) => r.relationId === relationId)!;
      const { rows } = await moduleRead(pool, view, (client) =>
        client.query<{ item: string }>(
          // An archived unit may still be out: it is asked about too.
          `SELECT DISTINCT ${q(link.relationColumn.physicalName)}::text AS item
             FROM ${fulfillmentTable(table)}
            WHERE tenant_id = north_star_internal.trusted_tenant_id()
              AND environment_id = north_star_internal.trusted_environment_id()
              AND ${q(link.relationColumn.physicalName)} = ANY($1::uuid[])`,
          [missing],
        ),
      );
      for (const { item } of rows) typesOf.get(item)!.add(entityId);
    }
  };
  return {
    /** Every item of the page, so that they are looked up together. */
    expect(itemIds: readonly string[]) {
      for (const item of itemIds) items.add(item.toLowerCase());
    },
    async at(
      view: RequestRuntimeView,
      company: string,
      itemId: string,
      locationId: string,
    ) {
      const item = itemId.toLowerCase();
      items.add(item);
      await lookUp(view);
      const numbers: BookedNumber[] = [];
      let unknown = false;
      for (const entityId of typesOf.get(item)!) {
        const key = `${company}/${entityId}`;
        const answer =
          answers.get(key) ?? (await bookings.of(view, company, [entityId]));
        answers.set(key, answer);
        numbers.push(...answer.at(item, locationId));
        unknown ||= answer.unknown.size > 0;
      }
      return { numbers, unknown };
    },
    async words(view: RequestRuntimeView, company: string, held: BookedNumber) {
      const said =
        words.get(held) ?? (await bookings.words(view, company, held));
      words.set(held, said);
      return said;
    },
  };
}

function onePageNumbers(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  const bookings = onePageBookings(pool, queries);
  const read = {
    /**
     * The lines of one record that take stock: how each line's item is
     * followed and which numbers are free where the line takes from. The
     * caller names lines its reader was already shown.
     */
    async onLines(
      view: RequestRuntimeView,
      where: {
        readonly company: string;
        readonly takeOperationId: string;
        readonly lineIds: readonly string[];
        /** Numbers a person typed for a line, looked up by name. */
        readonly asked?: ReadonlyMap<string, readonly string[]>;
      },
    ) {
      const found = new Map<
        string,
        {
          readonly mode: 'none' | 'batch' | 'unit';
          readonly onHand: StockNumbersAtPlace | 'withheld';
        }
      >();
      const take = frozenLineStockBindings(
        view.projections.operation.payload,
      ).find(({ operationId }) => operationId === where.takeOperationId);
      if (!take || !where.lineIds.length) return found;
      const target = await storageOf(pool, view);
      const storage = new LineStockStorage(target);
      const { host } = take.binding;
      const line = storage.entity(host.lineEntity);
      const header = storage.entity(host.entity);
      const place =
        host.location.on === 'line'
          ? `l.${storage.relation(line, host.location.relation)}`
          : `h.${storage.relation(header, host.location.relation)}`;
      const { rows } = await moduleRead(pool, view, (client) =>
        client.query<{
          id: string;
          item: string | null;
          location: string | null;
        }>(
          `SELECT l.${storage.id(line)}::text AS id, l.${storage.relation(line, host.item)}::text AS item,
                  ${place}::text AS location
             FROM ${storage.table(line)} l JOIN ${storage.table(header)} h
               ON h.tenant_id = l.tenant_id AND h.environment_id = l.environment_id
              AND h.${storage.company(header)} = l.${storage.company(line)}
              AND h.${storage.id(header)} = l.${storage.relation(line, host.lines)}
            WHERE l.${storage.company(line)} = $1::uuid
              AND l.${storage.id(line)} = ANY($2::uuid[])`,
          [where.company, where.lineIds],
        ),
      );
      const modes = await read.modes(view, where.company, [
        ...new Set(rows.flatMap((row) => (row.item ? [row.item] : []))),
      ]);
      for (const row of rows) {
        const mode = (row.item && modes.get(row.item)) || 'none';
        found.set(row.id, {
          mode,
          onHand:
            mode === 'none' || !row.location
              ? NOTHING_HERE
              : await read.onHand(view, {
                  company: where.company,
                  itemId: row.item!,
                  locationId: row.location,
                  asked: where.asked?.get(row.id) ?? [],
                }),
        });
      }
      return found;
    },
    /** NUMBERS-MANY-1: of the numbers typed for one item, those on hand in
     * the company already. Nothing for who may not read its movements: the
     * posting refuses them all the same. */
    async inStock(
      view: RequestRuntimeView,
      where: {
        readonly company: string;
        readonly itemId: string;
        readonly numbers: readonly string[];
      },
    ): Promise<readonly string[]> {
      const storage = await storageOf(pool, view);
      if (!(await mayReadMovements(queries, view, storage, where.company)))
        return [];
      return moduleRead(pool, view, (client) =>
        numbersInStock(
          client,
          storage,
          where.company,
          where.numbers.map((number) => ({ itemId: where.itemId, number })),
        ),
      );
    },
    /** PARTS-2: of these slip lines, those whose goods left before the company
     * began to follow their item as it does now. */
    async backAs(
      view: RequestRuntimeView,
      where: {
        readonly company: string;
        readonly slip: { readonly entityId: string; readonly recordId: string };
        readonly lineIds: readonly string[];
      },
    ): Promise<ReadonlyMap<string, 'batch' | 'unit'>> {
      const storage = await storageOf(pool, view);
      const found = new Map<string, 'batch' | 'unit'>();
      if (!where.lineIds.length || !numbersKnown(storage)) return found;
      return moduleRead(pool, view, async (client) => {
        const moved = await linesMoved(
          client,
          where.company,
          where.slip,
          where.lineIds,
        );
        const followed = await itemFollowed(
          client,
          storage,
          where.company,
          [...moved.values()].map(({ item }) => item),
        );
        for (const [line, { at, item }] of moved) {
          const { mode, since } = followed(item);
          if (mode !== 'none' && recordedBefore(at, since))
            found.set(line, mode);
        }
        return found;
      });
    },
    /** How the company follows each of these; no company, no answer. */
    async modes(
      view: RequestRuntimeView,
      company: string | null,
      itemIds: readonly string[],
    ): Promise<ReadonlyMap<string, FollowedMode>> {
      bookings.expect(itemIds);
      const storage = await storageOf(pool, view);
      if (company === null || !itemIds.length || !numbersKnown(storage))
        return new Map();
      const followed = await moduleRead(pool, view, (client) =>
        itemFollowed(client, storage, company, itemIds),
      );
      return new Map(
        itemIds.map((item) => [item.toLowerCase(), followed(item).mode]),
      );
    },
    async onHand(
      view: RequestRuntimeView,
      where: {
        readonly company: string;
        readonly itemId: string;
        readonly locationId: string;
        /** Numbers a person typed or chose: always looked up, however many. */
        readonly asked?: readonly string[];
      },
    ): Promise<StockNumbersAtPlace | 'withheld'> {
      const storage = await storageOf(pool, view);
      if (!(await mayReadMovements(queries, view, storage, where.company)))
        return 'withheld';
      const binding = stockHoldBinding(storage);
      const movement = storage.entities.find((entity) =>
        STOCK_PART.move.is(entity.entityId),
      )!;
      const m = (name: string) =>
        q(fulfillmentColumn(movement, `inventory_movement_${name}`));
      const context = trustedContextForRequestRuntimeView(view);
      // BOOKED-NUMBER-1: what the reader may see that a booking keeps here.
      const { numbers: booked, unknown } = await bookings.at(
        view,
        where.company,
        where.itemId,
        where.locationId,
      );
      const asked = new Set(
        (where.asked ?? []).map((number) =>
          canonicalStockTrackingNumber(number),
        ),
      );
      const keptFor = new Map<string, string>();
      for (const held of booked)
        if (asked.has(held.number) && !keptFor.has(held.number))
          keptFor.set(
            held.number,
            await bookings.words(view, where.company, held),
          );
      return moduleRead(pool, view, async (client) => {
        const { rows } = await client.query<{ number: string; held: string }>(
          `SELECT ${m('tracking_number')} AS number, sum(${m('quantity_delta')})::text AS held
             FROM ${fulfillmentTable(movement)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${q(movement.legalEntity!.column)} = $3
              AND ${m('item_id')} = $4 AND ${m('location_id')} = $5
              AND ${m('tracking_number')} IS NOT NULL AND archived_at IS NULL
            GROUP BY 1 HAVING sum(${m('quantity_delta')}) > 0 ORDER BY 1`,
          [
            context.tenantId,
            context.environmentId,
            where.company,
            where.itemId,
            where.locationId,
          ],
        );
        const free = new Map(
          rows.map((row) => [row.number, fulfillmentQuantity(plain(row.held))]),
        );
        if (binding) {
          const r = (name: string) =>
            q(fulfillmentColumn(binding.reservation, `reservation_${name}`));
          const f = (name: string) =>
            q(
              fulfillmentColumn(binding.movement, `inventory_movement_${name}`),
            );
          const line = binding.shipmentLine;
          const held = optionalColumn(
            binding.reservation,
            'reservation_tracking_number',
          );
          // What each numbered hold still keeps, as the posting kernel counts
          // it: goods that came back under a used-up hold are kept again.
          const holds = held
            ? await client.query<{ number: string; left: string }>(
                `SELECT h.${q(held)} AS number,
                        trim_scale(h.${r('quantity')}${
                          line
                            ? ` - coalesce((
                          SELECT sum(-m.${f('quantity_delta')})
                            FROM ${fulfillmentTable(line)} sl
                            JOIN ${fulfillmentTable(binding.movement)} m
                              ON m.tenant_id = sl.tenant_id AND m.environment_id = sl.environment_id
                             AND m.${q(binding.movement.legalEntity!.column)} = sl.${q(line.legalEntity!.column)}
                             AND m.${f('source_line')} = sl.record_id::text
                             AND m.${f('source_type')} = 'shipment' AND m.archived_at IS NULL
                           WHERE sl.tenant_id = h.tenant_id AND sl.environment_id = h.environment_id
                             AND sl.${q(fulfillmentRelation(binding, line, 'shipment_line_reservation'))} = h.record_id
                        ), 0)`
                            : ''
                        })::text AS left
                   FROM ${fulfillmentTable(binding.reservation)} h
                  WHERE h.tenant_id = $1 AND h.environment_id = $2
                    AND h.${q(binding.reservation.legalEntity!.column)} = $3
                    AND h.${r('item_id')} = $4 AND h.${r('location_id')} = $5
                    AND h.${r('state')} LIKE ANY(ARRAY['%_active','%_partially_consumed','%_consumed'])
                    AND h.${q(held)} IS NOT NULL AND h.archived_at IS NULL`,
                [
                  context.tenantId,
                  context.environmentId,
                  where.company,
                  where.itemId,
                  where.locationId,
                ],
              )
            : { rows: [] };
          for (const hold of holds.rows) {
            const number = canonicalNumber(hold.number);
            if (number !== null && free.has(number))
              free.set(
                number,
                free.get(number)! - fulfillmentQuantity(hold.left),
              );
          }
        }
        for (const { number } of booked)
          if (free.has(number))
            free.set(number, free.get(number)! - fulfillmentQuantity('1'));
        // LOT-TRACE-1: a held number, or any at a held place, is not free.
        const holds = await standingHolds(client, where.company);
        const around = holds.places.size
          ? await placesAround(client, storage, [where.locationId])
          : null;
        const kept = [...(around?.values() ?? [])].some((places) =>
          places.some((place) => holds.places.has(place)),
        );
        const held = new Set(
          [...free.keys()].filter(
            (number) =>
              kept || holds.numbers.has(heldNumberKey(where.itemId, number)),
          ),
        );
        for (const number of held) free.set(number, 0n);
        // SHOP-STOCK-1: what ends first is listed first; without a date nothing
        // changes place.
        const dates = await lotDatesOf(client, where.company, where.itemId);
        const open = firstToExpireFirst(
          [...free].flatMap(([number, quantity]) =>
            quantity > 0n ? [{ number, quantity }] : [],
          ),
          dates,
        ).map(({ number, quantity }) => [number, quantity] as const);
        const bookedAway = new Set(
          booked.flatMap(({ number }) =>
            (free.get(number) ?? 1n) > 0n ? [] : [number],
          ),
        ).size;
        const over = open.reduce(
          (sum, [number, quantity]) =>
            dates.get(number)?.expired ? sum + quantity : sum,
          0n,
        );
        const listed = open.slice(0, LISTED_STOCK_NUMBERS);
        const shown = new Set(listed.map(([number]) => number));
        return {
          shelf: `${where.itemId}/${where.locationId}`.toLowerCase(),
          total: open.length,
          ...(bookedAway && { booked: bookedAway }),
          ...(held.size && { held: held.size }),
          ...(over > 0n && { expired: fulfillmentDecimal(over) }),
          ...(unknown && { bookingsUnknown: true as const }),
          rows: [
            ...listed,
            ...[...free].filter(
              ([number]) => asked.has(number) && !shown.has(number),
            ),
          ].map(([number, quantity]) => ({
            number,
            free: fulfillmentDecimal(quantity > 0n ? quantity : 0n),
            ...(keptFor.has(number) && { booked: keptFor.get(number)! }),
            ...(held.has(number) && { held: true as const }),
            ...dates.get(number),
          })),
        };
      });
    },
  };
  return read;
}

/** A numeric's text without its column scale. */
function plain(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
}
