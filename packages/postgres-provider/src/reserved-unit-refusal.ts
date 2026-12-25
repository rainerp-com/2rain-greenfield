/**
 * BOOKED-STOCK-1: a unit's Hand over or Return that a reservation stands in the
 * way of names the orders it is reserved for, so the person knows what to
 * release. Every name is read through that person's own queries: a reservation
 * or an order they may not read is said to exist and is not named.
 * BATCH-257: where the kernel names the lot or serial in the way
 * (LOT-SERIAL-2), only what holds THAT number is named, never every order that
 * reserves some of the item.
 */
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { InventoryPostingError } from './inventory-posting-error.js';

const MOST_NAMED = 3;
/** Shown in a sentence with a fixed limit, whatever the order was called. */
const LONGEST_NAME = 60;
const MOST_READ = 1000;

/** The orders in the way; `unnamed` is set when at least one is not shown. */
export interface ReservedFor {
  readonly names: readonly string[];
  readonly more: number;
  readonly unnamed: boolean;
}

/** "SO-1, SO-2 and an order you may not see". */
export function reservedForWords({ names, more, unnamed }: ReservedFor) {
  const parts = [
    ...names,
    ...(more ? [`${String(more)} more`] : []),
    ...(unnamed ? ['an order you may not see'] : []),
  ];
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)!}`
    : (parts[0] ?? 'an order you may not see');
}

export function reservedUnitSentence(
  phase: 'out' | 'back',
  reserved: ReservedFor,
): string {
  const who = reservedForWords(reserved);
  return `This unit cannot be ${phase === 'out' ? 'handed over' : 'returned'} yet: its stock there is reserved for ${who}. Nothing was moved. Release that reservation first, then try again.`;
}

export async function reservedUnitRefusal(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  at: { readonly company: string; readonly phase: 'out' | 'back' },
  shortage: InventoryPostingError,
): Promise<InventoryPostingError> {
  return new InventoryPostingError(
    'INVENTORY_UNIT_RESERVED',
    reservedUnitSentence(
      at.phase,
      await reservedFor(queries, view, at.company, shortage),
    ),
    shortage.details,
  );
}

/** Who holds the stock a posting was refused for, in this person's reads. */
export async function reservedFor(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  shortage: InventoryPostingError,
): Promise<ReservedFor> {
  const { itemId, locationId, trackingNumber } = shortage.details;
  const { queries: released } = view.projections.query.payload as unknown as {
    queries: readonly { queryId: string }[];
  };
  const ns = released
    .find((q) => q.queryId.endsWith(':query.reservation_list'))
    ?.queryId.split(':')[0];
  return namesOf(
    queries,
    view,
    ns,
    company,
    String(itemId),
    String(locationId),
    typeof trackingNumber === 'string' && trackingNumber
      ? canonicalStockTrackingNumber(trackingNumber)
      : null,
  ).catch(() => ({ names: [], more: 0, unnamed: true }));
}

async function namesOf(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  ns: string | undefined,
  company: string,
  itemId: string,
  locationId: string,
  number: string | null,
): Promise<ReservedFor> {
  if (!ns) return { names: [], more: 0, unnamed: true };
  const field = (name: string) => `${ns}:field.${name}`;
  const invoke = (
    name: string,
    more: Readonly<Record<string, ImmutableJsonValue>>,
  ) => {
    const queryId = `${ns}:query.${name}`;
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    return queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        ...more,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    });
  };
  const list = async (
    name: string,
    filters: Readonly<Record<string, string>>,
    /** Null where the release has no such record to name (HOLDS-HOME-1). */
    link: { relation: string; of: string; label: string } | null,
  ) => {
    const fieldFilters = Object.entries(filters).map(([id, value]) => ({
      fieldId: field(id),
      value,
    }));
    const relationId = link && `${ns}:relation.${link.relation}`;
    const rows: { row: SemanticRecordDto; id?: string; label?: string }[] = [];
    let cursor: string | null = null;
    do {
      const read: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await invoke(name, {
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor,
            fieldFilters,
            matchMode: 'substring',
            pageSize: 100,
            search: '',
            sort: [],
            relationLabels: link
              ? [
                  {
                    relationId: relationId!,
                    queryId: `${ns}:query.${link.of}_list`,
                    fieldId: field(link.label),
                  },
                ]
              : [],
          },
        }),
      );
      const { fieldFilters: applied, hasMore, nextCursor } = read.listCoverage;
      if (JSON.stringify(applied) !== JSON.stringify(fieldFilters))
        throw new Error('RESERVATIONS_UNAVAILABLE');
      for (const row of read.records) {
        const to = relationId ? row.relationLabels?.[relationId] : undefined;
        rows.push({
          row,
          ...(to?.recordId && { id: to.recordId }),
          ...(to?.label && { label: to.label }),
        });
      }
      cursor =
        hasMore && nextCursor !== cursor && rows.length < MOST_READ
          ? nextCursor
          : null;
    } while (cursor !== null);
    return rows;
  };

  const live = (
    await list(
      'reservation_list',
      { reservation_item_id: itemId, reservation_location_id: locationId },
      // Without sales orders a hold is named by its own number.
      registeredSemanticQueryFromPinnedView(
        view,
        `${ns}:query.sales_order_line_list`,
      )
        ? {
            relation: 'reservation_order_line',
            of: 'sales_order_line',
            label: 'sales_order_line_line_number',
          }
        : null,
    )
  ).filter(({ row }) => {
    const held = row.values[field('reservation_tracking_number')];
    return (
      /:option\.reservation_state_(?:active|partially_consumed)$/u.test(
        String(row.values[field('reservation_state')]),
      ) &&
      (number === null ||
        (typeof held === 'string' &&
          held !== '' &&
          canonicalStockTrackingNumber(held) === number))
    );
  });
  // An order this person may not read leaves its reservation's own number.
  const orders = new Map(
    live.some(({ id }) => id)
      ? (
          await list(
            'sales_order_line_list',
            { sales_order_line_item_id: itemId },
            {
              relation: 'sales_order_line_order',
              of: 'sales_order',
              label: 'sales_order_number',
            },
          ).catch(() => [])
        ).map(({ row, label }) => [row.recordId, label])
      : [],
  );
  const names = new Set<string>();
  let unnamed = live.length === 0;
  for (const { row, id } of live) {
    const order = id && orders.get(id);
    const number = row.values[field('reservation_number')];
    if (order) names.add(`sales order ${order.slice(0, LONGEST_NAME)}`);
    else if (typeof number === 'string')
      names.add(`reservation ${number.slice(0, LONGEST_NAME)}`);
    else unnamed = true;
  }
  return {
    names: [...names].slice(0, MOST_NAMED),
    more: Math.max(0, names.size - MOST_NAMED),
    unnamed,
  };
}
