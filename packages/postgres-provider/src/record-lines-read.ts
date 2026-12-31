/**
 * The lines of one record as a person reads them, through their own reads: every
 * one of them, or one more than `MOST_LINES`, for whoever says that there are
 * more. It knows no type of record.
 */
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import { RECORD_WITH_LINES_LIMITS } from '../../runtime/src/record-with-lines.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { surfacesOf } from './page-labels.js';

/** The lines of one kind, in their own order; null: not theirs to read. */
export const MOST_LINES = RECORD_WITH_LINES_LIMITS.lines;

export async function recordLines(
  queryGateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  of: { readonly company: string | null; readonly recordId: string | null },
  {
    entityId,
    relationId,
  }: { readonly entityId: string; readonly relationId: string | null },
): Promise<readonly SemanticRecordDto[] | null> {
  const queries = (
    view.projections.query.payload as unknown as {
      readonly queries: readonly {
        readonly queryId: string;
        readonly queryType: string;
        readonly lifecycle: string;
        readonly sourceEntityId: string;
        readonly readModel?: unknown;
        readonly maximumResultCount: number;
        readonly legalEntityScope?: {
          readonly cardinality: string;
          readonly operand: { readonly parameterId: string };
        };
      }[];
    }
  ).queries.filter(
    (one) =>
      one.queryType === 'list' &&
      one.lifecycle === 'active' &&
      one.sourceEntityId === entityId &&
      one.readModel === undefined,
  );
  const editor = surfacesOf(view)
    .map(
      ({ documentEditor }) =>
        documentEditor as
          | {
              readonly parentRelationId?: string;
              readonly lineQueryId?: string;
              readonly lineNumberFieldId?: string;
            }
          | undefined,
    )
    .find((one) => one?.parentRelationId === relationId);
  const [, local] = entityId.split(':entity.');
  const query =
    queries.find(({ queryId }) => queryId === editor?.lineQueryId) ??
    queries.find(({ queryId }) => queryId.endsWith(`:query.${local!}_list`)) ??
    queries[0];
  if (!query) return null;
  const scope = query.legalEntityScope;
  const found: SemanticRecordDto[] = [];
  let cursor: string | null = null;
  try {
    do {
      const page: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult<SemanticRecordDto>(
        await queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? of.company : [of.company],
            }),
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: query.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: [],
              parentScope: { relationId, recordId: of.recordId },
            },
          },
        } as never),
      );
      const { records: some, listCoverage } = page;
      // Never all lines of the type where one record's were asked for.
      if (listCoverage.parentScope?.recordId !== of.recordId)
        throw new Error('The lines were not read of one record.');
      found.push(...some);
      cursor = listCoverage.nextCursor;
      // One too many is enough for the writer to say so.
    } while (cursor && found.length <= MOST_LINES);
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
  const numberId =
    editor?.lineNumberFieldId ??
    `${entityId.replace(':entity.', ':field.')}_line_number`;
  const at = ({ values }: SemanticRecordDto) => {
    const number = Number(values[numberId] ?? Number.NaN);
    return Number.isNaN(number) ? Number.POSITIVE_INFINITY : number;
  };
  return found
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const [one, other] = [at(a.row), at(b.row)];
      return one === other ? a.index - b.index : one - other;
    })
    .map(({ row }) => row);
}
