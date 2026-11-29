import {
  RecordInquirySchema,
  recordInquiries,
  type RecordInquiry,
} from '../../../packages/runtime/src/record-inquiry.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { escapeHtml } from './html.js';

const prefix = 'inquiry.';
function inquiryUrl(
  base: URL,
  queryId: string,
  parameters: Record<string, string>,
) {
  const url = new URL(base);
  for (const key of [...url.searchParams.keys()])
    if (key.startsWith(prefix)) url.searchParams.delete(key);
  url.searchParams.set('inquiry', queryId);
  for (const [key, value] of Object.entries(parameters))
    if (value) url.searchParams.set(prefix + key, value);
  return url;
}
function content(
  url: URL,
  queryId: string,
  report: RecordInquiry,
  allowed: Set<string>,
): string {
  const hidden = (key: string, value: string) =>
    `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`;
  const current = Object.fromEntries(
    [...url.searchParams]
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => [k.slice(prefix.length), v]),
  );
  const form = inquiryUrl(url, queryId, {});
  // Changing the window starts an ordinary inquiry. A link keeps its explicit basis until edited.
  const inputs = report.inputs
    .map(
      (i) =>
        `<label>${escapeHtml(i.label)} <input name="${escapeHtml(prefix + i.name)}" type="${i.type}" value="${escapeHtml(i.type === 'checkbox' ? 'yes' : i.value)}"${i.type === 'checkbox' && i.value === 'yes' ? ' checked' : ''}></label>`,
    )
    .join(' ');
  const tables = report.tables
    .map(
      (t) =>
        `<table><caption>${escapeHtml(t.label)}</caption><thead><tr>${t.columns.map((c) => '<th scope="col">' + escapeHtml(c) + '</th>').join('')}</tr></thead><tbody>${t.rows
          .map(
            (r) =>
              '<tr>' +
              r.cells
                .map((c, i) => {
                  const link =
                    r.drill &&
                    i === r.drill.column &&
                    allowed.has(r.drill.queryId)
                      ? inquiryUrl(url, r.drill.queryId, r.drill.parameters)
                      : null;
                  return (
                    '<td>' +
                    (link
                      ? `<a href="${escapeHtml(link.pathname + link.search)}">${escapeHtml(c)}</a>`
                      : escapeHtml(c)) +
                    '</td>'
                  );
                })
                .join('') +
              '</tr>',
          )
          .join('')}</tbody></table>`,
    )
    .join('');
  const next = report.next
    ? inquiryUrl(url, queryId, { ...current, cursor: report.next })
    : null;
  return `<section><h3>${escapeHtml(report.title)}</h3><form method="get">${[...form.searchParams].map(([k, v]) => hidden(k, v)).join('')}${inputs} <button>Run report</button></form>${report.notes.map((n) => '<p>' + escapeHtml(n) + '</p>').join('')}${tables}${next ? `<a href="${escapeHtml(next.pathname + next.search)}">Next page</a>` : ''}</section>`;
}
export async function recordInquirySection(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  owner: string,
  company: string,
  url: URL,
) {
  const queries = recordInquiries(view, owner);
  if (!queries.length) return '';
  const selected = url.searchParams.get('inquiry');
  const allowed = new Set(queries.map((q) => q.queryId));
  const links: string[] = [];
  let page = '';
  for (const q of queries) {
    const open = selected === q.queryId;
    const inquiry = Object.fromEntries(
      [...url.searchParams]
        .filter(([k, v]) => k.startsWith(prefix) && v !== '')
        .map(([k, v]) => [k.slice(prefix.length), v]),
    );
    try {
      const result = await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: q.queryId,
        arguments: {
          recordId: company,
          [q.legalEntityScope!.operand.parameterId]: company,
          ...(open ? { inquiry } : { describe: true }),
        },
      });
      const field = Object.values(q.readModel!.resultFields)[0]!;
      const parsed = RecordInquirySchema.safeParse(
        result.records[0]?.values[field],
      );
      if (!parsed.success) {
        if (open)
          page =
            result.unsupportedReason === 'query-budget-exceeded'
              ? '<p role="status">Narrow the filter</p>'
              : '<p role="status">Report unavailable</p>';
        continue;
      }
      const link = inquiryUrl(url, q.queryId, {});
      links.push(
        `<a href="${escapeHtml(link.pathname + link.search)}">${escapeHtml(parsed.data.title)}</a>`,
      );
      if (open) page = content(url, q.queryId, parsed.data, allowed);
    } catch (error) {
      if (open) page = '<p role="status">Report unavailable</p>';
      if (!(error instanceof SemanticQueryPolicyDeniedError) && !open)
        throw error;
    }
  }
  if (!links.length && !page) return '';
  return (
    '<section class="panel"><h2>Reports</h2><nav aria-label="Record reports">' +
    links.join(' · ') +
    '</nav>' +
    page +
    '</section>'
  );
}
