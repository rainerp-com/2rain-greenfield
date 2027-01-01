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
  isFigureColumn,
  oneSideMisfit,
  perOf,
  SOURCE_REPORT_VERSION,
  sourceReportMisfit,
  sourceReportProblem,
  theirChoices,
  type SourceReportChoices,
} from './source-report.js';
import { bindCondition, type Condition } from './condition.js';
import { meetingColumns, meetingsOf } from './source-beside.js';
import { takingColumns, type SourceTaking } from './source-ask.js';
import { conditionColumns, sourceValues } from './source-condition.js';
import {
  paperColumn,
  rowPaperLayoutProblem,
  rowPaperLayouts,
  type RowPaperLayout,
} from './row-papers.js';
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
  /** TAX-BOXES-1: these are the rows behind this one line of the report. */
  readonly behind?: { readonly label: string; readonly turned: boolean };
}

/** The body, or what the author has to change, in words. */
export function resolveSourceReport(
  sources: EngineSourceIndex,
  host: ReportBodyV5['source'],
  choices: SourceReportChoices,
  /** The layouts in use that are for a row of a report. */
  layouts: readonly RowPaperLayout[] = [],
): ReportBodyV5 | string {
  return (
    sourceReportProblem(choices, (id) => sources.of(id)) ??
    layoutProblem(layouts, sources, choices) ??
    ReportBodyV5Schema.parse(bodyOf(host, choices))
  );
}
const layoutProblem = (
  layouts: readonly RowPaperLayout[],
  sources: EngineSourceIndex,
  choices: SourceReportChoices,
) => {
  if (!choices.papers) return null;
  const source = sources.of(choices.sourceId);
  return rowPaperLayoutProblem(
    layouts,
    choices,
    source && paperColumn(source, choices)?.value.typeIds,
  );
};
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
  // The layout is the company's own, whoever the rows come from.
  if (!theirs)
    return (
      (own ? sourceReportProblem(body.engine, of) : null) ??
      layoutProblem(rowPaperLayouts(definition), sources, body.engine)
    );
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
    ...(source.together
      ? [
          source.together.columnId,
          ...(source.together.several ? [source.together.several] : []),
        ]
      : []),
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

const schemaVersion = 'v6' as const;
const everyOf = (terms: readonly Condition[]): Condition =>
  terms.length === 1
    ? terms[0]!
    : { kind: 'all', schemaVersion, terms: [...terms] };

/** The report with its source as it is today, no more of it than the report
 * uses; null: what it reads is not there any more. The release itself holds
 * nothing of a source, so that a name of ours can change without it. */
export function openedSourceReport(
  sources: EngineSourceIndex,
  said: SourceReportChoices,
  /** The rows behind one named line, in place of the report. */
  lineId?: string,
  /** Of the rows it keeps, only these: asked by an engine of ours. */
  within?: Condition,
): SourceReport | null {
  const source = sources.of(said.sourceId);
  if (!source) return null;
  const choices: SourceReportChoices = within
    ? {
        ...said,
        keep: bindCondition(
          everyOf([...(said.keep ? [said.keep.where] : []), within]),
          sourceValues(source),
        ),
      }
    : said;
  if (sourceReportMisfit(choices, (id) => sources.of(id)) !== null) return null;
  const behind =
    lineId === undefined ? null : behindLine(source, choices, lineId);
  if (behind) return behind;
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

/** What stands in no line, as the address of the rows behind it. */
export const REST_LINE = 'rest_of_it';
/** Whether the lines of a report open their rows: not where a row is sorted by
 * what stands against it, for then no row belongs to one line. */
export const opensLines = ({ rows }: SourceReportChoices): boolean =>
  rows.kind === 'lines' && !rows.against;
/**
 * TAX-BOXES-1: the rows behind one line of a statement, as a report of its own:
 * the same rows that line adds up, each with its days and words, and their sum.
 * The first line a row fits takes it, so a line leaves out what an earlier one
 * takes. Null: there is no such line here.
 */
function behindLine(
  source: ProvidedSource,
  whole: SourceReportChoices,
  lineId: string,
): SourceReport | null {
  const { keep, rows, figures } = whole;
  if (rows.kind !== 'lines' || rows.against) return null;
  const line = rows.lines.find((one) => one.lineId === lineId);
  if (!line && lineId !== REST_LINE) return null;
  const not = (term: Condition): Condition => ({
    kind: 'not',
    schemaVersion,
    term,
  });
  const before: Condition[] = [];
  const takes: Condition[] = [];
  const wanted = new Set(line?.kind === 'sum' ? line.of : [lineId]);
  for (const one of rows.lines) {
    if (one.kind !== 'sorted') continue;
    if (wanted.has(one.lineId))
      takes.push(everyOf([...before, one.when.where]));
    before.push(not(one.when.where));
  }
  const mine: Condition = !line
    ? everyOf(before)
    : takes.length === 1
      ? takes[0]!
      : { kind: 'any', schemaVersion, terms: takes };
  // A currency or unit stands beside its figure already.
  const beside = new Set(
    source.columns.flatMap((column) => {
      const per = perOf(column);
      return per !== null && typeof per !== 'string' ? [per.columnId] : [];
    }),
  );
  const shown = source.columns.filter(
    (column) =>
      column.known !== 'shown' &&
      !isFigureColumn(column) &&
      !beside.has(column.columnId),
  );
  if (!shown.length) return null;
  const choices: SourceReportChoices = {
    ...whole,
    compare: undefined,
    balance: undefined,
    keep: bindCondition(
      everyOf([...(keep ? [keep.where] : []), mine]),
      sourceValues(source),
    ),
    rows: {
      kind: 'by',
      columns: shown.map(({ columnId }) => ({ columnId })),
    },
    figures,
    total: 'Together',
  };
  return {
    choices,
    source: only(source, choices),
    behind: {
      label: line?.label ?? rows.rest,
      turned: line?.turned === true,
    },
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
              // A row that is the record opens it: no column says it again,
              // unless the rows are kept to a tree by it.
              (!source.rowOf ||
                columnId !== source.standsFor?.columnId ||
                columnId === taking.under?.columnId),
          ),
        }
      : only(source, choices, takingColumns(taking, conditionColumns)),
    ...(stood && { stood: only(stood, choices) }),
  };
}
