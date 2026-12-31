import { isStockAvailabilityBinding } from './fulfillment-read-model.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView as IssuedRequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  fulfillmentDecimal,
  fulfillmentProjectionIdentity,
  fulfillmentQuantity,
} from './fulfillment.js';
import type { ReservationPlaceFigures } from './reservation-capacity.js';
import type { ReservationLineRead } from './reservation-line-read.js';

/**
 * BUILDER-RESERVE-PLACE-1: the stock figures of a read line's item at its
 * place, read through the actor's issued view and the release's own queries.
 * It writes and holds nothing.
 *
 * The release decides what is read. Its stock read model (the query whose
 * read model has the fulfillment `stock` binding) names the posted stock
 * list, the reservations list, the reservation balance get and, where the
 * release states location status, the location get. No order or sale type is
 * named: reservations are counted at the item and place whatever they cover.
 *
 * - On hand is the one posted balance of the item at the place, in the
 *   line's exact unit, read through the stock read model itself. That model's
 *   own `reserved` and `available` (`fulfillment-read-model.ts`) are kept.
 * - Held is recounted here from every reservation of the item at the place,
 *   paged to the end: each one's remaining balance, in the same unit; a draft
 *   with no balance yet holds nothing, as in the read model; any other
 *   reservation without a balance makes the figures unavailable. Released and
 *   consumed reservations hold what their balance still states (nothing when
 *   fully consumed). The recount must equal the read model's `reserved`.
 * - Usable is the location's status, as the read model judges it.
 * - The balance is read again at the end and must not have changed.
 *
 * Whatever cannot be read exactly is `unavailable`, never a partial or
 * guessed total: a denied read, an unknown or row-narrowing query policy, a
 * missing or duplicated balance, a missing reservation balance, an
 * incomplete page, a unit that differs, a stale release or a changed balance.
 *
 * Limit: a shared list result does not state whether current policy
 * narrowed its rows. The caller must state the narrowing its gateway was
 * built with (`queryPolicyNarrowing: 'none'`); anything else is treated as
 * narrowed, as the gateway treats an executor it never told.
 */
export interface ReservationPlaceFiguresInput {
  readonly gateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly view: IssuedRequestRuntimeView;
  readonly line: ReservationLineRead;
  /** The query policy narrowing the gateway was composed with. */
  readonly queryPolicyNarrowing: 'none' | 'configured' | undefined;
}

export type ReservationPlaceUnavailable =
  | 'release'
  | 'narrowed'
  | 'binding'
  | 'access'
  | 'balance'
  | 'reservation'
  | 'incomplete'
  | 'unit'
  | 'inconsistent'
  | 'changed';

export type ReservationPlaceFiguresResult =
  | { readonly status: 'available'; readonly figures: ReservationPlaceFigures }
  | {
      readonly status: 'unavailable';
      readonly reason: ReservationPlaceUnavailable;
      readonly message: string;
    };

class Unavailable extends Error {
  constructor(
    readonly reason: ReservationPlaceUnavailable,
    message: string,
  ) {
    super(message);
  }
}
const unavailable = (
  reason: ReservationPlaceUnavailable,
  message: string,
): never => {
  throw new Unavailable(reason, message);
};

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const MAXIMUM_ROWS = 1000;

/** The release's one active stock read model, or none. */
function stockReadModel(view: IssuedRequestRuntimeView) {
  const payload = view.projections.query.payload;
  const found = (
    isRow(payload) && Array.isArray(payload.queries) ? payload.queries : []
  ).filter(
    (q): q is Row =>
      isRow(q) &&
      q.lifecycle === 'active' &&
      isRow(q.readModel) &&
      isStockAvailabilityBinding(q.readModel.binding),
  );
  if (found.length !== 1)
    unavailable('binding', 'The release states no single stock read.');
  const query = registeredSemanticQueryFromPinnedView(
    view,
    String(found[0]!.queryId),
  );
  const model =
    query && query.queryType !== 'aggregate' ? query.readModel : undefined;
  const target = (key: string) => model?.queries[key]?.targetId;
  if (
    !query ||
    !model ||
    query.queryType !== 'list' ||
    query.legalEntityScope?.cardinality !== 'exactlyOne' ||
    !target('stockReservations') ||
    !target('balances') ||
    !model.resultFields.reserved ||
    !model.resultFields.available
  )
    unavailable('binding', 'The release states no single stock read.');
  return {
    query: query!,
    reserved: model!.resultFields.reserved!,
    available: model!.resultFields.available!,
    reservations: target('stockReservations')!,
    balances: target('balances')!,
    locations: target('locations'),
  };
}

