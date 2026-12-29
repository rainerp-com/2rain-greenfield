/**
 * TOTALS-LINE-1: totals on the pages. A figure opens exactly the records it
 * counted, on the page of its own record; and the totals of many rows are read
 * at once, for a table of them. It names no record type: what a total counts
 * and which page a record has is read from the design.
 */
import { recordColumnPath } from '../../../packages/canonical-model/src/record-sources.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { ownRecordTypes } from '../../../packages/runtime/src/role-reads.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  registeredSemanticQueryFromPinnedView,
  totalsRead,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  opensRecords,
  totalOpens,
  totalsBehind,
  type OpenedTotal,
} from '../../../packages/runtime/src/total-records.js';
import { displayFieldValue } from './field-value-format.js';
import { escapeHtml as h } from './html.js';
import { NOT_SHOWN } from './my-result.js';
import { RECORDS_PER_PAGE, type OpenedRecord } from './report-records.js';
import {
  readCompiledSurfaceManifest,
  type CompiledSurfaceDefinition,
} from './surface-contract.js';

type Get = RegisteredQueryDefinition;

/** The page of a record type, and the read its totals come with. */
export function totalPage(
  view: RequestRuntimeView,
  entityId: string,
): { readonly surface: CompiledSurfaceDefinition; readonly get: Get } | null {
  for (const surface of readCompiledSurfaceManifest(view).surfaces) {
    if (surface.lifecycle !== 'active' || surface.surfaceRole !== 'record')
      continue;
    const get = registeredSemanticQueryFromPinnedView(
      view,
      surface.dataSourceQueryId,
    );
    if (get?.queryType === 'get' && get.sourceEntityId === entityId)
      return { surface, get };
  }
  return null;
}

/** The record type a total belongs to. */
export function typeOfTotal(
  view: RequestRuntimeView,
  fieldId: string,
): string | undefined {
  const { queries = [] } = view.projections.query.payload as unknown as {
    readonly queries?: readonly Get[];
  };
  return queries.find((query) =>
    [...(query.rollups ?? []), ...(query.derivedTotals ?? [])].some(
      (total) => total.fieldId === fieldId,
    ),
  )?.sourceEntityId;
}

const addressOf = (
  page: NonNullable<ReturnType<typeof totalPage>>,
  recordId: string,
  company: string | null,
  open?: { readonly fieldId: string; readonly offset?: number },
): string => {
  const to = new URLSearchParams({
    surface: page.surface.surfaceId,
    record: recordId,
  });
  const scope = page.get.legalEntityScope;
  if (scope && company) to.set(scope.operand.parameterId, company);
  if (open) {
    to.set('open', open.fieldId);
    if (open.offset) to.set('openFrom', String(open.offset));
  }
  return `/?${to.toString()}`;
};

/**
 * The way from a figure to its records, for the records of one type. Null
 * where the figure counts nothing a person can open, or says no figure.
 */
export function totalLinks(
  view: RequestRuntimeView,
  entityId: string,
  company: string | null,
): (record: SemanticRecordDto, fieldId: string) => string | null {
  const page = totalPage(view, entityId);
  if (!page || !(page.get.rollups?.length ?? 0)) return () => null;
  const cut = ownRecordTypes(view);
  return (record, fieldId) => {
    if (!totalOpens(page.get, fieldId)) return null;
    const withheld = record.withheldFieldIds?.includes(fieldId) ?? false;
    // A total over records of which a role sees only its own: the figure is
    // not told, but the person's own part of it may be opened.
    const mine =
      withheld &&
      totalsBehind(page.get, fieldId).some((one) => cut.has(one.lineEntityId));
    return (withheld ? mine : typeof record.values[fieldId] === 'string')
      ? addressOf(page, record.recordId, company, { fieldId })
      : null;
  };
}

/** A figure as a link, or as it stands. `html` is safe markup already. */
export const totalLink = (
  href: string | null | undefined,
  html: string,
): string =>
  !href
    ? html
    : html === h(NOT_SHOWN)
      ? `${html}. <a data-total-opens href="${h(href)}">See your own</a>`
      : `<a data-total-opens href="${h(href)}">${html}</a>`;

/**
 * Totals of many records of one type, in one read under the person's own
 * rights, with where the named links of each lead. A right that is missing is
 * missing for all of them: `withheld`. Where one record's figure cannot be
 * worked out, the others still are.
 */
export async function totalsOfRecords(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  entityId: string,
  recordIds: readonly string[],
  company: string | null,
  fieldIds: readonly string[],
  relationIds: readonly string[] = [],
): Promise<ReadonlyMap<string, SemanticRecordDto> | 'withheld'> {
  const page = totalPage(view, entityId);
  const ids = [...new Set(recordIds)];
  if (!page || !ids.length) return new Map();
  const { get } = page;
  const scope = get.legalEntityScope;
  const read = async (asked: readonly string[]) => {
    const [recordId, ...besides] = asked;
    const result = await gateway.invoke(
      view as Parameters<SemanticQueryGateway['invoke']>[0],
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: get.queryId,
        arguments: {
          recordId: recordId!,
          includeArchived: false,
          ...(relationIds.length && { relationTargets: [...relationIds] }),
          ...(scope &&
            company && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
        },
      },
      {
        onlyTotals: totalsRead(get, fieldIds),
        ...(besides.length && { besides }),
      },
    );
    return result.records;
  };
  const found = new Map<string, SemanticRecordDto>();
  const keep = (records: readonly SemanticRecordDto[]) => {
    for (const record of records) found.set(record.recordId, record);
  };
  try {
    keep(await read(ids));
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return 'withheld';
    for (const id of ids)
      await read([id]).then(keep, () => {
        // This one says that it could not be read; the others stand.
      });
  }
  return found;
}

