/**
 * COUNT-ORDER-1: a posted count that was made later than something else that is
 * about to post at the same place.
 *
 * A count says what lies there at its own moment. When a later one is posted and
 * stands, it has already seen whatever an earlier one found missing, so posting
 * the earlier one's difference too would take the same piece off twice. The same
 * holds for taking a count back that a later one already built on.
 *
 * Keyed by the stock alone (item, place, lot or serial). It is asked of the
 * count's own records, not of the ledger: in the books a count's movement is
 * dated the day of the press, and the moment it was counted is what decides.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  canonicalNumber,
  fulfillmentColumn,
  fulfillmentOption,
  fulfillmentTable,
  optionalColumn,
  quoteFulfillmentIdentifier as quoted,
} from './fulfillment.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  readRecordLabels,
  recordLabel,
  recordLabelFields,
  typeReadQuery,
  UNOPENABLE_RECORD,
} from './record-labels.js';
import { withRecordWrite } from './record-writer-transaction.js';

export interface CountedStock {
  readonly itemId: string;
  readonly locationId: string;
  /** As typed or as kept: both are read as one. */
  readonly trackingNumber?: string | null | undefined;
}
export interface LaterCount {
  readonly countId: string;
  readonly countedAt: string;
}
interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}
type Found<Stock> = readonly (Stock & { readonly later: LaterCount })[];

const NAMED = 3;

const entityOf = (target: StorageTargetPayloadV1, local: string) =>
  target.entities.find(({ entityId }) => entityId.endsWith(`:entity.${local}`));

/** The columns a count is read by; null in a design that has no counts. */
function countColumns(target: StorageTargetPayloadV1) {
  const count = entityOf(target, 'stock_count');
  const line = entityOf(target, 'stock_count_line');
  if (!count || !line) return null;
  const relation = (local: string) => {
    const found = target.relations.find(({ relationId }) =>
      relationId.endsWith(`:relation.${local}`),
    );
    if (!found)
      throw new InventoryPostingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `stock count storage lacks ${local}`,
      );
    return quoted(found.relationColumn.physicalName);
  };
  const field = (local: string) => quoted(fulfillmentColumn(count, local));
  const number = optionalColumn(line, 'stock_count_line_tracking_number');
  return {
    count: fulfillmentTable(count),
    line: fulfillmentTable(line),
    countId: quoted(count.recordIdentity.column),
    countArchived: quoted(count.archive.archivedAtColumn),
    countCompany: quoted(count.legalEntity!.column),
    lineArchived: quoted(line.archive.archivedAtColumn),
    lineCompany: quoted(line.legalEntity!.column),
    countedAt: field('stock_count_counted_at'),
    kind: field('stock_count_kind'),
    location: field('stock_count_location_id'),
    recordedAt: field('stock_count_recorded_at'),
    state: field('stock_count_state'),
    item: quoted(fulfillmentColumn(line, 'stock_count_line_item_id')),
    number: number === null ? null : quoted(number),
    session: relation('stock_count_line_session'),
    supersedes: relation('stock_count_supersedes'),
    posted: fulfillmentOption(count, 'stock_count_state', 'posted'),
    reversal: fulfillmentOption(count, 'stock_count_kind', 'reversal'),
  };
}

const keyOf = ({ itemId, locationId, trackingNumber }: CountedStock) =>
  [
    itemId.toLowerCase(),
    locationId.toLowerCase(),
    canonicalNumber(trackingNumber) ?? '',
  ].join('\u001f');

/**
 * Each of these stocks that a posted, standing count counted after `since`,
 * with the last such count. Read as the module role. A count that was taken back
 * does not stand, and taking one back is not counting. Whoever posts holds the
 * stock locks of the items it asks about, and so did whoever posted the other
 * count: of two at once the second one sees the first.
 */
