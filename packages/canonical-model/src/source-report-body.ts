/**
 * BOOKS-REPORT-1: a report over a source of the shared catalogue, as a body of
 * the one report block. It stands beside a list of records, which gives it its
 * page, its company and who may open it.
 */
import { canonicalize } from './canonicalize.js';
import {
  engineSourceIndex,
  type EngineSourceDeclaration,
  type EngineSourceIndex,
  type ProvidedSource,
} from './engine-sources.js';
import { ReportBodyV5Schema, type ReportBodyV5 } from './schemas.js';
import {
  oneSideMisfit,
  perOf,
  SOURCE_REPORT_VERSION,
  sourceReportMisfit,
  sourceReportProblem,
  theirChoices,
  type SourceReportChoices,
} from './source-report.js';
import { meetingColumns, meetingsOf } from './source-beside.js';
import { takingColumns, type SourceTaking } from './source-ask.js';
import { conditionColumns } from './source-condition.js';
import { causeColumns, causesMeet } from './source-explain.js';

/** A lower runtime does not know the body and could not run the report. */
export const SOURCE_REPORT_SURFACE_READER = 275;
/** CASH-BASIS-1: a report that says which answer of its source it goes by. */
export const SOURCE_CHOICE_SURFACE_READER = 292;
/** Whether a stored body makes such a choice. */
export const makesSourceChoice = (body: unknown): boolean =>
  (body as { engine?: { chosen?: unknown } } | undefined)?.engine?.chosen !==
  undefined;

/** A report over a source, with what the source is today. */
export interface SourceReport {
  readonly choices: SourceReportChoices;
  readonly source: ProvidedSource;
  /** Where its movements stood, when the report shows a start and an end. */
  readonly stood?: ProvidedSource;
  /** REPORT-TWO-1: what the second side reads, when there is one. */
  readonly theirs?: ProvidedSource;
}

