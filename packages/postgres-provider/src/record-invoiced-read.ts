/**
 * REPAIR-EDGES-1: the two directions of the link a bill already stores
 * (`platform.open_item_supplied_lines.sources`, 0082 and 0159).
 *
 * - `recordInvoicedRead`: what was invoiced from one record, for its margin
 *   panel. The stored link says only WHICH invoice lines came from the record;
 *   the state and every amount are read through the signed-in person's own
 *   queries. Anything refused, withheld or incomplete answers `withheld`: a
 *   figure is never guessed and never 0 instead. The link is found by the
 *   record itself, so a billed line that was removed since, or a button that
 *   was retired, still counts; and what the person may read is asked first,
 *   so the answer to somebody who may not is the same whether or not anything
 *   was billed, and looking records no denied read.
 * - `raisedFromRead`: the records an unvoided bill or invoice was raised from.
 *
 * Neither decides anything and neither writes.
 */
import type { Pool, PoolClient } from 'pg';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import {
  decimalUnits,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import type { RecordInvoiced } from '../../canonical-model/src/record-invoiced.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { billingPlansIn } from './billing-quote.js';
import { inBatches } from './line-stock-position-read.js';
import { withTrustedRequestRead } from './request-context.js';

/** More than a page can read whole is withheld, never summed in part. */
const MAXIMUM_ROWS = 1000;
const MAXIMUM_INVOICES = 50;
/** The records one invoice lists; the rest are counted in words. */
const MAXIMUM_SOURCES = 50;

type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
export interface SuppliedLine {
  readonly lineId: string;
  readonly itemId: string;
  /** The document type, where the stored key names it. */
  readonly documentEntityId?: string | null;
}
/** The stored link, read as the ERP's own login. */
export interface InvoiceLinks {
  /**
   * Live (not voided, not withdrawn) invoice lines drafted from a record or
   * from its lines, removed ones included.
   */
  linesOf(
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ): Promise<readonly SuppliedLine[]>;
  /** The records an invoice's live lines were drafted from. */
  sourcesOf(
    view: RequestRuntimeView,
    itemId: string,
  ): Promise<readonly RecordKey[]>;
}

const unavailable = (): never => {
  throw new Error('RECORD_INVOICED_UNAVAILABLE');
};
const getOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_get`;
const listOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;

const keyPrefix = (...parts: readonly string[]) =>
  `${JSON.stringify(parts).slice(0, -1)},`;

export function storedInvoiceLinks(pool: Pool): InvoiceLinks {
  const reading = <T>(
    view: RequestRuntimeView,
    read: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      read,
    );
  return {
    // A button's bill keeps the record in its key, fourth, and names only the
    // line as its source (`billKey`; `$taken` where it bills what was taken).
    // A collected record or a price rule names the record as its source.
    // A record never changes company, so its keys are all in this one.
    linesOf: (view, company, record) =>
      reading(
        view,
        async (client) =>
          (
            await client.query<SuppliedLine>(
              `SELECT line_id::text AS "lineId", item_id::text AS "itemId", max(document) AS "documentEntityId"
                 FROM (SELECT line_id, item_id, NULL AS document
                         FROM platform.open_item_supplied_by_source($3, $4)
                       UNION ALL
                       SELECT s.line_id, s.item_id,
                              CASE WHEN k.named THEN s.supply_key::jsonb->>2 END
                         FROM (VALUES ($5::text, true), ($6::text, false)) k(prefix, named)
                        CROSS JOIN LATERAL platform.open_item_supplied_by_key_prefix($1, $2, k.prefix) s
                        WHERE NOT s.released AND s.supply_key::jsonb->>3 = $4::uuid::text) found
                GROUP BY 1, 2 ORDER BY 2, 1`,
              [
                DOCGEN_CAPABILITY,
                company,
                record.entityId,
                record.recordId,
                keyPrefix(record.entityId),
                keyPrefix('$taken', record.entityId),
              ],
            )
          ).rows,
      ),
    // A bill keeps its source header beside each line (`header_fence`); a
    // supplier that keeps none names the record itself as its first source.
    sourcesOf: (view, itemId) =>
      reading(
        view,
        async (client) =>
          (
            await client.query<RecordKey>(
              `SELECT DISTINCT coalesce(f.header_fence->0, s.sources->0)->>'entityId' AS "entityId",
                      coalesce(f.header_fence->0, s.sources->0)->>'recordId' AS "recordId"
                 FROM platform.open_item_supplied_of($1) s
                 JOIN platform.open_item_supplied_fences($1) f USING (line_id)
                WHERE NOT s.released
                ORDER BY 1, 2`,
              [itemId],
            )
          ).rows,
      ),
  };
}

/** Every item type of the release, by its own issue. */
function itemTypes(view: RequestRuntimeView): readonly OpenItemTypeBinding[] {
  const types = new Map<string, OpenItemTypeBinding>();
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const binding = 'openItem' in operation ? operation.openItem : undefined;
    if (isOpenItemIssue(binding))
      types.set(binding.item.entityId, binding.item);
  }
  return [...types.values()];
}
const isInvoice = (item: OpenItemTypeBinding) =>
  item.direction === 'receivable' && item.side === 'debit' && !!item.lines;

interface SurfacePayload {
  readonly documentGenerations?: readonly {
    readonly sourceEntityId: string;
    readonly target: {
      readonly kind?: string;
      readonly documentEntityId?: string;
      readonly lines?: { readonly relationId?: string };
      readonly sources?: readonly { readonly entityId?: string }[];
    };
  }[];
  readonly surfaces?: readonly {
    readonly surfaceRole?: string;
    readonly dataSourceQueryId?: string;
    readonly composition?: {
      readonly children?: readonly {
        readonly parent?: {
          readonly ownership?: string;
          readonly relationId?: string;
          readonly value?: { readonly source?: string };
        };
      }[];
    };
  }[];
}

/**
 * The record's own line tables: those a button bills now, and those its page
 * shows. Somebody who may not read them is not shown what they were billed at.
 */
function lineRelations(view: RequestRuntimeView, entityId: string): string[] {
  const payload = view.projections.surface.payload as SurfacePayload;
  return [
    ...new Set([
      ...(payload.documentGenerations ?? []).flatMap((generation) =>
        generation.sourceEntityId === entityId &&
        generation.target.kind === 'bill' &&
        generation.target.lines?.relationId
          ? [generation.target.lines.relationId]
          : [],
      ),
      ...(payload.surfaces ?? [])
        .filter(
          (surface) =>
            surface.surfaceRole === 'record' &&
            surface.dataSourceQueryId === getOf(entityId),
        )
        .flatMap((surface) =>
          (surface.composition?.children ?? []).flatMap(({ parent }) =>
            parent?.ownership === 'parentScopedChild' &&
            parent.value?.source === 'record' &&
            parent.relationId
              ? [parent.relationId]
              : [],
          ),
        ),
    ]),
  ];
}
const lineEntityOf = (relationId: string) =>
  relationId.replace(':relation.', ':entity.').replace(/_parent$/u, '');

/** The document types a button or a price rule of this release bills it to. */
function billedTo(view: RequestRuntimeView, entityId: string): Set<string> {
  const payload = view.projections.surface.payload as SurfacePayload;
  return new Set([
    ...(payload.documentGenerations ?? []).flatMap(
      ({ sourceEntityId, target }) =>
        target.kind === 'bill' &&
        sourceEntityId === entityId &&
        target.documentEntityId
          ? [target.documentEntityId]
          : target.kind === 'collect' &&
              target.sources?.some((source) => source.entityId === entityId)
            ? // Collect is pressed on the invoice it fills.
              [sourceEntityId]
            : [],
    ),
    ...billingPlansIn(payload).flatMap(({ bindings }) =>
      bindings?.drafts &&
      registeredSemanticQueryFromPinnedView(view, bindings.quoteQueryId)
        ?.sourceEntityId === entityId
        ? [bindings.drafts.documentEntityId]
        : [],
    ),
  ]);
}

async function readRecord(
  queries: Queries,
  view: RequestRuntimeView,
  company: string,
  key: RecordKey,
): Promise<SemanticRecordDto | null> {
  const queryId = getOf(key.entityId);
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (
    definition?.queryType !== 'get' ||
    definition.sourceEntityId !== key.entityId ||
    definition.legalEntityScope?.cardinality === 'nonEmptySet'
  )
    return unavailable();
  const read = await queries.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId,
    arguments: {
      recordId: key.recordId,
      includeArchived: true,
      ...(definition.legalEntityScope && {
        [definition.legalEntityScope.operand.parameterId]: company,
      }),
    },
  });
  if (read.outcome === 'not-found') return null;
  const [row] = read.records;
  if (read.outcome !== 'exact' || row?.recordId !== key.recordId)
    return unavailable();
  return row;
}

/** Every live line of one invoice, whole or not at all. */
async function readLines(
  queries: Queries,
  view: RequestRuntimeView,
  company: string,
  entityId: string,
  relationId: string,
  recordId: string,
): Promise<readonly SemanticRecordDto[]> {
  const queryId = listOf(entityId);
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (
    definition?.queryType !== 'list' ||
    definition.sourceEntityId !== entityId ||
    definition.legalEntityScope?.cardinality !== 'exactlyOne'
  )
    return unavailable();
  const rows: SemanticRecordDto[] = [];
  let cursor: string | null = null;
  do {
    const read: ReturnType<typeof requireSharedListResult<SemanticRecordDto>> =
      requireSharedListResult(
        await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            [definition.legalEntityScope.operand.parameterId]: company,
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: definition.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: [],
              parentScope: { relationId, recordId },
            } as unknown as ImmutableJsonValue,
          },
        }),
      );
    const applied = read.listCoverage.parentScope;
    if (applied?.relationId !== relationId || applied.recordId !== recordId)
      return unavailable();
    rows.push(...read.records);
    const next = read.listCoverage.nextCursor;
    if (
      rows.length > MAXIMUM_ROWS ||
      (read.listCoverage.hasMore &&
        (!read.records.length || next === null || next === cursor))
    )
      return unavailable();
    cursor = next;
  } while (cursor !== null);
  return rows;
}

/** A stored value; one the person may not read stops the whole figure. */
function cell(row: SemanticRecordDto, fieldId: string): string | null {
  if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
    return unavailable();
  const value = row.values[fieldId];
  return value === null || value === undefined || value === ''
    ? null
    : String(value);
}
const money = (units: bigint, scale: number) => {
  const [whole, fraction = ''] = unitsDecimal(units).split('.');
  return scale ? `${whole!}.${fraction.padEnd(scale, '0')}` : whole!;
};

export function recordInvoicedRead(queries: Queries, links: InvoiceLinks) {
  return async (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ): Promise<RecordInvoiced | null> => {
    try {
      const may = async (queryId: string) =>
        (await queries.previewEligibility(view, queryId, company)) ===
        'eligible';
      const billed = billedTo(view, record.entityId);
      // A type the person may not read, an invoice's lines included, is never
      // asked, so a document of it is found by nobody below and the whole
      // figure is withheld.
      const types: OpenItemTypeBinding[] = [];
      const every = itemTypes(view);
      for (const item of every)
        if (
          (await may(getOf(item.entityId))) &&
          (!isInvoice(item) || (await may(listOf(item.lines!.entityId))))
        )
          types.push(item);
        else if (isInvoice(item) && billed.has(item.entityId))
          return unavailable();
      // Said before anything is looked for: whoever may read no invoice at
      // all hears the same whether or not something was billed.
      if (every.some(isInvoice) && !types.some(isInvoice)) return unavailable();
      for (const relationId of lineRelations(view, record.entityId))
        if (!(await may(listOf(lineEntityOf(relationId)))))
          return unavailable();
      const supplied = (await links.linesOf(view, company, record)).filter(
        ({ documentEntityId }) => {
          // A supplier's bill raised from the record is not an invoice.
          const item = every.find((type) => type.entityId === documentEntityId);
          return !item || isInvoice(item);
        },
      );
      if (!supplied.length)
        return billed.size
          ? { status: 'ready', totals: [], invoices: [] }
          : null;
      const itemIds = [...new Set(supplied.map((line) => line.itemId))];
      if (itemIds.length > MAXIMUM_INVOICES) return unavailable();
      const invoices: (Extract<
        RecordInvoiced,
        { status: 'ready' }
      >['invoices'][number] & { units: bigint; scale: number })[] = [];
      for (const itemId of itemIds) {
        let found: [OpenItemTypeBinding, SemanticRecordDto] | null = null;
        for (const item of types) {
          const row = await readRecord(queries, view, company, {
            entityId: item.entityId,
            recordId: itemId,
          });
          if (!row) continue;
          found = [item, row];
          break;
        }
        if (!found) return unavailable();
        const [item, row] = found;
        // A supplier's bill raised from the record is not an invoice.
        if (!isInvoice(item) || !item.lines) continue;
        const state = cell(row, item.stateFieldId);
        // Voided since the link was read: not invoiced.
        if (state === item.states.void) continue;
        const issued = state !== item.states.draft;
        // A draft somebody archived will never be sent.
        if (row.archived && !issued) continue;
        const wanted = new Set(
          supplied
            .filter((line) => line.itemId === itemId)
            .map((line) => line.lineId),
        );
        const mine = (
          await readLines(
            queries,
            view,
            company,
            item.lines.entityId,
            item.lines.relationId,
            itemId,
          )
        ).filter((line) => wanted.has(line.recordId));
        // An issued line cannot leave its invoice; a drafted one can.
        if (issued && mine.length !== wanted.size) return unavailable();
        if (!mine.length) continue;
        let units = 0n;
        for (const line of mine)
          units += decimalUnits(
            cell(line, item.lines.amountFieldId) ?? unavailable(),
          );
        invoices.push({
          entityId: item.entityId,
          recordId: itemId,
          number: cell(row, item.numberFieldId),
          currency: cell(row, item.currencyFieldId) ?? unavailable(),
          amount: money(units, item.scale),
          issued,
          units,
          scale: item.scale,
        });
      }
      const currencies = [...new Set(invoices.map((i) => i.currency))].sort();
      return {
        status: 'ready',
        totals: currencies.map((currency) => {
          const own = invoices.filter((i) => i.currency === currency);
          const scale = Math.max(...own.map((i) => i.scale));
          const sum = (issued: boolean) =>
            money(
              own
                .filter((i) => i.issued === issued)
                .reduce((total, i) => total + i.units, 0n),
              scale,
            );
          return { currency, invoiced: sum(true), draft: sum(false) };
        }),
        invoices: invoices.map(
          ({ entityId, recordId, number, currency, amount, issued }) => ({
            entityId,
            recordId,
            number,
            currency,
            amount,
            issued,
          }),
        ),
      };
    } catch {
      return { status: 'withheld' };
    }
  };
}

/**
 * The records a bill or invoice was raised from. `record` is null when the
 * person may not open it: the page then says so and names nothing. `more` is
 * how many the page does not list.
 */
export function raisedFromRead(queries: Queries, links: InvoiceLinks) {
  return async (
    view: RequestRuntimeView,
    company: string,
    invoice: RecordKey,
  ): Promise<{
    readonly records: readonly {
      readonly entityId: string;
      readonly record: SemanticRecordDto | null;
    }[];
    readonly more: number;
  }> => {
    if (!itemTypes(view).some((item) => item.entityId === invoice.entityId))
      return { records: [], more: 0 };
    const sources = await links.sourcesOf(view, invoice.recordId);
    const listed = sources.slice(0, MAXIMUM_SOURCES);
    return {
      more: sources.length - listed.length,
      records: await inBatches(listed, async (source) => ({
        entityId: source.entityId,
        record: await queries
          .previewEligibility(view, getOf(source.entityId), company)
          .then((may) =>
            may === 'eligible'
              ? readRecord(queries, view, company, source)
              : null,
          )
          .catch(() => null),
      })),
    };
  };
}