export async function countedAfter<Stock extends CountedStock>(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  scope: Scope,
  company: string,
  stocks: readonly Stock[],
  since: string,
): Promise<Found<Stock>> {
  const c = countColumns(target);
  if (!c || !stocks.length) return [];
  const { rows } = await client.query<{
    item: string;
    location: string;
    number: string | null;
    countId: string;
    countedAt: Date;
  }>(
    `SELECT l.${c.item}::text AS item, c.${c.location}::text AS location,
            ${c.number ? `l.${c.number}` : 'NULL::text'} AS number,
            c.${c.countId}::text AS "countId", c.${c.countedAt} AS "countedAt"
       FROM ${c.line} l
       JOIN ${c.count} c
         ON c.tenant_id = l.tenant_id AND c.environment_id = l.environment_id
        AND c.${c.countCompany} = l.${c.lineCompany}
        AND c.${c.countId} = l.${c.session}
      WHERE l.tenant_id = $1 AND l.environment_id = $2
        AND l.${c.lineCompany} = $3
        AND l.${c.item} = ANY($4::uuid[])
        AND l.${c.lineArchived} IS NULL
        AND c.${c.location} = ANY($5::uuid[])
        AND c.${c.countedAt} > $6::timestamptz
        AND c.${c.state} = $7 AND c.${c.kind} <> $8
        AND c.${c.countArchived} IS NULL
        AND NOT EXISTS (
          SELECT FROM ${c.count} back
           WHERE back.tenant_id = $1 AND back.environment_id = $2
             AND back.${c.countCompany} = $3
             AND back.${c.supersedes} = c.${c.countId}
             AND back.${c.state} = $7 AND back.${c.kind} = $8
             AND back.${c.countArchived} IS NULL)
      ORDER BY c.${c.countedAt}, c.${c.countId}`,
    [
      scope.tenantId,
      scope.environmentId,
      company,
      [...new Set(stocks.map(({ itemId }) => itemId))],
      [...new Set(stocks.map(({ locationId }) => locationId))],
      since,
      c.posted,
      c.reversal,
    ],
  );
  const last = new Map(
    rows.map((row) => [
      keyOf({
        itemId: row.item,
        locationId: row.location,
        trackingNumber: row.number,
      }),
      { countId: row.countId, countedAt: row.countedAt.toISOString() },
    ]),
  );
  return stocks.flatMap((stock) => {
    const later = last.get(keyOf(stock));
    return later ? [{ ...stock, later }] : [];
  });
}

/** One count that is about to post, as far as this question goes. */
export interface PostingCount {
  readonly company: string;
  readonly locationId: string;
  readonly countedAt: string;
  /** The count it takes back whole; null for a count or a correction. */
  readonly takesBack: string | null;
  readonly lines: readonly {
    readonly line: string;
    readonly itemId: string;
    readonly trackingNumber?: string | null | undefined;
    /** What posting it changes; a line that changes nothing does no harm. */
    readonly difference: string;
  }[];
}
interface CountedLine extends CountedStock {
  readonly line: string;
}

/**
 * The lines of this count whose stock a later count already settled. A count is
 * measured by its own moment. Taking one back is measured by the moment it was
 * posted: only a count made after that has it in its figures, so a count that
 * was wrongly posted behind a later one can still be taken back.
 */
export async function settledLater(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  scope: Scope,
  count: PostingCount,
): Promise<Found<CountedLine>> {
  const stocks = count.lines
    .filter(({ difference }) => !/^-?0(?:\.0+)?$/u.test(difference))
    .map(({ line, itemId, trackingNumber }) => ({
      line,
      itemId,
      trackingNumber: trackingNumber ?? null,
      locationId: count.locationId,
    }));
  if (!stocks.length) return [];
  let since: string | undefined = count.countedAt;
  if (count.takesBack !== null) {
    const c = countColumns(target)!;
    since = (
      await client.query<{ at: Date | null }>(
        `SELECT ${c.recordedAt} AS at FROM ${c.count}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${c.countCompany} = $3 AND ${c.countId} = $4`,
        [scope.tenantId, scope.environmentId, count.company, count.takesBack],
      )
    ).rows[0]?.at?.toISOString();
    // Not a posted count: the engine's own check says so.
    if (since === undefined) return [];
  }
  return countedAfter(client, target, scope, count.company, stocks, since);
}

/** The refusal of the engine and of Review. The lines travel in the details as
 * far as the page's own side, which names what this person may read. */
export function countedLaterError(
  found: Found<CountedLine>,
  takesBack: boolean,
): InventoryPostingError {
  return new InventoryPostingError(
    'INVENTORY_COUNTED_LATER',
    takesBack
      ? 'a later posted count already counted what this one left, so it cannot be taken back alone'
      : 'a later posted count of the same stock stands, so this one would book its difference twice',
    {
      [FOUND]: JSON.stringify(found),
      ...(takesBack && { takesBack: 'yes' }),
    },
  );
}
const FOUND = 'countedLater';

interface Reader {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
}

