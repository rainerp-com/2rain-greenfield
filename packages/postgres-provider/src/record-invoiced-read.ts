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
import { storageOf } from './charge-so-far.js';
import { invoiceTypesOf, suppliedBills } from './docgen-open-drafts.js';
import { LineStockStorage } from './line-stock-guard.js';
import { inBatches } from './line-stock-position-read.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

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
interface StoredLine {
  readonly lineId: string;
  readonly itemId: string;
}

export interface SuppliedLine extends StoredLine {
  readonly entityId: string;
}

const lineKey = ({ entityId, itemId, lineId }: SuppliedLine) =>
  JSON.stringify([entityId, itemId, lineId]);

function byPaper<T extends SuppliedLine>(lines: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const line of lines) {
    const id = JSON.stringify([line.entityId, line.itemId]);
    const found = groups.get(id) ?? [];
    found.push(line);
    groups.set(id, found);
  }
  return groups;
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
  /**
   * SECTIONS-ONE-BILL-1: the live, issued credit lines that take back one of
   * these invoice lines, and which of all of them name the record as the one
   * they are for (their cost link). IDs only.
   */
  creditsOf(
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
    lines: readonly SuppliedLine[],
  ): Promise<{
    readonly credits: readonly (SuppliedLine & {
      /** The typed invoice, item and line it takes back. */
      readonly of: string;
    })[];
    readonly forRecord: ReadonlySet<string>;
  }>;
  /** The records an invoice's live lines were drafted from. */
  sourcesOf(
    view: RequestRuntimeView,
    company: string,
    invoice: RecordKey,
  ): Promise<readonly RecordKey[]>;
}

