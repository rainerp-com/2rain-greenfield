/**
 * The reading half of `notice-source.ts`: each view that tells somebody is asked
 * now, through the gateway, as the person looking. Whom a link names is resolved
 * by the server from the signed-in session, as for every view that says "mine".
 * It keeps nothing and writes nothing.
 */
import { comparedFigures } from '../../canonical-model/src/figure-columns.js';
import { linkedListQueryId } from '../../canonical-model/src/linked-view-filter.js';
import {
  NOTICE,
  NOTICE_LIMIT,
  NOTICE_PROVIDER,
  noticePartId,
  tellingSources,
  tellingViews,
  type TellingView,
} from '../../canonical-model/src/notice-source.js';
import { isViewerOperand } from '../../canonical-model/src/surface-presentation-schema.js';
import { SharedListContractError } from '../../runtime/src/list-behavior/contract.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SOURCE_LIST_PAGE,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { NAME_KEPT, SourceListRefusal } from './engine-read-common.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
  type EngineShownAt,
} from './engine-source-reads.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/** Views asked at a time. */
const AT_ONCE = 4;

interface Told {
  /** Null: rows of an engine, which are of no record type. */
  readonly entityId: string | null;
  readonly view: TellingView['view'];
  readonly records: readonly SemanticRecordDto[];
  readonly title: string | undefined;
  /** The title is kept from the person: that is said in its place. */
  readonly unnamed: boolean;
}
class TooMany extends Error {}
/** What one view may take of the time that is left: a slow one is too long, and
 * the others, and the list itself, still have theirs. */
const SHARE = 0.6;
async function inTime<T>(
  milliseconds: number,
  work: () => Promise<T>,
): Promise<T> {
  if (!Number.isFinite(milliseconds)) return work();
  let timer: NodeJS.Timeout | undefined;
  const working = work();
  // It may still fail when nobody waits for it any more.
  working.catch(() => undefined);
  try {
    return await Promise.race([
      working,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TooMany()), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
type Engines = EngineShownAt['view']['engines'];

type Page = ReturnType<typeof requireSharedListResult<SemanticRecordDto>>;
type Query = NonNullable<ReturnType<typeof registeredQueryFromPinnedView>>;

/** Pages of one view, asked as its own page asks them for this person. */
export function pagesOf(
  {
    view: request,
    company,
    queryGateway,
  }: Pick<EngineShownAt, 'view' | 'company' | 'queryGateway'>,
  query: Query,
  { view, list }: Pick<TellingView, 'view' | 'list'>,
): (cursor: string | null, pageSize: number) => Promise<Page> {
  const scope = query.legalEntityScope;
  const engine = comparedFigures(view.conditions);
  const fixed = view.filters.filter(({ value }) => !isViewerOperand(value));
  const mine = view.filters.filter(({ value }) => isViewerOperand(value));
  const linked = (view.linked ?? []).map((one) => ({
    fieldId: one.field,
    queryId: linkedListQueryId(list.columns, one.relation),
    relationId: one.relation,
    values: one.values,
    ...(one.except && { except: true as const }),
  }));
  return async (cursor, pageSize) =>
    requireSharedListResult(
      await queryGateway.invoke(request as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          includeArchived: false,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor,
            pageSize,
            search: '',
            matchMode: 'substring',
            sort: [],
            relationLabels: [],
            ...(mine.length && {
              viewerFilters: mine.map(({ field, value }) => ({
                fieldId: field,
                operand: value,
              })),
            }),
            ...(fixed.length && {
              fieldFilters: fixed.map(({ field, value }) => ({
                fieldId: field,
                value,
              })),
            }),
            ...(linked.length && { linkedFilters: linked }),
            ...(view.conditions && { conditions: view.conditions }),
            // START-1: the rows of an engine, by the list a page makes of them.
            ...(list.source && {
              source: list.source.sourceId,
              ...(list.source.days && { sourceDays: list.source.days }),
            }),
            // Over a source these are its own columns, and nothing to work out.
            ...(engine.length && !list.source && { engine }),
          },
        } as never,
      }),
    );
}

const isTooMany = (error: unknown): boolean =>
  error instanceof SourceListRefusal && error.code === 'SOURCE_LIST_TOO_MANY';

/** Null where something the view goes by is not this person's to see. */
async function orKept<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (
      error instanceof SemanticQueryPolicyDeniedError ||
      (error instanceof SharedListContractError &&
        error.code === 'LIST_FIELD_NOT_AUTHORIZED')
    )
      return null;
    throw error;
  }
}

