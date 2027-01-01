/**
 * BOOKS-ASK-1: a report or a source of the shared catalogue, asked by whoever
 * reads it without a page: the assistant today. It runs what a person's report
 * runs and asks no right of its own; it only turns words into the choices of a
 * report, and figures into an answer in which nothing has to be added up.
 *
 * What may be asked is what the company's own design holds: its reports, the
 * sources its lists, reports, pages and workflows go by, and the records of its
 * lists. A source nobody added is not there, by whatever name it is asked.
 */
import type { WorkedOutMark } from '../../canonical-model/src/company-code.js';
import { workedOutWords } from '../../canonical-model/src/company-code.js';
import {
  filterParameterId,
  effectiveMeasures,
  reportColumnFor,
} from '../../canonical-model/src/declared-report.js';
import {
  canonicalize,
  canonicalizeAndHash,
} from '../../canonical-model/src/canonicalize.js';
import {
  restsTogether,
  type EngineColumnDeclaration,
  type EngineSourceIndex,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import type { RegisteredReport } from '../../canonical-model/src/declared-report.js';
import {
  recordColumnLinks,
  recordSourceId,
} from '../../canonical-model/src/record-sources.js';
import {
  answerTable,
  NOT_SHOWN,
  sameAmounts,
  togetherCells,
  turnedCell,
  type AnswerRow,
} from '../../canonical-model/src/source-answer.js';
import {
  askSource,
  NOT_SORTED,
  shortColumn,
  SourceAskProblem,
  textMark,
  type SourceAsked,
  type SourceTaking,
  type SourceUnder,
} from '../../canonical-model/src/source-ask.js';

export type { SourceTaking };
import {
  askedSourceReport,
  openedSourceReport,
  type SourceReport,
} from '../../canonical-model/src/source-report-body.js';
import {
  comparedPeriod,
  RECORD_MARK,
  sourceColumn,
  sourceExact,
  sourceExactText,
  type SourceCell,
  type SourcePeriod,
  type SourceRecord,
  type SourceReportRow,
} from '../../canonical-model/src/source-report-read.js';
import { answersThereAre } from '../../canonical-model/src/source-condition.js';
import {
  hasPeriod,
  isFigureColumn,
  reportColumns,
  ROWS_COLUMN,
  theirChoices,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import {
  displayGroupKey,
  type ReportPage,
  type ReportResult,
} from './declared-report.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import type { restsAsker } from './engine-rests.js';
import { SHARED_LIST_QUERY_VERSION } from './list-behavior/index.js';
import { pinnedRecordTrees } from '../../canonical-model/src/record-tree.js';
import { askedUnder } from './tree-asked.js';
import { reportBodyFields, reportCollection } from './report-authorization.js';
import { besideRows, whatChanged } from './source-answer-changes.js';
import {
  givenSoFar,
  holdMark,
  markText,
  mostThatFit,
  ReadMarkError,
  type ReadMark,
} from './read-mark.js';
import {
  ENDS_DISAGREE,
  sourceChoicesOf,
  type SourceReportPage,
} from './source-report.js';

/** The rows behind a sum, one by one. */
export interface SourceRowsPage {
  readonly kind: 'rows';
  readonly rows: readonly {
    readonly rowId: string;
    readonly values: Readonly<Record<string, string | null>>;
  }[];
  readonly count: number;
  readonly sums: readonly {
    readonly figureId: string;
    readonly per: string | null;
    readonly net: string;
    readonly unknown: number;
  }[];
  /** Columns that are not shown to this person. */
  readonly kept: readonly string[];
  readonly times: readonly SourcePeriod[];
  readonly today: string;
  readonly made: string;
  readonly said: readonly string[];
  readonly workedOut?: WorkedOutMark;
}
/** What typed words found. `rows` is the first page alone; `count` is all. */
export interface TypedRows extends Pick<
  SourceRowsPage,
  'rows' | 'count' | 'kept' | 'today'
> {
  /** There is more than is counted. */
  readonly more: boolean;
  /** Parts, by name, that could not be read just now. */
  readonly unread: readonly string[];
  /** What the source says of its answer itself. */
  readonly said: string | null;
}
/** FILE-SEARCH-1: how the first page of what typed words find is asked. */
export const typedRowsAsked = (
  { order, sourceId }: ProvidedSource,
  text: string,
  most: number,
) => ({
  includeArchived: false,
  list: {
    schemaVersion: SHARED_LIST_QUERY_VERSION,
    cursor: null,
    pageSize: most,
    search: text,
    matchMode: 'substring',
    sort: order.map(({ columnId, direction }) => ({
      fieldId: columnId,
      direction,
    })),
    relationLabels: [],
    source: sourceId,
  },
});
type SourceNone =
  | { readonly kind: 'days' | 'hidden' | 'narrow' | 'unavailable' }
  | { readonly kind: 'refused'; readonly why: string };
export type SourceAskAnswer =
  Omit<SourceReportPage, 'resultDigest'> | SourceRowsPage | SourceNone;

/** What the gateway does for it: every right is asked there. */
export interface SourceAnswerHost {
  readonly view: RequestRuntimeView;
  readonly sources: EngineSourceIndex | null;
  /** Whether this person may open that report, with its own right. */
  mayReport(queryId: string): Promise<boolean>;
  /** Whether it also shows this person all it groups by: no linked record in it
   * is kept from them. For a report over the fields of a list. */
  mayWhole(queryId: string): Promise<boolean>;
  /** RECORD-TREE-1: the lists of the types in a tree that are open to them. */
  treeLists(): Promise<(entityId: string) => string | undefined>;
  /** Whether there is anything of the source for this person here. */
  readable(report: SourceReport): Promise<boolean>;
  run(
    report: SourceReport,
    parameters: SourceAsked['parameters'],
    taking: SourceAsked['taking'],
  ): Promise<SourceAskAnswer>;
  /** FILE-SEARCH-1: what a source that answers typed words finds, as its list
   * shows it to this person, the best first; null: nothing of it is theirs. */
  typed?(source: ProvidedSource, text: string): Promise<TypedRows | null>;
  /** A report over the fields of a list, as its page reads it. */
  grouped(
    queryId: string,
    parameters: Readonly<
      Record<string, { readonly from: string; readonly until: string }>
    >,
    cursor?: string,
  ): Promise<ReportResult>;
}

export interface SourceQuestion {
  /** A report, a source, or the query of a list whose records are added up. */
  readonly queryId: string;
  readonly words: Readonly<Record<string, unknown>>;
  readonly offset: number;
  /** BOOKS-READ-1: where the answer goes on, held against the rows before it.
   * Without it nothing is held: a proof asks the same place again. */
  readonly mark?: ReadMark | null;
  readonly most: number;
  /** The most letters of an answer. Rows beyond go to its "others". */
  readonly letters: number;
  /** FILE-SEARCH-1: `false` where the host keeps the lists that answer typed
   * words closed. */
  readonly typed?: false;
}
/** As many rows as fit: the others are added up, so nothing is cut off. A row
 * that is too much alone is refused, and the mark goes on behind it. */
function fitted(
  most: number,
  letters: number,
  build: (rows: number) => SourceAnswer,
): SourceAnswer {
  const rows = mostThatFit(most, letters, (count) => build(count).content);
  if (rows || !most) return build(rows);
  const { queryId, reads, nextCursor } = build(Math.min(1, most)).content;
  return {
    records: [],
    content: {
      queryId: queryId!,
      reads: reads!,
      outcome: 'too-much',
      reason: `One row is too much for one answer, so nothing of it is given. Say it, and ask for fewer "figures" or for what you need of it.${nextCursor === undefined ? '' : ' nextCursor goes on behind it.'}`,
      ...(nextCursor !== undefined && { nextCursor }),
    },
  };
}
/** A row as a mark is held against it. */
const heldRow = ({ kind, id, names, cells }: AnswerRow) => [
  kind,
  id ?? null,
  names,
  cells,
];
const refusedMark = (
  queryId: string,
  reads: string,
  { message }: ReadMarkError,
): SourceAnswer => ({
  records: [],
  content: { queryId, reads, outcome: 'refused', reason: message },
});
/** The answer in words and figures, and what it opened. */
export interface SourceAnswer {
  readonly content: Readonly<Record<string, ImmutableJsonValue>>;
  /** Records that a row of it stands for. */
  readonly records: readonly (SourceRecord & { readonly label: string })[];
  /** BOOKS-PROOF-1: what the rows of `content` stand for, by IDs, where the
   * content does not say it: names that are twice are told apart by it. */
  readonly rowIds?: readonly (string | null)[];
  /** BOOKS-PROOF-1: what it was worked out from, as the design has it now. */
  readonly from?: readonly string[];
  /** RECORD-TREE-1: the lists it told of beside what was asked. */
  readonly lists?: readonly string[];
  /** BOOKS-PROOF-1: what a report asks of it, in short; none without one. */
  readonly asks?: string;
}

const local = (id: string) =>
  id.slice(id.indexOf(':') + 1).replace(/^[a-z_]+\./u, '');
const reportsOf = (view: RequestRuntimeView): readonly RegisteredReport[] => {
  const { groupedReports } = view.projections.query.payload as {
    readonly groupedReports?: readonly RegisteredReport[];
  };
  return (groupedReports ?? []).filter(({ kind }) => kind !== 'measure');
};
/** The sources the design goes by, each once. */
function sourcesInUse(
  view: RequestRuntimeView,
  index: EngineSourceIndex | null,
): readonly ProvidedSource[] {
  if (!index) return [];
  const ids = new Set([
    ...(view.engines?.sources ?? []).map(({ sourceId }) => sourceId),
    ...reportsOf(view).flatMap((report) => {
      const choices = sourceChoicesOf(report);
      // Of a report with two sides both are there to be asked.
      return choices
        ? [
            choices.sourceId,
            ...(choices.beside ? [choices.beside.sourceId] : []),
          ]
        : [];
    }),
  ]);
  for (const id of [...ids]) {
    const stood = index.of(id)?.stoodAt;
    if (stood !== undefined) ids.add(stood);
  }
  return [...ids]
    .sort((a, b) => (a < b ? -1 : 1))
    .flatMap((id) => {
      // The records of a list are asked by the list's own query.
      const one = index.ofCompany(id)
        ? undefined
        : (index.of(id) ?? index.answering(id));
      return one ? [one] : [];
    });
}
/** The records of a list, by the list's query. */
function recordsOf(
  view: RequestRuntimeView,
  index: EngineSourceIndex | null,
  queryId: string,
): ProvidedSource | undefined {
  const { surfaces = [] } = view.projections.surface.payload as unknown as {
    readonly surfaces?: readonly {
      readonly surfaceId: string;
      readonly archetype?: string;
      readonly dataSourceQueryId?: string;
    }[];
  };
  if (!index) return undefined;
  for (const { surfaceId, archetype, dataSourceQueryId } of surfaces)
    if (archetype === 'list' && dataSourceQueryId === queryId) {
      const source = index.of(recordSourceId(surfaceId));
      if (source) return source;
    }
  return undefined;
}

const kindWord = ({ value }: EngineColumnDeclaration): string => {
  switch (value.kind) {
    case 'date':
      return 'day';
    case 'yesNo':
      return 'yes or no';
    case 'money':
    case 'quantity':
    case 'count':
      return value.kind === 'money' ? 'amount' : 'number';
    default:
      return value.kind;
  }
};
/** A source as the assistant is told of it once, before it asks. */
export interface AskableSource {
  readonly id: string;
  readonly label: string;
  readonly what: 'report' | 'source';
  /** One line for the map. */
  readonly words: string;
  /** FILE-SEARCH-1: it answers typed words; a host can keep those closed. */
  readonly typed?: true;
}
/** What this person may ask of here. What they may not is not named; of the
 * engines' own sources it is said that they are kept, by the name we gave. */
export async function askable(host: SourceAnswerHost): Promise<{
  readonly open: readonly AskableSource[];
  readonly kept: readonly string[];
}> {
  const { view, sources } = host;
  const open: AskableSource[] = [];
  const kept: string[] = [];
  for (const report of reportsOf(view)) {
    const choices = sourceChoicesOf(report);
    if (!(await host.mayReport(report.queryId))) continue;
    const source = choices && sources?.of(choices.sourceId);
    if (choices && !source) continue;
    open.push({
      id: report.queryId,
      label: report.label,
      what: 'report',
      words: source
        ? [
            hasPeriod(source, choices!) ? 'has a period' : 'as it is now',
            choices!.rows.kind === 'lines' ? 'made of lines' : '',
            choices!.beside
              ? `two lists side by side, read on its page; ask ${local(source.sourceId)} and ${local(choices!.beside.sourceId)}`
              : `over ${local(source.sourceId)}`,
          ]
            .filter(Boolean)
            .join(', ')
        : daysOfGrouped(report)
          ? 'has a period'
          : 'as it is now',
    });
  }
  for (const source of sourcesInUse(view, sources)) {
    if (!(await host.readable({ source } as SourceReport))) {
      kept.push(source.label);
      continue;
    }
    open.push({
      id: source.sourceId,
      label: source.label,
      what: 'source',
      ...(source.answersText && { typed: true as const }),
      words: `${source.row}; ${source.answersText ? 'asked with arguments {"text"}, the words to look for' : source.speaksOf === 'now' ? 'as it is now' : source.speaksOf === 'day' ? 'as it stood at the end of a day' : 'has a period'}`,
    });
  }
  return { open, kept };
}

/** Everything that can be said of one report or source, for its contract. */
export function sourceContract(
  host: Pick<SourceAnswerHost, 'view' | 'sources'>,
  id: string,
): Readonly<Record<string, ImmutableJsonValue>> | null {
  const found = lookedUp(host, id);
  if (!found) return null;
  if (found.kind === 'grouped')
    return {
      queryId: found.report.queryId,
      label: found.report.label,
      arguments: daysOfGrouped(found.report)
        ? '{"from"?, "through"?, "compare"?: "before" | "yearBefore" | {"from", "through"}}'
        : '{}',
    };
  const { source, choices } = found;
  return {
    queryId: found.queryId,
    label: found.label,
    oneRowIs: source.row,
    ...(source.explains && { explains: source.explains }),
    arguments: source.answersText
      ? '{"text"}: the words to look for'
      : 'as erp_query says for a report or a source',
    time:
      source.speaksOf === 'now'
        ? 'as it is now; "day" names the day its rows count on'
        : source.speaksOf === 'day'
          ? 'as it stood at the end of "through"'
          : 'a period, "from" and "through"',
    columns: reportColumns(source).map((c) => ({
      column: shortColumn(c.columnId),
      label: c.label,
      kind: kindWord(c),
      ...(isFigureColumn(c) && c.adds && { figure: true }),
      ...(answersThereAre(c) && {
        answers: answersThereAre(c)!.map((o) => o.label),
      }),
    })),
    ...(choices?.rows.kind === 'lines' && {
      lines: choices.rows.lines.map(({ lineId, label, kind }) => ({
        line: lineId,
        label,
        ...(kind === 'sum' && { sum: true }),
      })),
    }),
    ...(source.asks?.length && {
      also: source.asks.map(({ askId, label }) => ({ askId, label })),
    }),
    ...(source.chooses?.length && {
      chosen: source.chooses.map(({ choiceId, label, words, options }) => ({
        choice: local(choiceId),
        label,
        words,
        answers: options.map((o) => o.optionId),
      })),
    }),
  };
}

/** Whether this person may ask it: a report by its own right, a source by what
 * it rests on. */
export async function mayAsk(
  host: SourceAnswerHost,
  id: string,
): Promise<boolean> {
  const found = lookedUp(host, id);
  if (!found) return false;
  return found.report
    ? host.mayReport(found.report.queryId)
    : found.kind === 'over' &&
        host.readable({ source: found.source } as SourceReport);
}

/** Whether this person may read ALL that it is worked out from: then a figure
 * of it may be told them, whoever read it. */
export async function seesWhole(
  host: SourceAnswerHost,
  ask: ReturnType<typeof restsAsker>,
  id: string,
): Promise<{
  readonly label: string;
  readonly whole: boolean;
  /** What it is worked out from today; empty: it is not there any more. */
  readonly from: readonly string[];
  /** What a report asks today, in short; absent: it is no report. */
  readonly asks?: string;
}> {
  const found = lookedUp(host, id);
  // What is not there any more can be asked of nobody.
  if (!found)
    return { label: 'something that was read', whole: false, from: [] };
  const from = workedOutFrom(found);
  const asks = reportAsks(found);
  if (found.report && !(await host.mayReport(found.report.queryId)))
    return { label: 'a report', whole: false, from, ...asks };
  if (found.kind === 'grouped')
    return {
      label: found.report.label,
      whole: await host.mayWhole(found.report.queryId),
      from,
      ...asks,
    };
  const { label } = found;
  const read = bothOf(found);
  for (const { rests } of read.flatMap((of) => [...of.parts, ...of.columns])) {
    if (!rests) continue;
    const may = await ask(rests);
    if (
      !may ||
      may.hidden.size > 0 ||
      [...may.own.values()].some((plans) => plans.length > 0)
    )
      return { label, whole: false, from, ...asks };
  }
  // One that judges its rows itself, gives each person their own, or adds up
  // several companies (each asked by itself, and here only this one) is told to
  // nobody else.
  return {
    label,
    whole: read.every(
      (of) => !of.judged && of.rows !== 'mine' && of.companies !== 'several',
    ),
    from,
    ...asks,
  };
}
/** The conditions, rows and sums of a report, in short: where they are others
 * than an old figure had, “now” answers another question. How it is drawn, and
 * whether it can be taken along as a file, changes no figure. */
export function reportAsks({ report }: Found): { readonly asks?: string } {
  if (!report) return {};
  const body = { ...report.revision.body, outputs: null };
  const asks =
    'engine' in body
      ? { ...body, engine: { ...body.engine, csv: null } }
      : body;
  return { asks: canonicalizeAndHash(asks).contentHash };
}
/** What a figure of it is worked out from: the list or the source, and every
 * field, link and right that is asked before it is told. Kept with an old
 * figure, it says whether the rights of today are still about the same. */
export function workedOutFrom(found: Found): readonly string[] {
  if (found.kind === 'grouped') {
    const { report } = found;
    return [
      ...new Set([
        `list ${reportCollection(report).queryId}`,
        ...(report.links ?? []).map(
          ({ via, queryId }) => `link ${via.join('>')} ${queryId}`,
        ),
        ...reportBodyFields(report).map(({ via = [], fieldId }) =>
          ['field', ...via, fieldId].join(' '),
        ),
        ...(report.measures ?? []).flatMap(({ approved, measureId }) =>
          approved ? [`measure ${measureId}`] : [],
        ),
      ]),
    ].sort();
  }
  const read = bothOf(found);
  const rests = restsTogether(
    read
      .flatMap((of) => [...of.parts, ...of.columns])
      .flatMap(({ rests }) => rests ?? []),
  );
  return [
    ...new Set(read.map((of) => `source ${of.sourceId}`)),
    // Each person's own, judged row by row, or of several companies: no right
    // to a list here says it.
    ...(read.some(
      (of) => of.judged || of.rows === 'mine' || of.companies === 'several',
    )
      ? ['for who asks alone']
      : []),
    ...Object.entries(rests).flatMap(([kind, all]) =>
      (all as readonly unknown[]).map(
        (one) => `${kind} ${typeof one === 'string' ? one : canonicalize(one)}`,
      ),
    ),
  ].sort();
}

type Found =
  | {
      readonly kind: 'over';
      readonly queryId: string;
      readonly label: string;
      readonly source: ProvidedSource;
      /** The report's own, when a report is asked. */
      readonly choices: SourceReportChoices | null;
      /** What a report of two lists reads beside it. */
      readonly theirs?: ProvidedSource;
      readonly report?: RegisteredReport;
    }
  | { readonly kind: 'grouped'; readonly report: RegisteredReport };
/** What it reads: one list, or the two that stand beside each other. */
const bothOf = ({
  source,
  theirs,
}: Extract<Found, { readonly kind: 'over' }>): readonly ProvidedSource[] => [
  source,
  ...(theirs ? [theirs] : []),
];
/** What an ID or a short name stands for in the design of this company. */
export function lookedUp(
  { view, sources }: Pick<SourceAnswerHost, 'view' | 'sources'>,
  id: string,
): Found | null {
  const one = <T>(all: readonly T[], idOf: (one: T) => string) =>
    all.find((x) => idOf(x) === id) ??
    (() => {
      const found = all.filter((x) => local(idOf(x)) === id);
      return found.length === 1 ? found[0] : undefined;
    })();
  const report = one(reportsOf(view), (r) => r.queryId);
  if (report) {
    const choices = sourceChoicesOf(report);
    if (!choices) return { kind: 'grouped', report };
    const source = sources?.of(choices.sourceId);
    const theirs = choices.beside && sources?.of(choices.beside.sourceId);
    return source && (!choices.beside || theirs)
      ? {
          kind: 'over',
          queryId: report.queryId,
          label: report.label,
          source,
          choices,
          report,
          ...(theirs && { theirs }),
        }
      : null;
  }
  const source =
    one(sourcesInUse(view, sources), (s) => s.sourceId) ??
    recordsOf(view, sources, id);
  return source
    ? {
        kind: 'over',
        queryId: source.rowOf === undefined ? source.sourceId : id,
        label: source.label,
        source,
        choices: null,
      }
    : null;
}

const HIDDEN_WHY =
  'This person may not read what this rests on, so no figure of it is given. Say that, and that who gives out roles can change it.';
const none = (
  queryId: string,
  answer: SourceNone | { readonly kind: string; readonly why?: string },
  label: string,
): SourceAnswer => ({
  records: [],
  content: {
    queryId,
    reads: label,
    ...(answer.kind === 'hidden' || answer.kind === 'unavailable'
      ? { outcome: 'kept-back', reason: HIDDEN_WHY }
      : answer.kind === 'narrow'
        ? {
            outcome: 'too-much',
            reason:
              'This is too much for one answer, so nothing of it is told; never give a part as the whole. Ask for a shorter time, fewer columns in "by", or with conditions.',
          }
        : answer.kind === 'days'
          ? {
              outcome: 'refused',
              reason: 'These days cannot be read here.',
            }
          : {
              outcome: 'refused',
              reason:
                'why' in answer && answer.why
                  ? answer.why
                  : 'It is not there any more.',
            }),
  },
});

/** A name as an ID of the design, a day or a mark: never as the words somebody
 * typed, which are data and stand in the row alone. */
function nameIs(
  column: EngineColumnDeclaration,
  key: string,
  recordId?: string,
): Readonly<Record<string, ImmutableJsonValue>> {
  if (recordId !== undefined) return { is: 'equal', value: recordId };
  const answers = answersThereAre(column)?.filter((o) => o.label === key);
  if (answers?.length === 1)
    return { is: 'equal', value: answers[0]!.optionId };
  return column.value.kind === 'text'
    ? { is: 'sameAs', value: textMark(key) }
    : { is: 'equal', value: key };
}
/** The condition that asks for one row alone; null where a name is kept. */
function rowIs(
  {
    source,
    choices,
  }: { source: ProvidedSource } & Pick<SourceAsked, 'choices'>,
  { keys, opens }: SourceReportRow,
): readonly Readonly<Record<string, ImmutableJsonValue>>[] | null {
  if (choices.rows.kind !== 'by') return null;
  const all: Record<string, ImmutableJsonValue>[] = [];
  for (const [i, { columnId }] of choices.rows.columns.entries()) {
    const key = keys[i] ?? null;
    if (key === NOT_SHOWN) return null;
    const column = sourceColumn(source, columnId);
    const fieldId = shortColumn(columnId);
    if (key === null) {
      all.push({ fieldId, is: 'empty' });
      continue;
    }
    all.push({ fieldId, ...nameIs(column, key, opens?.[i]?.recordId) });
  }
  return all;
}

/** Runs one question and says what came of it. */
export async function answerSource(
  host: SourceAnswerHost,
  question: SourceQuestion,
): Promise<SourceAnswer | null> {
  const found = lookedUp(host, question.queryId);
  if (!found) return null;
  const lists: string[] = [];
  const answer = await answerFound(host, found, question, lists);
  return {
    ...answer,
    ...(lists.length && { lists }),
    // What stood where is no part of what the source rests on: such a figure
    // is told again to nobody by the rights of the source alone.
    from: [...workedOutFrom(found), ...lists.map((id) => `under ${id}`)],
    ...reportAsks(found),
  };
}
async function answerFound(
  host: SourceAnswerHost,
  found: Found,
  question: SourceQuestion,
  /** RECORD-TREE-1: is given the lists it told of beside this one. */
  toldOf: string[],
): Promise<SourceAnswer> {
  const { words, mark = null, most, letters } = question;
  const offset = mark?.place ?? question.offset;
  const { report } = found;
  if (report && !(await host.mayReport(report.queryId)))
    return none(report.queryId, { kind: 'hidden' }, 'a report');
  if (found.kind === 'grouped')
    return answerGrouped(
      host,
      found.report,
      words,
      offset,
      mark,
      most,
      letters,
    );
  const { source, choices: base, label, theirs } = found;
  if (source.answersText && !base) {
    if (question.typed === false)
      return {
        records: [],
        content: {
          queryId: source.sourceId,
          reads: label,
          outcome: 'refused',
          reason: `“${label}” is not open to the assistant here. Tell the person to type the words into that list themselves.`,
        },
      };
    return answerTyped(host, found, words, { offset, mark, most, letters });
  }
  let asked: SourceAsked;
  try {
    const { under: askedFor, ...others } = words;
    if (base?.beside && theirs) {
      const other = Object.keys(words).filter(
        (word) => !BESIDE_WORDS.includes(word),
      );
      if (other.length)
        throw new SourceAskProblem(
          `This report sets two lists beside each other and is read as it stands, for its days alone; it takes no ${other.join(', ')}. For more, ask ${[source, theirs].map((one) => `${JSON.stringify(one.sourceId)} (“${one.label}”)`).join(' or ')} by itself.`,
        );
    }
    // The side with days of its own says which days may be asked.
    const dated =
      !base?.beside || !theirs || hasPeriod(source, base)
        ? { source, base }
        : { source: theirs, base: theirChoices(base)! };
    let under: SourceUnder | undefined;
    if (askedFor !== undefined && askedFor !== null) {
      const listOf = await host.treeLists();
      // The records of a list stand in the tree themselves, or by a link of
      // their own; what a linked record links to is not a way of theirs.
      const itself = source.columns.find(
        ({ columnId }) => recordColumnLinks(columnId)?.length === 0,
      );
      const links = source.columns.flatMap(({ columnId, known, value }) =>
        value.kind === 'record' &&
        known !== 'shown' &&
        (recordColumnLinks(columnId)?.length ?? 1) === 1
          ? value.typeIds.map((to) => ({ relationId: columnId, to }))
          : [],
      );
      const scope = askedUnder(
        pinnedRecordTrees(host.view.projections.surface.payload),
        listOf,
        { entityId: source.rowOf ?? null, links },
        askedFor as Readonly<Record<string, ImmutableJsonValue>>,
      );
      if (typeof scope === 'string') throw new SourceAskProblem(scope);
      const { relationId, ...top } = scope;
      const columnId = relationId ?? itself?.columnId;
      if (columnId === undefined)
        throw new SourceAskProblem(
          'These rows do not say which record they are, so they cannot be kept to a tree.',
        );
      under = { ...top, columnId };
      toldOf.push(
        ...new Set([
          top.queryId,
          ...links
            .filter((one) => one.relationId === relationId)
            .flatMap(({ to }) => listOf(to) ?? []),
        ]),
      );
    }
    asked = askSource(
      dated.source,
      others,
      dated.base,
      { offset, most },
      under,
    );
  } catch (error) {
    if (!(error instanceof SourceAskProblem)) throw error;
    return {
      records: [],
      content: {
        queryId: found.queryId,
        reads: label,
        outcome: 'refused',
        reason: error.message,
      },
    };
  }
  if (base?.beside)
    return answerBeside(host, found, base, asked, words, {
      offset,
      mark,
      most,
      letters,
    });
  const { choices, taking, parameters } = asked;
  const run = (one: Pick<SourceAsked, 'choices' | 'taking'>) => {
    const reading = askedSourceReport(host.sources!, one.choices, one.taking);
    return reading
      ? host.run(reading, parameters, one.taking)
      : Promise.resolve({ kind: 'hidden' } as const);
  };
  let answer = await run(asked);
  if (answer.kind !== 'source' && answer.kind !== 'rows')
    return none(found.queryId, answer, label);

  // What changed did not fit beside the figures: asked once more by itself.
  // Not where a start and an end stand beside them: those are of this reading.
  if (
    answer.kind === 'source' &&
    !choices.balance &&
    answer.explained?.lines.some(({ why }) => why.kind === 'tooMuch')
  ) {
    const reading = askedSourceReport(host.sources!, choices, taking);
    const alone =
      reading &&
      (await host.run(reading, { ...parameters, changed: 'alone' }, taking));
    // All of it from the one reading, so that the two never disagree.
    if (alone?.kind === 'source' && alone.changedOnly) answer = alone;
  }

  // A line taken apart is held against the report itself. Somebody may have
  // written in between: then both are read once more.
  let agrees: boolean | undefined;
  if (taking.line && base?.rows.kind === 'lines' && answer.kind === 'source') {
    const lineId = taking.line.ids;
    const whole = {
      choices: { ...choices, rows: { ...base.rows, onlyFilled: false } },
      taking: {
        ...(taking.against && { against: taking.against }),
        ...(taking.holds && { holds: taking.holds }),
        ...(taking.under && { under: taking.under }),
      },
    };
    for (let turn = 0; turn < 2 && agrees !== true; turn += 1) {
      if (turn) {
        const again = await run(asked);
        if (again.kind !== 'source') break;
        answer = again;
      }
      const all = await run(whole);
      if (all.kind !== 'source') break;
      agrees = linesAgree(answer, all, choices, base, lineId);
    }
  }

  const compared = answer.times.length > 1 && !taking.rows;
  const cells = choices.figures.map((f) => f.label);
  const names =
    choices.rows.kind === 'by'
      ? choices.rows.columns.map(
          (c) => c.label ?? sourceColumn(source, c.columnId).label,
        )
      : ['Line'];
  const said = [
    ...(answer.workedOut ? [workedOutWords(answer.workedOut)] : []),
    ...answer.said,
  ];
  const labelOf = (id: string) => sourceColumn(source, id).label;
  const keptBack = keptNames(answer, choices, labelOf);
  const time = answer.times.map(({ from, through }) =>
    source.speaksOf === 'day' ? { atTheEndOf: through } : { from, through },
  );
  const head = {
    queryId: found.queryId,
    reads: label,
    ...(time.length
      ? { time: time[0]!, ...(compared && { besideTime: time[1]! }) }
      : { asItIsNow: answer.today }),
    readAt: answer.made,
  };
  const tail = {
    ...(said.length && { sayBesideTheFigures: said }),
    ...(keptBack.length && {
      keptBack: {
        what: keptBack,
        why: 'This person may not read it. Say that it is kept, never leave it out.',
      },
    }),
  };
  const of = [found.queryId, words];
  if (answer.kind === 'rows') {
    const listed = answer;
    // The rows before are read again, after these: what came, went or changed
    // among them until now is seen.
    const earlier = offset
      ? await run({
          choices,
          taking: { ...taking, rows: { offset: 0, most: offset } },
        })
      : null;
    if (earlier && earlier.kind !== 'rows')
      return none(
        found.queryId,
        earlier.kind === 'source' ? { kind: 'unavailable' } : earlier,
        label,
      );
    const before = earlier?.kind === 'rows' ? earlier.rows : [];
    try {
      holdMark(mark, of, before);
    } catch (error) {
      if (error instanceof ReadMarkError)
        return refusedMark(found.queryId, label, error);
      throw error;
    }
    return fitted(listed.rows.length, letters, (rows) => {
      const shown = listed.rows.slice(0, rows);
      return listedAnswer(
        source,
        choices,
        { ...listed, rows: shown },
        head,
        tail,
        offset,
        () => givenSoFar(of, [...before, ...shown]),
      );
    });
  }

  const rows = answerRows(found, asked, answer);
  const inOrder =
    choices.rows.kind === 'by' &&
    choices.rows.columns.length > 0 &&
    sourceColumn(source, choices.rows.columns[0]!.columnId).value.kind ===
      'date';
  const balances = balancesOf(choices, answer);
  // The dates that were read, so that the next question is about the same time.
  const period = answer.times[0];
  const again: Record<string, ImmutableJsonValue> = {
    ...(Object.fromEntries(
      Object.entries(words).filter(([word]) =>
        [
          'conditions',
          'line',
          'day',
          'days',
          'also',
          'chosen',
          'under',
        ].includes(word),
      ),
    ) as Record<string, ImmutableJsonValue>),
    ...(period && { from: period.from, through: period.through }),
    rows: true,
  };
  const whole = answer;
  const table = (shownRows: number) =>
    answerTable(rows, {
      names,
      figures: cells,
      compared: whole.times.length > 1,
      asItStands: asked.asItStands,
      inOrder,
      turned: asked.turned,
      offset,
      most: shownRows,
    });
  const held = table(0).ordered.map(heldRow);
  try {
    holdMark(mark, of, held.slice(0, offset));
  } catch (error) {
    if (error instanceof ReadMarkError)
      return refusedMark(found.queryId, label, error);
    throw error;
  }
  const left = Math.min(most, Math.max(0, held.length - offset));
  return fitted(left, letters, (shownRows): SourceAnswer => {
    const { next, ordered: _all, ...shown } = table(shownRows);
    void _all;
    return {
      records: rows.flatMap(({ opens }) => opens ?? []).slice(0, 10),
      content: {
        ...head,
        outcome: rows.some(({ kind }) => kind !== 'total')
          ? 'exact'
          : 'nothing-there',
        ...(shown as unknown as Record<string, ImmutableJsonValue>),
        ...whatChanged(
          { source, choices },
          whole.explained,
          (part, row) =>
            whole.parts[part]!.rows[row]!.keys.map(
              (key) => key ?? 'Not given',
            ).join(', '),
          shownRows,
        ),
        ...(balances && { balances }),
        ...(agrees !== undefined && {
          partsMakeTheLineOfTheReport: agrees,
          ...(!agrees && {
            partsNote:
              'Somebody wrote into it while it was read. Say so, and ask again.',
          }),
        }),
        ...tail,
        ...(rows.length &&
          !(base?.rows.kind === 'lines' && base.rows.against) && {
            behindARow: {
              queryId: found.queryId,
              arguments: again,
              then:
                choices.rows.kind === 'by'
                  ? 'the single rows of all of it; for one row add its "is" to conditions'
                  : 'the single rows of all of it; for one row take over what stands in its "is"',
            },
          }),
        ...(next !== undefined && {
          nextCursor: markText({
            place: next,
            same: givenSoFar(of, held.slice(0, next)),
          }),
        }),
      },
    };
  });
}

/** What may be asked of a report of two lists beside its days. */
const BESIDE_WORDS: readonly string[] = ['from', 'through', 'days', 'also'];
/** EXPLAIN-1: such a report as its page shows it. */
async function answerBeside(
  host: SourceAnswerHost,
  { queryId, label }: Extract<Found, { readonly kind: 'over' }>,
  base: SourceReportChoices,
  { parameters }: SourceAsked,
  words: Readonly<Record<string, unknown>>,
  { offset, mark, most, letters }: Omit<SourceQuestion, 'queryId' | 'words'>,
): Promise<SourceAnswer> {
  const report = openedSourceReport(host.sources!, base);
  const answer = report
    ? await host.run(report, parameters, {})
    : ({ kind: 'hidden' } as const);
  if (!report || answer.kind !== 'source')
    return none(
      queryId,
      answer.kind === 'source' || answer.kind === 'rows'
        ? { kind: 'hidden' }
        : answer,
      label,
    );
  const [period] = answer.times;
  // BOOKS-READ-1: it goes on by the one kind of mark, held against its rows.
  const of = [queryId, words];
  const held = (answer.beside?.rows ?? []).map(({ keys, pairs }) => [
    keys,
    pairs,
  ]);
  try {
    holdMark(mark ?? null, of, held.slice(0, offset));
  } catch (error) {
    if (error instanceof ReadMarkError)
      return refusedMark(queryId, label, error);
    throw error;
  }
  return fitted(most, letters, (shown): SourceAnswer => {
    const { say = [], ...rows } = besideRows(report, answer, offset, shown);
    const said = [
      ...(answer.workedOut ? [workedOutWords(answer.workedOut)] : []),
      ...answer.said,
      ...(say as readonly string[]),
    ];
    return {
      records: (answer.beside?.rows ?? [])
        .slice(offset, offset + shown)
        .flatMap(({ keys, opens }) =>
          (opens ?? []).flatMap((record, i) =>
            record ? [{ ...record, label: keys[i] ?? 'Not given' }] : [],
          ),
        )
        .slice(0, 10),
      content: {
        queryId,
        reads: label,
        ...(period ? { time: { ...period } } : { asItIsNow: answer.today }),
        readAt: answer.made,
        outcome: answer.beside?.count.all ? 'exact' : 'nothing-there',
        ...rows,
        ...(rows.nextCursor !== undefined && {
          nextCursor: markText({
            place: offset + shown,
            same: givenSoFar(of, held.slice(0, offset + shown)),
          }),
        }),
        ...whatChanged(
          report,
          answer.explained,
          (_, row) =>
            answer
              .beside!.rows[row]!.keys.map((key) => key ?? 'Not given')
              .join(', '),
          shown,
        ),
        ...(said.length && { sayBesideTheFigures: said }),
      },
    };
  });
}

const lineCells = (
  page: Omit<SourceReportPage, 'resultDigest'>,
  pick: (row: SourceReportRow) => boolean,
  times: number,
  figures: number,
): SourceCell[][] =>
  Array.from({ length: times }, (_, t) =>
    Array.from({ length: figures }, (_, f) =>
      togetherCells(
        page.parts.flatMap((part) =>
          part.rows.filter(pick).flatMap((row) => row.cells[t]?.[f] ?? []),
        ),
      ),
    ),
  );
function linesAgree(
  apart: Omit<SourceReportPage, 'resultDigest'>,
  whole: Omit<SourceReportPage, 'resultDigest'>,
  choices: SourceReportChoices,
  base: SourceReportChoices,
  ids: readonly string[] | null,
): boolean {
  const { rows } = base;
  if (rows.kind !== 'lines') return true;
  const [times, figures] = [apart.times.length || 1, choices.figures.length];
  const parts = lineCells(
    apart,
    ({ kind }) => kind === 'group',
    times,
    figures,
  );
  // The lines stand in the order of the report, none left out.
  const at = new Map(rows.lines.map((line, i) => [line.lineId, i]));
  const turned = (id: string) =>
    rows.lines.find((line) => line.lineId === id)?.turned === true;
  const sums = Array.from({ length: times }, (_, t) =>
    Array.from({ length: figures }, (_, f) =>
      togetherCells(
        whole.parts.flatMap((part) =>
          ids === null
            ? part.rows
                .filter(({ kind }) => kind === 'own' || kind === 'rest')
                .flatMap((row) => row.cells[t]?.[f] ?? [])
            : ids.flatMap((id) => {
                const cell = part.rows[at.get(id)!]?.cells[t]?.[f];
                return cell ? [turned(id) ? turnedCell(cell) : cell] : [];
              }),
        ),
      ),
    ),
  );
  return parts.every((cells, t) =>
    cells.every((cell, f) => cell.hidden || sameAmounts(cell, sums[t]![f]!)),
  );
}

type Row = AnswerRow & {
  readonly opens?: readonly (SourceRecord & { readonly label: string })[];
};
function answerRows(
  { source, choices: base }: Extract<Found, { kind: 'over' }>,
  asked: SourceAsked,
  answer: Omit<SourceReportPage, 'resultDigest'>,
): readonly Row[] {
  const { choices } = asked;
  return answer.parts.flatMap((part) =>
    part.rows.map((row): Row => {
      const opens = (row.opens ?? []).flatMap((one, i) =>
        one ? [{ ...one, label: row.keys[i] ?? '' }] : [],
      );
      let is: Readonly<Record<string, ImmutableJsonValue>> | undefined;
      if (row.kind === 'group' && row.keys.length) {
        const conditions = rowIs({ source, ...asked }, row);
        if (conditions) is = { conditions: conditions as never };
      } else if (choices.rows.kind === 'lines' && !choices.rows.against) {
        if (row.kind === 'line' || row.kind === 'sum') {
          const same = choices.rows.lines.filter(
            ({ label, kind }) =>
              label === row.keys[0] &&
              (kind === 'sum') === (row.kind === 'sum'),
          );
          if (base && same.length === 1) is = { line: same[0]!.lineId };
        } else if (row.kind === 'rest') is = { line: NOT_SORTED };
        else if (row.kind === 'own' && choices.rows.restBy)
          is = {
            line: NOT_SORTED,
            conditions: [
              {
                fieldId: shortColumn(choices.rows.restBy),
                ...nameIs(
                  sourceColumn(source, choices.rows.restBy),
                  row.keys[0] ?? '',
                ),
              },
            ],
          };
      }
      return {
        kind: row.kind,
        names: row.kind === 'total' ? row.keys.map(() => 'Total') : row.keys,
        cells: row.cells,
        ...(is && { is }),
        ...(opens.length && { opens }),
        ...(row.bundles?.[0]?.listed.length && {
          unsorted: row.bundles[0].listed.slice(0, 20),
        }),
      };
    }),
  );
}
function keptNames(
  answer: Omit<SourceReportPage, 'resultDigest'> | SourceRowsPage,
  choices: SourceReportChoices,
  labelOf: (columnId: string) => string,
): readonly string[] {
  if (answer.kind === 'rows') return answer.kept.map(labelOf);
  const kept = new Set<string>();
  for (const { rows } of answer.parts)
    for (const row of rows) {
      row.keys.forEach((key, i) => {
        if (key === NOT_SHOWN && choices.rows.kind === 'by')
          kept.add(labelOf(choices.rows.columns[i]!.columnId));
      });
      row.cells[0]?.forEach((cell, f) => {
        if (cell.hidden) kept.add(choices.figures[f]!.label);
      });
    }
  return [...kept];
}
/** Start, movement and end as the report shows them. */
function balancesOf(
  { balance }: SourceReportChoices,
  { parts, times }: Omit<SourceReportPage, 'resultDigest'>,
): ImmutableJsonValue | null {
  if (!balance || !parts.some((part) => part.balances)) return null;
  return parts.flatMap(({ per, balances = [] }) =>
    balances.flatMap((all, t) =>
      all.map((one): ImmutableJsonValue => ({
        ...(times[t] && { from: times[t].from, through: times[t].through }),
        of: one.keys ? one.keys.map((key) => key ?? '').join(' ') : 'All',
        [balance.opening]: `${one.opening}${per ? ` ${per}` : ''}`,
        [balance.movement]: `${one.movement}${per ? ` ${per}` : ''}`,
        [balance.closing]: `${one.closing}${per ? ` ${per}` : ''}`,
        ...(one.ties === false && { note: ENDS_DISAGREE }),
      })),
    ),
  );
}

/** FILE-SEARCH-1: a source that answers typed words has nothing to add up: it is
 * asked with the words, as its box on the page is, and tells what they found. */
async function answerTyped(
  host: SourceAnswerHost,
  { source, queryId, label }: Extract<Found, { readonly kind: 'over' }>,
  words: SourceQuestion['words'],
  {
    offset,
    mark,
    most,
    letters,
  }: Pick<SourceQuestion, 'offset' | 'mark' | 'most' | 'letters'>,
): Promise<SourceAnswer> {
  const { text, ...others } = words;
  const refused = (reason: string): SourceAnswer => ({
    records: [],
    content: { queryId, reads: label, outcome: 'refused', reason },
  });
  if (typeof text !== 'string' || !text.trim())
    return refused('Ask it with the words to look for: arguments {"text"}.');
  if (Object.keys(others).length)
    return refused(
      `It takes "text" and nothing else, so no ${Object.keys(others).join(', ')}.`,
    );
  const found = await host.typed?.(source, text.trim());
  if (!found) return none(queryId, { kind: 'hidden' }, label);
  const of = [queryId, words];
  try {
    holdMark(mark ?? null, of, found.rows.slice(0, offset));
  } catch (error) {
    if (error instanceof ReadMarkError)
      return refusedMark(queryId, label, error);
    throw error;
  }
  // A record is said by its name, which stands in a column beside it.
  const named = source.columns.flatMap(({ columnId, value }) =>
    value.kind === 'record' && value.title
      ? [{ columnId, title: value.title.columnId }]
      : [],
  );
  const rest = found.rows.slice(offset).map(({ rowId, values }) => {
    const said: Record<string, string | null> = { ...values };
    for (const { columnId, title } of named)
      if (values[columnId])
        said[columnId] =
          `${values[title] ?? ''}${RECORD_MARK}${values[columnId]}`;
    return { rowId, values: said };
  });
  const names = found.kept.map((id) => sourceColumn(source, id).label);
  return fitted(Math.max(1, Math.min(most, rest.length)), letters, (rows) => {
    const shown = rest.slice(0, rows);
    const after = offset + shown.length;
    return listedAnswer(
      source,
      { figures: [] },
      { rows: shown, count: found.count, sums: [], kept: found.kept },
      { queryId, reads: label, words: text.trim(), asItIsNow: found.today },
      {
        // The person has to be able to look it up themselves.
        sayWithIt:
          'Where it was found, with the file and the page if one is named.',
        ...(found.more && {
          more: 'There is more than this: use fuller words.',
        }),
        ...(found.unread.length && { couldNotBeRead: found.unread }),
        ...(found.said && { say: found.said }),
        ...(names.length && { notShownToThisPerson: names }),
      },
      offset,
      () => givenSoFar(of, found.rows.slice(0, after)),
      after < found.rows.length ? undefined : null,
    );
  });
}

/** The rows behind a sum: what each says, and the record it opens. */
function listedAnswer(
  source: ProvidedSource,
  choices: Pick<SourceReportChoices, 'figures'>,
  answer: Pick<SourceRowsPage, 'rows' | 'count' | 'sums' | 'kept'>,
  head: Readonly<Record<string, ImmutableJsonValue>>,
  tail: Readonly<Record<string, ImmutableJsonValue>>,
  offset: number,
  same: () => string,
  /** Null: no next page can be asked, though there are more. */
  next?: null,
): SourceAnswer {
  const kept = new Set(answer.kept);
  // A record that a column names is said by its name and opened by its ID.
  const titles = new Set(
    source.columns.flatMap(({ columnId, value }) =>
      value.kind === 'record' &&
      value.title &&
      // A row that is the record says its own name in the field of it.
      !(source.rowOf && columnId === source.standsFor?.columnId)
        ? [value.title.columnId]
        : [],
    ),
  );
  const units = new Set(
    source.columns.flatMap(({ value }) =>
      value.kind === 'money' && typeof value.currency !== 'string'
        ? [value.currency.columnId]
        : value.kind === 'quantity' && typeof value.unit !== 'string'
          ? [value.unit.columnId]
          : [],
    ),
  );
  const perOfRow = (
    { value }: EngineColumnDeclaration,
    values: Readonly<Record<string, string | null>>,
  ) => {
    const unit =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity' || value.kind === 'count'
          ? value.unit
          : '';
    return typeof unit === 'string' ? unit : (values[unit.columnId] ?? '');
  };
  const records: (SourceRecord & { readonly label: string })[] = [];
  const rows = answer.rows.map(({ rowId, values }): ImmutableJsonValue => {
    const row: Record<string, ImmutableJsonValue> = {};
    let opens: SourceRecord | undefined = source.rowOf
      ? { typeId: source.rowOf, recordId: rowId }
      : undefined;
    let title: string | undefined;
    for (const column of source.columns) {
      const { columnId, label, value } = column;
      const text = values[columnId] ?? null;
      if (kept.has(columnId) || text === null || units.has(columnId)) continue;
      if (value.kind === 'record') {
        const [name = '', id = ''] = text.split(RECORD_MARK);
        const [typeId, recordId] = id.split(' ');
        // A row that is the record says its own name in the field of it.
        if (!source.rowOf || columnId !== source.standsFor?.columnId)
          row[label] = name || 'A record with no name';
        if (
          typeId &&
          recordId &&
          (!opens || columnId === source.standsFor?.columnId)
        ) {
          opens = { typeId, recordId };
          title = name;
        }
      } else if (titles.has(columnId)) continue;
      else if (isFigureColumn(column)) {
        const per = perOfRow(column, values);
        const exact = sourceExact(text);
        row[label] = `${sourceExactText(
          value.kind === 'money' ? exact : { ...exact, places: 0 },
        )}${per ? ` ${per}` : ''}`;
      } else
        row[label] =
          answersThereAre(column)?.find((o) => o.optionId === text)?.label ??
          text;
    }
    if (opens) {
      records.push({
        ...opens,
        label: title ?? String(Object.values(row)[0] ?? ''),
      });
      row.opens = { recordId: opens.recordId, type: local(opens.typeId) };
    }
    return row;
  });
  // What this page shows, taken from the sum of all, is what it does not show.
  const others: Record<string, ImmutableJsonValue> = {};
  const whole: Record<string, ImmutableJsonValue> = {};
  for (const { columnId, label } of choices.figures) {
    if (kept.has(columnId)) {
      whole[label] = NOT_SHOWN;
      continue;
    }
    const column = sourceColumn(source, columnId);
    const say = (units: bigint, places: number, per: string | null) =>
      `${sourceExactText({ units, places })}${per ? ` ${per}` : ''}`;
    const all: string[] = [];
    const left: string[] = [];
    for (const { figureId, per, net } of answer.sums) {
      if (figureId !== columnId) continue;
      const sum = sourceExact(net);
      const places = column.value.kind === 'money' ? sum.places : 0;
      if (per === null && sum.units === 0n && answer.sums.length > 1) continue;
      all.push(say(sum.units, places, per));
      const shown =
        columnId === ROWS_COLUMN
          ? sourceExact(String(answer.rows.length)).units
          : answer.rows.reduce((units, { values }) => {
              const text = values[columnId];
              return text != null &&
                (perOfRow(column, values) || null) === (per || null)
                ? units + sourceExact(text).units
                : units;
            }, 0n);
      left.push(say(sum.units - shown, places, per));
    }
    whole[label] = all.length === 1 ? all[0]! : all;
    others[label] = left.length === 1 ? left[0]! : left;
  }
  const more = answer.count - offset - answer.rows.length;
  const unknown = answer.sums.filter(({ unknown: n }) => n > 0);
  return {
    records: records.slice(0, 10),
    rowIds: answer.rows.map(({ rowId }) => rowId),
    content: {
      ...head,
      outcome: answer.count ? 'exact' : 'nothing-there',
      rows,
      whole: { rows: answer.count, figures: whole },
      ...(answer.count > answer.rows.length && {
        others: {
          rows: answer.count - answer.rows.length,
          figures: others,
        },
      }),
      ...(unknown.length && {
        rowsWithoutFigure: Object.fromEntries(
          unknown.map(({ figureId, unknown: n }) => [
            sourceColumn(source, figureId).label,
            n,
          ]),
        ),
      }),
      ...tail,
      ...(more > 0 &&
        next !== null && {
          nextCursor: markText({
            place: offset + answer.rows.length,
            same: same(),
          }),
        }),
    },
  };
}

// ---- Reports over the fields of a list ---------------------------------------
/** Its one filter by days, if it has one. */
const daysOfGrouped = (report: RegisteredReport): string | null => {
  const days = report.revision.body.filters.filter(
    (f) => f.kind === 'dateRange',
  );
  return days.length === 1 ? filterParameterId(days[0]!) : null;
};
/** Pages of groups that are read: more is a refusal, never a part. */
const PAGES = 10;
async function answerGrouped(
  host: SourceAnswerHost,
  report: RegisteredReport,
  words: Readonly<Record<string, unknown>>,
  offset: number,
  mark: ReadMark | null,
  most: number,
  letters: number,
): Promise<SourceAnswer> {
  const refused = (reason: string): SourceAnswer => ({
    records: [],
    content: {
      queryId: report.queryId,
      reads: report.label,
      outcome: 'refused',
      reason,
    },
  });
  const filter = daysOfGrouped(report);
  const used = ['from', 'through', 'compare'];
  const elsewhere = Object.keys(words).filter((word) => !used.includes(word));
  if (words.under !== undefined && words.under !== null)
    return refused(
      'This report cannot be kept to what stands under one record. Ask the query of its list, with "under" and "by".',
    );
  // BOOKS-READ-1: what would choose other rows refuses, as everywhere.
  const choosing = elsewhere.filter((word) => word !== 'figures');
  if (choosing.length)
    return refused(
      `This report is not asked with ${choosing.map((word) => `"${word}"`).join(', ')}, only with ${used.map((word) => `"${word}"`).join(', ')}. The query of its list takes "by", "conditions" and more.`,
    );
  let times: (SourcePeriod | undefined)[] = [undefined];
  if (used.some((word) => words[word] !== undefined && words[word] !== null)) {
    if (!filter)
      return refused(
        'This report takes no period. Its list can be added up for one: ask the query of the list with "day", "from", "through" and "by".',
      );
    try {
      // The days are read as those of any source with a period are.
      const { parameters, choices, taking } = askSource(
        DAYS_ALONE,
        {
          from: words.from,
          through: words.through,
          compare: words.compare,
        },
        null,
        { offset, most },
      );
      const { from, through } = parameters as Record<string, string>;
      if (from === undefined || through === undefined)
        return refused('Give both "from" and "through" for this report.');
      const first = { from, through };
      times = [
        first,
        ...(taking.against
          ? [taking.against]
          : choices.compare
            ? [comparedPeriod(first, choices.compare)]
            : []),
      ];
    } catch (error) {
      if (error instanceof SourceAskProblem) return refused(error.message);
      throw error;
    }
  }
  const pages: ReportPage[] = [];
  for (const time of times) {
    const parameters =
      time && filter
        ? { [filter]: { from: time.from, until: time.through } }
        : {};
    let all: ReportPage | undefined;
    let cursor: string | undefined;
    for (let n = 0; n < PAGES; n += 1) {
      const page = await host.grouped(report.queryId, parameters, cursor);
      if (page.kind !== 'page') return none(report.queryId, page, report.label);
      // Somebody changed something between two pages.
      if (all && all.resultDigest !== page.resultDigest)
        return refused('It was changed while it was read. Ask again.');
      all = all ? { ...page, groups: [...all.groups, ...page.groups] } : page;
      if (page.next === null) break;
      cursor = page.next;
    }
    if (all?.next)
      return none(report.queryId, { kind: 'narrow' }, report.label);
    pages.push(all!);
  }
  const [first] = pages as [ReportPage, ...ReportPage[]];
  type Grouped = ReportPage['groups'][number];
  const perOf = ({ partition }: Grouped) =>
    partition.kind === 'currency' ? partition.code : null;
  // A number of records has no currency, though a row is of one.
  const priced = effectiveMeasures(report).map(({ operator }) =>
    Boolean(
      'fieldId' in operator &&
      operator.kind !== 'distinctCount' &&
      reportColumnFor(report, operator)?.currency,
    ),
  );
  const cellsOf = (row: Grouped | undefined): SourceCell[] =>
    first.measureLabels.map((_, i) => {
      const cell = row?.cells[i];
      return cell?.value == null
        ? { amounts: [], unknown: cell?.recordsWithoutMeasure ?? 0 }
        : {
            amounts: [
              {
                per: cell.unitId
                  ? local(cell.unitId)
                  : priced[i]
                    ? perOf(row!)
                    : null,
                value: cell.value,
              },
            ],
            unknown: cell.recordsWithoutMeasure,
          };
    });
  const id = (row: Grouped) => JSON.stringify([row.partition, row.keys]);
  const rowsOf = (kind: 'group' | 'total', of: 'groups' | 'totals') => {
    const keys = new Map<string, Grouped>();
    for (const page of pages)
      for (const row of page[of])
        if (!keys.has(id(row))) keys.set(id(row), row);
    return [...keys].map(([key, row]): AnswerRow => ({
      kind,
      id: key,
      names: first.dimensionLabels.map((_, i) => {
        const key = row.keys[i] ?? null;
        return kind === 'total'
          ? 'Total'
          : typeof key === 'object' && key !== null
            ? NOT_SHOWN
            : displayGroupKey(report, i, key, row.keyLabels?.[i]);
      }),
      cells: pages.map((page) =>
        cellsOf(page[of].find((one) => id(one) === key)),
      ),
    }));
  };
  const moved = Object.values(first.moved ?? {}).map(({ said }) => said);
  // An average or a largest value is not made of its parts.
  const adds = effectiveMeasures(report).every(({ operator }) =>
    ['count', 'sum'].includes(operator.kind),
  );
  const every = [...rowsOf('group', 'groups'), ...rowsOf('total', 'totals')];
  const tableOf = (rows: number) =>
    answerTable(every, {
      names: first.dimensionLabels,
      figures: first.measureLabels,
      compared: pages.length > 1,
      asItStands: true,
      inOrder: false,
      turned: false,
      offset,
      most: rows,
    });
  const of = [report.queryId, words];
  const held = tableOf(0).ordered.map(heldRow);
  try {
    holdMark(mark, of, held.slice(0, offset));
  } catch (error) {
    if (error instanceof ReadMarkError) return refused(error.message);
    throw error;
  }
  const left = Math.min(most, Math.max(0, held.length - offset));
  return fitted(left, letters, (rows): SourceAnswer => {
    const { next, ids, ordered: _all, ...table } = tableOf(rows);
    void _all;
    const { others, ...without } = table;
    return {
      records: [],
      ...(ids && { rowIds: ids }),
      content: {
        queryId: report.queryId,
        reads: report.label,
        outcome: first.groups.length ? 'exact' : 'nothing-there',
        ...(times[0] && { time: { ...times[0] } }),
        ...(times[1] && { besideTime: { ...times[1] } }),
        readAt: `${first.horizon.readInstant} (${first.horizon.zone})`,
        ...(without as unknown as Record<string, ImmutableJsonValue>),
        ...(others &&
          (adds
            ? { others: others as unknown as ImmutableJsonValue }
            : { othersNotShown: others.rows })),
        ...(first.pivot && {
          note: 'The report also has columns; these are its rows over all of them.',
        }),
        ...(moved.length && { sayBesideTheFigures: moved }),
        ...(elsewhere.length && { notUsed: elsewhere }),
        ...(next !== undefined && {
          nextCursor: markText({
            place: next,
            same: givenSoFar(of, held.slice(0, next)),
          }),
        }),
      },
    };
  });
}
/** Only days, to read the words of a period by the one reader there is. */
const DAYS_ALONE = {
  sourceId: 'northstar.report:source.days',
  label: 'This report',
  row: '',
  columns: [],
  parts: [],
  companies: 'one',
  speaksOf: 'period',
  order: [],
  limits: { rows: 1 },
} as const;