export async function readReservationPlaceFigures(
  input: ReservationPlaceFiguresInput,
): Promise<ReservationPlaceFiguresResult> {
  try {
    return { status: 'available', figures: await placeFigures(input) };
  } catch (error) {
    if (error instanceof Unavailable)
      return {
        status: 'unavailable',
        reason: error.reason,
        message: error.message,
      };
    if (error instanceof SemanticQueryPolicyDeniedError)
      return {
        status: 'unavailable',
        reason: 'access',
        message: 'You cannot read the stock at this place.',
      };
    // A read model or list contract refusal: the source is incomplete.
    if (error instanceof Error)
      return {
        status: 'unavailable',
        reason: 'incomplete',
        message: 'The stock at this place could not be read completely.',
      };
    throw error;
  }
}

async function placeFigures(
  input: ReservationPlaceFiguresInput,
): Promise<ReservationPlaceFigures> {
  const { gateway, view, line } = input;
  if (view.release.releaseId !== line.releaseId)
    unavailable('release', 'The release changed. Read the line again.');
  if (input.queryPolicyNarrowing !== 'none')
    unavailable(
      'narrowed',
      'Rows may be withheld from this reader, so no total is stated.',
    );
  const stock = stockReadModel(view);
  // A released filter can hide the same holds from both the stock projection
  // and our recount, independently of the current actor's policy.
  for (const id of [
    stock.query.queryId,
    stock.reservations,
    stock.balances,
    stock.locations,
  ]) {
    if (id === undefined) continue;
    const source = registeredSemanticQueryFromPinnedView(view, id);
    if (!source || source.queryType === 'aggregate')
      return unavailable('binding', 'A stock source is missing.');
    if (
      source.tier !== 'q0' ||
      source.filter.kind !== 'booleanPredicate' ||
      source.filter.value !== true
    )
      unavailable('narrowed', 'A released filter may hide stock or holds.');
  }
  const ns = stock.query.sourceEntityId.split(':')[0]!;
  const company = line.legalEntityId;

  const scoped = (
    queryId: string,
    args: Record<string, ImmutableJsonValue>,
  ) => {
    const query = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!query || query.queryType === 'aggregate' || query.readModel)
      unavailable('binding', 'A read is missing.');
    const scope = query!.legalEntityScope;
    if (scope?.cardinality !== 'exactlyOne')
      unavailable('binding', 'A read is not scoped to one company.');
    return gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: { ...args, [scope!.operand.parameterId]: company },
    });
  };
  /** Every row of an exactly filtered list, or unavailable. */
  const list = async (
    queryId: string,
    fieldFilters: { fieldId: string; value: string }[],
    scopeIt: (
      queryId: string,
      args: Record<string, ImmutableJsonValue>,
    ) => ReturnType<typeof scoped>,
  ) => {
    const records: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    let total: number | null = null;
    do {
      const page: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await scopeIt(queryId, {
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor,
            fieldFilters,
            matchMode: 'substring',
            pageSize: 100,
            search: '',
            sort: [],
            relationLabels: [],
          },
        }),
      );
      const coverage = page.listCoverage;
      if (
        JSON.stringify(coverage.fieldFilters) !==
          JSON.stringify(fieldFilters) ||
        coverage.truncatedByMaximum ||
        coverage.includeArchived ||
        coverage.pageOffset !== records.length ||
        (total !== null && coverage.totalCount !== total) ||
        (coverage.hasMore &&
          (!page.records.length || coverage.nextCursor === cursor))
      )
        unavailable('incomplete', 'A list was not read completely.');
      total = coverage.totalCount;
      records.push(...page.records);
      if (records.length > MAXIMUM_ROWS)
        unavailable('incomplete', 'Too many records to count exactly.');
      cursor = coverage.nextCursor;
    } while (cursor !== null);
    // Stable totals and offsets alone do not rule out overlapping pages.
    const ids = records.map((record) => record.recordId.toLowerCase());
    if (new Set(ids).size !== records.length)
      unavailable('incomplete', 'A record appeared twice in the list.');
    if (records.length !== total)
      unavailable('incomplete', 'A list was not read completely.');
    return records;
  };

  // ---- the one posted balance of the item at the place, via the read model
  const stockFilters = [
    { fieldId: `${ns}:field.posted_stock_balance_item_id`, value: line.itemId },
    {
      fieldId: `${ns}:field.posted_stock_balance_location_id`,
      value: line.locationId,
    },
  ];
  const readBalance = async () => {
    const rows = await list(
      stock.query.queryId,
      stockFilters,
      (queryId, args) =>
        gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            ...args,
            [stock.query.legalEntityScope!.operand.parameterId]: company,
          },
        }),
    );
    if (rows.length !== 1)
      unavailable(
        'balance',
        rows.length
          ? 'The item has more than one balance at this place.'
          : 'The item has no posted balance at this place.',
      );
    const row = rows[0]!;
    const v = row.values;
    if (
      v[`${ns}:field.posted_stock_balance_item_id`] !== line.itemId ||
      v[`${ns}:field.posted_stock_balance_location_id`] !== line.locationId
    )
      unavailable(
        'incomplete',
        'The balance read is for another item or place.',
      );
    if (v[`${ns}:field.posted_stock_balance_unit_id`] !== line.unit)
      unavailable('unit', `The balance is not stated in ${line.unit}.`);
    return row;
  };
  const exact = (value: ImmutableJsonValue | undefined, what: string) => {
    if (typeof value !== 'string') unavailable('incomplete', `No ${what}.`);
    return fulfillmentQuantity(value as string);
  };
  // ---- every reservation of the item at the place, and what each holds
  const reservations = await list(
    stock.reservations,
    [
      { fieldId: `${ns}:field.reservation_item_id`, value: line.itemId },
      {
        fieldId: `${ns}:field.reservation_location_id`,
        value: line.locationId,
      },
    ],
    scoped,
  );
  let held = 0n;
  for (const reservation of reservations) {
    const v = reservation.values;
    if (
      v[`${ns}:field.reservation_item_id`] !== line.itemId ||
      v[`${ns}:field.reservation_location_id`] !== line.locationId
    )
      unavailable('incomplete', 'A reservation read is for another place.');
    if (v[`${ns}:field.reservation_unit_id`] !== line.unit)
      unavailable('unit', `A reservation is not stated in ${line.unit}.`);
    const read = await scoped(stock.balances, {
      recordId: fulfillmentProjectionIdentity(
        view,
        company,
        'reservation',
        reservation.recordId,
      ),
      includeArchived: false,
    });
    const [found, ...more] = read.records;
    if (more.length)
      unavailable('reservation', 'A reservation balance is ambiguous.');
    if (!found) {
      // As the read model: a draft has no balance yet and holds nothing.
      if (
        v[`${ns}:field.reservation_state`] !==
        `${ns}:option.reservation_state_draft`
      )
        unavailable('reservation', 'A reservation balance is missing.');
      continue;
    }
    if (found.values[`${ns}:field.reservation_balance_unit_id`] !== line.unit)
      unavailable(
        'unit',
        `A reservation balance is not stated in ${line.unit}.`,
      );
    const remaining = exact(
      found.values[`${ns}:field.reservation_balance_remaining_quantity`],
      'remaining quantity',
    );
    if (remaining < 0n)
      unavailable('inconsistent', 'A reservation holds less than nothing.');
    held += remaining;
  }

  const balance = await readBalance();
  const onHand = exact(
    balance.values[`${ns}:field.posted_stock_balance_posted_quantity`],
    'posted quantity',
  );
  const modelReserved = exact(
    balance.values[stock.reserved],
    'reserved figure',
  );
  const modelAvailable = exact(
    balance.values[stock.available],
    'available figure',
  );

  // ---- the place's status, as the read model judges it
  let usable = true;
  if (stock.locations) {
    const query = registeredSemanticQueryFromPinnedView(view, stock.locations);
    if (!query || query.queryType !== 'get' || query.legalEntityScope)
      unavailable('binding', 'The release has no single place read.');
    const read = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query!.queryId,
      arguments: { recordId: line.locationId, includeArchived: false },
    });
    const [found] = read.records;
    usable =
      read.outcome === 'exact' &&
      found !== undefined &&
      found.values[`${ns}:field.location_status`] ===
        `${ns}:option.location_status_usable`;
  }

  // ---- the recount must be the read model's, and nothing changed since
  // LOT-TRACE-1: the read model leaves out what is held of the stock itself, so
  // it may say less is available than is not reserved, never more.
  if (
    held !== modelReserved ||
    (usable ? modelAvailable > onHand - held : modelAvailable !== 0n)
  )
    unavailable('inconsistent', 'The stock figures disagree; read them again.');
  const again = await readBalance();
  if (
    again.recordId !== balance.recordId ||
    again.revision !== balance.revision ||
    again.values[`${ns}:field.posted_stock_balance_posted_quantity`] !==
      balance.values[`${ns}:field.posted_stock_balance_posted_quantity`] ||
    again.values[stock.reserved] !== balance.values[stock.reserved] ||
    again.values[stock.available] !== balance.values[stock.available]
  )
    unavailable('changed', 'The stock changed while it was read.');

  return Object.freeze({
    releaseId: line.releaseId,
    legalEntityId: company,
    itemId: line.itemId,
    locationId: line.locationId,
    unit: line.unit,
    usable,
    onHand: fulfillmentDecimal(onHand),
    held: fulfillmentDecimal(usable ? onHand - modelAvailable : held),
  });
}