/** The body, or what the author has to change, in words. */
export function resolveSourceReport(
  sources: EngineSourceIndex,
  host: ReportBodyV5['source'],
  choices: SourceReportChoices,
): ReportBodyV5 | string {
  return (
    sourceReportProblem(choices, (id) => sources.of(id)) ??
    ReportBodyV5Schema.parse(bodyOf(host, choices))
  );
}
/** The body holds the choices and nothing that was read for them. */
const bodyOf = (
  host: ReportBodyV5['source'],
  choices: SourceReportChoices,
) => ({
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

/**
 * A stored body on another base: the same list, and choices that still hold.
 * What an engine of ours lists may change or go: that report alone is idle and
 * its page says so (`openedSourceReport`), and nothing else of the company
 * stops. What the company's own design took away is refused, as for any report.
 */
export function sourceReportBindingProblem(
  definition: unknown,
  host: ReportBodyV5['source'] | undefined,
  body: ReportBodyV5,
  sources: EngineSourceIndex = engineSourceIndex(definition),
): string | null {
  if (
    !host ||
    canonicalize(host) !== canonicalize(body.source) ||
    canonicalize(bodyOf(host, body.engine)) !== canonicalize(body)
  )
    return body.source.queryId;
  // No engine is asked: what its source is today does not matter here. Of two
  // sides each is asked that is the company's own, and both together only then.
  const of = (id: string) => sources.of(id);
  const theirs = theirChoices(body.engine);
  const own = sources.ofCompany(body.engine.sourceId);
  if (!theirs) return own ? sourceReportProblem(body.engine, of) : null;
  const other = sources.ofCompany(theirs.sourceId);
  return own && other
    ? sourceReportProblem(body.engine, of)
    : own
      ? oneSideMisfit(body.engine, of)
      : other
        ? oneSideMisfit(theirs, of)
        : null;
}

/** The columns a report uses, and those their figures cannot do without. */
export function usedSourceColumns(
  source: ProvidedSource,
  { keep, rows, figures, balance, day, explain }: SourceReportChoices,
): ReadonlySet<string> {
  const used = new Set([
    ...(explain ? causeColumns(explain) : []),
    ...conditionColumns(keep),
    ...figures.map((one) => one.columnId),
    ...(balance?.by ?? []),
    ...(day === undefined ? [] : [day]),
    ...(rows.kind === 'by'
      ? rows.columns.map((one) => one.columnId)
      : [
          ...rows.lines.flatMap((line) =>
            line.kind === 'sorted' ? conditionColumns(line.when) : [],
          ),
          ...(rows.restBy ? [rows.restBy] : []),
        ]),
    ...(source.together ? [source.together.columnId] : []),
    ...(source.takesBack ? [source.takesBack.columnId] : []),
    ...source.order.map((one) => one.columnId),
  ]);
  for (const column of source.columns) {
    if (!used.has(column.columnId)) continue;
    const per = perOf(column);
    if (per !== null && typeof per !== 'string') used.add(per.columnId);
    if (column.value.kind === 'record')
      if (column.value.title) used.add(column.value.title.columnId);
  }
  return used;
}
/** The column that names the record a row opens, and what it is called. */
export const opensBy = (
  source: EngineSourceDeclaration,
): ReadonlySet<string> => {
  const id = source.standsFor?.columnId;
  const value = source.columns.find((c) => c.columnId === id)?.value;
  return new Set([
    ...(id === undefined ? [] : [id]),
    ...(value?.kind === 'record' && value.title ? [value.title.columnId] : []),
  ]);
};
const only = (
  source: ProvidedSource,
  choices: SourceReportChoices,
  /** Columns to keep beside those the report uses itself. */
  also: Iterable<string> = [],
): ProvidedSource => {
  const used = new Set([...usedSourceColumns(source, choices), ...also]);
  for (const { columnId, value } of source.columns)
    if (used.has(columnId) && value.kind === 'record' && value.title)
      used.add(value.title.columnId);
  return {
    ...source,
    columns: source.columns.filter((c) => used.has(c.columnId)),
  };
};

/** The report with its source as it is today, no more of it than the report
 * uses; null: what it reads is not there any more. The release itself holds
 * nothing of a source, so that a name of ours can change without it. */
export function openedSourceReport(
  sources: EngineSourceIndex,
  choices: SourceReportChoices,
): SourceReport | null {
  const source = sources.of(choices.sourceId);
  if (!source || sourceReportMisfit(choices, (id) => sources.of(id)) !== null)
    return null;
  const stood =
    choices.balance && source.stoodAt !== undefined
      ? sources.of(source.stoodAt)
      : undefined;
  const beside = theirChoices(choices);
  const theirs = beside && sources.of(beside.sourceId);
  const met = (theirs && meetingsOf(choices, source, theirs)) ?? [];
  const causes = theirs ? causesMeet(choices, source, theirs) : [];
  return {
    choices,
    // A figure of two sides opens its rows: what names one is kept too, and
    // what its rows meet the other side by.
    source: only(
      source,
      choices,
      // A figure of two sides opens its rows: what names one is kept too, and
      // what its rows meet the other side by.
      beside && [
        ...opensBy(source),
        ...meetingColumns(source, met, 'ours'),
        ...causes.flatMap((one) => one.ours),
      ],
    ),
    ...(stood && { stood: only(stood, choices) }),
    ...(beside &&
      theirs && {
        theirs: only(theirs, beside, [
          ...opensBy(theirs),
          ...meetingColumns(theirs, met, 'theirs'),
          ...causes.flatMap((one) => one.theirs),
        ]),
      }),
  };
}

/** BOOKS-ASK-1: a source as somebody asks it, with no more of it than that. */
export function askedSourceReport(
  sources: EngineSourceIndex,
  choices: SourceReportChoices,
  taking: SourceTaking,
): SourceReport | null {
  const source = sources.of(choices.sourceId);
  if (!source) return null;
  const stood =
    choices.balance && source.stoodAt !== undefined
      ? sources.of(source.stoodAt)
      : undefined;
  return {
    choices,
    source: taking.rows
      ? {
          ...source,
          columns: source.columns.filter(
            ({ columnId, known, value }) =>
              known !== 'shown' &&
              value.kind !== 'page' &&
              // A row that is the record opens it: no column says it again.
              !(source.rowOf && columnId === source.standsFor?.columnId),
          ),
        }
      : only(source, choices, takingColumns(taking, conditionColumns)),
    ...(stood && { stood: only(stood, choices) }),
  };
}
