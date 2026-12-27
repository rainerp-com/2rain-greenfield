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

const prefix = 'inquiry.';
export interface RecordInquirySection {
  url: URL;
  allowed: Set<string>;
  links: { queryId: string; title: string }[];
  page?: { queryId: string; report: RecordInquiry };
  status?: string;
  /**
   * INTERCO-REPORT-1: a statement is among the reports, and the days of the one
   * that is open. `together` is the address of the page beside them, for who
   * may read the statements of two companies or more.
   */
  statement?: { from?: string; through?: string };
  together?: string;
}

export async function recordInquirySection(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  owner: string,
  company: string,
  url: URL,
) {
  const queries = recordInquiries(view, owner);

  const selected = url.searchParams.get('inquiry');
  const allowed = new Set(queries.map((q) => q.queryId));
  const section: RecordInquirySection = { url, allowed, links: [] };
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
          section.status =
            result.unsupportedReason === 'query-budget-exceeded'
              ? 'Narrow the filter'
              : 'Report unavailable';
        continue;
      }
      section.links.push({ queryId: q.queryId, title: parsed.data.title });
      const { resultFields } = q.readModel!;
      if (resultFields.incomeStatement || resultFields.balanceSheet) {
        const day = (name: string) =>
          parsed.data.inputs.find((input) => input.name === name)?.value;
        if (open)
          section.statement = {
            from: day('from') ?? '',
            through: day('asOf') ?? '',
          };
        else section.statement ??= {};
      }
      if (open) section.page = { queryId: q.queryId, report: parsed.data };
    } catch (error) {
      if (open) section.status = 'Report unavailable';
      if (!(error instanceof SemanticQueryPolicyDeniedError) && !open)
        throw error;
    }
  }
  return section;
}