/** Every record of one view, as its page would list them for this person. */
async function recordsOf(
  at: EnginePrepareAsk,
  queryId: string,
  telling: TellingView,
): Promise<Told | null> {
  const query = registeredQueryFromPinnedView(at.view, queryId);
  if (!query) return null;
  const { view, list } = telling;
  const pageOf = pagesOf(at, query, telling);
  const records = await orKept(async () => {
    const found: SemanticRecordDto[] = [];
    for (let cursor: string | null = null, more = true; more;) {
      if (at.remaining() <= 1 || found.length > NOTICE_LIMIT)
        throw new TooMany();
      const page: Page = await pageOf(
        cursor,
        list.source
          ? Math.min(SOURCE_LIST_PAGE, query.maximumResultCount)
          : query.maximumResultCount,
      );
      found.push(...page.records);
      cursor = page.listCoverage.nextCursor;
      more = cursor !== null;
    }
    return found;
  });
  if (!records) return null;
  if (list.source) {
    // Its columns were asked for by the list itself: one that is kept from the
    // person is not among the values, and its name neither.
    const named = list.columns.find(({ role }) => role === 'title')?.field;
    return { entityId: null, view, records, title: named, unnamed: false };
  }
  const title = list.columns.find(({ role }) => role === 'title')?.field;
  const hidden = await at.queryGateway.previewWithheldFields(
    at.view as never,
    query.queryId,
    query.legalEntityScope ? [at.company] : [],
  );
  return {
    entityId: query.sourceEntityId,
    view,
    records,
    title,
    unnamed: title !== undefined && hidden.has(title),
  };
}

/** When something a view goes by last changed on each of its records. */
async function lastChanged(
  { view, pool }: EnginePrepareAsk,
  told: Told,
): Promise<ReadonlyMap<string, string>> {
  if (told.records.length === 0 || told.entityId === null) return new Map();
  const { filters, linked, conditions } = told.view;
  const goesBy = [
    ...new Set(
      JSON.stringify([
        filters.map(({ field }) => field),
        (linked ?? []).map(({ relation }) => relation),
        conditions?.where ?? null,
      ]).match(
        /[a-z][a-z0-9.]*:(?:field|relation|derived_state_field)\.[a-z0-9_.-]+/gu,
      ) ?? [],
    ),
  ].map((id) => auditFieldId(id));
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const { rows } = await client.query<{ id: string; at: Date }>(
        `SELECT d.record_id AS id, max(d.recorded_at) AS at
           FROM platform.trust_business_change_documents d
          WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
            AND d.record_id = ANY($4::text[]) AND d.invocation_outcome = 'SUCCEEDED'
            AND (d.revision = 1 OR EXISTS (
                  SELECT 1 FROM jsonb_array_elements(d.changes) c
                   WHERE c->>'fieldId' = ANY($5::text[])
                     AND c->'newState' IS DISTINCT FROM c->'oldState'))
          GROUP BY 1`,
        [
          view.tenantId,
          view.environmentId,
          told.entityId,
          told.records.map(({ recordId }) => recordId),
          goesBy,
        ],
      );
      return new Map(rows.map(({ id, at }) => [id, at.toISOString()]));
    },
  );
}

/** The views that tell, each with the list it is asked by. */
function viewsAsked({ view }: Pick<EngineShownAt, 'view'>): readonly {
  readonly partId: string;
  readonly queryId: string | undefined;
  readonly telling: TellingView;
}[] {
  const { surfaces } = view.projections.surface.payload as unknown as {
    readonly surfaces: readonly {
      readonly surfaceId: string;
      readonly dataSourceQueryId?: string;
    }[];
  };
  const parts = new Map(
    (view.engines?.sources ?? [])
      .filter(({ provider }) => provider === NOTICE_PROVIDER)
      .flatMap(({ parts }) =>
        parts.map(({ partId, rests }) => [partId, rests.queryIds[0]!] as const),
      ),
  );
  return tellingViews(surfaces).map((telling) => {
    const partId = noticePartId(telling.view.viewId);
    return {
      partId,
      queryId: telling.list.source
        ? surfaces.find((one) => one.surfaceId === telling.surfaceId)
            ?.dataSourceQueryId
        : parts.get(partId),
      telling,
    };
  });
}

/** When a row of an engine is from: its own first moment that the view shows. */
const momentOf = (
  { view, engines }: { readonly view: TellingView; readonly engines: Engines },
  values: SemanticRecordDto['values'],
): string | null => {
  const source = engines?.sources?.find(
    ({ sourceId }) => sourceId === view.list.source?.sourceId,
  );
  const column = source?.columns.find(
    ({ columnId, value }) =>
      value.kind === 'instant' && typeof values[columnId] === 'string',
  );
  return column
    ? new Date(String(values[column.columnId])).toISOString()
    : null;
};

