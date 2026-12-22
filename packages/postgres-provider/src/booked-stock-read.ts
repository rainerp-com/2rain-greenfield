/**
 * BOOKED-STOCK-1: how much of the stock a booking holds at each place and how
 * much is left, for one item or for every item of a company. A record type that
 * is also stock (`documentStock/v6`, effect `transfer`) names its item; every
 * fact is read through the signed-in person's own queries, so their grants and
 * company decide. A person who may not read the units is told that and gets no
 * figure; nothing here is guessed or shown as 0.
 *
 * It decides nothing: the database refuses the movement itself
 * (`booking_stock_keep`, migration 0231).
 */
import {
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_AVAILABILITY_MAX_AMONG,
} from '@north-star/canonical-model';
import { z } from 'zod';
import {
  heldAtPlaces,
  type BookedStock,
  type HeldUnit,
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
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';

/** More units than a page can read whole are not summed in part. */
const ASKED = BOOKING_AVAILABILITY_MAX_AMONG + 1;
const MAXIMUM_UNITS = 6 * ASKED;
const DAY = 86_400_000;

class TooMany extends Error {}
const unavailable = (): never => {
  throw new Error('BOOKED_STOCK_UNAVAILABLE');
};
const queryOf = (entityId: string, verb: 'get' | 'list') =>
  `${entityId.replace(':entity.', ':query.')}_${verb}`;

const Held = z.object({
  resources: z.array(
    z.object({
      recordId: z.uuid(),
      stock: z.discriminatedUnion('held', [
        z.object({ held: z.literal(false) }),
        z.object({
          held: z.literal(true),
          out: z.boolean(),
          itemId: z.uuid(),
          locationId: z.uuid(),
        }),
      ]),
    }),
  ),
  omitted: z.literal(0),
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

export function bookedStockRead(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  clock: () => number = Date.now,
) {
  /** Null when no record type of this application is also stock. */
  return async (
    view: RequestRuntimeView,
    company: string,
    itemId: string | null,
  ): Promise<BookedStock | null> => {
    const types = unitTypes(view);
    if (!types.size) return null;
    try {
      return { status: 'ready', rows: await rowsOf(view, company, itemId) };
    } catch (error) {
      return { status: error instanceof TooMany ? 'tooMany' : 'withheld' };
    }
  };

  async function rowsOf(
    view: RequestRuntimeView,
    company: string,
    itemId: string | null,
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
    const all = async (
      queryId: string,
      narrowed: {
        readonly reference?: { relationId: string; recordId: string };
        readonly fields?: { fieldId: string; value: string }[];
      },
      most: number,
    ) => {
      const rows: SemanticRecordDto[] = [];
      let cursor: string | null = null;
      do {
        const read: ReturnType<
          typeof requireSharedListResult<SemanticRecordDto>
        > = requireSharedListResult(
          await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              ...scoped(queryId),
              includeArchived: false,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor,
                matchMode: 'substring',
                pageSize: 100,
                search: '',
                sort: [],
                relationLabels: [],
                ...(narrowed.reference && {
                  referenceScope: narrowed.reference,
                }),
                ...(narrowed.fields && { fieldFilters: narrowed.fields }),
              },
            },
          }),
        );
        // A narrowing the read did not apply would count another item's stock.
        const { referenceScope, fieldFilters } = read.listCoverage;
        if (
          (narrowed.reference &&
            (referenceScope?.relationId !== narrowed.reference.relationId ||
              referenceScope.recordId !== narrowed.reference.recordId)) ||
          narrowed.fields?.some(
            (asked) =>
              !fieldFilters?.some(
                (applied) =>
                  applied.fieldId === asked.fieldId &&
                  applied.value === asked.value,
              ),
          )
        )
          return unavailable();
        rows.push(...read.records);
        if (rows.length > most) throw new TooMany();
        const next = read.listCoverage.nextCursor;
        if (read.listCoverage.hasMore && (next === null || next === cursor))
          return unavailable();
        cursor = next;
      } while (cursor !== null);
      return rows;
    };

    const held: HeldUnit[] = [];
    for (const [entityId, relationId] of unitTypes(view)) {
      const units = await all(
        queryOf(entityId, 'list'),
        itemId === null ? {} : { reference: { relationId, recordId: itemId } },
        MAXIMUM_UNITS,
      );
      if (!units.length) continue;
      const names = new Map(
        units.map((unit) => [
          unit.recordId,
          String(
            unit.values[`${entityId.replace(':entity.', ':field.')}_name`] ??
              '',
          ),
        ]),
      );
      const { queryId, metric } = availabilityOf(view, entityId);
      const ids = [...names.keys()];
      const from = new Date(clock()).toISOString();
      const until = new Date(clock() + DAY).toISOString();
      for (let at = 0; at < ids.length; at += ASKED) {
        const [anchor, ...among] = ids.slice(at, at + ASKED);
        const answer = await one(queryId, anchor!, {
          availability: { from, until, among },
        });
        for (const { recordId, stock } of Held.parse(answer.values[metric])
          .resources)
          if (stock.held)
            held.push({
              entityId,
              recordId,
              name: names.get(recordId) ?? '',
              out: stock.out,
              itemId: stock.itemId,
              locationId: stock.locationId,
            });
      }
    }
    const [ns] = [...unitTypes(view).keys()][0]!.split(':');
    const field = (name: string) => `${ns!}:field.${name}`;
    const rows = [];
    for (const units of heldAtPlaces(held).values()) {
      const { itemId: item, locationId } = units[0]!;
      const filters = [
        { fieldId: field('posted_stock_balance_item_id'), value: item },
        {
          fieldId: field('posted_stock_balance_location_id'),
          value: locationId,
        },
      ];
      const balances = await all(
        `${ns!}:query.posted_stock_balance_list`,
        { fields: filters },
        100,
      );
      const onHand = balances.reduce(
        (sum, row) =>
          sum +
          fulfillmentQuantity(
            String(row.values[field('posted_stock_balance_posted_quantity')]),
          ),
        0n,
      );
      const booked = fulfillmentQuantity(String(units.length));
      const named = async (kind: 'item' | 'location', id: string) =>
        String(
          (await one(queryOf(`${ns!}:entity.${kind}`, 'get'), id)).values[
            field(`${kind}_name`)
          ] ?? '',
        );
      rows.push({
        item: await named('item', item),
        place: await named('location', locationId),
        onHand: fulfillmentDecimal(onHand),
        booked: fulfillmentDecimal(booked),
        free: fulfillmentDecimal(onHand > booked ? onHand - booked : 0n),
        units: units
          .map(({ name, out }) => ({ name, out }))
          .toSorted((a, b) => a.name.localeCompare(b.name)),
      });
    }
    return rows.toSorted(
      (a, b) => a.item.localeCompare(b.item) || a.place.localeCompare(b.place),
    );
  }
}
