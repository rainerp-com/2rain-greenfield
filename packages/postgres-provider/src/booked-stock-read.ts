/**
 * BOOKED-STOCK-1: how much of the stock a booking holds at each place and how
 * much is left, for one item or for every item of a company. A record type that
 * is also stock (`documentStock/v6`, effect `transfer`) names its item; every
 * fact is read through the signed-in person's own queries, so their grants and
 * company decide. A person who may not read the units is told that and gets no
 * figure; a read that fails for another reason says so in its own words; nothing
 * here is guessed or shown as 0. What bookings hold comes as totals from the
 * database, in one read however many units there are.
 *
 * It decides nothing: the database refuses the movement itself
 * (`booking_stock_keep`, migration 0259).
 */
import { BOOKING_AVAILABILITY_BINDING } from '@north-star/canonical-model';
import { z } from 'zod';
import {
  freeToTake,
  type BookedStock,
  type BookedStockRow,
} from '../../canonical-model/src/booked-stock.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import { isStockAvailabilityBinding } from './fulfillment-read-model.js';

/** Places one page reads; the page says how many it leaves out. */
const MOST_PLACES = 50;
/** Units one page names; the others are counted beside them. */
const MOST_NAMES = 100;
/** Shown in a sentence with a fixed limit, whatever the record is called. */
const LONGEST_NAME = 60;
const DAY = 86_400_000;
type Unit = { entityId: string; recordId: string; out: boolean };

const UNAVAILABLE = 'BOOKED_STOCK_UNAVAILABLE';
const unavailable = (): never => {
  throw new Error(UNAVAILABLE);
};
/** Refused by policy, or by the booking engine's own two permission checks. */
const isDenied = (error: unknown): boolean =>
  error instanceof SemanticQueryPolicyDeniedError ||
  (error instanceof Error && error.message === 'booking.endpointUnavailable');
/**
 * The booking engine answered that it cannot say this here, such as for a type
 * with a rule on which work may use a unit (`booking.eligibilityWorkRequired`),
 * or the type has no such read. A lost connection or a mistake in the program
 * is neither, and stays an error.
 */
const isUnanswered = (error: unknown): boolean =>
  error instanceof Error &&
  !isDenied(error) &&
  (error.message === UNAVAILABLE ||
    ((error as { code?: unknown }).code === 'P0001' &&
      error.message.startsWith('booking.')));
const queryOf = (entityId: string, verb: 'get' | 'list') =>
  `${entityId.replace(':entity.', ':query.')}_${verb}`;

const HeldNumber = z.object({
  /** In its canonical form, as movements store it. */
  number: z.string().min(1),
  recordId: z.uuid(),
  out: z.boolean(),
  /** Since when, in the wall time of the calendar it was booked in. */
  from: z.string().optional(),
  /** The booked-for record, only for a person who may read its type. */
  work: z.object({ entityId: z.string(), recordId: z.uuid() }).optional(),
});
/** `booking_stock_shown` (0242, 0254, 0259): totals of one type in one company. */
const Held = z.object({
  stock: z.object({
    places: z.array(
      z.object({
        itemId: z.uuid(),
        locationId: z.uuid(),
        count: z.int().positive(),
        units: z.array(z.object({ recordId: z.uuid(), out: z.boolean() })),
        numbers: z.array(HeldNumber).optional(),
      }),
    ),
    uncounted: z.array(
      z.object({
        itemId: z.uuid().nullable(),
        count: z.int().positive(),
        units: z.array(z.uuid()),
      }),
    ),
    /** KIND-COUNT-1: where some of a kind are asked for by kind. */
    askedByKind: z
      .array(z.object({ itemId: z.uuid(), locationId: z.uuid() }))
      .optional(),
  }),
});

/** Every record type whose units are stock, with its link to the item. */
function unitTypes(view: RequestRuntimeView): ReadonlyMap<string, string> {
  const types = new Map<string, string>();
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const block =
      'documentPosting' in operation ? operation.documentPosting : undefined;
    if (
      operation.lifecycle === 'active' &&
      block &&
      'effect' in block &&
      block.effect === 'transfer'
    )
      types.set(block.header.entity, block.roles.item);
  }
  return types;
}

