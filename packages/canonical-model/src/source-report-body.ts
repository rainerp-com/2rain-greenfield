/**
 * BOOKS-REPORT-1: a report over what an engine lists, as a body of the one
 * report block. It stands beside a list of records, which gives it its page,
 * its company and who may open it.
 */
import { canonicalize } from './canonicalize.js';
import { reportSources } from './report-sources.js';
import { ReportBodyV5Schema, type ReportBodyV5 } from './schemas.js';
import {
  SOURCE_REPORT_VERSION,
  sourceReportProblem,
  type EngineSource,
  type SourceReportChoices,
} from './source-report.js';

/** A lower runtime does not know the body and could not run the report. */
export const SOURCE_REPORT_SURFACE_READER = 263;

/** What the running release holds of the sources a report reads. */
export interface RegisteredReportEngine {
  readonly source: EngineSource;
  /** Where its movements stood, when the report shows a start and an end. */
  readonly stood?: EngineSource;
}

/** The body, or what the author has to change, in words. */
export function resolveSourceReport(
  sources: readonly EngineSource[],
  host: ReportBodyV5['source'],
  choices: SourceReportChoices,
): ReportBodyV5 | string {
  const problem = sourceReportProblem(choices, sources);
  if (problem) return problem;
  return ReportBodyV5Schema.parse({
    version: SOURCE_REPORT_VERSION,
    source: host,
    engine: choices,
    dimensions: [],
    filters: [],
    measures: [],
    outputs: [{ kind: 'table' }, ...(choices.csv ? [{ kind: 'csv' }] : [])],
    links: [],
    operands: [],
  });
}

/** A stored body on another base: the same list, and choices that still hold. */
export function sourceReportBindingProblem(
  definition: unknown,
  host: ReportBodyV5['source'] | undefined,
  body: ReportBodyV5,
): string | null {
  if (!host || canonicalize(host) !== canonicalize(body.source))
    return body.source.queryId;
  const bound = resolveSourceReport(
    reportSources(definition),
    host,
    body.engine,
  );
  if (typeof bound === 'string') return bound;
  return canonicalize(bound) === canonicalize(body)
    ? null
    : body.source.queryId;
}

export function registeredEngine(
  definition: unknown,
  choices: SourceReportChoices,
): RegisteredReportEngine {
  const sources = reportSources(definition);
  const source = sources.find((one) => one.sourceId === choices.sourceId);
  if (!source)
    throw new Error(`REPORT_SOURCE_UNAVAILABLE: ${choices.sourceId}`);
  const stood =
    choices.balance && sources.find((one) => one.sourceId === source.stoodAt);
  if (choices.balance && !stood)
    throw new Error(`REPORT_SOURCE_UNAVAILABLE: ${String(source.stoodAt)}`);
  return { source, ...(stood && { stood }) };
}