/** BANK-LINK-1: what an engine tells this person of the rows of its own source. */
async function engineTells(at: EngineShownAt, sourceId: string) {
  const provider = sourceId.split(':')[0]!;
  const told = await engineSourceReader(provider).tells!(at, sourceId);
  // Such a row opens the company it is of.
  const type = (at.view.engines?.sources ?? [])
    .filter((source) => source.provider === NOTICE_PROVIDER)
    .flatMap(({ columns }) => columns)
    .flatMap(({ value }) => (value.kind === 'record' ? value.typeIds : []))
    .find((id) => id.endsWith(':entity.legal_entity'));
  return (
    told?.map(({ rowId, title, words, since }) => ({
      rowId: `${sourceId} ${rowId}`,
      values: {
        [NOTICE.record]: type ? `${type} ${at.company}` : null,
        [NOTICE.title]: title,
        [NOTICE.words]: words,
        [NOTICE.type]: type ?? null,
        [NOTICE.since]: since,
      },
    })) ?? null
  );
}
const sourcesAsked = ({ view }: Pick<EngineShownAt, 'view'>) =>
  tellingSources(
    (
      view.projections.surface.payload as unknown as {
        readonly surfaces: readonly unknown[];
      }
    ).surfaces,
  );

registerEngineSourceReader({
  provider: NOTICE_PROVIDER,
  count: async (at, partId) => {
    const told = sourcesAsked(at).find((one) => one.partId === partId);
    if (told) return (await engineTells(at, told.sourceId))?.length ?? null;
    const asked = viewsAsked(at).find((one) => one.partId === partId);
    const query =
      asked?.queryId && registeredQueryFromPinnedView(at.view, asked.queryId);
    if (!asked || !query) return null;
    const page = await orKept(() => pagesOf(at, query, asked.telling)(null, 1));
    return page && page.listCoverage.totalCount;
  },
  prepare: async (at) => {
    const views = viewsAsked(at).filter(({ partId }) =>
      at.partIds.includes(partId),
    );
    const rows: Extract<EngineRelation, { kind: 'rows' }>['rows'][number][] =
      [];
    const kept = new Set<string>();
    /** Views with more than can be told at once. Each is named, and none of them
     * keeps the others from being told. */
    const unread = new Set<string>();
    const one = async ({
      partId,
      queryId,
      telling,
    }: (typeof views)[number]) => {
      let told: Told | null;
      try {
        told = queryId
          ? await inTime(at.remaining() * SHARE, () =>
              recordsOf(at, queryId, telling),
            )
          : null;
      } catch (error) {
        if (!(error instanceof TooMany || isTooMany(error))) throw error;
        unread.add(partId);
        return;
      }
      if (!told) {
        kept.add(telling.view.viewId);
        return;
      }
      const since = await lastChanged(at, told);
      if (rows.length + told.records.length > NOTICE_LIMIT) {
        unread.add(partId);
        return;
      }
      for (const { recordId, displayValues, values } of told.records) {
        const name =
          told.title && (displayValues?.[told.title] ?? values[told.title]);
        rows.push({
          rowId: `${telling.view.viewId} ${recordId}`,
          values: {
            [NOTICE.record]: told.entityId && `${told.entityId} ${recordId}`,
            [NOTICE.title]: told.unnamed
              ? NAME_KEPT
              : typeof name === 'string' && name
                ? name
                : null,
            [NOTICE.words]: telling.view.tells!,
            [NOTICE.type]: told.entityId ?? telling.surfaceId,
            [NOTICE.since]: told.entityId
              ? (since.get(recordId) ?? null)
              : momentOf({ view: telling, engines: at.view.engines }, values),
          },
        });
      }
    };
    for (let from = 0; from < views.length; from += AT_ONCE)
      await Promise.all(views.slice(from, from + AT_ONCE).map(one));
    // BANK-LINK-1: what an engine tells of its own rows; too many or too slow, it
    // is named like a view, and keeps none of the others from being told.
    for (const { partId, sourceId } of sourcesAsked(at)) {
      if (!at.partIds.includes(partId)) continue;
      let told: Awaited<ReturnType<typeof engineTells>>;
      try {
        told = await inTime(at.remaining() * SHARE, () =>
          engineTells(at, sourceId),
        );
      } catch (error) {
        if (!(error instanceof TooMany || isTooMany(error))) throw error;
        unread.add(partId);
        continue;
      }
      if (!told) kept.add(sourceId);
      else if (rows.length + told.length > NOTICE_LIMIT) unread.add(partId);
      else rows.push(...told);
    }
    return {
      kind: 'rows',
      rows,
      ...(kept.size && { partly: true as const }),
      ...(unread.size && { unread: [...unread] }),
    };
  },
});