/** The type's own read of what is free (`availabilityIds`, by its binding). */
function availabilityOf(view: RequestRuntimeView, entityId: string) {
  const { queries } = view.projections.query.payload as unknown as {
    queries: readonly {
      queryId: string;
      lifecycle: string;
      sourceEntityId?: string;
      readModel?: {
        binding?: string;
        resultFields: Record<string, string>;
      };
    }[];
  };
  const found = queries.find(
    (query) =>
      query.lifecycle === 'active' &&
      query.sourceEntityId === entityId &&
      query.readModel?.binding === BOOKING_AVAILABILITY_BINDING,
  );
  const metric = found?.readModel?.resultFields.availability;
  return found && metric ? { queryId: found.queryId, metric } : unavailable();
}

/** The posted balances, and the same with what live reservations hold there,
 * by the release's one stock read model; without reservations, none. */
function balancesOf(view: RequestRuntimeView, ns: string) {
  const { queries } = view.projections.query.payload as unknown as {
    queries: readonly {
      queryId: string;
      lifecycle: string;
      readModel?: { binding?: string; resultFields: Record<string, string> };
    }[];
  };
  const model = queries.find(
    (query) =>
      query.lifecycle === 'active' &&
      isStockAvailabilityBinding(query.readModel?.binding),
  );
  const fieldId = model?.readModel?.resultFields.reserved;
  return {
    queryId: `${ns}:query.posted_stock_balance_list`,
    reserved: model && fieldId ? { queryId: model.queryId, fieldId } : null,
  };
}

/** One record, or the first page of a list, of one company, as this person. */
function readsOf(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
) {
  const scoped = (queryId: string): Record<string, ImmutableJsonValue> => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    if (!scope) return {};
    return {
      [scope.operand.parameterId]:
        scope.cardinality === 'exactlyOne' ? company : [company],
    };
  };
  const one = async (
    queryId: string,
    recordId: string,
    more: Record<string, ImmutableJsonValue> = {},
  ): Promise<SemanticRecordDto> => {
    const read = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: { ...scoped(queryId), recordId, ...more },
    });
    return read.outcome === 'exact' && read.records.length === 1
      ? read.records[0]!
      : unavailable();
  };
  /** The first page of a list; `whole` refuses one that has a second. */
  const list = async (
    queryId: string,
    whole: boolean,
    fields?: readonly { fieldId: string; value: string }[],
  ) => {
    const read = requireSharedListResult<SemanticRecordDto>(
      await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          ...scoped(queryId),
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            search: '',
            sort: [],
            relationLabels: [],
            ...(fields && { fieldFilters: fields }),
          },
        },
      }),
    );
    const { fieldFilters, hasMore } = read.listCoverage;
    // A narrowing the read did not apply would count another item's stock.
    if (
      (whole && hasMore) ||
      fields?.some(
        (asked) =>
          !fieldFilters?.some(
            (applied) =>
              applied.fieldId === asked.fieldId &&
              applied.value === asked.value,
          ),
      )
    )
      return unavailable();
    return read.records;
  };
  return { one, list };
}

/** What bookings hold of one type in one company, or null when it has no unit. */
async function heldOf(
  { one, list }: ReturnType<typeof readsOf>,
  view: RequestRuntimeView,
  entityId: string,
  now: number,
) {
  // Any one unit of the company: the answer's totals cover them all.
  const [unit] = await list(queryOf(entityId, 'list'), false);
  if (!unit) return null;
  const { queryId, metric } = availabilityOf(view, entityId);
  const answer = await one(queryId, unit.recordId, {
    availability: {
      from: new Date(now).toISOString(),
      until: new Date(now + DAY).toISOString(),
    },
  });
  return Held.parse(answer.values[metric]).stock;
}

/** BOOKED-NUMBER-1: a booked unit's own lot or serial number at a place. */
export type BookedNumber = z.infer<typeof HeldNumber>;

/** What a reader may know of booked numbers in one company, read once. */
export interface BookedNumbers {
  readonly at: (itemId: string, locationId: string) => readonly BookedNumber[];
  /** Types that could not answer here: nothing is said of their units. */
  readonly unknown: ReadonlySet<string>;
}

/**
 * The booked numbers of a company, and the words for the booking that keeps
 * one, all through this person's own reads. None when they may not read
 * bookings: the database then refuses the movement itself. A type whose
 * bookings cannot be read here is named, and never stops the page that asks.
 */
