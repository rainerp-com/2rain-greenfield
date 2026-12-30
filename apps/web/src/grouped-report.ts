import {
  filterParameterId,
  type RegisteredReport,
} from '../../../packages/canonical-model/src/declared-report.js';
import {
  REPORT_READER_POLICY,
  type ReportRequest,
} from '../../../packages/runtime/src/declared-report.js';

import type { SourceReport } from '../../../packages/canonical-model/src/source-report-body.js';
import { sourceReportParameters } from './source-report.js';

export function reportRequest(
  report: RegisteredReport,
  url: URL,
  company: string,
  /** BOOKS-REPORT-1: what a report over a source reads. */
  source: SourceReport | null = null,
): ReportRequest {
  const parameters: Record<string, ReportRequest['parameters'][string]> = {
    ...sourceReportParameters(source, url),
  };
  for (const filter of report.revision.body.filters) {
    const id = filterParameterId(filter);
    if (filter.kind === 'dateRange') {
      const from = url.searchParams.get(id + '.from') ?? '';
      const until = url.searchParams.get(id + '.until') ?? '';
      if (from || until) parameters[id] = { from, until };
    } else {
      const values = url.searchParams.getAll(id).filter((v) => v !== '');
      if (values.length)
        parameters[id] =
          filter.kind === 'membership'
            ? values
            : values.length === 1
              ? values[0]!
              : values;
    }
  }
  return {
    company,
    queryId: report.queryId,
    parameters,
    // REPORT-OPENS-1: somebody asks for void papers too.
    ...(url.searchParams.get('voidPapers') === 'counted' && {
      voidPapers: 'counted' as const,
    }),
    pageSize: Number(
      url.searchParams.get('pageSize') ?? REPORT_READER_POLICY.page,
    ),
    ...(url.searchParams.has('after') && {
      cursor: url.searchParams.get('after')!,
    }),
    ...((url.searchParams.get('export') === 'csv' ||
      url.searchParams.get('export') === 'xlsx') && {
      export: {
        resultDigest: url.searchParams.get('result') ?? '',
        ...(url.searchParams.get('export') === 'xlsx' && {
          format: 'xlsx' as const,
        }),
      },
    }),
  };
}
