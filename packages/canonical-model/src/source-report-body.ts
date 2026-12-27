/**
 * BOOKS-REPORT-1: a report over a source of the shared catalogue, as a body of
 * the one report block. It stands beside a list of records, which gives it its
 * page, its company and who may open it.
 */
import { canonicalize } from './canonicalize.js';
import {
  engineSourceIndex,
  type EngineSourceIndex,
  type ProvidedSource,
} from './engine-sources.js';
import { ReportBodyV5Schema, type ReportBodyV5 } from './schemas.js';
import {
  perOf,
  SOURCE_REPORT_VERSION,
  sourceReportProblem,
  type SourceReportChoices,
} from './source-report.js';
import { testedColumns } from './source-test.js';

/** A lower runtime does not know the body and could not run the report. */
export const SOURCE_REPORT_SURFACE_READER = 263;

/** What the running release holds of the sources a report reads. */
export interface RegisteredReportEngine {
  readonly source: ProvidedSource;
  /** Where its movements stood, when the report shows a start and an end. */
  readonly stood?: ProvidedSource;
}

/** The body, or what the author has to change, in words. */
export function resolveSourceReport(
  sources: EngineSourceIndex,
  host: ReportBodyV5['source'],
  choices: SourceReportChoices,
): ReportBodyV5 | string {
  const problem = sourceReportProblem(choices, sources.of);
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
  sources: EngineSourceIndex = engineSourceIndex(definition),
): string | null {
  if (!host || canonicalize(host) !== canonicalize(body.source))
    return body.source.queryId;
  const bound = resolveSourceReport(sources, host, body.engine);
  if (typeof bound === 'string') return bound;
  return canonicalize(bound) === canonicalize(body)
    ? null
    : body.source.queryId;
}

/** The columns a report uses, and those their figures cannot do without. */
export function usedSourceColumns(
  source: ProvidedSource,
  { keep, rows, figures, balance, day }: SourceReportChoices,
): ReadonlySet<string> {
  const used = new Set([
    ...testedColumns(keep),
    ...figures.map((one) => one.columnId),
    ...(balance?.by ?? []),
    ...(day === undefined ? [] : [day]),
    ...(rows.kind === 'by'
      ? rows.columns.map((one) => one.columnId)
      : [
          ...rows.lines.flatMap((line) =>
            line.kind === 'sorted' ? testedColumns(line.when) : [],
          ),
          ...(rows.restBy ? [rows.restBy] : []),
        ]),
    ...(source.bundle ? [source.bundle.columnId] : []),
    ...(source.takesBack ? [source.takesBack.columnId] : []),
    ...source.order.map((one) => one.columnId),
  ]);
  for (const column of source.columns) {
    if (!used.has(column.columnId)) continue;
    const per = perOf(column);
    if (per !== null && typeof per !== 'string') used.add(per.columnId);
    if (column.value.kind === 'record')
      for (const beside of [column.value.title, column.value.type])
        if (beside) used.add(beside.columnId);
  }
  return used;
}
const only = (
  source: ProvidedSource,
  choices: SourceReportChoices,
): ProvidedSource => {
  const used = usedSourceColumns(source, choices);
  return {
    ...source,
    columns: source.columns.filter((c) => used.has(c.columnId)),
  };
};

/** The release keeps what the report uses of its sources, not all they have. */
export function registeredEngine(
  sources: EngineSourceIndex,
  choices: SourceReportChoices,
): RegisteredReportEngine {
  const source = sources.of(choices.sourceId);
  if (!source)
    throw new Error(`REPORT_SOURCE_UNAVAILABLE: ${choices.sourceId}`);
  const stood =
    choices.balance && source.stoodAt !== undefined
      ? sources.of(source.stoodAt)
      : undefined;
  if (choices.balance && !stood)
    throw new Error(`REPORT_SOURCE_UNAVAILABLE: ${String(source.stoodAt)}`);
  return {
    source: only(source, choices),
    ...(stood && { stood: only(stood, choices) }),
  };
}