/** Names as this person's own reads show them. */
async function namesFor(
  reader: Reader,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  stocks: Found<CountedStock>,
) {
  const count = entityOf(target, 'stock_count')!.entityId;
  const ns = count.split(':')[0]!;
  const read = (entityId: string, ids: string[]) =>
    readRecordLabels(reader.queryGateway, view, entityId, ids, company, true);
  const items = await read(
    `${ns}:entity.item`,
    stocks.map(({ itemId }) => itemId),
  );
  const places = await read(
    `${ns}:entity.location`,
    stocks.map(({ locationId }) => locationId),
  );
  // The count itself is read whole, so its moment is told only to a person who
  // may read that too, not to one who may see names alone.
  const counts = new Map<string, { name: string; at: string | null }>();
  const get = typeReadQuery(view, count);
  for (const id of get
    ? new Set(stocks.map(({ later }) => later.countId))
    : []) {
    const row = await reader.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: get!.queryId,
        arguments: {
          recordId: id,
          ...(get!.legalEntityScope && {
            [get!.legalEntityScope.operand.parameterId]: company,
          }),
        },
      })
      .then((answer) => answer.records.find((one) => one.recordId === id))
      // A read that is refused shows nothing.
      .catch(() => undefined);
    const name = recordLabel(row, recordLabelFields(view, count));
    const counted = `${ns}:field.stock_count_counted_at`;
    const at = row?.withheldFieldIds?.includes(counted)
      ? undefined
      : row?.values[counted];
    if (row && name !== UNOPENABLE_RECORD)
      counts.set(id, { name, at: typeof at === 'string' ? at : null });
  }
  const { zone } = await withRecordWrite(
    reader.pool,
    trustedContextForRequestRuntimeView(view),
    (client) => companyAccountHorizon(client, company),
  );
  const named = (
    names: ReadonlyMap<string, string>,
    id: string,
    unread: string,
  ) => {
    const name = names.get(id);
    return name === undefined || name === UNOPENABLE_RECORD ? unread : name;
  };
  return {
    item: ({ itemId, trackingNumber }: CountedStock) =>
      named(items, itemId, 'a product you cannot open') +
      (trackingNumber ? ` number ${trackingNumber}` : ''),
    place: ({ locationId }: CountedStock) =>
      named(places, locationId, 'a place you cannot open'),
    /** Neither number nor moment to a person who may not read the count. */
    count: ({ countId }: LaterCount) => {
      const count = counts.get(countId);
      return (
        count && {
          name: count.name,
          moment: count.at === null ? null : companyMomentWords(count.at, zone),
        }
      );
    },
  };
}

const more = (left: number, one: string, many: string) =>
  left > 0 ? ` and ${String(left)} more ${left === 1 ? one : many}` : '';

/** The refusal in words, for the person who pressed; any other error is null. */
export async function countedLaterRefusal(
  error: unknown,
  reader: Reader,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
): Promise<InventoryPostingError | null> {
  if (
    !(error instanceof InventoryPostingError) ||
    error.code !== 'INVENTORY_COUNTED_LATER' ||
    !error.details[FOUND]
  )
    return null;
  const found = JSON.parse(error.details[FOUND]) as Found<CountedLine>;
  const shown = found.slice(0, NAMED);
  const names = await namesFor(reader, view, target, company, shown);
  const lines =
    shown
      .map((line) => {
        const count = names.count(line.later);
        return `line ${line.line}, ${names.item(line)}, by ${count ? `count ${count.name}${count.moment ? ` of ${count.moment}` : ''}` : 'a later count you cannot open'}`;
      })
      .join('; ') + more(found.length - shown.length, 'line', 'lines');
  const sentence = error.details.takesBack
    ? `This count cannot be taken back alone. What it left was counted again since: ${lines}. Taking it back would change stock that was counted. Nothing was posted and stock did not change. Take the later count back first. Or put this one away with Cancel count and, if something is still wrong, count again or write an adjustment.`
    : `This was counted again later, and that count is posted: ${lines}. Posting this one too would book the same difference twice. Nothing was posted and stock did not change. Put this count away with Cancel count. If something is still wrong, count again or write an adjustment.`;
  return new InventoryPostingError(error.code, sentence, { sentence });
}

/**
 * Before the yes to a document that moves stock at a moment of its own: which of
 * its stock a posted count counted after that moment. It is no refusal, goods
 * are often written down late; '' when there is nothing to say.
 */
export async function countedLaterWords(
  reader: Reader,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  effectiveAt: string,
  stocks: readonly CountedStock[],
): Promise<string> {
  const context = trustedContextForRequestRuntimeView(view);
  const found = await withRecordWrite(reader.pool, context, (client) =>
    withModuleRuntimeRole(client, () =>
      countedAfter(client, target, context, company, stocks, effectiveAt),
    ),
  );
  const each = [...new Map(found.map((one) => [keyOf(one), one])).values()];
  if (!each.length) return '';
  const shown = each.slice(0, NAMED);
  const names = await namesFor(reader, view, target, company, shown);
  const said = shown.map((stock) => {
    const count = names.count(stock.later);
    return `${names.item(stock)} at ${names.place(stock)}${count ? `${count.moment ? ` on ${count.moment}` : ''} (count ${count.name})` : ''}`;
  });
  return ` Counted later than the moment of this document: ${said.join('; ')}${more(each.length - shown.length, 'product', 'products')}; the stock there will differ from what was counted.`;
}
