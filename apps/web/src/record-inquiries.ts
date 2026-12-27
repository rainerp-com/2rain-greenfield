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
import { asksForFile, fileHref } from './ledger-file.js';

const prefix = 'inquiry.';
/** Files start over this often when the books change between two pages. */
const ATTEMPTS = 3;
const WHOLE_MS = 45_000;
export interface RecordInquirySection {
  url: URL;
  allowed: Set<string>;
  links: { queryId: string; title: string }[];
  page?: { queryId: string; report: RecordInquiry };
  status?: string;
  /** LEDGER-FILE-1: the address of the open report as a file. */
  file?: {
    href: string;
    /** Beside the trial balance: the whole ledger of this company. */
    whole?: { company: string; through: string; currency: string };
  };
}

type Ask = (
  inquiry: Readonly<Record<string, string>>,
) => Promise<RecordInquiry | null>;

/**
 * LEDGER-FILE-1: a report from its first page to its last. A page after the
 * first is answered only while the books stand as they stood for the first;
 * when they do not, everything is read again.
 */
export async function wholeInquiry(
  ask: Ask,
  first: RecordInquiry,
  inquiry: Readonly<Record<string, string>>,
  now: () => number = () => performance.now(),
): Promise<RecordInquiry | 'changed' | 'slow'> {
  const end = now() + WHOLE_MS;
  let report: RecordInquiry | null = first;
  for (let attempt = 1; ; attempt += 1) {
    if (!report?.tables.length) return 'changed';
    const tables: RecordInquiry['tables'] = report.tables.map((table) => ({
      ...table,
      rows: [...table.rows],
    }));
    let next = report.next;
    let page: RecordInquiry | null = report;
    while (next !== null) {
      if (now() >= end) return 'slow';
      page = await ask({ ...inquiry, cursor: next });
      if (!page || page.tables.length !== tables.length) break;
      for (const [at, table] of page.tables.entries())
        if (table.paged) tables[at]!.rows.push(...table.rows);
      next = page.next;
    }
    if (next === null) return { ...report, tables, next: null };
    if (attempt === ATTEMPTS) return 'changed';
    report = await ask(inquiry);
  }
}

export async function recordInquirySection(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  owner: string,
  company: string,
  url: URL,
  /** Whether the reports may be taken as files here. */
  files = false,
) {
  const queries = recordInquiries(view, owner);

  const selected = url.searchParams.get('inquiry');
  const allowed = new Set(queries.map((q) => q.queryId));
  const section: RecordInquirySection = { url, allowed, links: [] };
  for (const q of queries) {
    const open = selected === q.queryId;
    const wanted = files && open && asksForFile(url);
    const inquiry = Object.fromEntries(
      [...url.searchParams]
        .filter(([k, v]) => k.startsWith(prefix) && v !== '')
        .map(([k, v]) => [k.slice(prefix.length), v] as const)
        // A file starts with the first page, wherever the reader stands.
        .filter(([k]) => !wanted || k !== 'cursor'),
    );
    const read = async (ask: object) => {
      const result = await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: q.queryId,
        arguments: {
          recordId: company,
          [q.legalEntityScope!.operand.parameterId]: company,
          ...ask,
        },
      });
      const field = Object.values(q.readModel!.resultFields)[0]!;
      return {
        result,
        parsed: RecordInquirySchema.safeParse(result.records[0]?.values[field]),
      };
    };
    try {
      const { result, parsed } = await read(
        open ? { inquiry } : { describe: true },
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
      if (!open) continue;
      section.page = { queryId: q.queryId, report: parsed.data };
      if (!files || !parsed.data.tables.length) continue;
      if (wanted) {
        const whole = await wholeInquiry(
          async (ask) => {
            const page = await read({ inquiry: ask });
            return page.parsed.success ? page.parsed.data : null;
          },
          parsed.data,
          inquiry,
        );
        if (typeof whole === 'string') {
          delete section.page;
          section.status =
            whole === 'slow'
              ? 'The file took too long to make. Choose a shorter period.'
              : 'The books changed while the file was being made. Try again.';
          continue;
        }
        section.page.report = whole;
      }
      section.file = {
        href: fileHref(url),
        ...(q.readModel!.resultFields.trialBalance && {
          whole: {
            company,
            through:
              parsed.data.inputs.find(({ name }) => name === 'asOf')?.value ??
              '',
            currency: inquiry.currency ?? '',
          },
        }),
      };
    } catch (error) {
      if (open) section.status = 'Report unavailable';
      if (!(error instanceof SemanticQueryPolicyDeniedError) && !open)
        throw error;
    }
  }
  return section;
}
