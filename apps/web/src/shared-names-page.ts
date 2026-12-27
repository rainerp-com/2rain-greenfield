import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { pinnedRecordReadQuery } from '../../../packages/runtime/src/record-read-state.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredSemanticQueryDefinition,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';

/**
 * SHARED-NAMES-1: the list and the record page of a type every company shares,
 * for a person who may see its names only. A page of its own: none of the
 * ordinary page's sections (actions, files, history, figures, linked records)
 * is asked for, so none of them can say what is hidden. Every field the
 * ordinary page reads is still named here, with "not shown to you". This file
 * reads; the component registry writes the page (`renderSharedNames`).
 */
export const SHARED_NAMES_PAGE_SIZE = 50;
const LAST_PAGE = 20;

export interface SharedNamesPage {
  /** The record whole, not only its name. */
  readonly whole?: true;
  readonly kind: 'list' | 'record';
  /** Every field of the type, the shown ones first. */
  readonly fields: readonly {
    readonly fieldId: string;
    readonly shown: boolean;
  }[];
  readonly rows: readonly {
    readonly recordId: string;
    /** The shown fields' values, in the order of `fields`. */
    readonly values: readonly string[];
  }[];
  readonly search: string;
  readonly page: number;
  readonly more: boolean;
  readonly total: number;
}

const shownValue = (record: SemanticRecordDto, fieldId: string) => {
  const value = record.displayValues?.[fieldId] ?? record.values[fieldId];
  return typeof value === 'string' && value.trim() !== '' ? value : '—';
};

/**
 * The type's own plain get, where its page reads one that adds figures (a
 * contact's page adds what they owe): the names are the plain record's.
 */
export function plainQuery(
  view: RequestRuntimeView,
  query: RegisteredSemanticQueryDefinition,
): RegisteredSemanticQueryDefinition | null {
  if (query.queryType === 'aggregate' || !query.readModel) return query;
  // READ-RIGHT-1: one record's plain read is the type's own, by its create.
  if (query.queryType === 'get')
    return pinnedRecordReadQuery(view, query.sourceEntityId) ?? null;
  const { queries } = view.projections.query.payload as unknown as {
    queries: readonly {
      readonly lifecycle: string;
      readonly queryId: string;
      readonly queryType: string;
      readonly readModel?: unknown;
      readonly sourceEntityId: string;
    }[];
  };
  const plain = queries.find(
    (other) =>
      other.sourceEntityId === query.sourceEntityId &&
      other.queryType === query.queryType &&
      other.lifecycle === 'active' &&
      !other.readModel,
  );
  return plain
    ? (registeredSemanticQueryFromPinnedView(view, plain.queryId) ?? null)
    : null;
}

/** Null when this page is not the one to show: the ordinary page answers. */
export async function sharedNamesPage(
  view: RequestRuntimeView,
  gateway: Pick<
    SemanticQueryGateway,
    'invoke' | 'previewNamesOnly' | 'previewSharedRecord'
  >,
  surfaceQuery: RegisteredSemanticQueryDefinition,
  url: URL,
  /**
   * ROLE-CHOICES-1: the record whole, for a person whom a tick shows it and to
   * whom the ordinary page is closed, because its own sections (stock of an
   * item in a company) need a right the person does not have.
   */
  whole = false,
): Promise<SharedNamesPage | null> {
  if (surfaceQuery.legalEntityScope !== undefined) return null;
  const query = plainQuery(view, surfaceQuery);
  if (
    !query ||
    (query.queryType !== 'get' && query.queryType !== 'list') ||
    query.legalEntityScope !== undefined ||
    // A file or a print shows the whole record or is refused.
    url.searchParams.has('export') ||
    url.searchParams.has('print')
  )
    return null;
  const names = whole
    ? await gateway.previewSharedRecord(view, query.queryId)
    : await gateway.previewNamesOnly(view, query.queryId);
  if (!names) return null;
  const read = (args: Record<string, ImmutableJsonValue>) =>
    gateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: args,
      },
      { acceptNamesOnly: true },
    );
  const ids = query.selections.map(({ fieldId }) => fieldId);
  const shown = ids.filter((id) => names.has(id));
  const fields = [
    ...shown.map((fieldId) => ({ fieldId, shown: true })),
    ...ids
      .filter((id) => !names.has(id))
      .map((fieldId) => ({ fieldId, shown: false })),
  ];
  const row = (record: SemanticRecordDto) => ({
    recordId: record.recordId,
    values: shown.map((fieldId) => shownValue(record, fieldId)),
  });
  if (query.queryType === 'get') {
    const recordId = url.searchParams.get('record');
    if (!recordId) return null;
    const { outcome, records } = await read({
      recordId,
      includeArchived: false,
    });
    const record = outcome === 'exact' ? records[0] : undefined;
    return record
      ? {
          kind: 'record',
          ...(whole && { whole: true as const }),
          fields,
          rows: [row(record)],
          search: '',
          page: 1,
          more: false,
          total: 1,
        }
      : null;
  }
  const search = (url.searchParams.get('q') ?? '').slice(0, 200);
  const asked = Number(url.searchParams.get('page') ?? '1');
  const wanted =
    Number.isSafeInteger(asked) && asked >= 1 ? Math.min(asked, LAST_PAGE) : 1;
  const nameField = shown.find((id) => id.endsWith('_name')) ?? shown[0]!;
  // Pages are walked from the first: a cursor is the gateway's own.
  let cursor: string | null = null;
  let page = 0;
  for (;;) {
    const result: ReturnType<
      typeof requireSharedListResult<SemanticRecordDto>
    > = requireSharedListResult(
      await read({
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor,
          matchMode: 'substring',
          pageSize: Math.min(SHARED_NAMES_PAGE_SIZE, query.maximumResultCount),
          relationLabels: [],
          search,
          sort: [{ fieldId: nameField, direction: 'ascending' }],
        },
      }),
    );
    page += 1;
    cursor = result.listCoverage.nextCursor;
    if (page < wanted && cursor) continue;
    return {
      kind: 'list',
      ...(whole && { whole: true as const }),
      fields,
      rows: result.records.map(row),
      search,
      page,
      more: cursor !== null && page < LAST_PAGE,
      total: result.listCoverage.totalCount,
    };
  }
}