const unavailable = (): never => {
  throw new Error('RECORD_INVOICED_UNAVAILABLE');
};
export const getOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_get`;
export const listOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;

export const keyPrefix = (...parts: readonly string[]) =>
  `${JSON.stringify(parts).slice(0, -1)},`;

/** Candidate links. The older lookup by source has no company argument.
 * Both the margin and payment reads verify the supply and its typed paper. */
export const storedInvoiceLinesSql = (company: string, record: RecordKey) => ({
  text: `SELECT s.line_id::text AS "lineId", s.item_id::text AS "itemId"
                 FROM platform.open_item_supplied_by_source($3, $4) s
               UNION
               SELECT s.line_id::text, s.item_id::text
                 FROM platform.open_item_supplied_by_record($1, $2, $3, $4) s
                ORDER BY 2, 1`,
  values: [DOCGEN_CAPABILITY, company, record.entityId, record.recordId],
});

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
  const owners = async (
    view: RequestRuntimeView,
    company: string,
    lines: readonly { readonly lineId: string }[],
  ) => {
    const storage = await storageOf(pool, view);
    const types = invoiceTypesOf(view.projections.operation.payload, '');
    return moduleRead(pool, view, (client) =>
      suppliedBills(
        client,
        storage,
        types,
        company,
        lines.map(({ lineId }) => lineId),
      ),
    );
  };
  return {
    // A button's bill keeps the record in its key, fourth, and names only the
    // line as its source (`billKey`; `$taken` where it bills what was taken).
    // Clocked time keeps that order too (`timeSupplyKey`) and names the record.
    // A collected record or a price rule names the record as its source.
    linesOf: async (view, company, record) => {
      const links = storedInvoiceLinesSql(company, record);
      const { rows } = await reading(view, (client) =>
        client.query<StoredLine>(
          `WITH candidates AS (${links.text})
             SELECT c.* FROM candidates c
               JOIN platform.open_item_supplied_state(ARRAY(SELECT "lineId"::uuid FROM candidates)) s
                 ON s.item_id=c."itemId"::uuid AND s.line_id=c."lineId"::uuid
              WHERE s.legal_entity_id=$2 AND NOT s.released
              ORDER BY c."itemId", c."lineId"`,
          links.values,
        ),
      );
      if (!rows.length) return [];
      const papers = await owners(view, company, rows);
      return rows.map(({ itemId, lineId }) => {
        const paper = papers.get(lineId);
        if (!paper || paper.itemId !== itemId) return unavailable();
        return { entityId: paper.binding.item.entityId, itemId, lineId };
      });
    },
    creditsOf: async (view, company, record, lines) => {
      const storage = await storageOf(pool, view);
      const at = new LineStockStorage(storage);
      const forRecord = new Set<string>();
      const credits: (SuppliedLine & { of: string })[] = [];
      const named = async (item: OpenItemTypeBinding, asked: string[]) => {
        if (!asked.length) return;
        const link = item.posting?.counterRole.costObjectLink;
        if (
          !link ||
          !storage.relations.some(
            (r) =>
              r.sourceEntityId === item.lines!.entityId &&
              r.relationId === link &&
              r.targetEntityId === record.entityId,
          )
        )
          return;
        const line = at.entity(item.lines!.entityId);
        const { rows } = await moduleRead(pool, view, (client) =>
          client.query<StoredLine>(
            `SELECT ${at.id(line)}::text AS "lineId",
                    ${at.relation(line, item.lines!.relationId, item.entityId)}::text AS "itemId"
               FROM ${at.table(line)}
              WHERE ${at.id(line)} = ANY($1::uuid[]) AND ${at.company(line)} = $2::uuid
                AND ${at.relation(line, link, record.entityId)} = $3::uuid`,
            [asked, company, record.recordId],
          ),
        );
        for (const row of rows)
          forRecord.add(lineKey({ entityId: item.entityId, ...row }));
      };
      for (const item of itemTypes(view)) {
        if (!item.lines) continue;
        if (item.credits) {
          const invoice = item.credits.invoice.entityId;
          const wanted = new Map(
            lines
              .filter((one) => one.entityId === invoice)
              .map((one) => [one.lineId, one]),
          );
          const ids = [...wanted.keys()];
          if (!ids.length) continue;
          const line = at.entity(item.lines.entityId);
          const head = at.entity(item.entityId);
          const of = at.relation(
            line,
            item.credits.lineRelationId,
            item.credits.invoice.lines.entityId,
          );
          const parent = at.relation(
            line,
            item.lines.relationId,
            item.entityId,
          );
          const bill = at.relation(
            head,
            item.credits.invoiceRelationId,
            invoice,
          );
          const { rows } = await moduleRead(pool, view, (client) =>
            client.query<{
              line: string;
              item: string;
              of: string;
              invoice: string;
            }>(
              `SELECT l.${at.id(line)}::text AS line, h.${at.id(head)}::text AS item,
                      l.${of}::text AS of, h.${bill}::text AS invoice
                 FROM ${at.table(line)} l
                 JOIN ${at.table(head)} h
                   ON (h.tenant_id,h.environment_id,h.${at.company(head)},h.${at.id(head)})
                    = (l.tenant_id,l.environment_id,l.${at.company(line)},l.${parent})
                WHERE l.${of} = ANY($1::uuid[]) AND l.${at.company(line)} = $2::uuid
                  AND l.${at.archived(line)} IS NULL AND h.${at.archived(head)} IS NULL
                  AND h.${at.column(head, item.stateFieldId)}::text <> ALL($3::text[])`,
              [ids, company, [item.states.draft, item.states.void]],
            ),
          );
          const matching = rows.filter(
            (row) => wanted.get(row.of)?.itemId === row.invoice,
          );
          credits.push(
            ...matching.map((row) => ({
              entityId: item.entityId,
              lineId: row.line,
              itemId: row.item,
              of: lineKey(wanted.get(row.of)!),
            })),
          );
          await named(
            item,
            matching.map((row) => row.line),
          );
        } else if (isInvoice(item)) {
          await named(
            item,
            lines
              .filter((line) => line.entityId === item.entityId)
              .map(({ lineId }) => lineId),
          );
        }
      }
      return { credits, forRecord };
    },
    // A bill keeps its source header beside each line (`header_fence`); a
    // supplier that keeps none names the record itself as its first source.
    sourcesOf: async (view, company, invoice) => {
      const { rows } = await reading(view, (client) =>
        client.query<RecordKey & { lineId: string }>(
          `SELECT coalesce(f.header_fence->0, s.sources->0)->>'entityId' AS "entityId",
                      coalesce(f.header_fence->0, s.sources->0)->>'recordId' AS "recordId",
                      s.line_id::text AS "lineId"
                 FROM platform.open_item_supplied_of($1) s
                 JOIN platform.open_item_supplied_fences($1) f USING (line_id)
                WHERE s.legal_entity_id=$2 AND NOT s.released
                ORDER BY 1, 2`,
          [invoice.recordId, company],
        ),
      );
      if (!rows.length) return [];
      const papers = await owners(view, company, rows);
      const records = new Map<string, RecordKey>();
      for (const { entityId, recordId, lineId } of rows) {
        const paper = papers.get(lineId);
        if (!paper || paper.itemId !== invoice.recordId) return [];
        if (!paper.live || paper.binding.item.entityId !== invoice.entityId)
          continue;
        records.set(JSON.stringify([entityId, recordId]), {
          entityId,
          recordId,
        });
      }
      return [...records.values()];
    },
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
export function billedTo(
  view: RequestRuntimeView,
  entityId: string,
): Set<string> {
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

export async function readRecord(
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
export async function readLines(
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
export function cell(row: SemanticRecordDto, fieldId: string): string | null {
  if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
    return unavailable();
  const value = row.values[fieldId];
  return value === null || value === undefined || value === ''
    ? null
    : String(value);
}
export const money = (units: bigint, scale: number) => {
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
      const supplied = await links.linesOf(view, company, record);
      if (!supplied.length)
        return billed.size
          ? { status: 'ready', totals: [], invoices: [] }
          : null;
      const papers = byPaper(supplied);
      if (papers.size > MAXIMUM_INVOICES) return unavailable();
      const taken = await links.creditsOf(view, company, record, supplied);
      // Every credited line, by its credit note, read whole or not at all; a
      // credit this person may not read leaves the sum unknown, never lower.
      const creditTypes = every.filter(
        (item) =>
          item.credits && billed.has(item.credits.invoice.entityId as string),
      );
      const mayCredits = await (async () => {
        const asked = new Set([
          ...creditTypes,
          ...taken.credits.map((one) =>
            every.find((item) => item.entityId === one.entityId)!,
          ),
        ]);
        for (const item of asked)
          if (
            !(await may(getOf(item.entityId))) ||
            !(await may(listOf(item.lines!.entityId)))
          )
            return false;
        return true;
      })();
      const creditedOf = new Map<string, { units: bigint; booked: bigint }>();
      const creditPapers = byPaper(taken.credits);
      if (creditPapers.size > MAXIMUM_INVOICES) return unavailable();
      if (mayCredits)
        for (const mine of creditPapers.values()) {
          const { entityId, itemId } = mine[0]!;
          const item = every.find((x) => x.entityId === entityId)!;
          const header = await readRecord(queries, view, company, {
            entityId,
            recordId: itemId,
          });
          if (!header || header.archived) return unavailable();
          const rows = new Map(
            (
              await readLines(
                queries,
                view,
                company,
                item.lines!.entityId,
                item.lines!.relationId,
                itemId,
              )
            ).map((row) => [row.recordId, row]),
          );
          for (const one of mine) {
            const row = rows.get(one.lineId) ?? unavailable();
            const units = decimalUnits(
              cell(row, item.lines!.amountFieldId) ?? unavailable(),
            );
            const sum = creditedOf.get(one.of) ?? { units: 0n, booked: 0n };
            creditedOf.set(one.of, {
              units: sum.units + units,
              booked:
                sum.booked + (taken.forRecord.has(lineKey(one)) ? units : 0n),
            });
          }
        }
      const invoices: (Extract<
        RecordInvoiced,
        { status: 'ready' }
      >['invoices'][number] & {
        units: bigint;
        scale: number;
        credited: bigint;
        booked: bigint;
      })[] = [];
      for (const lines of papers.values()) {
        const { entityId, itemId } = lines[0]!;
        const item = types.find((one) => one.entityId === entityId);
        if (!item) return unavailable();
        const row = await readRecord(queries, view, company, {
          entityId,
          recordId: itemId,
        });
        if (!row) return unavailable();
        // A supplier's bill raised from the record is not an invoice.
        if (!isInvoice(item) || !item.lines) continue;
        const state = cell(row, item.stateFieldId);
        // Voided since the link was read: not invoiced.
        if (state === item.states.void) continue;
        const issued = state !== item.states.draft;
        // A draft somebody archived will never be sent.
        if (row.archived && !issued) continue;
        const wanted = new Set(lines.map((line) => line.lineId));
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
        let [units, credited, booked] = [0n, 0n, 0n];
        for (const line of mine) {
          const amount = decimalUnits(
            cell(line, item.lines.amountFieldId) ?? unavailable(),
          );
          const key = lineKey({ entityId, itemId, lineId: line.recordId });
          const back = creditedOf.get(key);
          units += amount;
          credited += back?.units ?? 0n;
          booked +=
            (taken.forRecord.has(key) ? amount : 0n) - (back?.booked ?? 0n);
        }
        invoices.push({
          entityId: item.entityId,
          recordId: itemId,
          number: cell(row, item.numberFieldId),
          currency: cell(row, item.currencyFieldId) ?? unavailable(),
          amount: money(units, item.scale),
          issued,
          units,
          scale: item.scale,
          credited,
          booked,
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
          const issued = (of: 'credited' | 'booked') =>
            money(
              own.reduce((total, i) => total + (i.issued ? i[of] : 0n), 0n),
              scale,
            );
          return {
            currency,
            invoiced: sum(true),
            draft: sum(false),
            credited: mayCredits ? issued('credited') : null,
            booked: issued('booked'),
          };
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
    const sources = await links.sourcesOf(view, company, invoice);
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