/** What a total is called on the pages: by its column, or by a part's. */
export function totalName(view: RequestRuntimeView, fieldId: string): string {
  const { surfaces } = readCompiledSurfaceManifest(view);
  for (const surface of surfaces) {
    const label =
      surface.composition?.fields.find((one) => one.field === fieldId)?.label ??
      surface.list?.columns.find((one) => one.field === fieldId)?.label ??
      surface.layouts
        ?.flatMap(({ body }) => body.parts ?? [])
        .flatMap(({ entries }) => entries.flatMap(({ columns }) => columns))
        .find(
          ({ columnId, label: said }) =>
            said !== undefined &&
            recordColumnPath(columnId).via.length === 0 &&
            columnId === fieldId,
        )?.label;
    if (label) return label;
  }
  return 'This figure';
}

/** Which figure of this record an address opens; null when it names none. */
export function openedTotalOf(
  url: URL,
): { readonly fieldId: string; readonly offset: number } | null {
  const fieldId = url.searchParams.get('open') ?? '';
  const offset = Number(url.searchParams.get('openFrom') ?? '0');
  return /^[a-z][\w.]*:[\w.-]+$/u.test(fieldId) &&
    fieldId.length <= 180 &&
    Number.isSafeInteger(offset) &&
    offset >= 0 &&
    offset <= 100_000
    ? { fieldId, offset }
    : null;
}
export { RECORDS_PER_PAGE as TOTAL_RECORDS_PER_PAGE };

/** The figure and the records behind it, on a page of their own. */
export function openedTotalHtml(
  view: RequestRuntimeView,
  {
    record,
    title,
    company,
    asked,
    opened,
    names,
  }: {
    readonly record: SemanticRecordDto;
    /** What the record is called. */
    readonly title: string;
    readonly company: string | null;
    readonly asked: { readonly fieldId: string; readonly offset: number };
    readonly opened: OpenedTotal;
    readonly names: readonly OpenedRecord[];
  },
): string {
  const page = totalPage(view, record.entityId)!;
  const { fieldId, offset } = asked;
  const label = totalName(view, fieldId);
  const words = (id: string, value: string | null) =>
    value === null ? 'No value' : displayFieldValue(view, record, id, value);
  const figure = (id: string) => {
    const value = record.values[id];
    return words(id, typeof value === 'string' ? value : null);
  };
  const head = `<p><a href="${h(addressOf(page, record.recordId, company))}">Back to ${h(title)}</a></p><h1>${h(label)}: ${h(title)}</h1>`;
  const section = (body: string) =>
    `<section class="panel" data-opened-total="${h(opened.kind)}">${head}${body}</section>`;
  // Neither a figure nor a count: both would tell what is kept.
  if (opened.kind === 'withheld')
    return section('<p role="status">Not shown to you.</p>');
  const own = opened.ownOnly
    ? '<p data-own-only>You see only your own records here. This figure and this list are worked out from those alone.</p>'
    : '';
  const said = `<p>${h(label)}: <strong data-opened-figure>${h(figure(fieldId))}</strong></p>${own}`;
  const behind = totalsBehind(page.get, fieldId);
  const parts =
    behind.length === 1 && behind[0]!.fieldId === fieldId
      ? ''
      : `<p>Worked out from:</p><ul>${behind
          .map((one) => {
            const text = `${totalName(view, one.fieldId)}: ${figure(one.fieldId)}`;
            return `<li>${opensRecords(one) ? `<a data-total-opens href="${h(addressOf(page, record.recordId, company, { fieldId: one.fieldId }))}">${h(text)}</a>` : h(text)}</li>`;
          })
          .join('')}</ul>`;
  if (opened.kind === 'several')
    return section(
      `${said}${parts}<p role="status">These figures have no one list between them. Open each by itself.</p>`,
    );
  if (opened.kind === 'narrow')
    return section(
      `${said}${parts}<p role="status">There are more records behind this figure than can be listed here, or they are of several companies. Open the record in one company.</p>`,
    );
  const { records, recordCount, adds, readInstant } = opened;
  const cell = (name: string, html: string) =>
    `<td data-label="${h(name)}">${html}</td>`;
  const next = offset + records.length;
  const count = `${String(recordCount)} ${recordCount === 1 ? 'record' : 'records'}`;
  const table = `<table class="grouped-report-table" data-total-records><caption>${h(`${label}: ${count}`)}</caption><thead><tr><th scope="col">Record</th>${adds ? `<th scope="col">${h(label)}</th>` : ''}</tr></thead><tbody>${records
    .map(({ value }, at) => {
      const { href = null, title: called = null } = names[at] ?? {};
      const text = h(called ?? 'Not shown');
      return `<tr>${cell('Record', href && called !== null ? `<a href="${h(href)}">${text}</a>` : text)}${adds ? cell(label, h(words(fieldId, value))) : ''}</tr>`;
    })
    .join(
      '',
    )}</tbody><tfoot><tr>${cell('Record', h(count))}${adds ? cell(label, h(figure(fieldId))) : ''}</tr></tfoot></table>`;
  return section(
    `${said}${parts}${table}${
      next < recordCount && records.length
        ? `<p><a rel="next" href="${h(addressOf(page, record.recordId, company, { fieldId, offset: next }))}">Next page</a></p>`
        : ''
    }<p class="muted">Read ${h(readInstant.slice(0, 16).replace('T', ' '))} UTC</p>`,
  );
}
