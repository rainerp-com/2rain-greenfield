import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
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
import { readCompiledSurfaceManifest } from './surface-contract.js';
import { escapeHtml } from './html.js';
import { NAME_NOT_SHOWN } from './withheld-names.js';

/**
 * SHARED-NAMES-1: the list and the record page of a type every company shares,
 * for a person who may see its names only. A page of its own: none of the
 * ordinary page's sections (actions, files, history, figures, linked records)
 * is asked for, so none of them can say what is hidden. Every field the
 * ordinary page reads is still named here, with "not shown to you".
 */
const PAGE_SIZE = 50;

const HIDDEN_NOTE =
  'You see only the name, and the code or number, of these records. Everything else is not shown to you.';

/** The words the release's own pages use for a field, first a list's. */
function fieldLabels(view: RequestRuntimeView): (fieldId: string) => string {
  const words = new Map<string, string>();
  for (const { composition, list } of readCompiledSurfaceManifest(view)
    .surfaces)
    for (const { field, label } of [
      ...(list?.columns ?? []),
      ...(composition?.fields ?? []),
    ])
      if (!words.has(field)) words.set(field, label);
  return (fieldId) => {
    const local = fieldId.split('.').at(-1)!.replaceAll('_', ' ');
    return words.get(fieldId) ?? local.charAt(0).toUpperCase() + local.slice(1);
  };
}

const shown = (record: SemanticRecordDto, fieldId: string) => {
  const value = record.displayValues?.[fieldId] ?? record.values[fieldId];
  return typeof value === 'string' && value.trim() !== '' ? value : '—';
};

const cell = (
  record: SemanticRecordDto,
  names: ReadonlySet<string>,
  fieldId: string,
) =>
  names.has(fieldId)
    ? escapeHtml(shown(record, fieldId))
    : `<span class="muted" data-name-withheld>${NAME_NOT_SHOWN}</span>`;

export interface SharedNamesPage {
  readonly statusCode: number;
  readonly body: string;
}

/**
 * The type's own plain get, where its page reads one that adds figures (a
 * contact's page adds what they owe): the names are the plain record's.
 */
function plainQuery(
  view: RequestRuntimeView,
  query: RegisteredSemanticQueryDefinition,
): RegisteredSemanticQueryDefinition | null {
  if (query.queryType === 'aggregate' || !query.readModel) return query;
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
  gateway: Pick<SemanticQueryGateway, 'invoke' | 'previewNamesOnly'>,
  page: {
    readonly label: string;
    readonly query: RegisteredSemanticQueryDefinition;
    readonly url: URL;
    /** The link to one record's page, when the release has one. */
    readonly recordHref: (recordId: string) => string | null;
  },
): Promise<SharedNamesPage | null> {
  const { url } = page;
  if (page.query.legalEntityScope !== undefined) return null;
  const query = plainQuery(view, page.query);
  if (
    !query ||
    (query.queryType !== 'get' && query.queryType !== 'list') ||
    query.legalEntityScope !== undefined ||
    // A file or a print shows the whole record or is refused.
    url.searchParams.has('export') ||
    url.searchParams.has('print')
  )
    return null;
  const names = await gateway.previewNamesOnly(view, query.queryId);
  if (!names) return null;
  const labelOf = fieldLabels(view);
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
  // The names first, in the order the type declares its fields.
  const fields = [
    ...query.selections.filter(({ fieldId }) => names.has(fieldId)),
    ...query.selections.filter(({ fieldId }) => !names.has(fieldId)),
  ].map(({ fieldId }) => fieldId);
  const heading = `<header class="surface-heading"><div><h1>${escapeHtml(page.label)}</h1></div></header><p role="note" data-shared-names-only>${HIDDEN_NOTE}</p>`;
  if (query.queryType === 'get') {
    const recordId = url.searchParams.get('record');
    if (!recordId) return null;
    const { outcome, records } = await read({
      recordId,
      includeArchived: false,
    });
    const record = outcome === 'exact' ? records[0] : undefined;
    if (!record) return null;
    return {
      statusCode: 200,
      body: `${heading}<section class="panel"><dl class="record-fields">${fields
        .map(
          (fieldId) =>
            `<div><dt>${escapeHtml(labelOf(fieldId))}</dt><dd>${cell(record, names, fieldId)}</dd></div>`,
        )
        .join('')}</dl></section>`,
    };
  }
  const search = (url.searchParams.get('q') ?? '').slice(0, 200);
  const asked = Number(url.searchParams.get('page') ?? '1');
  const number =
    Number.isSafeInteger(asked) && asked >= 1 && asked <= 100_000 ? asked : 1;
  const nameField = fields.find((id) => id.endsWith('_name')) ?? fields[0]!;
  const size = Math.min(PAGE_SIZE, query.maximumResultCount);
  // Pages are walked from the first: a cursor is the gateway's own.
  let cursor: string | null = null;
  let rows: readonly SemanticRecordDto[] = [];
  let more = false;
  let total = 0;
  for (let at = 1; at <= Math.min(number, 20); at += 1) {
    const result: ReturnType<
      typeof requireSharedListResult<SemanticRecordDto>
    > = requireSharedListResult(
      await read({
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor,
          matchMode: 'substring',
          pageSize: size,
          relationLabels: [],
          search,
          sort: [{ fieldId: nameField, direction: 'ascending' }],
        },
      }),
    );
    rows = result.records;
    more = result.listCoverage.hasMore;
    total = result.listCoverage.totalCount;
    cursor = result.listCoverage.nextCursor;
    if (!cursor) break;
  }
  const keep = (change: Record<string, string>) => {
    const next = new URLSearchParams(url.searchParams);
    for (const [key, value] of Object.entries(change)) next.set(key, value);
    return escapeHtml(`${url.pathname}?${next.toString()}`);
  };
  const hidden = [...url.searchParams]
    .filter(([key]) => key === 'surface')
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return {
    statusCode: 200,
    body:
      `${heading}<form method="get" role="search">${hidden}<label>Search names and codes <input type="search" name="q" maxlength="200" value="${escapeHtml(search)}"></label> <button type="submit">Search</button></form>` +
      `<p>${String(total)} matching records</p>` +
      `<div class="table-scroll"><table><thead><tr>${fields
        .map(
          (fieldId) => `<th scope="col">${escapeHtml(labelOf(fieldId))}</th>`,
        )
        .join('')}</tr></thead><tbody>${rows
        .map((record) => {
          const href = page.recordHref(record.recordId);
          return `<tr data-record-id="${escapeHtml(record.recordId)}">${fields
            .map((fieldId, index) => {
              const text = cell(record, names, fieldId);
              return `<td data-column-label="${escapeHtml(labelOf(fieldId))}">${index === 0 && href ? `<a href="${escapeHtml(href)}">${text}</a>` : text}</td>`;
            })
            .join('')}</tr>`;
        })
        .join('')}</tbody></table></div>` +
      `<nav aria-label="Pages">${number > 1 ? `<a href="${keep({ page: String(number - 1) })}">Previous</a> ` : ''}${more && number < 20 ? `<a href="${keep({ page: String(number + 1) })}">Next</a>` : ''}</nav>`,
  };
}