export function bookedNumbersRead(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  clock: () => number = Date.now,
) {
  const read = {
    /** Every type whose units are stock, with its link to the item. */
    types: unitTypes,
    /** Of the named types, or of all; one read for each type. */
    async of(
      view: RequestRuntimeView,
      company: string,
      types: Iterable<string> = unitTypes(view).keys(),
    ): Promise<BookedNumbers> {
      const reads = readsOf(queries, view, company);
      const places = new Map<string, BookedNumber[]>();
      const unknown = new Set<string>();
      for (const entityId of types)
        try {
          const stock = await heldOf(reads, view, entityId, clock());
          for (const { itemId, locationId, numbers } of stock?.places ?? []) {
            const key = `${itemId}/${locationId}`;
            places.set(key, [...(places.get(key) ?? []), ...(numbers ?? [])]);
          }
        } catch (error) {
          if (isUnanswered(error)) unknown.add(entityId);
          else if (!isDenied(error)) throw error;
        }
      return {
        at: (itemId, locationId) =>
          places.get(`${itemId}/${locationId}`.toLowerCase()) ?? [],
        unknown,
      };
    },
    async at(
      view: RequestRuntimeView,
      company: string,
      itemId: string,
      locationId: string,
    ): Promise<readonly BookedNumber[]> {
      return (await read.of(view, company)).at(itemId, locationId);
    },
    /** "is booked for Visit 12 from 2026-12-23 09:00". */
    async words(
      view: RequestRuntimeView,
      company: string,
      { out, from, work }: BookedNumber,
    ): Promise<string> {
      const record =
        work &&
        (await readsOf(queries, view, company)
          .one(queryOf(work.entityId, 'get'), work.recordId)
          .catch(() => null));
      const field = work?.entityId.replace(':entity.', ':field.');
      const name = String(
        record?.values[`${field!}_name`] ??
          record?.values[`${field!}_number`] ??
          '',
      ).trim();
      return `is ${out ? 'out on a booking' : 'booked'} for ${
        name.slice(0, LONGEST_NAME) || 'a record you may not see'
      }${from ? ` from ${from}` : ''}`;
    },
  };
  return read;
}

/** One place where bookings hold something of an item, and how many units. */
export interface BookedPlace {
  readonly itemId: string;
  readonly locationId: string;
  readonly count: number;
}

