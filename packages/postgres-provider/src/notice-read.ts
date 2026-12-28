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
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
} from './engine-source-reads.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/** Views asked at a time. */
const AT_ONCE = 4;

interface Told {
  readonly entityId: string;
  readonly view: TellingView['view'];
  readonly records: readonly SemanticRecordDto[];
  readonly title: string | undefined;
}
class TooMany extends Error {}

/** Every record of one view, as its page would list them for this person; null
 * where something it goes by is not theirs to see. */
async function recordsOf(
  { view: request, company, queryGateway, remaining }: EnginePrepareAsk,
  queryId: string,
  { view, list }: TellingView,
): Promise<Told | null> {
  const query = registeredQueryFromPinnedView(request, queryId);
  if (!query) return null;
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
  const records: SemanticRecordDto[] = [];
  try {
    for (let cursor: string | null = null, more = true; more;) {
      if (remaining() <= 1 || records.length > NOTICE_LIMIT)
        throw new TooMany();
      const page: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await queryGateway.invoke(request as never, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            includeArchived: false,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              pageSize: query.maximumResultCount,
              search: '',
              matchMode: 'substring',
              sort: [],
              relationLabels: [],
              viewerFilters: mine.map(({ field, value }) => ({
                fieldId: field,
                operand: value,
              })),
              ...(fixed.length && {
                fieldFilters: fixed.map(({ field, value }) => ({
                  fieldId: field,
                  value,
                })),
              }),
              ...(linked.length && { linkedFilters: linked }),
              ...(view.conditions && { conditions: view.conditions }),
              ...(engine.length && { engine }),
            },
          } as never,
        }),
      );
      records.push(...page.records);
      cursor = page.listCoverage.nextCursor;
      more = cursor !== null;
    }
  } catch (error) {
    if (
      error instanceof SemanticQueryPolicyDeniedError ||
      (error instanceof SharedListContractError &&
        error.code === 'LIST_FIELD_NOT_AUTHORIZED')
    )
      return null;
    throw error;
  }
  return {
    entityId: query.sourceEntityId,
    view,
    records,
    title: list.columns.find(({ role }) => role === 'title')?.field,
  };
}

/** When something a view goes by last changed on each of its records. */
async function lastChanged(
  { view, pool }: EnginePrepareAsk,
  told: Told,
): Promise<ReadonlyMap<string, string>> {
  if (told.records.length === 0) return new Map();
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

registerEngineSourceReader({
  provider: NOTICE_PROVIDER,
  prepare: async (at) => {
    const parts = new Map(
      (at.view.engines?.sources ?? [])
        .filter(({ provider }) => provider === NOTICE_PROVIDER)
        .flatMap(({ parts }) =>
          parts.map(
            ({ partId, rests }) => [partId, rests.queryIds[0]!] as const,
          ),
        ),
    );
    const views = tellingViews(
      (
        at.view.projections.surface.payload as unknown as {
          readonly surfaces: readonly unknown[];
        }
      ).surfaces,
    ).filter(({ view }) => at.partIds.includes(noticePartId(view.viewId)));
    const rows: Extract<EngineRelation, { kind: 'rows' }>['rows'][number][] =
      [];
    const kept = new Set<string>();
    const one = async (telling: TellingView) => {
      const queryId = parts.get(noticePartId(telling.view.viewId));
      const told = queryId ? await recordsOf(at, queryId, telling) : null;
      if (!told) {
        kept.add(telling.view.viewId);
        return;
      }
      const since = await lastChanged(at, told);
      for (const { recordId, displayValues, values } of told.records) {
        const name =
          told.title && (displayValues?.[told.title] ?? values[told.title]);
        rows.push({
          rowId: `${telling.view.viewId} ${recordId}`,
          values: {
            [NOTICE.record]: `${told.entityId} ${recordId}`,
            [NOTICE.title]: typeof name === 'string' && name ? name : null,
            [NOTICE.words]: telling.view.tells!,
            [NOTICE.type]: told.entityId,
            [NOTICE.since]: since.get(recordId) ?? null,
          },
        });
      }
    };
    try {
      for (let from = 0; from < views.length; from += AT_ONCE)
        await Promise.all(views.slice(from, from + AT_ONCE).map(one));
    } catch (error) {
      if (error instanceof TooMany) return { kind: 'tooMany' };
      throw error;
    }
    return { kind: 'rows', rows, ...(kept.size && { partly: true as const }) };
  },
});