export function bookedStockRead(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  clock: () => number = Date.now,
) {
  /**
   * PART-FOR-JOB-1: only how many units bookings hold at each place, by the
   * same read. Null when no record type is also stock; `withheld` when this
   * person may not read the units, or they could not be read.
   */
  const places = async (
    view: RequestRuntimeView,
    company: string,
  ): Promise<readonly BookedPlace[] | 'withheld' | null> => {
    const types = unitTypes(view);
    if (!types.size) return null;
    try {
      const held = await placesOf(
        view,
        readsOf(queries, view, company),
        null,
        types,
      );
      return [
        ...[...held.places].map(([key, place]) => ({
          ...place,
          askedByKind: held.asked.has(key),
        })),
        // Nothing is booked there by its name.
        ...[...held.asked]
          .filter(([key]) => !held.places.has(key))
          .map(([, at]) => ({ ...at, count: 0, units: [], askedByKind: true })),
      ];
    } catch {
      return 'withheld';
    }
  };
  /** Null when no record type of this application is also stock. */
  const stock = async (
    view: RequestRuntimeView,
    company: string,
    itemId: string | null,
  ): Promise<BookedStock | null> => {
    const types = unitTypes(view);
    if (!types.size) return null;
    try {
      return await stockOf(view, company, itemId, types);
    } catch (error) {
      return { status: isDenied(error) ? 'withheld' : 'failed' };
    }
  };
  return Object.assign(stock, { places });

  /** What bookings hold, by item and place, over every type of unit. */
  async function placesOf(
    view: RequestRuntimeView,
    reads: ReturnType<typeof readsOf>,
    itemId: string | null,
    types: ReadonlyMap<string, string>,
  ) {
    const places = new Map<
      string,
      { itemId: string; locationId: string; count: number; units: Unit[] }
    >();
    const uncounted = { count: 0, units: [] as Unit[] };
    const asked = new Map<string, { itemId: string; locationId: string }>();
    for (const entityId of types.keys()) {
      const stock = await heldOf(reads, view, entityId, clock());
      if (!stock) continue;
      for (const held of stock.places) {
        if (itemId !== null && held.itemId !== itemId) continue;
        const key = `${held.itemId}/${held.locationId}`;
        const place = places.get(key) ?? { ...held, count: 0, units: [] };
        place.count += held.count;
        place.units.push(...held.units.map((u) => ({ entityId, ...u })));
        places.set(key, place);
      }
      for (const at of stock.askedByKind ?? [])
        asked.set(`${at.itemId}/${at.locationId}`, at);
      for (const loose of stock.uncounted) {
        if (itemId !== null && loose.itemId !== itemId) continue;
        uncounted.count += loose.count;
        uncounted.units.push(
          ...loose.units.map((recordId) => ({
            entityId,
            recordId,
            out: false,
          })),
        );
      }
    }
    return { places, uncounted, asked };
  }

  async function stockOf(
    view: RequestRuntimeView,
    company: string,
    itemId: string | null,
    types: ReadonlyMap<string, string>,
  ): Promise<BookedStock> {
    const reads = readsOf(queries, view, company);
    const { one, list } = reads;
    const { places, uncounted } = await placesOf(view, reads, itemId, types);

    let names = MOST_NAMES;
    /** Null: over the limit, or a unit this person may not read. */
    const nameOf = async ({ entityId, recordId }: Unit) => {
      if (names-- <= 0) return null;
      const read = await one(queryOf(entityId, 'get'), recordId).catch(
        () => null,
      );
      const name =
        read?.values[`${entityId.replace(':entity.', ':field.')}_name`];
      return read ? String(name ?? '') || 'Unit' : null;
    };
    const [ns] = [...types.keys()][0]!.split(':');
    const field = (name: string) => `${ns!}:field.${name}`;
    const balances = balancesOf(view, ns!);
    const rows: BookedStockRow[] = [];
    for (const place of [...places.values()].slice(0, MOST_PLACES)) {
      const filters = [
        { fieldId: field('posted_stock_balance_item_id'), value: place.itemId },
        {
          fieldId: field('posted_stock_balance_location_id'),
          value: place.locationId,
        },
      ];
      const sum = (found: readonly SemanticRecordDto[], fieldId: string) =>
        found.reduce(
          (total, row) =>
            total + fulfillmentQuantity(String(row.values[fieldId])),
          0n,
        );
      // Reservations are a right of their own: without it the booked figures
      // stand, and what is free is not said.
      const reservedRows = balances.reserved
        ? await list(balances.reserved.queryId, true, filters).catch(
            (error: unknown) => {
              if (isDenied(error)) return null;
              throw error;
            },
          )
        : [];
      const stockRows =
        balances.reserved && reservedRows
          ? reservedRows
          : await list(balances.queryId, true, filters);
      const onHand = sum(
        stockRows,
        field('posted_stock_balance_posted_quantity'),
      );
      const booked = fulfillmentQuantity(String(place.count));
      const reserved = !reservedRows
        ? null
        : balances.reserved
          ? sum(reservedRows, balances.reserved.fieldId)
          : 0n;
      const named = async (kind: 'item' | 'location', id: string) =>
        String(
          (await one(queryOf(`${ns!}:entity.${kind}`, 'get'), id)).values[
            field(`${kind}_name`)
          ] ?? '',
        );
      const units: { name: string; out: boolean }[] = [];
      for (const unit of place.units) {
        const name = await nameOf(unit);
        if (name !== null) units.push({ name, out: unit.out });
      }
      rows.push({
        item: await named('item', place.itemId),
        place: await named('location', place.locationId),
        onHand: fulfillmentDecimal(onHand),
        booked: fulfillmentDecimal(booked),
        reserved: reserved === null ? null : fulfillmentDecimal(reserved),
        free:
          reserved === null
            ? null
            : fulfillmentDecimal(freeToTake(onHand, booked, reserved)),
        units: units.toSorted((a, b) => a.name.localeCompare(b.name)),
        moreUnits: place.count - units.length,
      });
    }
    const loose: string[] = [];
    for (const unit of uncounted.units) {
      const name = await nameOf(unit);
      if (name !== null) loose.push(name);
    }
    return {
      status: 'ready',
      rows: rows.toSorted(
        (a, b) =>
          a.item.localeCompare(b.item) || a.place.localeCompare(b.place),
      ),
      morePlaces: Math.max(0, places.size - MOST_PLACES),
      uncounted: { count: uncounted.count, names: loose.toSorted() },
    };
  }
}
